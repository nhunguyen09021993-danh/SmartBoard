import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  serverTimestamp,
  deleteDoc,
  doc,
  setDoc,
} from 'firebase/firestore';
import { ref, deleteObject } from 'firebase/storage';
import type { RealtimeChannel } from '@supabase/supabase-js';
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
  Maximize2,
  Minimize2,
  Smartphone,
  Tablet,
  Lock,
} from 'lucide-react';
import {
  db,
  storage,
  SubmissionRecord,
  cleanupExpiredSubmissions,
  scheduleDailyMidnightCleanup,
  clearRoomSubmissions,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { supabase, isSupabaseConfigured } from '../supabase';
import { QRCodeModal } from '../components/QRCodeModal';
import { TeacherRemoteModal, RemoteDeviceType } from '../components/TeacherRemoteModal';
import { InteractiveBoard, SharedBoardItemState } from '../components/InteractiveBoard';
import { PWAInstallButton, OfflineIndicator } from '../components/PWAInstallButton';
import { generateSampleStudentWorksheet } from '../utils/imageCompression';

type ViewLayoutMode = 'single' | 'split-compare' | 'split-whiteboard';

function getInitialRoomCode(urlRoomParam: string | null): string {
  if (urlRoomParam) {
    const cleaned = urlRoomParam.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length >= 4 && cleaned.length <= 12) {
      return cleaned;
    }
  }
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

function getInitialPasscode(): string {
  const saved = localStorage.getItem('educam_teacher_passcode');
  if (saved && /^[A-Z0-9]{4,12}$/.test(saved)) {
    return saved;
  }
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let pass = '';
  for (let i = 0; i < 6; i++) {
    pass += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  localStorage.setItem('educam_teacher_passcode', pass);
  return pass;
}

export const TeacherView: React.FC = () => {
  const [searchParams] = useSearchParams();
  const urlRoom = searchParams.get('room');
  const urlPass = (searchParams.get('pass') || '').trim().toUpperCase();
  const isRemoteMode = searchParams.get('remote') === '1';
  const urlDeviceParam = searchParams.get('device');

  const [remoteDeviceType, setRemoteDeviceType] = useState<RemoteDeviceType>(() => {
    if (urlDeviceParam === 'ipad') return 'ipad';
    if (urlDeviceParam === 'phone') return 'phone';
    if (typeof window !== 'undefined' && window.innerWidth >= 700 && window.innerWidth <= 1180) {
      return 'ipad';
    }
    return 'phone';
  });

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobileViewport(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const activeDeviceMode: 'desktop' | 'phone' | 'ipad' = isRemoteMode
    ? remoteDeviceType
    : isMobileViewport
    ? 'phone'
    : 'desktop';

  const clientIdRef = useRef<string>(
    `client_${Math.random().toString(36).substring(2, 10)}_${Date.now()}`
  );

  const [roomId, setRoomId] = useState<string>(() => getInitialRoomCode(urlRoom));
  const [passcode, setPasscode] = useState<string>(getInitialPasscode);
  const [remoteServerPasscode, setRemoteServerPasscode] = useState<string | null>(null);
  const [enteredPasscodeInput, setEnteredPasscodeInput] = useState<string>(urlPass);
  const [isRemoteUnlocked, setIsRemoteUnlocked] = useState<boolean>(false);

  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [selectedPrimaryId, setSelectedPrimaryId] = useState<string | null>(null);
  const [selectedSecondaryId, setSelectedSecondaryId] = useState<string | null>(null);

  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(
    () => !isRemoteMode && (typeof window !== 'undefined' ? window.innerWidth >= 768 : true)
  );
  const [isQRExpanded, setIsQRExpanded] = useState<boolean>(false);
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState<boolean>(false);
  const [isProjectingBoard, setIsProjectingBoard] = useState<boolean>(false);
  const [layoutMode, setLayoutMode] = useState<ViewLayoutMode>('single');

  const [sharedBoardsMap, setSharedBoardsMap] = useState<Record<string, SharedBoardItemState>>({});
  const sharedBoardsRef = useRef<Record<string, SharedBoardItemState>>({});

  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);
  const [isClearing, setIsClearing] = useState<boolean>(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState<boolean>(false);
  const syncTimeoutRef = useRef<number | null>(null);
  const supabaseBroadcastChannelRef = useRef<RealtimeChannel | null>(null);

  // Hàm đồng bộ trạng thái phiên điều khiển:
  // - Khi dùng Supabase: Sử dụng Supabase Realtime Broadcast (WebSocket trực tiếp 0 tốn lượt đọc/ghi DB khi vẽ bút, rê Laser, Zoom/Pan) + lưu Postgres cho Passcode.
  // - Khi dùng Firebase: Gom nhóm (debounce 350ms) lên Firestore.
  const pushRoomSessionState = useCallback(
    async (overrides?: {
      nextPasscode?: string;
      nextLayoutMode?: ViewLayoutMode;
      nextPrimaryId?: string | null;
      nextSecondaryId?: string | null;
      nextBoardsMap?: Record<string, SharedBoardItemState>;
      immediate?: boolean;
    }) => {
      if (isRemoteMode && !isRemoteUnlocked) return;

      const activePass =
        overrides?.nextPasscode ||
        (isRemoteMode && remoteServerPasscode ? remoteServerPasscode : passcode);
      const activeLayout = overrides?.nextLayoutMode || layoutMode;
      const activePrimary =
        overrides?.nextPrimaryId !== undefined ? overrides.nextPrimaryId : selectedPrimaryId;
      const activeSecondary =
        overrides?.nextSecondaryId !== undefined
          ? overrides.nextSecondaryId
          : selectedSecondaryId;
      const activeBoards =
        overrides?.nextBoardsMap !== undefined
          ? overrides.nextBoardsMap
          : sharedBoardsRef.current;

      // --- NHÁNH 1: SUPABASE REALTIME BROADCAST (Mượt 60fps & 0 lượt đọc/ghi DB cho thao tác bảng) ---
      if (isSupabaseConfigured && supabase) {
        const sb = supabase;
        if (supabaseBroadcastChannelRef.current) {
          supabaseBroadcastChannelRef.current.send({
            type: 'broadcast',
            event: 'board-sync',
            payload: {
              roomId,
              passcode: activePass,
              layoutMode: activeLayout,
              selectedPrimaryId: activePrimary || '',
              selectedSecondaryId: activeSecondary || '',
              boardsMap: activeBoards,
              updatedBy: clientIdRef.current,
            },
          });
        }

        // Lưu trạng thái phiên xuống bảng room_sessions (debounce 600ms để điện thoại mới quét mã vào nhận được ngay)
        if (syncTimeoutRef.current) window.clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = window.setTimeout(async () => {
          const serializedBoards = JSON.stringify(activeBoards);
          await sb.from('room_sessions').upsert({
            room_id: roomId,
            passcode: activePass,
            layout_mode: activeLayout,
            selected_primary_id: activePrimary || '',
            selected_secondary_id: activeSecondary || '',
            board_states_json: serializedBoards.length <= 840000 ? serializedBoards : '{}',
            updated_by: clientIdRef.current,
            updated_at_ms: Date.now(),
          });
        }, 600);
        return;
      }

      // --- NHÁNH 2: FIREBASE FIRESTORE ---
      if (isQuotaExceeded) return;

      const executeFirebaseWrite = async () => {
        const sessionDocRef = doc(db, 'roomSessions', roomId);
        const serializedBoards = JSON.stringify(activeBoards);

        try {
          await setDoc(sessionDocRef, {
            roomId,
            passcode: activePass,
            layoutMode: activeLayout,
            selectedPrimaryId: activePrimary || '',
            selectedSecondaryId: activeSecondary || '',
            boardStatesJson: serializedBoards.length <= 840000 ? serializedBoards : '{}',
            updatedBy: clientIdRef.current,
            updatedAtMs: Date.now(),
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('Quota') || msg.includes('resource-exhausted')) {
            setIsQuotaExceeded(true);
          }
          console.warn('Không thể đồng bộ trạng thái điều khiển phòng:', err);
        }
      };

      if (overrides?.immediate) {
        if (syncTimeoutRef.current) window.clearTimeout(syncTimeoutRef.current);
        await executeFirebaseWrite();
      } else {
        if (syncTimeoutRef.current) window.clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = window.setTimeout(executeFirebaseWrite, 350);
      }
    },
    [
      isRemoteMode,
      isRemoteUnlocked,
      isQuotaExceeded,
      remoteServerPasscode,
      passcode,
      layoutMode,
      selectedPrimaryId,
      selectedSecondaryId,
      roomId,
    ]
  );

  // 1. Tự động dọn dẹp bài nộp đủ 24 giờ đúng mốc 00:00 hàng ngày
  useEffect(() => {
    const notifyCleaned = (deletedCount: number) => {
      if (deletedCount > 0) {
        setStatusToast(`Đã tự động dọn dẹp ${deletedCount} bài nộp đủ 24 giờ (lịch 00:00 hàng ngày).`);
        setTimeout(() => setStatusToast(null), 4000);
      }
    };

    cleanupExpiredSubmissions().then(notifyCleaned);
    const cancelSchedule = scheduleDailyMidnightCleanup(notifyCleaned);
    return () => cancelSchedule();
  }, []);

  // 2. Đồng bộ 2 chiều Máy tính <-> Điện thoại Giáo viên (Supabase Realtime Broadcast hoặc Firebase)
  useEffect(() => {
    if (isSupabaseConfigured && supabase) {
      const sb = supabase;
      // Đọc thông tin phiên hiện tại từ bảng room_sessions khi mới vào phòng
      sb.from('room_sessions')
        .select('*')
        .eq('room_id', roomId)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) {
            if (!isRemoteMode) {
              pushRoomSessionState({ immediate: true });
            } else if (urlPass && urlPass.length >= 4) {
              setRemoteServerPasscode(urlPass);
              setPasscode(urlPass);
              setIsRemoteUnlocked(true);
            }
            return;
          }

          const serverPass = String(data.passcode || '').trim().toUpperCase();
          setRemoteServerPasscode(serverPass);

          if (isRemoteMode) {
            if (urlPass && urlPass === serverPass) {
              setIsRemoteUnlocked(true);
            }
          } else if (serverPass && serverPass !== passcode) {
            setPasscode(serverPass);
            localStorage.setItem('educam_teacher_passcode', serverPass);
          }

          if (
            data.layout_mode === 'single' ||
            data.layout_mode === 'split-compare' ||
            data.layout_mode === 'split-whiteboard'
          ) {
            setLayoutMode(data.layout_mode);
          }
          if (data.selected_primary_id) setSelectedPrimaryId(data.selected_primary_id);
          if (data.selected_secondary_id) setSelectedSecondaryId(data.selected_secondary_id);
          if (data.board_states_json) {
            try {
              const parsed = JSON.parse(data.board_states_json);
              sharedBoardsRef.current = parsed;
              setSharedBoardsMap(parsed);
            } catch {
              // Ignore
            }
          }
        });

      // Mở kênh Supabase Realtime Broadcast cho phòng hiện tại (Vẽ/Laser/Zoom không tốn DB reads)
      const channel = sb.channel(`room_control_${roomId}`, {
        config: {
          broadcast: { self: false },
        },
      });

      channel
        .on('broadcast', { event: 'board-sync' }, ({ payload }) => {
          if (!payload || payload.updatedBy === clientIdRef.current) return;

          if (payload.passcode) {
            const sp = String(payload.passcode).trim().toUpperCase();
            setRemoteServerPasscode(sp);
            if (!isRemoteMode) {
              setPasscode(sp);
              localStorage.setItem('educam_teacher_passcode', sp);
            }
          }
          if (
            payload.layoutMode === 'single' ||
            payload.layoutMode === 'split-compare' ||
            payload.layoutMode === 'split-whiteboard'
          ) {
            setLayoutMode(payload.layoutMode);
          }
          if (payload.selectedPrimaryId) {
            setSelectedPrimaryId(payload.selectedPrimaryId);
          }
          if (payload.selectedSecondaryId) {
            setSelectedSecondaryId(payload.selectedSecondaryId);
          }
          if (payload.boardsMap) {
            sharedBoardsRef.current = payload.boardsMap;
            setSharedBoardsMap(payload.boardsMap);
          }
        })
        .subscribe();

      supabaseBroadcastChannelRef.current = channel;

      return () => {
        sb.removeChannel(channel);
        supabaseBroadcastChannelRef.current = null;
      };
    }

    // --- DỰ PHÒNG FIREBASE ---
    const sessionDocRef = doc(db, 'roomSessions', roomId);

    if (!isRemoteMode) {
      pushRoomSessionState();
    }

    const unsubscribe = onSnapshot(
      sessionDocRef,
      (docSnap) => {
        if (!docSnap.exists()) {
          if (!isRemoteMode) {
            pushRoomSessionState();
          } else if (urlPass && urlPass.length >= 4) {
            setRemoteServerPasscode(urlPass);
            setPasscode(urlPass);
            setIsRemoteUnlocked(true);
          }
          return;
        }

        const data = docSnap.data();
        const serverPass = String(data.passcode || '').trim().toUpperCase();
        setRemoteServerPasscode(serverPass);

        if (isRemoteMode) {
          if (urlPass && urlPass === serverPass) {
            setIsRemoteUnlocked(true);
          }
        } else if (serverPass && serverPass !== passcode) {
          setPasscode(serverPass);
          localStorage.setItem('educam_teacher_passcode', serverPass);
        }

        if (data.updatedBy && data.updatedBy !== clientIdRef.current) {
          if (
            data.layoutMode === 'single' ||
            data.layoutMode === 'split-compare' ||
            data.layoutMode === 'split-whiteboard'
          ) {
            setLayoutMode(data.layoutMode);
          }
          if (typeof data.selectedPrimaryId === 'string' && data.selectedPrimaryId.length > 0) {
            setSelectedPrimaryId(data.selectedPrimaryId);
          }
          if (typeof data.selectedSecondaryId === 'string' && data.selectedSecondaryId.length > 0) {
            setSelectedSecondaryId(data.selectedSecondaryId);
          }
          if (typeof data.boardStatesJson === 'string' && data.boardStatesJson.length > 0) {
            try {
              const parsed = JSON.parse(data.boardStatesJson) as Record<
                string,
                SharedBoardItemState
              >;
              sharedBoardsRef.current = parsed;
              setSharedBoardsMap(parsed);
            } catch {
              // Ignore
            }
          }
        }
      },
      (err) => {
        console.warn('Lỗi lắng nghe roomSessions:', err);
      }
    );

    return () => unsubscribe();
  }, [roomId, isRemoteMode, urlPass]);

  // 3. Lắng nghe danh sách bài nộp thời gian thực theo roomId (Supabase hoặc Firebase)
  useEffect(() => {
    if (isSupabaseConfigured && supabase) {
      const sb = supabase;
      const fetchSubmissions = async () => {
        const { data, error } = await sb
          .from('submissions')
          .select('*')
          .eq('room_id', roomId)
          .order('created_at_ms', { ascending: false });

        if (error) {
          console.warn('Lỗi tải bài nộp từ Supabase:', error);
          return;
        }

        const items: SubmissionRecord[] = (data || []).map((row) => ({
          id: String(row.id),
          roomId: String(row.room_id || ''),
          groupName: String(row.group_name || 'Nhóm học sinh'),
          members: String(row.members || ''),
          imageUrl: String(row.image_url || ''),
          storagePath: String(row.storage_path || ''),
          createdAtMs: Number(row.created_at_ms || Date.now()),
          createdAt: row.created_at,
        }));

        setSubmissions(items);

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
      };

      fetchSubmissions();

      // Lắng nghe thay đổi bảng submissions theo thời gian thực qua Supabase Postgres Changes
      const subChannel = sb
        .channel(`submissions_room_${roomId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'submissions',
            filter: `room_id=eq.${roomId}`,
          },
          () => {
            fetchSubmissions();
          }
        )
        .subscribe();

      return () => {
        sb.removeChannel(subChannel);
      };
    }

    // --- DỰ PHÒNG FIREBASE ---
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

        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setSubmissions(items);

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
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('Quota') || msg.includes('resource-exhausted')) {
          setIsQuotaExceeded(true);
          setStatusToast(
            'Đã hết hạn mức đọc miễn phí trong ngày của Firebase Spark. Đã chuyển sang chế độ Bảng cục bộ.'
          );
          return;
        }
        handleFirestoreError(error, OperationType.LIST, `submissions?roomId=${roomId}`);
      }
    );

    return () => unsubscribe();
  }, [roomId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isProjectingBoard) {
        setIsProjectingBoard(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isProjectingBoard]);

  const handleToggleProjectBoard = async () => {
    const nextState = !isProjectingBoard;
    setIsProjectingBoard(nextState);

    if (nextState) {
      setIsSidebarOpen(false);
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Ignore
      }
    } else {
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore
      }
    }
  };

  const handleChangeRoom = (newRoomId: string) => {
    localStorage.setItem('educam_teacher_room_id', newRoomId);
    setRoomId(newRoomId);
    setSelectedPrimaryId(null);
    setSelectedSecondaryId(null);
    sharedBoardsRef.current = {};
    setSharedBoardsMap({});
  };

  const handleChangePasscode = (newPasscode: string) => {
    localStorage.setItem('educam_teacher_passcode', newPasscode);
    setPasscode(newPasscode);
    pushRoomSessionState({ nextPasscode: newPasscode, immediate: true });
    setStatusToast(`Đã cập nhật Passcode Giáo viên mới: ${newPasscode}`);
    setTimeout(() => setStatusToast(null), 3500);
  };

  const handleSelectLayoutMode = (mode: ViewLayoutMode) => {
    setLayoutMode(mode);
    pushRoomSessionState({ nextLayoutMode: mode });
  };

  const handleSelectPrimarySubmission = (id: string) => {
    setSelectedPrimaryId(id);
    pushRoomSessionState({ nextPrimaryId: id });
    if (activeDeviceMode === 'phone') {
      setIsSidebarOpen(false);
    }
  };

  const handleSelectSecondarySubmission = (id: string) => {
    setSelectedSecondaryId(id);
    pushRoomSessionState({ nextSecondaryId: id });
    if (activeDeviceMode === 'phone') {
      setIsSidebarOpen(false);
    }
  };

  const handleSyncBoardState = useCallback(
    (boardKey: string, nextState: SharedBoardItemState) => {
      const updatedMap = {
        ...sharedBoardsRef.current,
        [boardKey]: nextState,
      };
      sharedBoardsRef.current = updatedMap;
      setSharedBoardsMap(updatedMap);
      pushRoomSessionState({ nextBoardsMap: updatedMap });
    },
    [pushRoomSessionState]
  );

  const handleConfirmClearRoom = async () => {
    setIsClearing(true);
    try {
      const count = await clearRoomSubmissions(roomId);
      sharedBoardsRef.current = {};
      setSharedBoardsMap({});
      setSubmissions([]);
      await pushRoomSessionState({
        nextPrimaryId: '',
        nextSecondaryId: '',
        nextBoardsMap: {},
        immediate: true,
      });
      setShowClearConfirm(false);
      setStatusToast(`Đã dọn sạch ${count} bài nộp trong phòng ${roomId}.`);
      setTimeout(() => setStatusToast(null), 3500);
    } finally {
      setIsClearing(false);
    }
  };

  const handleDeleteSingleSubmission = async (
    e: React.MouseEvent,
    sub: SubmissionRecord
  ) => {
    e.stopPropagation();

    if (isSupabaseConfigured && supabase) {
      try {
        if (sub.storagePath && sub.storagePath.trim().length > 0) {
          await supabase.storage.from('submissions').remove([sub.storagePath]);
        }
        await supabase.from('submissions').delete().eq('id', sub.id);
        setSubmissions((prev) => prev.filter((item) => item.id !== sub.id));
      } catch (err) {
        console.error('Lỗi xóa bài nộp trên Supabase:', err);
      }
      return;
    }

    try {
      if (sub.storagePath && sub.storagePath.trim().length > 0) {
        try {
          await deleteObject(ref(storage, sub.storagePath));
        } catch {
          // Ignore
        }
      }
      await deleteDoc(doc(db, 'submissions', sub.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `submissions/${sub.id}`);
    }
  };

  const handleCreateSampleSubmission = async (type: 'math' | 'science') => {
    const sampleDataUrl = generateSampleStudentWorksheet(type);
    const groupTitle = type === 'math' ? 'Nhóm 1 (Toán Hình)' : 'Nhóm 2 (Sinh Học)';
    const membersNote =
      type === 'math'
        ? 'Minh Anh, Quốc Bảo, Gia Huy — Bài tập Hệ thức lượng'
        : 'Thảo Vy, Hoàng Nam — Sơ đồ mạch gỗ & quang hợp';

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('submissions').insert({
        room_id: roomId,
        group_name: groupTitle,
        members: membersNote,
        image_url: sampleDataUrl,
        storage_path: '',
        created_at_ms: Date.now(),
      });
      if (!error) {
        setStatusToast('Đã thêm bài làm mẫu vào danh sách lớp học (Supabase).');
        setTimeout(() => setStatusToast(null), 3000);
        return;
      }
    }

    const payload = {
      roomId,
      groupName: groupTitle,
      members: membersNote,
      imageUrl: sampleDataUrl,
      storagePath: '',
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    };

    try {
      if (isQuotaExceeded) {
        throw new Error('Quota limit exceeded');
      }
      await addDoc(collection(db, 'submissions'), payload);
      setStatusToast('Đã thêm bài làm mẫu vào danh sách lớp học.');
      setTimeout(() => setStatusToast(null), 3000);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('Quota') || msg.includes('resource-exhausted')) {
        setIsQuotaExceeded(true);
        const localSub: SubmissionRecord = {
          id: `local_${Date.now()}`,
          roomId,
          groupName: payload.groupName,
          members: payload.members,
          imageUrl: payload.imageUrl,
          storagePath: '',
          createdAtMs: Date.now(),
        };
        setSubmissions((prev) => [localSub, ...prev]);
        setSelectedPrimaryId(localSub.id);
        setStatusToast('Đã nạp bài làm mẫu trực tiếp lên Bảng tương tác (Chế độ cục bộ).');
        setTimeout(() => setStatusToast(null), 3500);
        return;
      }
      handleFirestoreError(error, OperationType.CREATE, 'submissions');
    }
  };

  const handleVerifyRemotePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = enteredPasscodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 4) {
      setStatusToast('Passcode phải có từ 4 ký tự trở lên.');
      setTimeout(() => setStatusToast(null), 3500);
      return;
    }

    const expectedPass = (remoteServerPasscode || urlPass || passcode).trim().toUpperCase();
    if (cleaned === expectedPass) {
      setPasscode(cleaned);
      setIsRemoteUnlocked(true);
      await pushRoomSessionState({ nextPasscode: cleaned, immediate: true });
    } else {
      setStatusToast('Passcode Giáo viên chưa chính xác. Vui lòng xem trên máy tính Giáo viên.');
      setTimeout(() => setStatusToast(null), 3500);
    }
  };

  if (isRemoteMode && !isRemoteUnlocked) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-amber-500/40 bg-slate-900 p-6 sm:p-8 shadow-2xl text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-white">
            Xác thực Điều khiển Giáo viên
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-400">
            Nhập Passcode của phòng <strong className="font-mono text-sky-400">{roomId}</strong> để điều khiển và chấm chữa bài từ {remoteDeviceType === 'ipad' ? 'iPad / Máy tính bảng' : 'Điện thoại'}
          </p>

          {/* Bộ chọn loại thiết bị ngay tại màn hình mở khóa */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRemoteDeviceType('phone')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 px-3 text-xs font-bold transition-all cursor-pointer ${
                remoteDeviceType === 'phone'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white'
              }`}
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>Điện thoại</span>
            </button>
            <button
              type="button"
              onClick={() => setRemoteDeviceType('ipad')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 px-3 text-xs font-bold transition-all cursor-pointer ${
                remoteDeviceType === 'ipad'
                  ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                  : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white'
              }`}
            >
              <Tablet className="w-4 h-4 shrink-0" />
              <span>iPad / Tablet</span>
            </button>
          </div>

          <form onSubmit={handleVerifyRemotePasscode} className="mt-5 space-y-4">
            <input
              type="text"
              value={enteredPasscodeInput}
              onChange={(e) => setEnteredPasscodeInput(e.target.value.toUpperCase())}
              placeholder="Nhập Passcode Giáo viên"
              maxLength={12}
              className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3.5 text-center font-mono text-2xl font-extrabold tracking-widest text-amber-400 uppercase focus:border-amber-400 focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="w-full rounded-2xl bg-amber-500 py-3.5 text-sm font-extrabold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
            >
              Mở Bảng điều khiển ({remoteDeviceType === 'ipad' ? 'Chế độ iPad' : 'Chế độ Điện thoại'})
            </button>
          </form>

          {statusToast && (
            <p className="mt-4 text-xs font-semibold text-rose-400">{statusToast}</p>
          )}
        </div>
      </div>
    );
  }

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

  const isPhoneLayout = activeDeviceMode === 'phone';
  const isIpadLayout = activeDeviceMode === 'ipad';

  return (
    <div className="flex flex-col h-[100dvh] w-screen bg-slate-950 text-slate-100 overflow-hidden select-none">
      {!isProjectingBoard && (
        <header className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-2.5 sm:px-3 py-1.5 sm:py-2 shrink-0 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setIsSidebarOpen((v) => !v)}
              title={isSidebarOpen ? 'Thu gọn danh sách bài nộp' : 'Mở danh sách bài nộp'}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4 text-sky-400 shrink-0" />
              ) : (
                <PanelLeftOpen className="w-4 h-4 text-sky-400 shrink-0" />
              )}
              <span>Bài nộp ({submissions.length})</span>
            </button>

            {!isPhoneLayout && (
              <div className="hidden md:flex items-center gap-2 shrink-0">
                <Presentation className="w-5 h-5 text-sky-400 shrink-0" />
                <span className="text-sm font-extrabold tracking-tight text-white whitespace-nowrap">
                  SmartBoard
                </span>
              </div>
            )}

            {isRemoteMode && (
              <div className="flex items-center gap-1 rounded-xl bg-slate-950 p-0.5 border border-amber-500/40 shrink-0">
                <button
                  type="button"
                  onClick={() => setRemoteDeviceType('phone')}
                  title="Giao diện tối ưu cho Điện thoại (thanh công cụ gọn, ngăn bài nộp trượt)"
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    remoteDeviceType === 'phone'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  <span>Điện thoại</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRemoteDeviceType('ipad')}
                  title="Giao diện tối ưu cho iPad / Máy tính bảng (nút cảm ứng lớn, chia đôi bảng)"
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    remoteDeviceType === 'ipad'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Tablet className="w-3.5 h-3.5 shrink-0" />
                  <span>iPad</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800 shrink-0">
            <button
              onClick={() => handleSelectLayoutMode('single')}
              className={`flex items-center gap-1 rounded-lg px-2 sm:px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                layoutMode === 'single'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Square className="w-3.5 h-3.5 shrink-0" />
              <span>{isPhoneLayout ? '1 Bảng' : '1 Màn hình'}</span>
            </button>
            <button
              onClick={() => handleSelectLayoutMode('split-compare')}
              className={`flex items-center gap-1 rounded-lg px-2 sm:px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                layoutMode === 'split-compare'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Columns className="w-3.5 h-3.5 shrink-0" />
              <span>{isPhoneLayout ? '2 Nhóm' : 'So sánh 2 nhóm'}</span>
            </button>
            <button
              onClick={() => handleSelectLayoutMode('split-whiteboard')}
              className={`flex items-center gap-1 rounded-lg px-2 sm:px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                layoutMode === 'split-whiteboard'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>{isPhoneLayout ? '+Bảng trắng' : 'Bài làm + Bảng trắng'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={handleToggleProjectBoard}
              title="Chiếu màn hình: Ẩn các thanh phụ để phóng tối đa vùng bảng chiếu giúp học sinh quan sát rõ nhất"
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
              <span>{isPhoneLayout ? 'Chiếu' : 'Chiếu màn hình'}</span>
            </button>

            {!isRemoteMode && (
              <button
                onClick={() => setIsTeacherModalOpen(true)}
                title="Mở mã QR & Passcode dành riêng cho Giáo viên (Chọn Điện thoại hoặc iPad)"
                className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Giáo viên</span>
              </button>
            )}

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
              className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-600 hover:text-white disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">Dọn sạch phòng</span>
            </button>

            {!isPhoneLayout && <PWAInstallButton />}
          </div>
        </header>
      )}

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {isProjectingBoard && (
          <div className="fixed top-2 right-2 sm:right-44 z-40 flex items-center gap-1.5">
            {!isRemoteMode && (
              <button
                onClick={() => setIsTeacherModalOpen(true)}
                title="Mở mã QR điều khiển từ Điện thoại hoặc iPad Giáo viên"
                className="flex items-center gap-1 rounded-xl border border-amber-500/40 bg-slate-900/90 px-2.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-slate-950 shadow-lg cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Giáo viên</span>
              </button>
            )}
            <button
              onClick={handleToggleProjectBoard}
              title="Thoát chế độ Chiếu màn hình (Esc)"
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white shadow-lg cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5 text-sky-400" />
              <span>Thoát chiếu</span>
            </button>
          </div>
        )}

        {/* Lớp nền mờ khi mở danh sách bài nộp trên Điện thoại để không làm hẹp bảng vẽ */}
        {isSidebarOpen && !isProjectingBoard && isPhoneLayout && (
          <div
            onClick={() => setIsSidebarOpen(false)}
            className="absolute inset-0 z-20 bg-slate-950/70 backdrop-blur-xs"
          />
        )}

        {isSidebarOpen && !isProjectingBoard && (
          <aside
            className={`flex flex-col border-r border-slate-800 bg-slate-900/95 shrink-0 ${
              isPhoneLayout
                ? 'absolute inset-y-0 left-0 z-30 w-72 max-w-[85vw] shadow-2xl'
                : isIpadLayout
                ? 'w-64'
                : 'w-72'
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Danh sách bài nộp
                </h2>
                <p className="text-[11px] text-slate-400">
                  Chạm vào bài để chiếu lên Tivi & sửa bài
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleCreateSampleSubmission('math')}
                  title="Thêm bài mẫu để thử bảng"
                  className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-slate-700 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>+Mẫu</span>
                </button>
                {isPhoneLayout && (
                  <button
                    onClick={() => setIsSidebarOpen(false)}
                    className="rounded-lg border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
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
                  Phóng to Mã QR Học sinh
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
                      onClick={() => handleSelectPrimarySubmission(item.id)}
                      className={`group relative rounded-2xl border p-2.5 transition-all cursor-pointer ${
                        isPrimary
                          ? 'border-sky-500 bg-sky-500/10 shadow-md'
                          : isSecondary
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                      }`}
                    >
                      <div className="relative h-28 w-full overflow-hidden rounded-xl bg-slate-900 border border-slate-800">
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
                          className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 absolute top-1.5 right-1.5 rounded-lg bg-slate-950/85 p-1.5 text-rose-400 hover:bg-rose-600 hover:text-white transition-opacity cursor-pointer"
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

                        {layoutMode === 'split-compare' && (
                          <div
                            className="mt-2 flex items-center gap-1.5 pt-1.5 border-t border-slate-800/80"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              onClick={() => handleSelectPrimarySubmission(item.id)}
                              className={`flex-1 rounded-lg py-1 text-[11px] font-semibold cursor-pointer ${
                                isPrimary
                                  ? 'bg-sky-600 text-white'
                                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                              }`}
                            >
                              Bảng Trái (1)
                            </button>
                            <button
                              onClick={() => handleSelectSecondarySubmission(item.id)}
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

        <main className="flex-1 flex min-w-0 h-full overflow-hidden">
          {layoutMode === 'single' && (
            <div className="flex-1 h-full min-w-0">
              <InteractiveBoard
                submission={primarySubmission}
                boardTitle={primarySubmission ? primarySubmission.groupName : undefined}
                onOpenQR={() => setIsQRExpanded(true)}
                onLoadSample={handleCreateSampleSubmission}
                sharedState={
                  primarySubmission ? sharedBoardsMap[primarySubmission.id] : undefined
                }
                onSyncState={handleSyncBoardState}
                deviceMode={activeDeviceMode}
              />
            </div>
          )}

          {layoutMode === 'split-compare' && (
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-800 h-full min-w-0">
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
                  sharedState={
                    primarySubmission ? sharedBoardsMap[primarySubmission.id] : undefined
                  }
                  onSyncState={handleSyncBoardState}
                  deviceMode={activeDeviceMode}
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
                  sharedState={
                    secondarySubmission ? sharedBoardsMap[secondarySubmission.id] : undefined
                  }
                  onSyncState={handleSyncBoardState}
                  deviceMode={activeDeviceMode}
                />
              </div>
            </div>
          )}

          {layoutMode === 'split-whiteboard' && (
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-800 h-full min-w-0">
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
                  sharedState={
                    primarySubmission ? sharedBoardsMap[primarySubmission.id] : undefined
                  }
                  onSyncState={handleSyncBoardState}
                  deviceMode={activeDeviceMode}
                />
              </div>
              <div className="h-full min-w-0 overflow-hidden">
                <InteractiveBoard
                  submission={null}
                  isWhiteboard={true}
                  boardTitle="Bảng trắng Giáo viên (Lời giải chuẩn)"
                  sharedState={sharedBoardsMap['whiteboard-main']}
                  onSyncState={handleSyncBoardState}
                  deviceMode={activeDeviceMode}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      {!isProjectingBoard && !isPhoneLayout && (
        <footer className="flex items-center justify-between border-t border-slate-800/80 bg-slate-900 px-4 py-1.5 text-xs text-slate-400 shrink-0">
          <span className="truncate">
            Dữ liệu bài làm được lưu tự động trong 24 giờ để giáo viên tải về, sau đó hệ thống tự động xóa.
          </span>
          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400 shrink-0">
            <span>{isSupabaseConfigured ? 'Cơ sở dữ liệu: Supabase' : 'Cơ sở dữ liệu: Firebase'}</span>
            <span>·</span>
            <span>Phòng: {roomId}</span>
            <span>·</span>
            <a
              href={`/upload?room=${encodeURIComponent(roomId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-400 hover:underline"
            >
              Trang Học sinh nộp bài →
            </a>
          </div>
        </footer>
      )}

      <TeacherRemoteModal
        isOpen={isTeacherModalOpen}
        onClose={() => setIsTeacherModalOpen(false)}
        roomId={roomId}
        passcode={passcode}
        onChangePasscode={handleChangePasscode}
      />

      {statusToast && (
        <div className="fixed bottom-10 right-5 z-50 flex items-center gap-2 rounded-xl border border-sky-500/40 bg-slate-900/95 px-4 py-2.5 text-xs font-semibold text-sky-300 shadow-2xl">
          <span>{statusToast}</span>
          <button onClick={() => setStatusToast(null)} className="text-slate-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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
              Thao tác này sẽ xóa ngay lập tức toàn bộ <strong>{submissions.length} bài làm</strong> và file ảnh của tiết học đang mở.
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
