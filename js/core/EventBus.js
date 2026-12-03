/**
 * @file EventBus.js
 * @description Triển khai Pub/Sub Pattern giúp giao tiếp lỏng lẻo giữa
 * Game Engine, Level Editor, Auth, Storage, AudioManager và DOM UI.
 */

export const EVENTS = Object.freeze({
  HUD_UPDATE: 'hud:update',
  GAME_PAUSE: 'game:pause',
  GAME_RESUME: 'game:resume',
  GAME_OVER: 'game:over',
  LEVEL_COMPLETE: 'game:levelComplete',
  PLAYER_HURT: 'game:playerHurt',
  COIN_COLLECTED: 'game:coinCollected',
  ENEMY_DEFEATED: 'game:enemyDefeated',
  POWERUP_COLLECTED: 'game:powerupCollected',
  ACHIEVEMENT_UNLOCKED: 'achievement:unlocked',
  TOAST: 'ui:toast',
  AUTH_CHANGED: 'auth:changed',
  PROFILE_UPDATED: 'storage:profileUpdated',
  SETTINGS_UPDATED: 'storage:settingsUpdated',
  CUSTOM_LEVELS_UPDATED: 'storage:customLevelsUpdated',
  LEADERBOARD_UPDATED: 'storage:leaderboardUpdated',
  REVIEWS_UPDATED: 'storage:reviewsUpdated',
  PLAY_LEVEL: 'router:playLevel',
  EDIT_CUSTOM_LEVEL: 'router:editCustomLevel',
  OPEN_AUTH_MODAL: 'ui:openAuthModal',
  SFX_PLAY: 'audio:sfx'
});

/**
 * Lớp quản lý sự kiện theo mô hình Publish / Subscribe.
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();
  }

  on(eventName, callback) {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, new Set());
    }
    this.listeners.get(eventName).add(callback);
    return () => this.off(eventName, callback);
  }

  once(eventName, callback) {
    const wrapper = (payload) => {
      this.off(eventName, wrapper);
      callback(payload);
    };
    return this.on(eventName, wrapper);
  }

  off(eventName, callback) {
    const callbacks = this.listeners.get(eventName);
    if (!callbacks) return;
    callbacks.delete(callback);
    if (callbacks.size === 0) this.listeners.delete(eventName);
  }

  emit(eventName, payload) {
    const callbacks = this.listeners.get(eventName);
    if (!callbacks) return;
    callbacks.forEach((cb) => {
      try {
        cb(payload);
      } catch (err) {
        console.error(`[EventBus] Lỗi trong listener "${eventName}":`, err);
      }
    });
  }

  clear() {
    this.listeners.clear();
  }
}

export const eventBus = new EventBus();
