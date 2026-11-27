import React, { useState, useRef, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import {
  Camera,
  ImagePlus,
  RotateCcw,
  RotateCw,
  Send,
  CheckCircle2,
  RefreshCw,
  ArrowLeft,
  Users,
  FileText,
  Hash,
  Sparkles,
} from 'lucide-react';
import { db, storage, handleFirestoreError, OperationType } from '../firebase';
import { supabase, isSupabaseConfigured } from '../supabase';
import { compressAndRotateImage } from '../utils/imageCompression';

export const StudentUploadView: React.FC = () => {
  const [searchParams] = useSearchParams();
  const urlRoom = (searchParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  const [roomId, setRoomId] = useState<string>(urlRoom);
  const [groupName, setGroupName] = useState<string>(() => {
    return localStorage.getItem('educam_student_group_name') || '';
  });
  const [members, setMembers] = useState<string>(() => {
    return localStorage.getItem('educam_student_members') || '';
  });

  // Trạng thái ảnh đã chọn & xoay ảnh
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [compressedPreview, setCompressedPreview] = useState<{
    blob: Blob;
    dataUrl: string;
    width: number;
    height: number;
    sizeKB: number;
  } | null>(null);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);

  // Tiến trình tải lên (%)
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadSuccess, setUploadSuccess] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (urlRoom) {
      setRoomId(urlRoom);
    }
  }, [urlRoom]);

  // Tự động nén lại ảnh mỗi khi học sinh chọn ảnh hoặc bấm xoay ảnh 90 độ
  useEffect(() => {
    if (!rawFile) {
      setCompressedPreview(null);
      return;
    }

    let cancelled = false;
    setIsCompressing(true);
    setErrorMsg(null);

    compressAndRotateImage(rawFile, rotation, 1920, 0.85)
      .then((res) => {
        if (!cancelled) {
          setCompressedPreview(res);
          setIsCompressing(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Không thể xử lý ảnh này.');
          setIsCompressing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [rawFile, rotation]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRotation(0);
    setRawFile(file);
    setUploadSuccess(false);
  };

  const handleRotate = (delta: number) => {
    setRotation((prev) => (prev + delta + 360) % 360);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanRoom = roomId.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const cleanGroup = groupName.trim();
    const cleanMembers = members.trim();

    if (cleanRoom.length < 4 || cleanRoom.length > 12) {
      setErrorMsg('Vui lòng nhập Mã phòng hợp lệ (4–12 ký tự chữ hoặc số).');
      return;
    }

    if (!cleanGroup) {
      setErrorMsg('Vui lòng nhập Tên nhóm hoặc Tên học sinh.');
      return;
    }

    if (!compressedPreview) {
      setErrorMsg('Vui lòng chụp ảnh bài làm hoặc chọn ảnh từ máy trước khi gửi.');
      return;
    }

    localStorage.setItem('educam_student_group_name', cleanGroup);
    localStorage.setItem('educam_student_members', cleanMembers);

    setIsUploading(true);
    setUploadProgress(15);

    let finalImageUrl = compressedPreview.dataUrl;
    let finalStoragePath = '';

    // --- NHÁNH 1: SỬ DỤNG SUPABASE (Storage + Postgres + Realtime Broadcast) ---
    if (isSupabaseConfigured && supabase) {
      try {
        const storagePath = `${cleanRoom}/${Date.now()}_${Math.random()
          .toString(36)
          .substring(2, 8)}.jpg`;

        setUploadProgress(40);
        const { error: storageErr } = await supabase.storage
          .from('submissions')
          .upload(storagePath, compressedPreview.blob, {
            contentType: 'image/jpeg',
            upsert: false,
          });

        if (!storageErr) {
          const { data: publicUrlData } = supabase.storage
            .from('submissions')
            .getPublicUrl(storagePath);
          if (publicUrlData?.publicUrl) {
            finalImageUrl = publicUrlData.publicUrl;
            finalStoragePath = storagePath;
          }
        }
      } catch {
        // Nếu chưa tạo bucket 'submissions', tự động dùng ảnh nén DataURL
      }

      try {
        setUploadProgress(85);
        const { error: dbErr } = await supabase.from('submissions').insert({
          room_id: cleanRoom,
          group_name: cleanGroup.slice(0, 80),
          members: cleanMembers.slice(0, 300),
          image_url: finalImageUrl,
          storage_path: finalStoragePath,
          created_at_ms: Date.now(),
        });

        if (dbErr) throw dbErr;

        setUploadProgress(100);
        setIsUploading(false);
        setUploadSuccess(true);
        return;
      } catch (err) {
        setIsUploading(false);
        const msg =
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : String(err);
        setErrorMsg(
          `Không thể lưu bài nộp lên Supabase (${msg}). Hãy chạy lệnh GRANT quyền bảng trong SQL Editor.`
        );
        return;
      }
    }

    // --- NHÁNH 2: DỰ PHÒNG FIREBASE ---
    try {
      const storagePath = `submissions/${cleanRoom}/${Date.now()}_${Math.random()
        .toString(36)
        .substring(2, 8)}.jpg`;
      const storageRef = ref(storage, storagePath);

      const uploadTask = uploadBytesResumable(storageRef, compressedPreview.blob, {
        contentType: 'image/jpeg',
      });

      const uploadedUrl = await new Promise<string>((resolve, reject) => {
        const timeoutId = setTimeout(() => {
          uploadTask.cancel();
          reject(new Error('Storage timeout - fallback to inline compressed DataURL'));
        }, 4500);

        uploadTask.on(
          'state_changed',
          (snapshot) => {
            const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 85);
            setUploadProgress(Math.max(15, pct));
          },
          (err) => {
            clearTimeout(timeoutId);
            reject(err);
          },
          async () => {
            clearTimeout(timeoutId);
            const url = await getDownloadURL(uploadTask.snapshot.ref);
            resolve(url);
          }
        );
      });

      finalImageUrl = uploadedUrl;
      finalStoragePath = storagePath;
    } catch {
      setUploadProgress(80);
      finalImageUrl = compressedPreview.dataUrl;
      finalStoragePath = '';
    }

    try {
      setUploadProgress(92);
      await addDoc(collection(db, 'submissions'), {
        roomId: cleanRoom,
        groupName: cleanGroup.slice(0, 80),
        members: cleanMembers.slice(0, 300),
        imageUrl: finalImageUrl,
        storagePath: finalStoragePath,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });

      setUploadProgress(100);
      setIsUploading(false);
      setUploadSuccess(true);
    } catch (error) {
      setIsUploading(false);
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('Quota') || msg.includes('resource-exhausted')) {
        setErrorMsg(
          'Hạn mức đọc/ghi miễn phí trong ngày của dự án Firebase Spark đã hết. Bạn hãy kết nối VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY để không còn giới hạn lượt đọc.'
        );
        return;
      }
      setErrorMsg('Không thể gửi bài lên bảng. Vui lòng kiểm tra kết nối 3G/4G và thử lại.');
      handleFirestoreError(error, OperationType.CREATE, 'submissions');
    }
  };

  const handleSendAnother = () => {
    setRawFile(null);
    setCompressedPreview(null);
    setRotation(0);
    setUploadProgress(0);
    setUploadSuccess(false);
    setErrorMsg(null);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="mx-auto w-full max-w-md">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
          <div>
            <h1 className="text-lg font-extrabold text-white">Nộp bài lên Bảng lớp học</h1>
            <p className="text-xs text-slate-400">
              Không cần đăng nhập · Tự động giữ màu & tối ưu dung lượng 3G/4G
            </p>
          </div>
          <Link
            to="/"
            className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Màn hình GV</span>
          </Link>
        </div>

        {uploadSuccess ? (
          <div className="mt-6 rounded-3xl border border-emerald-500/40 bg-slate-900 p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-white">
              Đã gửi bài lên bảng thành công!
            </h2>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Bài làm của <strong className="text-sky-400">{groupName}</strong> đã xuất hiện trên màn hình Tivi/Bảng chiếu của Giáo viên tại phòng{' '}
              <strong className="font-mono text-sky-400">{roomId}</strong>.
            </p>

            {compressedPreview && (
              <div className="mt-4 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
                <img
                  src={compressedPreview.dataUrl}
                  alt="Ảnh đã nộp"
                  className="max-h-56 w-full object-contain"
                />
              </div>
            )}

            <button
              onClick={handleSendAnother}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 py-3.5 text-base font-bold text-white shadow-lg hover:bg-sky-500 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-5 h-5" />
              <span>Chụp & Gửi thêm bài khác</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                <Hash className="w-3.5 h-3.5 text-sky-400" />
                <span>Mã phòng lớp học (6 ký tự) *</span>
              </label>
              <input
                type="text"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                placeholder="VD: AB12CD"
                maxLength={12}
                required
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-lg font-extrabold tracking-widest text-sky-400 uppercase focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-3.5">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                  <Users className="w-3.5 h-3.5 text-sky-400" />
                  <span>Tên nhóm / Học sinh (Bắt buộc) *</span>
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="VD: Nhóm 1 - Tổ 2 hoặc Nguyễn Văn A"
                  maxLength={80}
                  required
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                  <span>Thành viên / Ghi chú (Tùy chọn)</span>
                </label>
                <input
                  type="text"
                  value={members}
                  onChange={(e) => setMembers(e.target.value)}
                  placeholder="VD: Lan, Hùng, Mai — Câu 2b"
                  maxLength={300}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-sky-600 py-4 px-4 text-base font-extrabold text-white shadow-lg hover:bg-sky-500 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <Camera className="w-6 h-6" />
                  <span>Chụp ảnh bài làm</span>
                </button>

                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-2.5 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 text-sky-400" />
                  <span>Chọn ảnh có sẵn từ máy</span>
                </button>
              </div>

              {isCompressing && (
                <div className="mt-4 rounded-xl bg-slate-950 p-6 text-center text-xs text-sky-300">
                  Đang tối ưu độ nét Full HD & giữ màu sắc...
                </div>
              )}

              {compressedPreview && !isCompressing && (
                <div className="mt-4 space-y-3">
                  <div className="relative overflow-hidden rounded-2xl border border-slate-700 bg-slate-950">
                    <img
                      src={compressedPreview.dataUrl}
                      alt="Xem trước bài làm"
                      className="max-h-72 w-full object-contain"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        Full HD ({compressedPreview.width}×{compressedPreview.height}) ·{' '}
                        {compressedPreview.sizeKB} KB
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRotate(-90)}
                        className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Xoay trái</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRotate(90)}
                        className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>Xoay phải</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-300">
                {errorMsg}
              </div>
            )}

            {isUploading && (
              <div className="rounded-2xl border border-sky-500/30 bg-slate-900 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-sky-300">
                  <span>Đang gửi bài lên bảng...</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950">
                  <div
                    className="h-full bg-sky-500 transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isUploading || isCompressing || !compressedPreview}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-4 px-5 text-base font-extrabold text-white shadow-xl hover:bg-emerald-500 disabled:opacity-40 transition-all cursor-pointer"
            >
              <Send className="w-5 h-5" />
              <span>{isUploading ? `Đang tải lên (${uploadProgress}%)...` : 'Gửi bài lên bảng'}</span>
            </button>
          </form>
        )}
      </div>

      <footer className="mt-8 text-center text-[11px] text-slate-500">
        EduCam & SmartBoard · Tối ưu tốc độ gửi qua 3G/4G cho lớp học
      </footer>
    </div>
  );
};
