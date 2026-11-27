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

// Kiểm tra kết nối tới Firestore khi khởi động (chỉ kiểm tra 1 lần duy nhất mỗi phiên trình duyệt để không tốn lượt đọc)
async function testConnection() {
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
 * Chỉ chạy duy nhất 1 lần mỗi ngày (sau mốc 00:00 hàng ngày) để tiết kiệm tối đa lượt đọc gói Firebase Spark.
 */
export async function cleanupExpiredSubmissions(forceAtMidnight: boolean = false): Promise<number> {
  const lastCleanupDateKey = 'educam_last_cleanup_date';
  const todayStr = getLocalTodayDateString();

  // Nếu trong ngày hôm nay (tính từ 00:00) đã chạy dọn dẹp rồi thì bỏ qua hoàn toàn, không tốn 1 lượt đọc nào
  if (!forceAtMidnight && localStorage.getItem(lastCleanupDateKey) === todayStr) {
    return 0;
  }

  const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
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
      // Xóa file trên Firebase Storage nếu có sử dụng storagePath
      if (data.storagePath && data.storagePath.trim().length > 0) {
        try {
          const fileRef = ref(storage, data.storagePath);
          await deleteObject(fileRef);
        } catch {
          // Bỏ qua nếu file đã bị xóa trước đó hoặc dùng lưu trữ nén trực tiếp
        }
      }
      await deleteDoc(doc(db, 'submissions', docSnap.id));
      deletedCount++;
    }

    // Đánh dấu đã hoàn thành dọn dẹp cho ngày hôm nay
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
      2 // 00:00:02 sáng ngày tiếp theo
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
          // Bỏ qua lỗi Storage nếu ảnh lưu trực tiếp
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
