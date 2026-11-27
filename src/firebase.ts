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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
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
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Kiểm tra kết nối tới Firestore khi khởi động
async function testConnection() {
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
 * Tự động dọn dẹp bài nộp cũ hơn 24 giờ (Client-side Auto-Cleanup)
 * Chạy ngầm mỗi khi màn hình Giáo viên (/) được mở để tiết kiệm 100% dung lượng gói Firebase Spark.
 */
export async function cleanupExpiredSubmissions(): Promise<number> {
  // Chỉ chạy truy vấn dọn dẹp tối đa 6 giờ / lần trên mỗi trình duyệt để tiết kiệm hạn mức đọc miễn phí hàng ngày
  const lastCleanupKey = 'educam_last_auto_cleanup_ms';
  const lastRun = Number(localStorage.getItem(lastCleanupKey) || '0');
  if (Date.now() - lastRun < 6 * 60 * 60 * 1000) {
    return 0;
  }
  localStorage.setItem(lastCleanupKey, String(Date.now()));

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
    return deletedCount;
  } catch (error) {
    console.warn('Không thể dọn dẹp tự động bản ghi cũ:', error);
    return 0;
  }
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
  }
}
