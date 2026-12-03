/**
 * @file Auth.js
 * @description Hệ thống xác thực đơn giản bằng Email & Mật khẩu (băm SHA-256 + Salt),
 * hỗ trợ gửi mã OTP 6 số về chính email người dùng khi quên mật khẩu (tích hợp EmailJS + chế độ demo).
 */

import { eventBus, EVENTS } from './EventBus.js';
import { sendOtpEmail } from './EmailConfig.js';

const USERS_KEY = 'mario_portal_users_v2';
const SESSION_KEY = 'mario_portal_session_v2';
const OTP_TTL_MS = 5 * 60 * 1000; // Mã OTP có hiệu lực 5 phút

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
  return String(Math.floor(100000 + Math.random() * 900000));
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

export class AuthManager {
  constructor() {
    this.users = this.loadUsers();
    this.currentUserId = this.loadSession();
    /** @type {{ email: string, salt: string, otpHash: string, expiresAt: number } | null} */
    this.pendingReset = null;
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
    if (!this.currentUserId) return null;
    return this.users.find((u) => u.id === this.currentUserId) || null;
  }

  getUserCount() {
    return this.users.length;
  }

  validateEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
      return { valid: false, error: 'Vui lòng nhập địa chỉ email hợp lệ (vd: ten@gmail.com).' };
    }
    return { valid: true, error: '', email: clean };
  }

  validateDisplayName(displayName) {
    const clean = String(displayName || '').trim();
    if (clean.length < 2 || clean.length > 24) {
      return { valid: false, error: 'Tên hiển thị phải từ 2 đến 24 ký tự.' };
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
   * Đăng ký cực gọn chỉ với 3 thông tin: Tên hiển thị, Email và Mật khẩu.
   * @param {{ displayName: string, email: string, password: string, avatar?: string, character?: string }} payload
   */
  async register({ displayName, email, password, avatar = '🔴', character = 'mario' }) {
    const dCheck = this.validateDisplayName(displayName);
    if (!dCheck.valid) return { ok: false, error: dCheck.error };

    const eCheck = this.validateEmail(email);
    if (!eCheck.valid) return { ok: false, error: eCheck.error };

    if (!password || password.length < 6) {
      return { ok: false, error: 'Mật khẩu phải có ít nhất 6 ký tự.' };
    }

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
   * Đăng nhập đơn giản bằng Email (vẫn hỗ trợ username cho tài khoản cũ).
   * @param {{ identifier: string, password: string }} payload
   */
  async login({ identifier, password }) {
    const clean = String(identifier || '').trim().toLowerCase();
    if (!clean) {
      return { ok: false, error: 'Vui lòng nhập email đăng nhập.' };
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
   * Bước 1 Quên mật khẩu: tạo mã OTP 6 số và gửi về chính email của người dùng.
   * @param {string} email
   */
  async requestPasswordReset(email) {
    const eCheck = this.validateEmail(email);
    if (!eCheck.valid) return { ok: false, error: eCheck.error };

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
      demoCode: mailRes.demoCode
    };
  }

  /**
   * Bước 2 Quên mật khẩu: xác thực mã OTP 6 số đã gửi về email và lưu mật khẩu mới.
   * @param {{ email: string, otpCode: string, newPassword: string }} payload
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
    this.saveSession(null);
    eventBus.emit(EVENTS.AUTH_CHANGED, null);
  }

  async changePassword({ currentPassword, newPassword, confirmPassword }) {
    const user = this.getCurrentUser();
    if (!user) return { ok: false, error: 'Bạn cần đăng nhập để đổi mật khẩu.' };

    const curHash = await hashSecret(String(currentPassword || ''), user.salt);
    if (curHash !== user.passwordHash) {
      return { ok: false, error: 'Mật khẩu hiện tại không đúng.' };
    }
    if (!newPassword || newPassword.length < 6) {
      return { ok: false, error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, error: 'Mật khẩu xác nhận không khớp.' };
    }

    const newSalt = generateSalt();
    user.salt = newSalt;
    user.passwordHash = await hashSecret(newPassword, newSalt);
    this.saveUsers();
    return { ok: true };
  }

  updateCurrentUserMeta({ displayName, avatar, character }) {
    const user = this.getCurrentUser();
    if (!user) return null;
    if (displayName) user.displayName = displayName.trim();
    if (avatar) user.avatar = avatar;
    if (character) user.character = character;
    this.saveUsers();
    return user;
  }

  /**
   * Xác thực & cập nhật thông tin hồ sơ (Tên tài khoản, Avatar, Nhân vật) cho cả tài khoản thật lẫn Khách.
   */
  updateCurrentUserProfile({ displayName, avatar, character }) {
    const check = this.validateDisplayName(displayName);
    if (!check.valid) return check;
    const user = this.getCurrentUser();
    if (user) {
      user.displayName = check.value;
      if (avatar) user.avatar = avatar;
      if (character) user.character = character;
      this.saveUsers();
    }
    return { valid: true, error: '' };
  }
}

export const auth = new AuthManager();
