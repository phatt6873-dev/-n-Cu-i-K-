/**
 * @file main.js
 * @description Điểm khởi chạy ứng dụng MARIO PIXEL & Hash-based SPA Router (tách riêng trang Game & Thành tựu).
 */

import { eventBus, EVENTS } from './core/EventBus.js';
import { storage } from './core/Storage.js';
import { audioManager } from './core/AudioManager.js';
import { GameEngine } from './game/Engine.js';
import { UIManager } from './ui/UIManager.js';

const VALID_ROUTES = ['home', 'games', 'play', 'achievements', 'reviews', 'profile', 'contact'];

// Bản đồ neo nội trang -> trang chứa nó để hover dropdown nhảy chính xác tới từng phần
const ANCHOR_TO_ROUTE = {
  'section-about-game': 'home',
  'section-promo': 'home',
  'section-cta': 'home',
  'section-catalog': 'games',
  'section-genre': 'games',
  'section-achievements-list': 'achievements',
  'section-reviews': 'reviews',
  'section-profile-stats': 'profile'
};

class MarioPortalApp {
  constructor() {
    this.currentRoute = null;
    this.pendingLevel = '1-1';

    this.syncAudioSettings();

    const gameCanvas = document.getElementById('game-canvas');
    this.engine = new GameEngine(gameCanvas);
    this.ui = new UIManager(this.engine);

    this.bindCrossModuleEvents();
    this.initRouter();
  }

  syncAudioSettings() {
    const { bgmVolume, sfxVolume, muted } = storage.getSettings();
    audioManager.setBgmVolume(bgmVolume);
    audioManager.setSfxVolume(sfxVolume);
    audioManager.setMuted(muted);
  }

  bindCrossModuleEvents() {
    eventBus.on(EVENTS.SETTINGS_UPDATED, () => this.syncAudioSettings());

    eventBus.on(EVENTS.PLAY_LEVEL, (levelOrId) => {
      this.pendingLevel = levelOrId;
      if (this.currentRoute === 'play') {
        this.launchPlayLevel();
      } else {
        window.location.hash = '#play';
      }
    });
  }

  initRouter() {
    window.addEventListener('hashchange', () => this.handleRouteChange());
    if (!window.location.hash) {
      window.location.hash = '#home';
    } else {
      this.handleRouteChange();
    }
  }

  handleRouteChange() {
    const rawHash = window.location.hash.replace('#', '').trim().toLowerCase();
    const route = VALID_ROUTES.includes(rawHash)
      ? rawHash
      : (ANCHOR_TO_ROUTE[rawHash] || 'home');

    if (this.currentRoute === 'play' && route !== 'play') {
      this.engine.stop();
      this.ui.hideOverlay();
    }

    this.currentRoute = route;

    VALID_ROUTES.forEach((name) => {
      const section = document.getElementById(`view-${name}`);
      if (section) section.hidden = name !== route;
    });

    document.querySelectorAll('.nav-link').forEach((link) => {
      const targetRoute = link.dataset.route;
      const isCurrent = targetRoute === route || (route === 'play' && targetRoute === 'games');
      link.classList.toggle('active', isCurrent);
      if (isCurrent) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });

    if (route === 'home') {
      this.ui.renderHome();
    } else if (route === 'games') {
      this.ui.renderHomeCatalog();
    } else if (route === 'achievements') {
      this.ui.renderHome();
      this.ui.renderProfile();
    } else if (route === 'reviews') {
      this.ui.renderReviews();
    } else if (route === 'play') {
      this.launchPlayLevel();
    } else if (route === 'profile') {
      this.ui.renderProfile();
    }

    const anchorEl = rawHash && !VALID_ROUTES.includes(rawHash) ? document.getElementById(rawHash) : null;
    if (anchorEl) {
      window.requestAnimationFrame(() => anchorEl.scrollIntoView({ behavior: 'smooth' }));
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  launchPlayLevel() {
    this.ui.hideOverlay();
    this.ui.renderLevelSelectDropdown();
    const target = this.pendingLevel || '1-1';
    if (typeof target === 'string') {
      this.ui.playLevelSelect.value = target;
    } else if (target && target.id) {
      this.ui.playLevelSelect.value = target.id;
    }
    this.engine.loadLevel(target);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__MARIO_PORTAL__ = new MarioPortalApp();
});
