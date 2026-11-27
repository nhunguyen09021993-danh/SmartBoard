import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  collection,
  query,
  where,
  getDocs,
  deleteDoc,
} from 'firebase/firestore';
import {
  getStorage,
  ref,
  deleteObject,
} from 'firebase/storage';
import defaultFirebaseConfig from '../firebase-applet-config.json';
import { supabase, isSupabaseConfigured } from './supabase';

// Hỗ trợ cả cấu hình mặc định (firebase-applet-config.json) lẫn biến môi trường trên Vercel (VITE_FIREBASE_*)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || defaultFirebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || defaultFirebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || defaultFirebaseConfig.projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || defaultFirebaseConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || defaultFirebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || defaultFirebaseConfig.appId,
  firestoreDatabaseId:
    import.meta.env.VITE_FIREBASE_DATABASE_ID || defaultFirebaseConfig.firestoreDatabaseId,
};

// Khởi tạo Firebase App từ cấu hình chuẩn
const app = initializeApp(firebaseConfig);

// Khởi tạo Cloud Firestore với databaseId cụ thể
export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('Quota') ||
    msg.includes('resource-exhausted') ||
    msg.includes('Free daily read units')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };

  if (isFirestoreQuotaError(error)) {
    console.warn('Firestore Quota Reached (graceful fallback): ', errInfo.error);
    return;
  }

  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Kiểm tra kết nối tới Firestore khi khởi động (bỏ qua nếu đã bật Supabase)
async function testConnection() {
  if (isSupabaseConfigured) return;
  if (sessionStorage.getItem('educam_conn_tested') === '1') return;
  sessionStorage.setItem('educam_conn_tested', '1');
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Vui lòng kiểm tra lại cấu hình kết nối Firebase.');
    }
  }
}
testConnection();

export interface SubmissionRecord {
  id: string;
  roomId: string;
  groupName: string;
  members: string;
  imageUrl: string;
  storagePath: string;
  createdAtMs: number;
  createdAt?: unknown;
}

/**
 * Lấy chuỗi ngày hiện tại theo giờ địa phương (YYYY-MM-DD) để kiểm tra mốc 00:00 hàng ngày
 */
function getLocalTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Tự động dọn dẹp bài nộp đủ 24 giờ (Client-side Auto-Cleanup)
 * Chỉ chạy duy nhất 1 lần mỗi ngày (sau mốc 00:00 hàng ngày) trên cả Supabase hoặc Firebase.
 */
export async function cleanupExpiredSubmissions(forceAtMidnight: boolean = false): Promise<number> {
  const lastCleanupDateKey = 'educam_last_cleanup_date';
  const todayStr = getLocalTodayDateString();

  if (!forceAtMidnight && localStorage.getItem(lastCleanupDateKey) === todayStr) {
    return 0;
  }

  const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;

  // --- NHÁNH 1: SUPABASE ---
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: expiredRows, error } = await supabase
        .from('submissions')
        .select('id, storage_path')
        .lt('created_at_ms', twentyFourHoursAgo);

      if (error) throw error;
      if (!expiredRows || expiredRows.length === 0) {
        localStorage.setItem(lastCleanupDateKey, todayStr);
        return 0;
      }

      const pathsToRemove = expiredRows
        .map((r) => r.storage_path as string)
        .filter((p) => p && p.trim().length > 0);

      if (pathsToRemove.length > 0) {
        await supabase.storage.from('submissions').remove(pathsToRemove);
      }

      const idsToRemove = expiredRows.map((r) => r.id as string);
      await supabase.from('submissions').delete().in('id', idsToRemove);

      localStorage.setItem(lastCleanupDateKey, todayStr);
      return expiredRows.length;
    } catch (err) {
      console.warn('Không thể dọn dẹp tự động trên Supabase:', err);
      return 0;
    }
  }

  // --- NHÁNH 2: FIREBASE ---
  const submissionsRef = collection(db, 'submissions');
  const expiredQuery = query(
    submissionsRef,
    where('createdAtMs', '>=', 0),
    where('createdAtMs', '<', twentyFourHoursAgo)
  );

  try {
    const snapshot = await getDocs(expiredQuery);
    let deletedCount = 0;

    for (const docSnap of snapshot.docs) {
      const data = docSnap.data() as Omit<SubmissionRecord, 'id'>;
      if (data.storagePath && data.storagePath.trim().length > 0) {
        try {
          const fileRef = ref(storage, data.storagePath);
          await deleteObject(fileRef);
        } catch {
          // Bỏ qua
        }
      }
      await deleteDoc(doc(db, 'submissions', docSnap.id));
      deletedCount++;
    }

    localStorage.setItem(lastCleanupDateKey, todayStr);
    return deletedCount;
  } catch (error) {
    console.warn('Không thể dọn dẹp tự động bản ghi cũ:', error);
    return 0;
  }
}

/**
 * Đặt bộ hẹn giờ tự động kích hoạt dọn dẹp đúng vào lúc 00:00:00 mỗi ngày mới
 */
export function scheduleDailyMidnightCleanup(onCleaned?: (deletedCount: number) => void): () => void {
  let timeoutId: number | null = null;

  const scheduleNextMidnight = () => {
    const now = new Date();
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      2
    );
    const msUntilMidnight = nextMidnight.getTime() - now.getTime();

    timeoutId = window.setTimeout(async () => {
      const count = await cleanupExpiredSubmissions(true);
      if (count > 0 && onCleaned) {
        onCleaned(count);
      }
      scheduleNextMidnight();
    }, msUntilMidnight);
  };

  scheduleNextMidnight();

  return () => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  };
}

/**
 * Xóa toàn bộ bài nộp của phòng học hiện tại theo yêu cầu của Giáo viên
 */
export async function clearRoomSubmissions(roomId: string): Promise<number> {
  // --- NHÁNH 1: SUPABASE ---
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: rows, error } = await supabase
        .from('submissions')
        .select('id, storage_path')
        .eq('room_id', roomId);

      if (error) throw error;
      if (!rows || rows.length === 0) return 0;

      const paths = rows
        .map((r) => r.storage_path as string)
        .filter((p) => p && p.trim().length > 0);

      if (paths.length > 0) {
        await supabase.storage.from('submissions').remove(paths);
      }

      await supabase.from('submissions').delete().eq('room_id', roomId);
      return rows.length;
    } catch (err) {
      console.error('Lỗi khi dọn phòng trên Supabase:', err);
      return 0;
    }
  }

  // --- NHÁNH 2: FIREBASE ---
  const submissionsRef = collection(db, 'submissions');
  const roomQuery = query(submissionsRef, where('roomId', '==', roomId));

  try {
    const snapshot = await getDocs(roomQuery);
    let deletedCount = 0;

    for (const docSnap of snapshot.docs) {
      const data = docSnap.data() as Omit<SubmissionRecord, 'id'>;
      if (data.storagePath && data.storagePath.trim().length > 0) {
        try {
          const fileRef = ref(storage, data.storagePath);
          await deleteObject(fileRef);
        } catch {
          // Bỏ qua
        }
      }
      await deleteDoc(doc(db, 'submissions', docSnap.id));
      deletedCount++;
    }
    return deletedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `submissions?roomId=${roomId}`);
    return 0;
  }
}
