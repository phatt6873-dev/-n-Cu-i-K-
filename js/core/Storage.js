/**
 * @file Storage.js
 * @description Kho lưu trữ phân tách độc lập theo từng tài khoản (Per-User Vault)
 * kết hợp Bảng xếp hạng dùng chung (Shared Leaderboard) để mọi tài khoản đã đăng ký
 * đều có thể ghi, cập nhật, xóa kỷ lục của riêng mình và lưu tiến độ thực sự.
 */

import { eventBus, EVENTS } from './EventBus.js';
import { auth } from './Auth.js';
import {
  initCloudReviews,
  saveCloudReview,
  deleteCloudReview,
  saveCloudUserVault,
  subscribeCloudUserVault
} from './FirebaseReviews.js';

const VAULT_PREFIX = 'mario_portal_vault_v2_';
const LEADERBOARD_KEY = 'mario_portal_leaderboard_v2';
const REVIEWS_KEY = 'mario_portal_reviews_v2';

export const AVATARS = ['🔴', '🟢', '🍄', '⭐', '🔥', '🐢', '👑', '👾'];

export const CHARACTERS = Object.freeze({
  mario: {
    id: 'mario',
    name: 'Mario',
    title: 'Cân bằng',
    desc: 'Tốc độ & sức nhảy hài hòa, phù hợp mọi màn chơi.',
    speedRating: 75,
    jumpRating: 75,
    speedMult: 1.0,
    jumpMult: 1.0,
    primaryColor: '#e52521',
    accentColor: '#2060df'
  },
  luigi: {
    id: 'luigi',
    name: 'Luigi',
    title: 'Nhảy cao',
    desc: 'Nhảy cao hơn +12%, vượt hố & khối cao dễ dàng.',
    speedRating: 70,
    jumpRating: 95,
    speedMult: 0.96,
    jumpMult: 1.12,
    primaryColor: '#00a800',
    accentColor: '#1b3b8c'
  },
  toad: {
    id: 'toad',
    name: 'Toad',
    title: 'Chạy nhanh',
    desc: 'Tốc độ chạy nhanh +18%, sinh ra cho chế độ Speedrun.',
    speedRating: 96,
    jumpRating: 68,
    speedMult: 1.18,
    jumpMult: 0.96,
    primaryColor: '#ffffff',
    accentColor: '#e52521'
  }
});

export const DEFAULT_KEYBINDINGS = Object.freeze({
  left: 'ArrowLeft',
  right: 'ArrowRight',
  jump: 'Space',
  down: 'ArrowDown',
  run: 'ShiftLeft',
  pause: 'KeyP'
});

export const ACHIEVEMENTS_CATALOG = Object.freeze([
  { id: 'first_step', title: 'Bước chân đầu tiên', desc: 'Hoàn thành World 1-1: Đồng cỏ Nấm.', icon: '🚩' },
  { id: 'coin_hunter', title: 'Thợ săn xu', desc: 'Thu thập tổng cộng từ 50 đồng xu trở lên.', icon: '🪙' },
  { id: 'invincible', title: 'Bất khả chiến bại', desc: 'Hoàn thành một màn chơi không mất mạng nào.', icon: '🛡️' },
  { id: 'speedrunner', title: 'Tốc độ ánh sáng', desc: 'Chinh phục thành công chế độ Speedrun 90 giây.', icon: '⚡' },
  { id: 'goomba_stomper', title: 'Khắc tinh quái vật', desc: 'Hạ gục tổng cộng 20 quái vật (Goomba / Koopa).', icon: '👟' },
  { id: 'world_champion', title: 'Nhà vô địch Lâu đài', desc: 'Chinh phục thành công World 1-3: Lâu đài Dung nham.', icon: '👑' }
]);

const SEED_LEADERBOARD = [
  {
    id: 'seed-1',
    userId: 'npc-1',
    username: 'retromaster',
    playerName: 'RetroMaster',
    avatar: '👑',
    character: 'mario',
    levelId: '1-1',
    levelName: 'World 1-1: Đồng cỏ Nấm',
    score: 9850,
    timeSpent: 44,
    date: '2026-11-20'
  },
  {
    id: 'seed-2',
    userId: 'npc-2',
    username: 'luigijump',
    playerName: 'LuigiJump',
    avatar: '🟢',
    character: 'luigi',
    levelId: '1-2',
    levelName: 'World 1-2: Hang ngầm Bí ẩn',
    score: 11200,
    timeSpent: 58,
    date: '2026-11-24'
  },
  {
    id: 'seed-3',
    userId: 'npc-3',
    username: 'speedtoad',
    playerName: 'SpeedToad',
    avatar: '🍄',
    character: 'toad',
    levelId: 'speed-1',
    levelName: 'Speedrun 1-1: Thử thách 90s',
    score: 14600,
    timeSpent: 39,
    date: '2026-11-28'
  }
];

function createDefaultVault(guestName = 'Khách') {
  return {
    version: 2,
    profile: {
      name: guestName,
      displayName: guestName,
      avatar: '🔴',
      character: 'mario'
    },
    stats: {
      totalCoins: 0,
      totalEnemies: 0,
      totalPlayTime: 0,
      levelsCleared: 0,
      deaths: 0,
      customPlayed: 0
    },
    unlockedLevels: ['1-1', 'speed-1'],
    bestScores: {},
    achievements: {},
    customLevels: [],
    settings: {
      theme: 'dark',
      bgmVolume: 0.4,
      sfxVolume: 0.7,
      muted: false,
      keybindings: { ...DEFAULT_KEYBINDINGS }
    }
  };
}

/**
 * Lớp quản lý dữ liệu theo từng tài khoản (Per-User Vault) + Bảng xếp hạng chung.
 */
export class StorageManager {
  constructor() {
    this.leaderboard = this.loadLeaderboard();
    this.reviews = this.loadReviews();
    this.state = this.loadCurrentVault();
    this.unsubUserVault = null;
    this.cloudSyncTimer = null;
    this.applyingCloudVault = false;

    // Một lần duy nhất: tự chuyển sang giao diện Tối chuẩn mẫu EndGam khi nâng cấp
    if (!localStorage.getItem('mario_portal_endgam_theme_v1')) {
      this.state.settings.theme = 'dark';
      this.save();
      localStorage.setItem('mario_portal_endgam_theme_v1', '1');
    }

    // Đồng bộ Realtime đánh giá từ Firebase Firestore (nếu đã dán firebaseConfig)
    initCloudReviews((cloudList) => {
      this.reviews = cloudList;
      this.saveReviews();
      eventBus.emit(EVENTS.REVIEWS_UPDATED, this.reviews);
    });

    // Khi đăng nhập / đăng xuất / đăng ký mới -> nạp kho dữ liệu riêng & đồng bộ Cloud Firestore (/users/{uid})
    eventBus.on(EVENTS.AUTH_CHANGED, () => {
      this.stopCloudVaultSubscription();
      this.state = this.loadCurrentVault();
      this.syncUserProfileToVault();
      this.startCloudVaultSubscription();
      eventBus.emit(EVENTS.PROFILE_UPDATED, this.getProfile());
      eventBus.emit(EVENTS.SETTINGS_UPDATED, this.getSettings());
      eventBus.emit(EVENTS.CUSTOM_LEVELS_UPDATED, this.state.customLevels);
      eventBus.emit(EVENTS.LEADERBOARD_UPDATED, this.leaderboard);
      eventBus.emit(EVENTS.REVIEWS_UPDATED, this.reviews);
    });
  }

  stopCloudVaultSubscription() {
    if (this.unsubUserVault) {
      try {
        this.unsubUserVault();
      } catch {
        // ignore unsubscribe errors
      }
      this.unsubUserVault = null;
    }
    if (this.cloudSyncTimer) {
      clearTimeout(this.cloudSyncTimer);
      this.cloudSyncTimer = null;
    }
  }

  startCloudVaultSubscription() {
    const user = auth.getCurrentUser();
    if (!user || !user.isCloud) return;

    const uid = user.id;
    subscribeCloudUserVault(uid, (cloudDoc) => {
      const activeUser = auth.getCurrentUser();
      if (!activeUser || activeUser.id !== uid) return;

      if (!cloudDoc) {
        // Tài khoản mới đăng ký -> khởi tạo kho tiến độ Cloud lần đầu
        saveCloudUserVault(uid, this.state);
        return;
      }

      this.applyingCloudVault = true;
      try {
        const mergedUnlocked = Array.from(new Set([
          '1-1',
          'speed-1',
          ...(Array.isArray(this.state.unlockedLevels) ? this.state.unlockedLevels : []),
          ...(Array.isArray(cloudDoc.unlockedLevels) ? cloudDoc.unlockedLevels : [])
        ]));

        const cStats = cloudDoc.stats || {};
        const lStats = this.state.stats || {};
        this.state.stats = {
          ...lStats,
          totalCoins: Math.max(Number(lStats.totalCoins) || 0, Number(cStats.totalCoins) || 0),
          totalEnemies: Math.max(Number(lStats.totalEnemies) || 0, Number(cStats.totalEnemies) || 0),
          totalPlayTime: Math.max(Number(lStats.totalPlayTime) || 0, Number(cStats.totalPlayTime) || 0),
          levelsCleared: Math.max(Number(lStats.levelsCleared) || 0, Number(cStats.levelsCleared) || 0),
          deaths: Math.max(Number(lStats.deaths) || 0, Number(cStats.deaths) || 0)
        };

        const mergedBest = { ...(this.state.bestScores || {}) };
        if (cloudDoc.bestScores && typeof cloudDoc.bestScores === 'object') {
          Object.entries(cloudDoc.bestScores).forEach(([lvlId, score]) => {
            mergedBest[lvlId] = Math.max(Number(mergedBest[lvlId]) || 0, Number(score) || 0);
          });
        }

        const mergedAch = {
          ...(this.state.achievements || {}),
          ...(cloudDoc.achievements && typeof cloudDoc.achievements === 'object' ? cloudDoc.achievements : {})
        };

        this.state.unlockedLevels = mergedUnlocked;
        this.state.bestScores = mergedBest;
        this.state.achievements = mergedAch;
        this.state.profile = {
          name: cloudDoc.displayName || activeUser.displayName,
          displayName: cloudDoc.displayName || activeUser.displayName,
          avatar: cloudDoc.avatar || this.state.profile.avatar || '🔴',
          character: CHARACTERS[cloudDoc.character] ? cloudDoc.character : (this.state.profile.character || 'mario')
        };

        auth.syncCloudProfileMeta({
          displayName: this.state.profile.displayName,
          avatar: this.state.profile.avatar,
          character: this.state.profile.character
        });

        localStorage.setItem(this.getActiveVaultKey(), JSON.stringify(this.state));
        eventBus.emit(EVENTS.PROFILE_UPDATED, this.getProfile());
      } finally {
        this.applyingCloudVault = false;
      }
    }).then((unsub) => {
      const activeUser = auth.getCurrentUser();
      if (!activeUser || activeUser.id !== uid) {
        if (typeof unsub === 'function') unsub();
        return;
      }
      this.unsubUserVault = typeof unsub === 'function' ? unsub : null;
    });
  }

  loadReviews() {
    try {
      const raw = localStorage.getItem(REVIEWS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveReviews() {
    localStorage.setItem(REVIEWS_KEY, JSON.stringify(this.reviews));
  }

  /** @returns {Array<object>} Danh sách đánh giá thật từ người chơi */
  getReviews() {
    return this.reviews;
  }

  /**
   * Gửi hoặc cập nhật đánh giá thật của người chơi đã đăng nhập.
   * @param {{ rating: number, comment: string }} payload
   * @returns {{ ok: boolean, error?: string, review?: object }}
   */
  addOrUpdateReview({ rating, comment }) {
    const user = auth.getCurrentUser();
    if (!user) {
      return { ok: false, error: 'Bạn cần đăng nhập tài khoản để gửi đánh giá thật.' };
    }
    const cleanRating = Math.max(1, Math.min(5, Math.round(Number(rating) || 5)));
    const cleanComment = String(comment || '').trim();
    if (cleanComment.length < 5 || cleanComment.length > 300) {
      return { ok: false, error: 'Nội dung đánh giá phải dài từ 5 đến 300 ký tự.' };
    }

    const clearedCount = this.state.stats.levelsCleared || 0;
    const badgeText = clearedCount > 0 ? `Đã vượt ${clearedCount} màn` : 'Người chơi Mario Pixel';
    const record = {
      id: `rev_${user.id}`,
      userId: user.id,
      username: user.username,
      playerName: user.displayName,
      avatar: user.avatar || '🔴',
      badge: badgeText,
      rating: cleanRating,
      comment: cleanComment,
      date: new Date().toISOString().slice(0, 10),
      createdAtMs: Date.now()
    };

    const existingIdx = this.reviews.findIndex((r) => r.userId === user.id);
    if (existingIdx >= 0) {
      record.id = this.reviews[existingIdx].id;
      this.reviews[existingIdx] = record;
    } else {
      this.reviews.unshift(record);
    }

    this.saveReviews();
    eventBus.emit(EVENTS.REVIEWS_UPDATED, this.reviews);
    saveCloudReview(record);
    return { ok: true, review: record };
  }

  /**
   * Cho phép người chơi tự xóa đánh giá của chính mình.
   * @param {string} reviewId
   */
  deleteOwnReview(reviewId) {
    const user = auth.getCurrentUser();
    if (!user) return false;
    const before = this.reviews.length;
    this.reviews = this.reviews.filter((r) => !(r.id === reviewId && r.userId === user.id));
    if (this.reviews.length !== before) {
      this.saveReviews();
      eventBus.emit(EVENTS.REVIEWS_UPDATED, this.reviews);
      deleteCloudReview(reviewId);
      return true;
    }
    return false;
  }

  getActiveVaultKey() {
    const user = auth.getCurrentUser();
    return `${VAULT_PREFIX}${user ? user.id : 'guest'}`;
  }

  loadLeaderboard() {
    try {
      const raw = localStorage.getItem(LEADERBOARD_KEY);
      if (!raw) {
        localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(SEED_LEADERBOARD));
        return [...SEED_LEADERBOARD];
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [...SEED_LEADERBOARD];
    } catch {
      return [...SEED_LEADERBOARD];
    }
  }

  saveLeaderboard() {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(this.leaderboard));
  }

  loadCurrentVault() {
    const user = auth.getCurrentUser();
    const defaults = createDefaultVault(user ? user.displayName : 'Khách');
    try {
      const raw = localStorage.getItem(this.getActiveVaultKey());
      if (!raw) {
        if (user) {
          defaults.profile = {
            name: user.displayName,
            displayName: user.displayName,
            avatar: user.avatar || '🔴',
            character: user.character || 'mario'
          };
        }
        return defaults;
      }
      const parsed = JSON.parse(raw);
      return {
        ...defaults,
        ...parsed,
        profile: { ...defaults.profile, ...(parsed.profile || {}) },
        stats: { ...defaults.stats, ...(parsed.stats || {}) },
        settings: {
          ...defaults.settings,
          ...(parsed.settings || {}),
          keybindings: {
            ...DEFAULT_KEYBINDINGS,
            ...((parsed.settings && parsed.settings.keybindings) || {})
          }
        },
        unlockedLevels: Array.isArray(parsed.unlockedLevels) && parsed.unlockedLevels.length > 0
          ? Array.from(new Set([...parsed.unlockedLevels, '1-1', 'speed-1']))
          : defaults.unlockedLevels,
        customLevels: Array.isArray(parsed.customLevels) ? parsed.customLevels : [],
        achievements: parsed.achievements || {},
        bestScores: parsed.bestScores || {}
      };
    } catch {
      return defaults;
    }
  }

  syncUserProfileToVault() {
    const user = auth.getCurrentUser();
    if (!user) return;
    this.state.profile = {
      name: user.displayName,
      displayName: user.displayName,
      avatar: user.avatar || this.state.profile.avatar,
      character: user.character || this.state.profile.character
    };
    this.save();
  }

  save() {
    try {
      localStorage.setItem(this.getActiveVaultKey(), JSON.stringify(this.state));
    } catch (err) {
      console.error('[Storage] Lỗi lưu localStorage:', err);
    }

    const user = auth.getCurrentUser();
    if (!this.applyingCloudVault && user && user.isCloud) {
      if (this.cloudSyncTimer) clearTimeout(this.cloudSyncTimer);
      const uid = user.id;
      this.cloudSyncTimer = setTimeout(() => {
        this.cloudSyncTimer = null;
        const activeUser = auth.getCurrentUser();
        if (activeUser && activeUser.id === uid) {
          saveCloudUserVault(uid, this.state);
        }
      }, 350);
    }
  }

  getProfile() {
    const user = auth.getCurrentUser();
    if (user) {
      return {
        userId: user.id,
        username: user.username,
        name: user.displayName,
        displayName: user.displayName,
        avatar: user.avatar,
        character: user.character,
        isLoggedIn: true,
        createdAt: user.createdAt
      };
    }
    return {
      userId: 'guest',
      username: 'guest',
      name: this.state.profile.displayName || 'Khách',
      displayName: this.state.profile.displayName || 'Khách',
      avatar: this.state.profile.avatar || '🔴',
      character: this.state.profile.character || 'mario',
      isLoggedIn: false,
      createdAt: null
    };
  }

  getSettings() {
    return this.state.settings;
  }

  getLeaderboard() {
    return this.leaderboard;
  }

  validatePlayerName(name) {
    return auth.validateDisplayName(name);
  }

  /**
   * Đổi nhanh nhân vật thi đấu (Mario / Luigi / Toad) và đồng bộ ngay vào tài khoản & game đang chạy.
   * @param {string} characterId
   */
  setCharacter(characterId) {
    const cleanChar = CHARACTERS[characterId] ? characterId : 'mario';
    this.state.profile.character = cleanChar;
    const user = auth.getCurrentUser();
    if (user) {
      auth.updateCurrentUserMeta({ character: cleanChar });
    }
    this.save();
    eventBus.emit(EVENTS.PROFILE_UPDATED, this.getProfile());
    return CHARACTERS[cleanChar];
  }

  /**
   * Cập nhật hồ sơ (đồng bộ cả tài khoản Auth lẫn tên/avatar trên các kỷ lục của chính user đó).
   */
  updateProfile({ name, avatar, character }) {
    const cleanAvatar = AVATARS.includes(avatar) ? avatar : AVATARS[0];
    const cleanChar = CHARACTERS[character] ? character : 'mario';

    const check = auth.updateCurrentUserProfile({
      displayName: name,
      avatar: cleanAvatar,
      character: cleanChar
    });
    if (!check.valid) return check;

    const cleanName = name.trim();
    this.state.profile = {
      name: cleanName,
      displayName: cleanName,
      avatar: cleanAvatar,
      character: cleanChar
    };
    this.save();

    // Cập nhật hiển thị trên các bản ghi BXH thuộc về chính tài khoản đang đăng nhập
    const user = auth.getCurrentUser();
    if (user) {
      let changed = false;
      this.leaderboard.forEach((rec) => {
        if (rec.userId === user.id) {
          rec.playerName = cleanName;
          rec.avatar = cleanAvatar;
          changed = true;
        }
      });
      if (changed) {
        this.saveLeaderboard();
        eventBus.emit(EVENTS.LEADERBOARD_UPDATED, this.leaderboard);
      }
    }

    eventBus.emit(EVENTS.PROFILE_UPDATED, this.getProfile());
    return { valid: true, error: '' };
  }

  updateSettings(partialSettings) {
    this.state.settings = {
      ...this.state.settings,
      ...partialSettings,
      keybindings: {
        ...this.state.settings.keybindings,
        ...(partialSettings.keybindings || {})
      }
    };
    this.save();
    eventBus.emit(EVENTS.SETTINGS_UPDATED, this.state.settings);
  }

  incrementStats(delta) {
    Object.keys(delta).forEach((key) => {
      if (typeof this.state.stats[key] === 'number' && typeof delta[key] === 'number') {
        this.state.stats[key] += delta[key];
      }
    });
    this.save();
    this.checkAchievements();
  }

  /**
   * Ghi nhận hoàn thành màn chơi:
   * - Mở khóa màn tiếp theo cho tài khoản hiện tại.
   * - Ghi & cập nhật kỷ lục thật lên Bảng xếp hạng chung cho tài khoản đã đăng nhập (và cả chế độ khách có gắn nhãn).
   */
  recordLevelComplete(result) {
    const { levelId, levelName, score, timeSpent, noDeath, isCustom } = result;
    const profile = this.getProfile();

    const prevBest = this.state.bestScores[levelId] || 0;
    if (score > prevBest) {
      this.state.bestScores[levelId] = score;
    }

    if (levelId === '1-1' && !this.state.unlockedLevels.includes('1-2')) {
      this.state.unlockedLevels.push('1-2');
    } else if (levelId === '1-2' && !this.state.unlockedLevels.includes('1-3')) {
      this.state.unlockedLevels.push('1-3');
    }

    const today = new Date().toISOString().slice(0, 10);
    const normalizedLevelId = isCustom ? 'custom' : levelId;
    const cleanTime = Math.max(1, Math.round(timeSpent));

    // Nếu tài khoản đã có bản ghi ở cùng màn này, cập nhật nếu điểm cao hơn hoặc thời gian nhanh hơn; luôn cho lưu bản ghi mới thật!
    this.leaderboard.push({
      id: `rec_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      userId: profile.userId,
      username: profile.username,
      playerName: profile.displayName,
      avatar: profile.avatar,
      character: profile.character,
      isGuest: !profile.isLoggedIn,
      levelId: normalizedLevelId,
      levelName,
      score,
      timeSpent: cleanTime,
      date: today
    });

    this.leaderboard.sort((a, b) => b.score - a.score || a.timeSpent - b.timeSpent);
    if (this.leaderboard.length > 150) {
      this.leaderboard = this.leaderboard.slice(0, 150);
    }

    this.state.stats.levelsCleared += 1;
    this.save();
    this.saveLeaderboard();

    eventBus.emit(EVENTS.LEADERBOARD_UPDATED, this.leaderboard);
    return this.checkAchievements({ levelId, noDeath, levelCleared: true });
  }

  /**
   * Cho phép tài khoản đã đăng nhập tự xóa kỷ lục của chính mình trên BXH.
   * @param {string} recordId
   * @returns {boolean}
   */
  deleteOwnLeaderboardRecord(recordId) {
    const user = auth.getCurrentUser();
    if (!user) return false;
    const before = this.leaderboard.length;
    this.leaderboard = this.leaderboard.filter((r) => !(r.id === recordId && r.userId === user.id));
    if (this.leaderboard.length !== before) {
      this.saveLeaderboard();
      eventBus.emit(EVENTS.LEADERBOARD_UPDATED, this.leaderboard);
      return true;
    }
    return false;
  }

  /**
   * Lấy thứ hạng cao nhất hiện tại của tài khoản trên BXH.
   * @returns {number | null}
   */
  getCurrentUserBestRank() {
    const user = auth.getCurrentUser();
    if (!user) return null;
    const sorted = [...this.leaderboard].sort((a, b) => b.score - a.score || a.timeSpent - b.timeSpent);
    const idx = sorted.findIndex((r) => r.userId === user.id);
    return idx >= 0 ? idx + 1 : null;
  }

  checkAchievements(context = {}) {
    const { stats, achievements, unlockedLevels, bestScores, customLevels } = this.state;
    const toUnlock = [];

    if (
      (context.levelId === '1-1' ||
        context.levelId === 'speed-1' ||
        context.levelCleared ||
        stats.levelsCleared >= 1 ||
        unlockedLevels.includes('1-2')) &&
      !achievements.first_step
    ) {
      toUnlock.push('first_step');
    }
    if (stats.totalCoins >= 50 && !achievements.coin_hunter) {
      toUnlock.push('coin_hunter');
    }
    if (context.noDeath && !achievements.invincible) {
      toUnlock.push('invincible');
    }
    if (
      (context.levelId === 'speed-1' || (bestScores && bestScores['speed-1'] > 0)) &&
      !achievements.speedrunner
    ) {
      toUnlock.push('speedrunner');
    }
    if (stats.totalEnemies >= 20 && !achievements.goomba_stomper) {
      toUnlock.push('goomba_stomper');
    }
    if ((context.levelId === '1-3' || (bestScores && bestScores['1-3'] > 0)) && !achievements.world_champion) {
      toUnlock.push('world_champion');
    }

    const newlyUnlocked = [];
    if (toUnlock.length > 0) {
      const now = new Date().toISOString();
      toUnlock.forEach((id) => {
        this.state.achievements[id] = now;
        const meta = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
        if (meta) {
          newlyUnlocked.push(meta);
          eventBus.emit(EVENTS.ACHIEVEMENT_UNLOCKED, meta);
        }
      });
      this.save();
    }
    return newlyUnlocked;
  }

  saveCustomLevel(levelData) {
    const profile = this.getProfile();
    const id = levelData.id || `custom-${Date.now()}`;
    const record = {
      ...levelData,
      id,
      author: profile.displayName,
      authorId: profile.userId,
      isCustom: true,
      updatedAt: new Date().toISOString()
    };

    const idx = this.state.customLevels.findIndex((lvl) => lvl.id === id);
    if (idx >= 0) this.state.customLevels[idx] = record;
    else this.state.customLevels.unshift(record);

    this.save();
    eventBus.emit(EVENTS.CUSTOM_LEVELS_UPDATED, this.state.customLevels);
    this.checkAchievements({ customPlayed: true });
    return record;
  }

  deleteCustomLevel(id) {
    this.state.customLevels = this.state.customLevels.filter((lvl) => lvl.id !== id);
    this.save();
    eventBus.emit(EVENTS.CUSTOM_LEVELS_UPDATED, this.state.customLevels);
  }

  exportSaveToJSON() {
    const profile = this.getProfile();
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        account: profile.username,
        vault: this.state,
        leaderboard: this.leaderboard
      },
      null,
      2
    );
    this.triggerJSONDownload(payload, `mario-save-${profile.username}-${new Date().toISOString().slice(0, 10)}.json`);
  }

  exportLevelToJSON(levelData) {
    const safeName = String(levelData.name || 'custom-level').toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
    const payload = JSON.stringify({ type: 'mario-portal-level', version: 2, level: levelData }, null, 2);
    this.triggerJSONDownload(payload, `${safeName}.json`);
  }

  triggerJSONDownload(jsonString, filename) {
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  importSaveFromFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const vault = parsed.vault || parsed;
          if (!vault || typeof vault !== 'object' || !vault.settings) {
            throw new Error('Cấu trúc tệp save không hợp lệ.');
          }
          localStorage.setItem(this.getActiveVaultKey(), JSON.stringify(vault));
          if (Array.isArray(parsed.leaderboard)) {
            this.leaderboard = parsed.leaderboard;
            this.saveLeaderboard();
          }
          this.state = this.loadCurrentVault();
          this.save();
          eventBus.emit(EVENTS.PROFILE_UPDATED, this.getProfile());
          eventBus.emit(EVENTS.SETTINGS_UPDATED, this.getSettings());
          eventBus.emit(EVENTS.CUSTOM_LEVELS_UPDATED, this.state.customLevels);
          eventBus.emit(EVENTS.LEADERBOARD_UPDATED, this.leaderboard);
          resolve(this.state);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Không thể đọc tệp tin đã chọn.'));
      reader.readAsText(file);
    });
  }

  importLevelFromFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const level = parsed && parsed.level ? parsed.level : parsed;
          if (!level || !Array.isArray(level.grid) || level.grid.length === 0) {
            throw new Error('Tệp JSON không chứa dữ liệu lưới bản đồ hợp lệ.');
          }
          resolve(level);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Không thể đọc tệp màn chơi.'));
      reader.readAsText(file);
    });
  }

  resetCurrentVault() {
    localStorage.removeItem(this.getActiveVaultKey());
    this.state = this.loadCurrentVault();
    this.save();
    eventBus.emit(EVENTS.PROFILE_UPDATED, this.getProfile());
    eventBus.emit(EVENTS.SETTINGS_UPDATED, this.getSettings());
    eventBus.emit(EVENTS.CUSTOM_LEVELS_UPDATED, this.state.customLevels);
  }
}

export const storage = new StorageManager();
