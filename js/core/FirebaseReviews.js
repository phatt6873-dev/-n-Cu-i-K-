/**
 * @file FirebaseReviews.js
 * @description Đồng bộ Đánh giá người chơi theo thời gian thực (Realtime) giữa MỌI MÁY / MỌI NGƯỜI DÙNG
 * bằng Firebase Firestore miễn phí (chạy trực tiếp trên GitHub Pages, không cần server backend).
 *
 * HƯỚNG DẪN KÍCH HOẠT:
 * Dán đối tượng firebaseConfig lấy từ https://console.firebase.google.com/ vào FIREBASE_CONFIG bên dưới.
 * Khi chưa dán cấu hình, web tự lưu cục bộ bằng localStorage để không bị lỗi.
 */

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAj-XUkShpqCIyFYGvOpW3PFnSKaJfACXI',
  authDomain: 'mario-pixel-portal.firebaseapp.com',
  projectId: 'mario-pixel-portal',
  storageBucket: 'mario-pixel-portal.firebasestorage.app',
  messagingSenderId: '146897436110',
  appId: '1:146897436110:web:4d0f64459d639726837f9f',
  measurementId: 'G-9HNPDM5RYY'
};

const FIREBASE_APP_CDN = 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
const FIREBASE_FIRESTORE_CDN = 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
const REVIEWS_COLLECTION = 'reviews';

let firestoreApi = null;
let dbInstance = null;
let initPromise = null;

export function isFirebaseConfigured() {
  return Boolean(
    FIREBASE_CONFIG.apiKey.trim() &&
    FIREBASE_CONFIG.projectId.trim() &&
    FIREBASE_CONFIG.appId.trim()
  );
}

async function ensureFirestore() {
  if (!isFirebaseConfigured()) return null;
  if (dbInstance && firestoreApi) return { db: dbInstance, fs: firestoreApi };

  if (!initPromise) {
    initPromise = (async () => {
      const [appMod, fsMod] = await Promise.all([
        import(FIREBASE_APP_CDN),
        import(FIREBASE_FIRESTORE_CDN)
      ]);
      const app = appMod.initializeApp(FIREBASE_CONFIG);
      dbInstance = fsMod.getFirestore(app);
      firestoreApi = fsMod;
      return { db: dbInstance, fs: firestoreApi };
    })().catch((err) => {
      console.warn('[FirebaseReviews] Không thể khởi tạo Firestore:', err);
      initPromise = null;
      return null;
    });
  }

  return initPromise;
}

/**
 * Đăng ký lắng nghe Realtime toàn bộ đánh giá từ Firebase Firestore.
 * Mọi đánh giá mới từ bất kỳ thiết bị nào sẽ tự động hiện lên web ngay lập tức!
 * @param {(reviews: Array<object>) => void} onReviewsChanged
 */
export async function initCloudReviews(onReviewsChanged) {
  const ready = await ensureFirestore();
  if (!ready) return null;

  const { db, fs } = ready;
  const q = fs.query(
    fs.collection(db, REVIEWS_COLLECTION),
    fs.orderBy('createdAtMs', 'desc'),
    fs.limit(100)
  );

  return fs.onSnapshot(
    q,
    (snapshot) => {
      const list = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        list.push({
          id: docSnap.id,
          userId: d.userId || '',
          username: d.username || 'player',
          playerName: d.playerName || 'Người chơi',
          avatar: d.avatar || '🔴',
          badge: d.badge || 'Người chơi Mario Pixel',
          rating: Number(d.rating) || 5,
          comment: d.comment || '',
          date: d.date || '',
          createdAtMs: Number(d.createdAtMs) || 0
        });
      });
      onReviewsChanged(list);
    },
    (err) => {
      console.warn('[FirebaseReviews] Lỗi lắng nghe Firestore:', err);
    }
  );
}

/**
 * Lưu hoặc cập nhật 1 đánh giá lên Firebase Firestore.
 * @param {object} record
 */
export async function saveCloudReview(record) {
  const ready = await ensureFirestore();
  if (!ready) return { ok: false, skipped: true };

  const { db, fs } = ready;
  try {
    const docId = String(record.id || record.userId || `rev_${Date.now()}`);
    await fs.setDoc(fs.doc(db, REVIEWS_COLLECTION, docId), {
      userId: String(record.userId || ''),
      username: String(record.username || 'player').slice(0, 30),
      playerName: String(record.playerName || 'Người chơi').slice(0, 40),
      avatar: String(record.avatar || '🔴').slice(0, 8),
      badge: String(record.badge || 'Người chơi Mario Pixel').slice(0, 40),
      rating: Math.max(1, Math.min(5, Math.round(Number(record.rating) || 5))),
      comment: String(record.comment || '').slice(0, 300),
      date: String(record.date || new Date().toISOString().slice(0, 10)).slice(0, 12),
      createdAtMs: Number(record.createdAtMs) || Date.now()
    });
    return { ok: true };
  } catch (err) {
    console.warn('[FirebaseReviews] Lỗi ghi Firestore:', err);
    return { ok: false, error: err.message };
  }
}

/**
 * Xóa đánh giá của chính người dùng trên Firebase Firestore.
 * @param {string} reviewId
 */
export async function deleteCloudReview(reviewId) {
  const ready = await ensureFirestore();
  if (!ready) return { ok: false, skipped: true };

  const { db, fs } = ready;
  try {
    await fs.deleteDoc(fs.doc(db, REVIEWS_COLLECTION, String(reviewId)));
    return { ok: true };
  } catch (err) {
    console.warn('[FirebaseReviews] Lỗi xóa Firestore:', err);
    return { ok: false, error: err.message };
  }
}
