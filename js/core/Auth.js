/**
 * @file Auth.js
 * @description Hệ thống xác thực đồng bộ đám mây bằng Firebase Authentication (Email/Password),
 * cho phép người chơi đăng ký / đăng nhập / đổi mật khẩu / quên mật khẩu trên MỌI THIẾT BỊ.
 * Tự động dự phòng bằng localStorage SHA-256 + EmailJS nếu không cấu hình Firebase.
 */

import { eventBus, EVENTS } from './EventBus.js';
import { sendOtpEmail } from './EmailConfig.js';
import { getFirebaseServices, isFirebaseConfigured } from './FirebaseReviews.js';

const USERS_KEY = 'mario_portal_users_v2';
const SESSION_KEY = 'mario_portal_session_v2';
const CLOUD_META_PREFIX = 'mario_portal_cloud_meta_';
const OTP_TTL_MS = 5 * 60 * 1000;

function generateSalt() {
  const bytes = new Uint8Array(12);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateOtpCode() {
  if (window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(100000 + Math.floor(Math.random() * 900000));
}

async function hashSecret(secret, salt) {
  const input = `${salt}:${secret}`;
  if (window.crypto && window.crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function mapFirebaseAuthError(code, fallback) {
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Email này đã được đăng ký. Hãy đăng nhập hoặc chọn Quên mật khẩu.';
    case 'auth/invalid-email':
      return 'Địa chỉ email không hợp lệ.';
    case 'auth/weak-password':
      return 'Mật khẩu quá yếu (cần tối thiểu 6 ký tự).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email hoặc mật khẩu không chính xác.';
    case 'auth/too-many-requests':
      return 'Bạn thao tác quá nhanh. Vui lòng chờ vài phút rồi thử lại.';
    case 'auth/operation-not-allowed':
      return 'Chủ web cần bật Email/Password trong Firebase Console → Authentication → Sign-in method.';
    case 'auth/network-request-failed':
      return 'Không kết nối được máy chủ Firebase. Vui lòng kiểm tra kết nối mạng.';
    case 'auth/requires-recent-login':
      return 'Phiên đăng nhập đã lâu. Hãy đăng xuất rồi đăng nhập lại trước khi đổi mật khẩu.';
    default:
      return fallback || 'Đã có lỗi xác thực xảy ra. Vui lòng thử lại.';
  }
}

export class AuthManager {
  constructor() {
    this.users = this.loadUsers();
    this.currentUserId = this.loadSession();
    /** @type {object | null} */
    this.cloudUser = null;
    this.cloudAuthReady = false;
    /** @type {{ email: string, salt: string, otpHash: string, expiresAt: number } | null} */
    this.pendingReset = null;

    if (isFirebaseConfigured()) {
      this.initCloudAuth();
    }
  }

  async initCloudAuth() {
    const svc = await getFirebaseServices();
    if (!svc) return;

    svc.authMod.onAuthStateChanged(svc.fbAuth, (fbUser) => {
      this.cloudAuthReady = true;
      if (fbUser) {
        const nextUser = this.buildCloudUserObject(fbUser);
        const changed = !this.cloudUser || this.cloudUser.id !== nextUser.id || this.cloudUser.displayName !== nextUser.displayName;
        this.cloudUser = nextUser;
        if (changed) {
          eventBus.emit(EVENTS.AUTH_CHANGED, this.cloudUser);
        }
      } else {
        const wasLoggedIn = Boolean(this.cloudUser);
        this.cloudUser = null;
        if (wasLoggedIn) {
          eventBus.emit(EVENTS.AUTH_CHANGED, null);
        }
      }
    });
  }

  loadCloudMeta(uid) {
    try {
      const raw = localStorage.getItem(`${CLOUD_META_PREFIX}${uid}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  saveCloudMeta(uid, meta) {
    try {
      localStorage.setItem(`${CLOUD_META_PREFIX}${uid}`, JSON.stringify(meta));
    } catch {
      // ignore storage quota errors
    }
  }

  buildCloudUserObject(fbUser, overrides = {}) {
    const cached = this.loadCloudMeta(fbUser.uid);
    const email = (fbUser.email || '').toLowerCase();
    const fallbackName = email ? email.split('@')[0] : 'Người chơi';
    const displayName = (overrides.displayName || fbUser.displayName || cached.displayName || fallbackName).trim();
    const avatar = overrides.avatar || cached.avatar || '🔴';
    const character = overrides.character || cached.character || 'mario';
    const username = this.deriveCloudUsername(email, fbUser.uid);

    this.saveCloudMeta(fbUser.uid, { displayName, avatar, character });

    return {
      id: fbUser.uid,
      email,
      username,
      displayName,
      avatar,
      character,
      createdAt: (fbUser.metadata && fbUser.metadata.creationTime)
        ? new Date(fbUser.metadata.creationTime).toISOString()
        : new Date().toISOString(),
      isCloud: true
    };
  }

  deriveCloudUsername(email, uid = '') {
    const base = String(email || '')
      .split('@')[0]
      .replace(/[^a-zA-Z0-9_]/g, '')
      .toLowerCase()
      .slice(0, 18);
    return base || `player_${String(uid).slice(0, 6).toLowerCase()}`;
  }

  loadUsers() {
    try {
      const raw = localStorage.getItem(USERS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveUsers() {
    localStorage.setItem(USERS_KEY, JSON.stringify(this.users));
  }

  loadSession() {
    const id = localStorage.getItem(SESSION_KEY);
    if (!id) return null;
    return this.users.some((u) => u.id === id) ? id : null;
  }

  saveSession(userId) {
    this.currentUserId = userId;
    if (userId) localStorage.setItem(SESSION_KEY, userId);
    else localStorage.removeItem(SESSION_KEY);
  }

  isLoggedIn() {
    return Boolean(this.getCurrentUser());
  }

  getCurrentUser() {
    if (isFirebaseConfigured()) {
      return this.cloudUser;
    }
    if (!this.currentUserId) return null;
    return this.users.find((u) => u.id === this.currentUserId) || null;
  }

  getUserCount() {
    if (isFirebaseConfigured()) {
      return this.cloudUser ? Math.max(1, this.users.length) : this.users.length;
    }
    return this.users.length;
  }

  validateEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
      return { valid: false, error: 'Vui lòng nhập địa chỉ email hợp lệ.' };
    }
    return { valid: true, error: '', email: clean };
  }

  validateDisplayName(displayName) {
    const clean = String(displayName || '').trim();
    if (clean.length < 2 || clean.length > 24) {
      return { valid: false, error: 'Tên tài khoản phải từ 2 đến 24 ký tự.' };
    }
    return { valid: true, error: '', value: clean };
  }

  deriveUsernameFromEmail(email) {
    const base = email
      .split('@')[0]
      .replace(/[^a-zA-Z0-9_]/g, '')
      .slice(0, 16) || 'player';
    let candidate = base.toLowerCase();
    let idx = 1;
    while (this.users.some((u) => u.username.toLowerCase() === candidate)) {
      candidate = `${base.toLowerCase()}${idx++}`;
    }
    return candidate;
  }

  /**
   * Đăng ký tài khoản đồng bộ đám mây (Firebase Authentication) hoặc cục bộ dự phòng.
   */
  async register({ displayName, email, password, avatar = '🔴', character = 'mario' }) {
    const dCheck = this.validateDisplayName(displayName);
    if (!dCheck.valid) return { ok: false, error: dCheck.error };

    const eCheck = this.validateEmail(email);
    if (!eCheck.valid) return { ok: false, error: eCheck.error };

    if (!password || password.length < 6) {
      return { ok: false, error: 'Mật khẩu phải có ít nhất 6 ký tự.' };
    }

    if (isFirebaseConfigured()) {
      const svc = await getFirebaseServices();
      if (!svc) {
        return { ok: false, error: 'Không kết nối được dịch vụ Firebase. Vui lòng kiểm tra mạng.' };
      }
      try {
        const cred = await svc.authMod.createUserWithEmailAndPassword(svc.fbAuth, eCheck.email, password);
        await svc.authMod.updateProfile(cred.user, { displayName: dCheck.value }).catch(() => {});
        this.cloudUser = this.buildCloudUserObject(cred.user, {
          displayName: dCheck.value,
          avatar,
          character
        });
        eventBus.emit(EVENTS.AUTH_CHANGED, this.cloudUser);
        return { ok: true, user: this.cloudUser };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err && err.code, err && err.message) };
      }
    }

    // Fallback cục bộ khi chưa gắn Firebase
    const emailExists = this.users.some((u) => (u.email || '').toLowerCase() === eCheck.email);
    if (emailExists) {
      return { ok: false, error: `Email "${eCheck.email}" đã được đăng ký. Hãy đăng nhập hoặc chọn Quên mật khẩu.` };
    }

    const salt = generateSalt();
    const passwordHash = await hashSecret(password, salt);

    const newUser = {
      id: `usr_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      email: eCheck.email,
      username: this.deriveUsernameFromEmail(eCheck.email),
      displayName: dCheck.value,
      avatar,
      character,
      salt,
      passwordHash,
      createdAt: new Date().toISOString()
    };

    this.users.push(newUser);
    this.saveUsers();
    this.saveSession(newUser.id);
    eventBus.emit(EVENTS.AUTH_CHANGED, newUser);
    return { ok: true, user: newUser };
  }

  /**
   * Đăng nhập tài khoản đồng bộ đám mây bằng Email & Mật khẩu.
   */
  async login({ identifier, password }) {
    const clean = String(identifier || '').trim().toLowerCase();
    if (!clean) {
      return { ok: false, error: 'Vui lòng nhập email đăng nhập.' };
    }

    if (isFirebaseConfigured()) {
      const eCheck = this.validateEmail(clean);
      if (!eCheck.valid) {
        return { ok: false, error: 'Vui lòng nhập đúng địa chỉ Email đã đăng ký.' };
      }
      const svc = await getFirebaseServices();
      if (!svc) {
        return { ok: false, error: 'Không kết nối được dịch vụ Firebase. Vui lòng kiểm tra mạng.' };
      }
      try {
        const cred = await svc.authMod.signInWithEmailAndPassword(svc.fbAuth, eCheck.email, String(password || ''));
        this.cloudUser = this.buildCloudUserObject(cred.user);
        eventBus.emit(EVENTS.AUTH_CHANGED, this.cloudUser);
        return { ok: true, user: this.cloudUser };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err && err.code, err && err.message) };
      }
    }

    const user = this.users.find(
      (u) => (u.email && u.email.toLowerCase() === clean) || u.username.toLowerCase() === clean
    );
    if (!user) {
      return { ok: false, error: 'Không tìm thấy tài khoản này. Kiểm tra lại email hoặc tạo tài khoản mới.' };
    }

    const candidateHash = await hashSecret(String(password || ''), user.salt);
    if (candidateHash !== user.passwordHash) {
      return { ok: false, error: 'Mật khẩu không chính xác.' };
    }

    this.saveSession(user.id);
    eventBus.emit(EVENTS.AUTH_CHANGED, user);
    return { ok: true, user };
  }

  /**
   * Quên mật khẩu: gửi email đặt lại mật khẩu chính thức từ Firebase Auth về hộp thư người dùng.
   */
  async requestPasswordReset(email) {
    const eCheck = this.validateEmail(email);
    if (!eCheck.valid) return { ok: false, error: eCheck.error };

    if (isFirebaseConfigured()) {
      const svc = await getFirebaseServices();
      if (!svc) {
        return { ok: false, error: 'Không kết nối được máy chủ Firebase. Kiểm tra lại mạng.' };
      }
      try {
        await svc.authMod.sendPasswordResetEmail(svc.fbAuth, eCheck.email);
        return {
          ok: true,
          email: eCheck.email,
          sentReal: true,
          isFirebaseLink: true
        };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err && err.code, err && err.message) };
      }
    }

    // Fallback OTP 6 số qua EmailJS khi chạy cục bộ
    const user = this.users.find((u) => (u.email || '').toLowerCase() === eCheck.email);
    if (!user) {
      return { ok: false, error: 'Email này chưa được đăng ký tài khoản trên Mario Pixel.' };
    }

    const otpCode = generateOtpCode();
    const otpSalt = generateSalt();
    const otpHash = await hashSecret(otpCode, otpSalt);

    const mailRes = await sendOtpEmail({
      toEmail: user.email,
      toName: user.displayName,
      otpCode
    });

    if (!mailRes.ok) {
      return { ok: false, error: mailRes.error || 'Không thể gửi email xác nhận.' };
    }

    this.pendingReset = {
      email: user.email,
      salt: otpSalt,
      otpHash,
      expiresAt: Date.now() + OTP_TTL_MS
    };

    return {
      ok: true,
      email: user.email,
      sentReal: mailRes.sentReal,
      demoCode: mailRes.demoCode,
      isFirebaseLink: false
    };
  }

  /**
   * Bước 2 Quên mật khẩu cho chế độ OTP cục bộ.
   */
  async confirmPasswordReset({ email, otpCode, newPassword }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanOtp = String(otpCode || '').trim();

    if (!this.pendingReset || this.pendingReset.email !== cleanEmail) {
      return { ok: false, error: 'Vui lòng gửi mã xác nhận về email trước.' };
    }
    if (Date.now() > this.pendingReset.expiresAt) {
      this.pendingReset = null;
      return { ok: false, error: 'Mã xác nhận đã hết hạn (5 phút). Vui lòng bấm Gửi lại mã.' };
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      return { ok: false, error: 'Mã xác nhận phải gồm đúng 6 chữ số.' };
    }

    const candidateOtpHash = await hashSecret(cleanOtp, this.pendingReset.salt);
    if (candidateOtpHash !== this.pendingReset.otpHash) {
      return { ok: false, error: 'Mã xác nhận 6 số không đúng. Vui lòng kiểm tra lại hộp thư.' };
    }

    if (!newPassword || newPassword.length < 6) {
      return { ok: false, error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
    }

    const user = this.users.find((u) => (u.email || '').toLowerCase() === cleanEmail);
    if (!user) {
      return { ok: false, error: 'Không tìm thấy tài khoản.' };
    }

    const newSalt = generateSalt();
    user.salt = newSalt;
    user.passwordHash = await hashSecret(newPassword, newSalt);
    this.pendingReset = null;
    this.saveUsers();
    return { ok: true, email: user.email };
  }

  logout() {
    if (isFirebaseConfigured()) {
      this.cloudUser = null;
      getFirebaseServices().then((svc) => {
        if (svc) svc.authMod.signOut(svc.fbAuth).catch(() => {});
      });
      eventBus.emit(EVENTS.AUTH_CHANGED, null);
      return;
    }
    this.saveSession(null);
    eventBus.emit(EVENTS.AUTH_CHANGED, null);
  }

  async changePassword({ currentPassword, newPassword, confirmPassword }) {
    const user = this.getCurrentUser();
    if (!user) return { ok: false, error: 'Bạn cần đăng nhập để đổi mật khẩu.' };

    if (!newPassword || newPassword.length < 6) {
      return { ok: false, error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, error: 'Mật khẩu xác nhận không khớp.' };
    }

    if (user.isCloud) {
      const svc = await getFirebaseServices();
      if (!svc || !svc.fbAuth.currentUser) {
        return { ok: false, error: 'Phiên đăng nhập không hợp lệ. Hãy đăng nhập lại.' };
      }
      try {
        const fbUser = svc.fbAuth.currentUser;
        const cred = svc.authMod.EmailAuthProvider.credential(fbUser.email, String(currentPassword || ''));
        await svc.authMod.reauthenticateWithCredential(fbUser, cred);
        await svc.authMod.updatePassword(fbUser, newPassword);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err && err.code, 'Mật khẩu hiện tại không đúng.') };
      }
    }

    const curHash = await hashSecret(String(currentPassword || ''), user.salt);
    if (curHash !== user.passwordHash) {
      return { ok: false, error: 'Mật khẩu hiện tại không đúng.' };
    }

    const newSalt = generateSalt();
    user.salt = newSalt;
    user.passwordHash = await hashSecret(newPassword, newSalt);
    this.saveUsers();
    return { ok: true };
  }

  /**
   * Đồng bộ tên hiển thị / avatar / nhân vật tải từ Firestore về trạng thái Auth hiện tại.
   */
  syncCloudProfileMeta({ displayName, avatar, character }) {
    if (!this.cloudUser) return;
    if (displayName) this.cloudUser.displayName = displayName.trim();
    if (avatar) this.cloudUser.avatar = avatar;
    if (character) this.cloudUser.character = character;
    this.saveCloudMeta(this.cloudUser.id, {
      displayName: this.cloudUser.displayName,
      avatar: this.cloudUser.avatar,
      character: this.cloudUser.character
    });
  }

  updateCurrentUserMeta({ displayName, avatar, character }) {
    const user = this.getCurrentUser();
    if (!user) return null;
    if (displayName) user.displayName = displayName.trim();
    if (avatar) user.avatar = avatar;
    if (character) user.character = character;

    if (user.isCloud) {
      this.saveCloudMeta(user.id, {
        displayName: user.displayName,
        avatar: user.avatar,
        character: user.character
      });
      if (displayName) {
        getFirebaseServices().then((svc) => {
          if (svc && svc.fbAuth.currentUser) {
            svc.authMod.updateProfile(svc.fbAuth.currentUser, { displayName: user.displayName }).catch(() => {});
          }
        });
      }
      return user;
    }

    this.saveUsers();
    return user;
  }

  updateCurrentUserProfile({ displayName, avatar, character }) {
    const check = this.validateDisplayName(displayName);
    if (!check.valid) return check;
    this.updateCurrentUserMeta({ displayName: check.value, avatar, character });
    return { valid: true, error: '' };
  }
}

export const auth = new AuthManager();
