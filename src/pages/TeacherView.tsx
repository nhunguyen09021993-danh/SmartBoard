import React, { useEffect, useState } from 'react';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  serverTimestamp,
  deleteDoc,
  doc,
} from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';
import {
  PanelLeftClose,
  PanelLeftOpen,
  Columns,
  Square,
  Trash2,
  QrCode,
  Users,
  Clock,
  Presentation,
  FilePlus2,
  AlertCircle,
  BookOpen,
  X,
} from 'lucide-react';
import {
  db,
  storage,
  SubmissionRecord,
  cleanupExpiredSubmissions,
  clearRoomSubmissions,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { QRCodeModal } from '../components/QRCodeModal';
import { InteractiveBoard } from '../components/InteractiveBoard';
import { PWAInstallButton, OfflineIndicator } from '../components/PWAInstallButton';
import { generateSampleStudentWorksheet } from '../utils/imageCompression';

type ViewLayoutMode = 'single' | 'split-compare' | 'split-whiteboard';

function getInitialRoomCode(): string {
  const saved = localStorage.getItem('educam_teacher_room_id');
  if (saved && /^[A-Z0-9]{4,12}$/.test(saved)) {
    return saved;
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  localStorage.setItem('educam_teacher_room_id', code);
  return code;
}

export const TeacherView: React.FC = () => {
  const [roomId, setRoomId] = useState<string>(getInitialRoomCode);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [selectedPrimaryId, setSelectedPrimaryId] = useState<string | null>(null);
  const [selectedSecondaryId, setSelectedSecondaryId] = useState<string | null>(null);

  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [isQRExpanded, setIsQRExpanded] = useState<boolean>(false);
  const [layoutMode, setLayoutMode] = useState<ViewLayoutMode>('single');

  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);
  const [isClearing, setIsClearing] = useState<boolean>(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // 1. Chạy ngầm dọn dẹp bài nộp cũ quá 24 giờ mỗi khi mở màn hình Giáo viên
  useEffect(() => {
    cleanupExpiredSubmissions().then((deletedCount) => {
      if (deletedCount > 0) {
        setStatusToast(`Đã tự động dọn dẹp ${deletedCount} bài nộp cũ quá 24 giờ.`);
        setTimeout(() => setStatusToast(null), 4000);
      }
    });
  }, []);

  // 2. Lắng nghe danh sách bài nộp thời gian thực từ Cloud Firestore theo roomId
  useEffect(() => {
    const submissionsRef = collection(db, 'submissions');
    const q = query(submissionsRef, where('roomId', '==', roomId));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: SubmissionRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            roomId: String(data.roomId || ''),
            groupName: String(data.groupName || 'Nhóm học sinh'),
            members: String(data.members || ''),
            imageUrl: String(data.imageUrl || ''),
            storagePath: String(data.storagePath || ''),
            createdAtMs: Number(data.createdAtMs || Date.now()),
            createdAt: data.createdAt,
          };
        });

        // Sắp xếp bài mới nộp lên đầu danh sách
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setSubmissions(items);

        // Tự động chọn bài mới nhất nếu bảng đang trống
        if (items.length > 0) {
          setSelectedPrimaryId((prev) => {
            if (prev && items.some((it) => it.id === prev)) return prev;
            return items[0].id;
          });
          setSelectedSecondaryId((prev) => {
            if (prev && items.some((it) => it.id === prev)) return prev;
            return items.length > 1 ? items[1].id : items[0].id;
          });
        } else {
          setSelectedPrimaryId(null);
          setSelectedSecondaryId(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `submissions?roomId=${roomId}`);
      }
    );

    return () => unsubscribe();
  }, [roomId]);

  const handleChangeRoom = (newRoomId: string) => {
    localStorage.setItem('educam_teacher_room_id', newRoomId);
    setRoomId(newRoomId);
    setSelectedPrimaryId(null);
    setSelectedSecondaryId(null);
  };

  // Xóa toàn bộ bài nộp trong phòng hiện tại
  const handleConfirmClearRoom = async () => {
    setIsClearing(true);
    try {
      const count = await clearRoomSubmissions(roomId);
      setShowClearConfirm(false);
      setStatusToast(`Đã dọn sạch ${count} bài nộp trong phòng ${roomId}.`);
      setTimeout(() => setStatusToast(null), 3500);
    } finally {
      setIsClearing(false);
    }
  };

  // Xóa 1 bài nộp lẻ trong danh sách
  const handleDeleteSingleSubmission = async (
    e: React.MouseEvent,
    sub: SubmissionRecord
  ) => {
    e.stopPropagation();
    try {
      if (sub.storagePath && sub.storagePath.trim().length > 0) {
        try {
          await deleteObject(ref(storage, sub.storagePath));
        } catch {
          // Bỏ qua nếu không có trên Storage
        }
      }
      await deleteDoc(doc(db, 'submissions', sub.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `submissions/${sub.id}`);
    }
  };

  // Tạo nhanh bài mẫu lên Firestore để giáo viên thử nghiệm ngay trên Tivi lớp học
  const handleCreateSampleSubmission = async (type: 'math' | 'science') => {
    const sampleDataUrl = generateSampleStudentWorksheet(type);
    const payload = {
      roomId,
      groupName: type === 'math' ? 'Nhóm 1 (Toán Hình)' : 'Nhóm 2 (Sinh Học)',
      members:
        type === 'math'
          ? 'Minh Anh, Quốc Bảo, Gia Huy — Bài tập Hệ thức lượng'
          : 'Thảo Vy, Hoàng Nam — Sơ đồ mạch gỗ & quang hợp',
      imageUrl: sampleDataUrl,
      storagePath: '',
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    };

    try {
      await addDoc(collection(db, 'submissions'), payload);
      setStatusToast('Đã thêm bài làm mẫu vào danh sách lớp học.');
      setTimeout(() => setStatusToast(null), 3000);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'submissions');
    }
  };

  const primarySubmission =
    submissions.find((s) => s.id === selectedPrimaryId) || submissions[0] || null;
  const secondarySubmission =
    submissions.find((s) => s.id === selectedSecondaryId) ||
    submissions[1] ||
    submissions[0] ||
    null;

  const formatTime = (ms: number) => {
    try {
      return new Date(ms).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-950 text-slate-100 overflow-hidden">
      {/* Top Bar chuẩn cho Tivi / Bảng tương tác lớp học */}
      <header className="flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-900 px-4 py-2.5 shrink-0">
        {/* Khu vực 1: Thương hiệu & Nút đóng/mở Sidebar */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsSidebarOpen((v) => !v)}
            title={isSidebarOpen ? 'Thu gọn danh sách bài nộp' : 'Mở danh sách bài nộp'}
            className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSidebarOpen ? (
              <PanelLeftClose className="w-4 h-4 text-sky-400" />
            ) : (
              <PanelLeftOpen className="w-4 h-4 text-sky-400" />
            )}
            <span>Bài nộp ({submissions.length})</span>
          </button>

          <div className="flex items-center gap-2">
            <Presentation className="w-5 h-5 text-sky-400 shrink-0" />
            <span className="text-base font-extrabold tracking-tight text-white whitespace-nowrap">
              EduCam & SmartBoard
            </span>
          </div>
        </div>

        {/* Khu vực 2: Chế độ hiển thị 1 màn hình / So sánh song song 2 bài / Bảng trắng */}
        <div className="flex items-center gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800">
          <button
            onClick={() => setLayoutMode('single')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              layoutMode === 'single'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Square className="w-3.5 h-3.5" />
            <span>1 Màn hình</span>
          </button>
          <button
            onClick={() => setLayoutMode('split-compare')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              layoutMode === 'split-compare'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Columns className="w-3.5 h-3.5" />
            <span>So sánh 2 nhóm</span>
          </button>
          <button
            onClick={() => setLayoutMode('split-whiteboard')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              layoutMode === 'split-whiteboard'
                ? 'bg-sky-600 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Bài làm + Bảng trắng</span>
          </button>
        </div>

        {/* Khu vực 3: Mã phòng QR, Dọn sạch phòng & Cài đặt PWA */}
        <div className="flex items-center gap-2.5">
          <QRCodeModal
            roomId={roomId}
            onChangeRoom={handleChangeRoom}
            isExpanded={isQRExpanded}
            onToggleExpand={() => setIsQRExpanded((v) => !v)}
          />

          <button
            onClick={() => setShowClearConfirm(true)}
            disabled={submissions.length === 0}
            title="Xóa ngay toàn bộ ảnh và dữ liệu của phòng học hiện tại"
            className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-600 hover:text-white disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Dọn sạch phòng</span>
          </button>

          <PWAInstallButton />
        </div>
      </header>

      {/* Vùng thân chính: Sidebar danh sách bài nộp + Khu vực Bảng tương tác */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Sidebar Danh sách bài nộp thời gian thực */}
        {isSidebarOpen && (
          <aside className="flex flex-col w-72 border-r border-slate-800 bg-slate-900/80 shrink-0">
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Danh sách bài nộp
                </h2>
                <p className="text-[11px] text-slate-400">
                  Đồng bộ tức thì khi học sinh bấm gửi
                </p>
              </div>
              <button
                onClick={() => handleCreateSampleSubmission('math')}
                title="Thêm bài mẫu để thử bảng"
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-slate-700 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>+Mẫu</span>
              </button>
            </div>

            {submissions.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-5 text-center">
                <QrCode className="w-10 h-10 text-slate-600 mb-3" />
                <p className="text-sm font-semibold text-slate-300">
                  Đang chờ học sinh gửi bài...
                </p>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  Học sinh quét mã QR phòng <strong className="text-sky-400 font-mono">{roomId}</strong> để chụp ảnh vở hoặc phiếu học tập.
                </p>
                <button
                  onClick={() => setIsQRExpanded(true)}
                  className="mt-4 w-full rounded-xl bg-sky-600/20 border border-sky-500/40 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-600 hover:text-white transition-colors cursor-pointer"
                >
                  Phóng to Mã QR
                </button>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
                {submissions.map((item, index) => {
                  const isPrimary = primarySubmission?.id === item.id;
                  const isSecondary =
                    layoutMode === 'split-compare' && secondarySubmission?.id === item.id;

                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedPrimaryId(item.id)}
                      className={`group relative rounded-2xl border p-2.5 transition-all cursor-pointer ${
                        isPrimary
                          ? 'border-sky-500 bg-sky-500/10 shadow-md'
                          : isSecondary
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                      }`}
                    >
                      <div className="relative h-32 w-full overflow-hidden rounded-xl bg-slate-900 border border-slate-800">
                        <img
                          src={item.imageUrl}
                          alt={item.groupName}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute top-1.5 left-1.5 rounded-md bg-slate-950/85 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-200 tabular-nums">
                          #{submissions.length - index}
                        </div>

                        <button
                          onClick={(e) => handleDeleteSingleSubmission(e, item)}
                          title="Xóa bài nộp này"
                          className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 rounded-lg bg-slate-950/85 p-1.5 text-rose-400 hover:bg-rose-600 hover:text-white transition-opacity cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="mt-2">
                        <div className="flex items-center justify-between gap-1">
                          <h3 className="text-sm font-bold text-white truncate">
                            {item.groupName}
                          </h3>
                          <span className="flex items-center gap-1 font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                            <Clock className="w-3 h-3" />
                            {formatTime(item.createdAtMs)}
                          </span>
                        </div>

                        {item.members && (
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-400 truncate">
                            <Users className="w-3 h-3 shrink-0 text-slate-500" />
                            <span className="truncate">{item.members}</span>
                          </p>
                        )}

                        {/* Nếu đang ở chế độ So sánh 2 nhóm, cho phép chọn bài vào Cột 1 hoặc Cột 2 */}
                        {layoutMode === 'split-compare' && (
                          <div
                            className="mt-2 flex items-center gap-1.5 pt-1.5 border-t border-slate-800/80"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              onClick={() => setSelectedPrimaryId(item.id)}
                              className={`flex-1 rounded-lg py-1 text-[11px] font-semibold cursor-pointer ${
                                isPrimary
                                  ? 'bg-sky-600 text-white'
                                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                              }`}
                            >
                              Bảng Trái (1)
                            </button>
                            <button
                              onClick={() => setSelectedSecondaryId(item.id)}
                              className={`flex-1 rounded-lg py-1 text-[11px] font-semibold cursor-pointer ${
                                isSecondary
                                  ? 'bg-amber-500 text-slate-950 font-bold'
                                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                              }`}
                            >
                              Bảng Phải (2)
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        )}

        {/* Vùng Bảng tương tác chính (1 màn hình hoặc Chia đôi Split-Screen) */}
        <main className="flex-1 flex min-w-0 h-full overflow-hidden">
          {layoutMode === 'single' && (
            <div className="flex-1 h-full min-w-0">
              <InteractiveBoard
                submission={primarySubmission}
                boardTitle={primarySubmission ? primarySubmission.groupName : undefined}
                onOpenQR={() => setIsQRExpanded(true)}
                onLoadSample={handleCreateSampleSubmission}
              />
            </div>
          )}

          {layoutMode === 'split-compare' && (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 divide-x divide-slate-800 h-full min-w-0">
              <div className="h-full min-w-0 overflow-hidden">
                <InteractiveBoard
                  submission={primarySubmission}
                  boardTitle={
                    primarySubmission
                      ? `Bảng 1: ${primarySubmission.groupName}`
                      : 'Bảng 1 (Chưa chọn)'
                  }
                  onOpenQR={() => setIsQRExpanded(true)}
                  onLoadSample={handleCreateSampleSubmission}
                />
              </div>
              <div className="h-full min-w-0 overflow-hidden">
                <InteractiveBoard
                  submission={secondarySubmission}
                  boardTitle={
                    secondarySubmission
                      ? `Bảng 2: ${secondarySubmission.groupName}`
                      : 'Bảng 2 (Chưa chọn)'
                  }
                  onOpenQR={() => setIsQRExpanded(true)}
                  onLoadSample={handleCreateSampleSubmission}
                />
              </div>
            </div>
          )}

          {layoutMode === 'split-whiteboard' && (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 divide-x divide-slate-800 h-full min-w-0">
              <div className="h-full min-w-0 overflow-hidden">
                <InteractiveBoard
                  submission={primarySubmission}
                  boardTitle={
                    primarySubmission
                      ? `Bài học sinh: ${primarySubmission.groupName}`
                      : 'Bài học sinh'
                  }
                  onOpenQR={() => setIsQRExpanded(true)}
                  onLoadSample={handleCreateSampleSubmission}
                />
              </div>
              <div className="h-full min-w-0 overflow-hidden">
                <InteractiveBoard
                  submission={null}
                  isWhiteboard={true}
                  boardTitle="Bảng trắng Giáo viên (Lời giải chuẩn)"
                />
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Ghi chú tự động xóa sau 24 giờ ở góc dưới màn hình giáo viên */}
      <footer className="flex items-center justify-between border-t border-slate-800/80 bg-slate-900 px-4 py-1.5 text-xs text-slate-400 shrink-0">
        <span>
          Dữ liệu bài làm được lưu tự động trong 24 giờ để giáo viên tải về, sau đó hệ thống tự động xóa.
        </span>
        <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
          <span>Phòng: {roomId}</span>
          <span>·</span>
          <a
            href={`/upload?room=${encodeURIComponent(roomId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-400 hover:underline"
          >
            Mở giao diện nộp bài của Học sinh →
          </a>
        </div>
      </footer>

      {/* Thông báo nhanh (Toast) */}
      {statusToast && (
        <div className="fixed bottom-10 right-5 z-50 flex items-center gap-2 rounded-xl border border-sky-500/40 bg-slate-900/95 px-4 py-2.5 text-xs font-semibold text-sky-300 shadow-2xl">
          <span>{statusToast}</span>
          <button onClick={() => setStatusToast(null)} className="text-slate-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hộp thoại xác nhận Dọn sạch phòng hiện tại */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertCircle className="w-6 h-6 shrink-0" />
              <h3 className="text-lg font-bold text-white">
                Dọn sạch toàn bộ bài nộp phòng {roomId}?
              </h3>
            </div>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Thao tác này sẽ xóa ngay lập tức toàn bộ <strong>{submissions.length} bài làm</strong> và file ảnh của tiết học đang mở trên cả Cloud Firestore và Firebase Storage.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                onClick={() => setShowClearConfirm(false)}
                disabled={isClearing}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                onClick={handleConfirmClearRoom}
                disabled={isClearing}
                className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
              >
                {isClearing ? 'Đang xóa dữ liệu...' : 'Xác nhận xóa sạch'}
              </button>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
};
