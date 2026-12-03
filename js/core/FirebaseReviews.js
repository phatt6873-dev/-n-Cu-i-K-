/**
 * @file FirebaseReviews.js
 * @description Kết nối dùng chung tới Firebase (App + Authentication + Cloud Firestore)
 * cho dự án MARIO PIXEL:
 * - Đồng bộ tài khoản người chơi đa thiết bị bằng Firebase Authentication (Email/Password).
 * - Đồng bộ tiến độ màn chơi, xu, điểm cao, 6 thành tựu & nhân vật lên Firestore (/users/{uid}).
 * - Đồng bộ đánh giá người chơi theo thời gian thực giữa mọi máy (/reviews/{reviewId}).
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
const FIREBASE_AUTH_CDN = 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
const FIREBASE_FIRESTORE_CDN = 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';

const REVIEWS_COLLECTION = 'reviews';
const USERS_COLLECTION = 'users';

let cachedServices = null;
let initPromise = null;

export function isFirebaseConfigured() {
  return Boolean(
    FIREBASE_CONFIG.apiKey.trim() &&
    FIREBASE_CONFIG.projectId.trim() &&
    FIREBASE_CONFIG.appId.trim()
  );
}

/**
 * Khởi tạo 1 lần duy nhất Firebase App, Firebase Auth và Cloud Firestore.
 */
export async function getFirebaseServices() {
  if (!isFirebaseConfigured()) return null;
  if (cachedServices) return cachedServices;

  if (!initPromise) {
    initPromise = (async () => {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(FIREBASE_APP_CDN),
        import(FIREBASE_AUTH_CDN),
        import(FIREBASE_FIRESTORE_CDN)
      ]);
      const app = appMod.initializeApp(FIREBASE_CONFIG);
      const fbAuth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);
      cachedServices = { app, fbAuth, authMod, db, fs: fsMod };
      return cachedServices;
    })().catch((err) => {
      console.warn('[Firebase] Không thể khởi tạo dịch vụ Firebase:', err);
      initPromise = null;
      return null;
    });
  }

  return initPromise;
}

/**
 * Chuẩn hóa dữ liệu tiến độ người chơi theo đúng schema bảo mật Firestore (/users/{uid}).
 */
function buildCleanUserVaultDoc(vault) {
  const validChars = ['mario', 'luigi', 'toad'];
  const rawChar = vault && vault.profile && vault.profile.character;
  const character = validChars.includes(rawChar) ? rawChar : 'mario';

  const rawName = String((vault && vault.profile && (vault.profile.displayName || vault.profile.name)) || 'Người chơi').trim();
  const displayName = (rawName.length >= 2 ? rawName : 'Người chơi').slice(0, 40);
  const avatar = String((vault && vault.profile && vault.profile.avatar) || '🔴').slice(0, 8);

  const unlockedSet = new Set(
    Array.isArray(vault && vault.unlockedLevels) ? vault.unlockedLevels.map(String) : []
  );
  unlockedSet.add('1-1');
  unlockedSet.add('speed-1');
  const unlockedLevels = Array.from(unlockedSet).slice(0, 10);

  const s = (vault && vault.stats) || {};
  const stats = {
    totalCoins: Math.max(0, Math.round(Number(s.totalCoins) || 0)),
    totalEnemies: Math.max(0, Math.round(Number(s.totalEnemies) || 0)),
    totalPlayTime: Math.max(0, Math.round(Number(s.totalPlayTime) || 0)),
    levelsCleared: Math.max(0, Math.round(Number(s.levelsCleared) || 0)),
    deaths: Math.max(0, Math.round(Number(s.deaths) || 0))
  };

  const bestScores = {};
  if (vault && vault.bestScores && typeof vault.bestScores === 'object') {
    Object.entries(vault.bestScores).slice(0, 20).forEach(([k, v]) => {
      bestScores[String(k).slice(0, 24)] = Math.max(0, Math.round(Number(v) || 0));
    });
  }

  const achievements = {};
  if (vault && vault.achievements && typeof vault.achievements === 'object') {
    Object.entries(vault.achievements).slice(0, 20).forEach(([k, v]) => {
      if (v) achievements[String(k).slice(0, 32)] = String(v).slice(0, 40);
    });
  }

  return {
    displayName,
    avatar,
    character,
    unlockedLevels,
    stats,
    bestScores,
    achievements,
    updatedAtMs: Date.now()
  };
}

/**
 * Lưu tiến độ, thành tựu & hồ sơ của chính người dùng đang đăng nhập lên Firestore (/users/{uid}).
 * @param {string} uid
 * @param {object} vault
 */
export async function saveCloudUserVault(uid, vault) {
  if (!uid) return { ok: false, skipped: true };
  const svc = await getFirebaseServices();
  if (!svc) return { ok: false, skipped: true };

  try {
    const payload = buildCleanUserVaultDoc(vault);
    await svc.fs.setDoc(svc.fs.doc(svc.db, USERS_COLLECTION, String(uid)), payload);
    return { ok: true };
  } catch (err) {
    console.warn('[Firebase] Lỗi đồng bộ tiến độ lên Cloud:', err);
    return { ok: false, error: err.message };
  }
}

/**
 * Đăng ký lắng nghe Realtime tiến độ, thành tựu & hồ sơ của chính người dùng (/users/{uid}).
 * @param {string} uid
 * @param {(cloudVault: object | null) => void} onVaultChanged
 * @returns {Promise<(() => void) | null>}
 */
export async function subscribeCloudUserVault(uid, onVaultChanged) {
  if (!uid) return null;
  const svc = await getFirebaseServices();
  if (!svc) return null;

  const docRef = svc.fs.doc(svc.db, USERS_COLLECTION, String(uid));
  return svc.fs.onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onVaultChanged(null);
        return;
      }
      onVaultChanged(snap.data());
    },
    (err) => {
      console.warn('[Firebase] Lỗi lắng nghe tiến độ Cloud:', err);
    }
  );
}

/**
 * Đăng ký lắng nghe Realtime toàn bộ đánh giá từ Firebase Firestore.
 * Mọi đánh giá mới từ bất kỳ thiết bị nào sẽ tự động hiện lên web ngay lập tức!
 * @param {(reviews: Array<object>) => void} onReviewsChanged
 */
export async function initCloudReviews(onReviewsChanged) {
  const svc = await getFirebaseServices();
  if (!svc) return null;

  const { db, fs } = svc;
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
  const svc = await getFirebaseServices();
  if (!svc) return { ok: false, skipped: true };

  const { db, fs } = svc;
  try {
    const docId = String(record.id || `rev_${record.userId || Date.now()}`);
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
 * Xóa đánh giá của chính người dùng trên Firebase Firestore (chỉ chính chủ mới xóa được).
 * @param {string} reviewId
 */
export async function deleteCloudReview(reviewId) {
  const svc = await getFirebaseServices();
  if (!svc) return { ok: false, skipped: true };

  const { db, fs } = svc;
  try {
    await fs.deleteDoc(fs.doc(db, REVIEWS_COLLECTION, String(reviewId)));
    return { ok: true };
  } catch (err) {
    console.warn('[FirebaseReviews] Lỗi xóa Firestore:', err);
    return { ok: false, error: err.message };
  }
}
