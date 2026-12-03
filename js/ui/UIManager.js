/**
 * @file UIManager.js
 * @description Quản lý toàn bộ tầng DOM: Auth Modal (Đăng ký / Đăng nhập SHA-256),
 * Trang chủ Pixel Landing (Phân loại game, Thống kê, Dev Card), HUD & Overlay game,
 * Bảng xếp hạng tương tác (ghi/xóa kỷ lục thật), Hồ sơ, Đổi mật khẩu, Thành tựu & Cài đặt.
 */

import { eventBus, EVENTS } from '../core/EventBus.js';
import { auth } from '../core/Auth.js';
import { sendContactEmail, sendReviewEmail } from '../core/EmailConfig.js';
import { isFirebaseConfigured } from '../core/FirebaseReviews.js';
import {
  storage,
  AVATARS,
  CHARACTERS,
  ACHIEVEMENTS_CATALOG,
  DEFAULT_KEYBINDINGS
} from '../core/Storage.js';
import { audioManager } from '../core/AudioManager.js';
import { OFFICIAL_LEVELS } from '../game/Levels.js';
import { drawCharacterPortrait } from '../game/Particles.js';
import { GameEngine } from '../game/Engine.js';

const KEY_LABELS = Object.freeze({
  left: 'Đi sang trái',
  right: 'Đi sang phải',
  jump: 'Nhảy',
  down: 'Ngồi xuống',
  run: 'Chạy / Bắn lửa',
  pause: 'Tạm dừng'
});

/**
 * Lớp điều phối toàn bộ giao diện người dùng (UI Layer).
 */
export class UIManager {
  /**
   * @param {import('../game/Engine.js').GameEngine} engine
   */
  constructor(engine) {
    this.engine = engine;
    this.listeningAction = null;
    this.selectedCategory = 'all';
    this.selectedReviewStar = 5;
    const profile = storage.getProfile();
    this.selectedAvatar = profile.avatar;
    this.selectedCharacter = profile.character;

    this.cacheDOM();
    this.bindGlobalControls();
    this.bindAuthModal();
    this.bindReviewsControls();
    this.bindContactForm();
    this.bindGameControls();
    this.bindProfileControls();
    this.bindSettingsModal();
    this.subscribeEvents();

    this.applyTheme(storage.getSettings().theme);
    this.refreshAllViews();
  }

  cacheDOM() {
    this.toastContainer = document.getElementById('toast-container');
    this.btnOpenAuth = document.getElementById('btn-open-auth');
    this.headerBadge = document.getElementById('header-player-badge');
    this.headerAvatar = document.getElementById('header-player-avatar');
    this.headerName = document.getElementById('header-player-name');
    this.btnHeaderLogout = document.getElementById('btn-header-logout');

    // Auth Modal
    this.authModal = document.getElementById('modal-auth');
    this.loginForm = document.getElementById('form-login');
    this.registerForm = document.getElementById('form-register');
    this.resetForm = document.getElementById('form-reset-password');
    this.loginError = document.getElementById('login-error');
    this.regError = document.getElementById('reg-error');
    this.resetError = document.getElementById('reset-error');

    // Game HUD & Overlay
    this.playLevelSelect = document.getElementById('play-level-select');
    this.playCharChip = document.getElementById('play-character-chip');
    this.gameStageWrapper = document.getElementById('game-stage-wrapper');
    this.hudPlayerLabel = document.getElementById('hud-player-label');
    this.hudScore = document.getElementById('hud-score');
    this.hudCoins = document.getElementById('hud-coins');
    this.hudWorld = document.getElementById('hud-world');
    this.hudTime = document.getElementById('hud-time');
    this.hudLives = document.getElementById('hud-lives');
    this.hudPower = document.getElementById('hud-power');

    this.gameOverlay = document.getElementById('game-overlay');
    this.gameMenuOverlay = document.getElementById('game-menu-overlay');
    this.overlayTitle = document.getElementById('overlay-title');
    this.overlaySubtitle = document.getElementById('overlay-subtitle');
    this.overlayStats = document.getElementById('overlay-stats');
    this.btnOverlayPrimary = document.getElementById('btn-overlay-primary');
    this.btnOverlaySecondary = document.getElementById('btn-overlay-secondary');

    // Settings Modal
    this.settingsModal = document.getElementById('modal-settings');
    this.bgmSlider = document.getElementById('setting-bgm-vol');
    this.bgmVal = document.getElementById('setting-bgm-val');
    this.sfxSlider = document.getElementById('setting-sfx-vol');
    this.sfxVal = document.getElementById('setting-sfx-val');
    this.keybindingsList = document.getElementById('keybindings-list');
  }

  subscribeEvents() {
    eventBus.on(EVENTS.HUD_UPDATE, (snap) => this.updateHUD(snap));
    eventBus.on(EVENTS.GAME_PAUSE, (snap) => this.showOverlay('paused', snap));
    eventBus.on(EVENTS.GAME_RESUME, () => this.hideOverlay());
    eventBus.on(EVENTS.GAME_OVER, (snap) => this.showOverlay('gameover', snap));
    eventBus.on(EVENTS.LEVEL_COMPLETE, (res) => {
      this.showOverlay('victory', res);
      this.renderHome();
      this.renderProfile();
    });

    eventBus.on(EVENTS.ACHIEVEMENT_UNLOCKED, (meta) => {
      audioManager.playSFX('achievement');
      this.showToast({
        type: 'achievement',
        icon: meta.icon,
        title: `Mở khóa thành tựu: ${meta.title}`,
        message: meta.desc
      });
      this.renderProfile();
      this.renderHome();
    });

    eventBus.on(EVENTS.TOAST, (payload) => this.showToast(payload));
    eventBus.on(EVENTS.OPEN_AUTH_MODAL, (tab) => this.openAuthModal(tab || 'login'));
    eventBus.on(EVENTS.PROFILE_UPDATED, () => this.refreshAllViews());
    eventBus.on(EVENTS.SETTINGS_UPDATED, (settings) => {
      this.applyTheme(settings.theme);
      this.renderControlsLegend();
      this.renderKeybindingsList();
    });
    eventBus.on(EVENTS.REVIEWS_UPDATED, () => this.renderReviews());
  }

  refreshAllViews() {
    this.renderHeaderAccount();
    this.renderHome();
    this.renderReviews();
    this.renderLevelSelectDropdown();
    this.renderControlsLegend();
    this.renderProfile();
    this.renderKeybindingsList();
  }

  applyTheme() {
    document.documentElement.setAttribute('data-theme', 'dark');
  }

  showToast({ type = 'info', icon, title, message }) {
    const defaultIcons = { info: 'ℹ️', success: '✅', achievement: '🏆', error: '⚠️' };
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
      <span class="toast-icon" aria-hidden="true">${icon || defaultIcons[type] || 'ℹ️'}</span>
      <div class="toast-body">
        <strong>${this.escapeHTML(title)}</strong>
        <p>${this.escapeHTML(message)}</p>
      </div>
    `;
    this.toastContainer.appendChild(toast);

    window.setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(30px)';
      toast.style.transition = 'opacity 200ms ease, transform 200ms ease';
      window.setTimeout(() => toast.remove(), 220);
    }, 3600);
  }

  bindGlobalControls() {
    const mobileBtn = document.getElementById('btn-mobile-menu');
    const nav = document.getElementById('main-nav');
    mobileBtn.addEventListener('click', () => {
      const isOpen = nav.classList.toggle('open');
      mobileBtn.setAttribute('aria-expanded', String(isOpen));
    });
    nav.addEventListener('click', (e) => {
      const playBtn = e.target.closest('[data-play-level]');
      if (playBtn) {
        nav.classList.remove('open');
        mobileBtn.setAttribute('aria-expanded', 'false');
        eventBus.emit(EVENTS.PLAY_LEVEL, playBtn.dataset.playLevel);
        return;
      }
      if (e.target.closest('a')) {
        nav.classList.remove('open');
        mobileBtn.setAttribute('aria-expanded', 'false');
      }
    });

    document.getElementById('btn-hero-play').addEventListener('click', () => {
      eventBus.emit(EVENTS.PLAY_LEVEL, '1-1');
    });

    // Đội hình Nhân vật trong trang Game: nhấp để đổi nhân vật ngay lập tức!
    const rosterList = document.getElementById('games-roster-list');
    if (rosterList) {
      rosterList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-select-char]');
        if (!btn) return;
        const charMeta = storage.setCharacter(btn.dataset.selectChar);
        audioManager.playSFX('powerup');
        this.showToast({
          type: 'success',
          title: `Đã chọn ${charMeta.name}!`,
          message: `${charMeta.title} — ${charMeta.desc}`
        });
      });
    }

    document.getElementById('btn-hero-auth').addEventListener('click', () => {
      if (auth.isLoggedIn()) {
        window.location.hash = '#profile';
      } else {
        this.openAuthModal('register');
      }
    });

    const btnPromoPlay = document.getElementById('btn-promo-play');
    if (btnPromoPlay) {
      btnPromoPlay.addEventListener('click', () => eventBus.emit(EVENTS.PLAY_LEVEL, '1-1'));
    }

    const btnProgPlay = document.getElementById('btn-progress-play');
    if (btnProgPlay) btnProgPlay.addEventListener('click', () => eventBus.emit(EVENTS.PLAY_LEVEL, '1-1'));

    const quickRegForm = document.getElementById('quick-register-form');
    if (quickRegForm) {
      quickRegForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (auth.isLoggedIn()) {
          window.location.hash = '#profile';
          return;
        }
        const typedEmail = (document.getElementById('quick-register-username')?.value || '').trim();
        this.openAuthModal('register');
        if (typedEmail) {
          const regEmailInput = document.getElementById('reg-email');
          if (regEmailInput) regEmailInput.value = typedEmail;
        }
      });
    } else {
      const btnCtaReg = document.getElementById('btn-cta-register');
      if (btnCtaReg) {
        btnCtaReg.addEventListener('click', () => {
          if (auth.isLoggedIn()) window.location.hash = '#profile';
          else this.openAuthModal('register');
        });
      }
    }

    const btnCtaPlay = document.getElementById('btn-cta-play');
    if (btnCtaPlay) btnCtaPlay.addEventListener('click', () => { window.location.hash = '#games'; });

    // Category tabs trên Trang chủ
    const catTabs = document.getElementById('game-category-tabs');
    catTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.cat-tab');
      if (!btn) return;
      this.selectedCategory = btn.dataset.category;
      catTabs.querySelectorAll('.cat-tab').forEach((el) => {
        const active = el === btn;
        el.classList.toggle('active', active);
        el.setAttribute('aria-selected', String(active));
      });
      audioManager.playSFX('click');
      this.renderHomeCatalog();
    });
  }

  /**
   * Gắn xử lý Form Liên hệ trên trang #contact — gửi về email thật phatt6873@gmail.com.
   */
  bindContactForm() {
    const form = document.getElementById('contact-form');
    const errEl = document.getElementById('contact-error');
    const submitBtn = document.getElementById('btn-contact-submit');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (errEl) {
        errEl.style.color = '';
        errEl.textContent = '';
      }

      const name = (document.getElementById('contact-name')?.value || '').trim();
      const email = (document.getElementById('contact-email')?.value || '').trim();
      const subject = (document.getElementById('contact-subject')?.value || '').trim();
      const message = (document.getElementById('contact-message')?.value || '').trim();

      if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || subject.length < 2 || message.length < 5) {
        if (errEl) errEl.textContent = 'Vui lòng điền đầy đủ Họ tên, Email hợp lệ, Chủ đề và Nội dung lời nhắn.';
        audioManager.playSFX('hurt');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = 'Đang gửi email...';
      }

      const res = await sendContactEmail({ name, email, subject, message });

      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = 'Gửi tin nhắn <img src="./assets/icons/double-arrow.png" alt="" aria-hidden="true" />';
      }

      if (!res.ok) {
        if (errEl) errEl.textContent = res.error;
        audioManager.playSFX('hurt');
        return;
      }

      if (res.needsActivation) {
        if (errEl) {
          errEl.style.color = '#fbd000';
          errEl.textContent = 'FormSubmit vừa gửi link kích hoạt tới Gmail phatt6873@gmail.com (kiểm tra cả mục Thư rác/Spam). Hãy bấm "Activate Form" 1 lần duy nhất rồi bấm Gửi lại!';
        }
        audioManager.playSFX('coin');
        this.showToast({
          type: 'info',
          title: 'Cần kích hoạt FormSubmit (1 lần duy nhất)',
          message: 'Mở Gmail phatt6873@gmail.com (kể cả mục Spam) bấm nút "Activate Form" là từ sau gửi thành công ngay.'
        });
        return;
      }

      if (errEl) errEl.style.color = '';
      form.reset();
      audioManager.playSFX('powerup');
      this.showToast({
        type: 'success',
        title: 'Đã gửi email thành công!',
        message: 'Tin nhắn của bạn đã được chuyển thẳng tới hộp thư phatt6873@gmail.com.'
      });
    });
  }

  /**
   * Gắn toàn bộ sự kiện cho hệ thống Đăng nhập / Đăng ký / Đăng xuất thật (SHA-256).
   */
  bindAuthModal() {
    this.btnOpenAuth.addEventListener('click', () => this.openAuthModal('login'));

    this.btnHeaderLogout.addEventListener('click', () => {
      const user = auth.getCurrentUser();
      auth.logout();
      audioManager.playSFX('click');
      this.showToast({
        type: 'info',
        title: 'Đã đăng xuất',
        message: `Hẹn gặp lại ${user ? user.displayName : 'bạn'}!`
      });
    });

    document.getElementById('btn-close-auth').addEventListener('click', () => this.closeAuthModal());
    this.authModal.addEventListener('click', (e) => {
      if (e.target === this.authModal) this.closeAuthModal();
    });

    this.authModal.querySelectorAll('.auth-tab').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => this.switchAuthTab(tabBtn.dataset.authTab));
    });

    // Xử lý Đăng nhập đồng bộ Cloud (Firebase Auth)
    this.loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.loginError.textContent = '';
      const identifier = document.getElementById('login-username').value;
      const password = document.getElementById('login-password').value;
      const submitBtn = this.loginForm.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'ĐANG ĐĂNG NHẬP...';
      }

      const res = await auth.login({ identifier, password });
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'ĐĂNG NHẬP';
      }
      if (!res.ok) {
        this.loginError.textContent = res.error;
        audioManager.playSFX('hurt');
        return;
      }

      this.loginForm.reset();
      this.closeAuthModal();
      audioManager.playSFX('powerup');
      this.showToast({
        type: 'success',
        title: 'Đăng nhập thành công!',
        message: `Chào mừng ${res.user.displayName} quay trở lại (đã đồng bộ tiến độ).`
      });
    });

    // Xử lý Đăng ký siêu gọn (3 trường: Tên tài khoản, Email, Mật khẩu)
    this.registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.regError.textContent = '';
      const displayName = document.getElementById('reg-displayname').value;
      const email = document.getElementById('reg-email').value;
      const password = document.getElementById('reg-password').value;
      const submitBtn = this.registerForm.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'ĐANG TẠO TÀI KHOẢN...';
      }

      const res = await auth.register({ displayName, email, password });
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'TẠO TÀI KHOẢN';
      }
      if (!res.ok) {
        this.regError.textContent = res.error;
        audioManager.playSFX('hurt');
        return;
      }

      this.registerForm.reset();
      this.closeAuthModal();
      audioManager.playSFX('victory');
      this.showToast({
        type: 'success',
        title: 'Tạo tài khoản thành công!',
        message: `Xin chào ${res.user.displayName} (${res.user.email}). Tiến độ của bạn sẽ tự động đồng bộ mọi thiết bị!`
      });
    });

    // Quên mật khẩu (Firebase Reset Link hoặc OTP dự phòng)
    const stepEmail = document.getElementById('reset-step-email');
    const stepVerify = document.getElementById('reset-step-verify');
    const resetOtpFields = document.getElementById('reset-otp-fields');
    const resetLinkActions = document.getElementById('reset-link-actions');
    const resetEmailInput = document.getElementById('reset-email');
    const resetEmailErr = document.getElementById('reset-email-error');
    const resetStatusBox = document.getElementById('reset-status-box');
    const btnSendOtp = document.getElementById('btn-send-otp');
    const btnResendOtp = document.getElementById('btn-resend-otp');
    const btnResetDoneLogin = document.getElementById('btn-reset-done-login');
    const btnResendLink = document.getElementById('btn-resend-link');

    const triggerSendOtp = async () => {
      resetEmailErr.textContent = '';
      this.resetError.textContent = '';
      const email = resetEmailInput.value;

      btnSendOtp.disabled = true;
      btnSendOtp.textContent = 'Đang gửi...';
      if (btnResendOtp) btnResendOtp.disabled = true;
      if (btnResendLink) btnResendLink.disabled = true;
      const res = await auth.requestPasswordReset(email);
      btnSendOtp.disabled = false;
      btnSendOtp.textContent = 'Gửi email khôi phục';
      if (btnResendOtp) btnResendOtp.disabled = false;
      if (btnResendLink) btnResendLink.disabled = false;

      if (!res.ok) {
        if (stepVerify.hidden) resetEmailErr.textContent = res.error;
        else this.resetError.textContent = res.error;
        audioManager.playSFX('hurt');
        return;
      }

      stepEmail.hidden = true;
      stepVerify.hidden = false;
      audioManager.playSFX('coin');

      if (res.isFirebaseLink) {
        if (resetOtpFields) resetOtpFields.hidden = true;
        if (resetLinkActions) resetLinkActions.hidden = false;
        resetStatusBox.innerHTML = `
          ✅ Đã gửi <strong>email đặt lại mật khẩu</strong> tới <strong>${this.escapeHTML(res.email)}</strong>.<br />
          Vui lòng mở Hộp thư đến (hoặc mục Thư rác/Spam), bấm vào đường link từ Firebase để đặt mật khẩu mới rồi quay lại đăng nhập!
        `;
        return;
      }

      if (resetOtpFields) resetOtpFields.hidden = false;
      if (resetLinkActions) resetLinkActions.hidden = true;
      if (res.sentReal) {
        resetStatusBox.innerHTML = `
          ✅ Đã gửi <strong>mã xác nhận 6 số</strong> tới email <strong>${this.escapeHTML(res.email)}</strong>.<br />
          Vui lòng kiểm tra Hộp thư đến (hoặc mục Spam) và nhập mã bên dưới.
        `;
      } else {
        resetStatusBox.innerHTML = `
          📬 <strong>Chế độ demo (chưa dán key EmailJS)</strong><br />
          Mã xác nhận gửi tới <strong>${this.escapeHTML(res.email)}</strong>:<br />
          <span class="otp-demo-code">${this.escapeHTML(res.demoCode)}</span>
        `;
      }
      document.getElementById('reset-otp').focus();
    };

    document.getElementById('btn-forgot-password').addEventListener('click', () => {
      const typedLogin = document.getElementById('login-username').value.trim();
      if (typedLogin.includes('@')) resetEmailInput.value = typedLogin;
      this.switchAuthTab('reset');
    });

    document.getElementById('btn-back-to-login').addEventListener('click', () => {
      this.switchAuthTab('login');
    });

    if (btnResetDoneLogin) {
      btnResetDoneLogin.addEventListener('click', () => this.switchAuthTab('login'));
    }
    if (btnResendLink) {
      btnResendLink.addEventListener('click', triggerSendOtp);
    }

    btnSendOtp.addEventListener('click', triggerSendOtp);
    btnResendOtp.addEventListener('click', triggerSendOtp);

    this.resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!stepEmail.hidden) {
        await triggerSendOtp();
        return;
      }
      this.resetError.textContent = '';
      const email = resetEmailInput.value;
      const otpCode = document.getElementById('reset-otp').value;
      const newPassword = document.getElementById('reset-new-pw').value;

      const res = await auth.confirmPasswordReset({ email, otpCode, newPassword });
      if (!res.ok) {
        this.resetError.textContent = res.error;
        audioManager.playSFX('hurt');
        return;
      }

      this.resetForm.reset();
      audioManager.playSFX('powerup');
      this.switchAuthTab('login');
      document.getElementById('login-username').value = res.email;
      this.showToast({
        type: 'success',
        title: 'Đặt lại mật khẩu thành công!',
        message: 'Bạn có thể đăng nhập ngay bằng mật khẩu mới.'
      });
    });
  }

  openAuthModal(tab = 'login') {
    this.loginError.textContent = '';
    this.regError.textContent = '';
    this.resetError.textContent = '';
    const emailErr = document.getElementById('reset-email-error');
    if (emailErr) emailErr.textContent = '';
    this.switchAuthTab(tab);
    this.authModal.hidden = false;
  }

  closeAuthModal() {
    this.authModal.hidden = true;
  }

  switchAuthTab(tab) {
    this.loginForm.hidden = tab !== 'login';
    this.registerForm.hidden = tab !== 'register';
    this.resetForm.hidden = tab !== 'reset';
    if (tab === 'reset') {
      const stepEmail = document.getElementById('reset-step-email');
      const stepVerify = document.getElementById('reset-step-verify');
      if (stepEmail) stepEmail.hidden = false;
      if (stepVerify) stepVerify.hidden = true;
    }
    this.authModal.querySelectorAll('.auth-tab').forEach((btn) => {
      const active = btn.dataset.authTab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  /**
   * Gắn sự kiện cho khu vực Đánh giá thật từ người chơi.
   */
  bindReviewsControls() {
    const btnReviewLogin = document.getElementById('btn-review-login');
    if (btnReviewLogin) {
      btnReviewLogin.addEventListener('click', () => this.openAuthModal('login'));
    }

    const starPicker = document.getElementById('review-star-picker');
    if (starPicker) {
      starPicker.addEventListener('click', (e) => {
        const btn = e.target.closest('.star-pick-btn');
        if (!btn) return;
        this.selectedReviewStar = Number(btn.dataset.star) || 5;
        starPicker.querySelectorAll('.star-pick-btn').forEach((el) => {
          el.classList.toggle('active', Number(el.dataset.star) <= this.selectedReviewStar);
        });
        audioManager.playSFX('click');
      });
    }

    const reviewForm = document.getElementById('review-form');
    const reviewErr = document.getElementById('review-error');
    if (reviewForm) {
      reviewForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        reviewErr.textContent = '';
        const comment = document.getElementById('review-comment').value;
        const rating = this.selectedReviewStar;
        const res = storage.addOrUpdateReview({ rating, comment });
        if (!res.ok) {
          reviewErr.textContent = res.error;
          audioManager.playSFX('hurt');
          return;
        }

        const currentUser = auth.getCurrentUser();
        reviewForm.reset();
        this.selectedReviewStar = 5;
        starPicker.querySelectorAll('.star-pick-btn').forEach((el) => el.classList.add('active'));
        audioManager.playSFX('powerup');

        this.showToast({
          type: 'success',
          title: 'Đã đăng đánh giá!',
          message: 'Đánh giá của bạn đã hiển thị và đang được gửi về email chủ web...'
        });

        // Gửi đánh giá thật về Gmail phatt6873@gmail.com qua FormSubmit AJAX
        const mailRes = await sendReviewEmail({
          playerName: res.review.playerName,
          username: res.review.username,
          userEmail: currentUser ? currentUser.email : '',
          rating: res.review.rating,
          comment: res.review.comment,
          date: res.review.date
        });

        if (mailRes.ok && mailRes.needsActivation) {
          this.showToast({
            type: 'info',
            title: 'Kích hoạt nhận mail (1 lần duy nhất)',
            message: 'Mở Gmail phatt6873@gmail.com và bấm "Activate Form" để nhận toàn bộ email Liên hệ & Đánh giá.'
          });
        }
      });
    }
  }

  /**
   * Render danh sách đánh giá thật 100% từ người chơi đã đăng nhập.
   */
  renderReviews() {
    const reviews = storage.getReviews();
    const currentUser = auth.getCurrentUser();
    const guestPrompt = document.getElementById('review-guest-prompt');
    const reviewForm = document.getElementById('review-form');

    if (guestPrompt && reviewForm) {
      const loggedIn = Boolean(currentUser);
      guestPrompt.hidden = loggedIn;
      reviewForm.hidden = !loggedIn;
    }

    const avgEl = document.getElementById('reviews-avg-score');
    const starsEl = document.getElementById('reviews-avg-stars');
    const listEl = document.getElementById('reviews-list');
    if (!listEl) return;

    if (reviews.length === 0) {
      avgEl.textContent = '0.0';
      starsEl.textContent = '☆☆☆☆☆';
      listEl.innerHTML = `
        <div class="empty-state">
          <p><strong>Chưa có đánh giá nào.</strong><br />Hãy đăng nhập tài khoản và trở thành người đầu tiên chia sẻ cảm nhận cho MARIO PIXEL!</p>
        </div>
      `;
      return;
    }

    const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
    const rounded = Math.round(avg);
    avgEl.textContent = avg.toFixed(1);
    starsEl.textContent = '★'.repeat(rounded) + '☆'.repeat(5 - rounded);

    listEl.innerHTML = '';

    reviews.forEach((rev) => {
      const isMine = Boolean(currentUser && rev.userId === currentUser.id);
      const card = document.createElement('article');
      card.className = 'testimonial-card';
      card.innerHTML = `
        <div class="review-item-head">
          <div class="star-row" aria-label="${rev.rating} trên 5 sao" style="font-size:1.05rem; letter-spacing:2px;">
            ${'★'.repeat(rev.rating)}${'☆'.repeat(5 - rev.rating)}
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <small style="color:var(--text-muted); font-weight:700;">${this.escapeHTML(rev.date)}</small>
            ${isMine ? '<button type="button" class="btn btn-danger btn-xs" data-del-rev="1">🗑️ Xóa</button>' : ''}
          </div>
        </div>
        <blockquote>"${this.escapeHTML(rev.comment)}"</blockquote>
        <div class="testimonial-author">
          <div class="author-avatar" aria-hidden="true">${rev.avatar || '🔴'}</div>
          <div>
            <strong>${this.escapeHTML(rev.playerName)} <small style="color:var(--eg-magenta-bright)">@${this.escapeHTML(rev.username)}</small></strong>
            <span>${this.escapeHTML(rev.badge || 'Người chơi Mario Pixel')}</span>
          </div>
        </div>
      `;

      const delBtn = card.querySelector('[data-del-rev]');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          storage.deleteOwnReview(rev.id);
          this.showToast({ type: 'info', title: 'Đã xóa đánh giá', message: 'Đánh giá của bạn đã được gỡ bỏ.' });
        });
      }
      listEl.appendChild(card);
    });
  }

  renderHeaderAccount() {
    const profile = storage.getProfile();
    const charMeta = CHARACTERS[profile.character] || CHARACTERS.mario;
    this.playCharChip.textContent = `${charMeta.name} • ${charMeta.title}`;
    drawCharacterPortrait(document.getElementById('play-char-canvas'), charMeta.id);

    // Vẽ chân dung pixel & đánh dấu nhân vật đang chọn ở Đội hình Nhân vật
    document.querySelectorAll('[data-char-portrait]').forEach((cv) => {
      drawCharacterPortrait(cv, cv.dataset.charPortrait);
    });
    document.querySelectorAll('[data-select-char]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.selectChar === charMeta.id);
    });

    const heroAuthBtn = document.getElementById('btn-hero-auth');

    if (profile.isLoggedIn) {
      this.btnOpenAuth.hidden = true;
      this.headerBadge.hidden = false;
      this.btnHeaderLogout.hidden = false;
      this.headerAvatar.textContent = profile.avatar;
      this.headerName.textContent = `${profile.displayName} (@${profile.username})`;
      if (heroAuthBtn) {
        heroAuthBtn.innerHTML = `Hồ sơ (@${this.escapeHTML(profile.username)}) <img src="./assets/icons/double-arrow.png" alt="" aria-hidden="true" />`;
      }
    } else {
      this.btnOpenAuth.hidden = false;
      this.headerBadge.hidden = true;
      this.btnHeaderLogout.hidden = true;
      if (heroAuthBtn) {
        heroAuthBtn.innerHTML = 'Tạo Tài Khoản <img src="./assets/icons/double-arrow.png" alt="" aria-hidden="true" />';
      }
    }
  }

  bindGameControls() {
    this.playLevelSelect.addEventListener('change', () => {
      const val = this.playLevelSelect.value;
      this.hideOverlay();
      this.engine.loadLevel(val);
    });

    const muteBtn = document.getElementById('btn-game-mute');
    muteBtn.addEventListener('click', () => {
      const nextMuted = !storage.getSettings().muted;
      storage.updateSettings({ muted: nextMuted });
      audioManager.setMuted(nextMuted);
      muteBtn.setAttribute('aria-pressed', String(nextMuted));
      muteBtn.textContent = nextMuted ? '🔇 Đã tắt tiếng' : '🔊 Âm thanh';
    });

    document.getElementById('btn-pause-game').addEventListener('click', () => {
      this.engine.togglePause();
    });

    document.getElementById('btn-restart-game').addEventListener('click', () => {
      this.hideOverlay();
      this.engine.restart();
    });

    const toggleFullscreen = async () => {
      try {
        if (!document.fullscreenElement) await this.gameStageWrapper.requestFullscreen();
        else await document.exitFullscreen();
      } catch {
        this.showToast({ type: 'error', title: 'Toàn màn hình', message: 'Trình duyệt từ chối chế độ toàn màn hình.' });
      }
    };

    document.getElementById('btn-fullscreen').addEventListener('click', toggleFullscreen);

    // Gắn toàn bộ chức năng cho MENU GAME ĐẦY ĐỦ trong Gameplay
    const openGameMenu = () => {
      if (this.engine.state === 'playing') {
        this.engine.togglePause();
      } else {
        this.showGameMenu();
      }
    };

    const resumeFromMenu = () => {
      this.hideOverlay();
      if (this.engine.state === 'paused') {
        this.engine.togglePause();
      }
    };

    document.getElementById('btn-open-game-menu').addEventListener('click', openGameMenu);
    document.getElementById('btn-play-char-badge').addEventListener('click', openGameMenu);
    document.getElementById('btn-close-game-menu').addEventListener('click', resumeFromMenu);
    document.getElementById('btn-gm-resume').addEventListener('click', resumeFromMenu);

    document.getElementById('btn-gm-restart').addEventListener('click', () => {
      this.hideOverlay();
      this.engine.restart();
    });

    document.getElementById('btn-gm-fullscreen').addEventListener('click', toggleFullscreen);

    document.getElementById('btn-gm-keys').addEventListener('click', () => {
      document.getElementById('btn-open-settings').click();
    });

    document.getElementById('btn-gm-home').addEventListener('click', () => {
      this.hideOverlay();
      window.location.hash = '#home';
    });

    const gmBgm = document.getElementById('gm-bgm-vol');
    const gmBgmVal = document.getElementById('gm-bgm-val');
    const gmSfx = document.getElementById('gm-sfx-vol');
    const gmSfxVal = document.getElementById('gm-sfx-val');

    gmBgm.addEventListener('input', () => {
      const val = Number(gmBgm.value) / 100;
      gmBgmVal.textContent = `${gmBgm.value}%`;
      audioManager.setBgmVolume(val);
      storage.updateSettings({ bgmVolume: val });
    });

    gmSfx.addEventListener('input', () => {
      const val = Number(gmSfx.value) / 100;
      gmSfxVal.textContent = `${gmSfx.value}%`;
      audioManager.setSfxVolume(val);
      storage.updateSettings({ sfxVolume: val });
    });

    this.btnOverlaySecondary.addEventListener('click', () => {
      this.hideOverlay();
      window.location.hash = '#home';
    });

    const gamepad = document.getElementById('touch-gamepad');
    gamepad.querySelectorAll('.touch-btn').forEach((btn) => {
      const action = btn.dataset.action;
      const press = (e) => {
        e.preventDefault();
        btn.classList.add('pressed');
        this.engine.setTouchAction(action, true);
      };
      const release = (e) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        this.engine.setTouchAction(action, false);
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }

  updateHUD(snap) {
    this.hudPlayerLabel.textContent = snap.playerName.toUpperCase().slice(0, 10);
    this.hudScore.textContent = String(snap.score).padStart(6, '0');
    this.hudCoins.textContent = String(snap.coins).padStart(2, '0');
    this.hudWorld.textContent = snap.world;
    this.hudTime.textContent = String(snap.timeLeft);
    this.hudLives.textContent = `❤️ x${snap.lives}`;

    if (snap.starActive) this.hudPower.textContent = '⭐ BẤT TỬ';
    else if (snap.powerState === 'fire') this.hudPower.textContent = '🔥 HOA LỬA';
    else if (snap.powerState === 'big') this.hudPower.textContent = '🍄 LỚN';
    else this.hudPower.textContent = 'NHỎ';
  }

  showGameMenu(snap) {
    if (!this.gameMenuOverlay) return;
    this.gameOverlay.hidden = true;
    this.gameMenuOverlay.hidden = false;

    const currentLevelId = (this.engine.level && this.engine.level.id) || this.playLevelSelect.value || '1-1';
    const profile = storage.getProfile();
    const s = storage.getSettings();

    const sub = document.getElementById('gm-subtitle');
    if (sub && snap) {
      sub.textContent = `World ${snap.world} • Điểm: ${snap.score} • Xu: ${snap.coins}`;
    }

    // Đồng bộ thanh âm lượng trong Menu Game
    const gmBgm = document.getElementById('gm-bgm-vol');
    const gmBgmVal = document.getElementById('gm-bgm-val');
    const gmSfx = document.getElementById('gm-sfx-vol');
    const gmSfxVal = document.getElementById('gm-sfx-val');
    gmBgm.value = String(Math.round(s.bgmVolume * 100));
    gmBgmVal.textContent = `${gmBgm.value}%`;
    gmSfx.value = String(Math.round(s.sfxVolume * 100));
    gmSfxVal.textContent = `${gmSfx.value}%`;

    // Danh sách chọn Màn chơi ngay trong Menu Game
    const lvlList = document.getElementById('gm-level-list');
    lvlList.innerHTML = '';
    OFFICIAL_LEVELS.forEach((lvl) => {
      const unlocked = storage.state.unlockedLevels.includes(lvl.id);
      const isCurrent = lvl.id === currentLevelId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gm-level-btn ${isCurrent ? 'active' : ''}`;
      btn.disabled = !unlocked;
      btn.innerHTML = `
        <span>${unlocked ? '▶' : '🔒'} ${this.escapeHTML(lvl.name)}</span>
        <small>${isCurrent ? 'Đang chơi' : `World ${lvl.world}`}</small>
      `;
      if (unlocked) {
        btn.addEventListener('click', () => {
          this.hideOverlay();
          this.playLevelSelect.value = lvl.id;
          this.engine.loadLevel(lvl.id);
        });
      }
      lvlList.appendChild(btn);
    });

    // Danh sách đổi Nhân vật trực tiếp với ảnh pixel thật
    const charList = document.getElementById('gm-char-list');
    charList.innerHTML = '';
    Object.values(CHARACTERS).forEach((ch) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gm-char-btn ${ch.id === profile.character ? 'active' : ''}`;
      btn.innerHTML = `
        <canvas width="38" height="38" aria-hidden="true"></canvas>
        <span>${ch.name}</span>
      `;
      drawCharacterPortrait(btn.querySelector('canvas'), ch.id);
      btn.addEventListener('click', () => {
        storage.setCharacter(ch.id);
        audioManager.playSFX('powerup');
        this.showGameMenu(this.engine.getSessionSnapshot());
      });
      charList.appendChild(btn);
    });
  }

  showOverlay(mode, data) {
    if (mode === 'paused') {
      this.showGameMenu(data);
      return;
    }

    if (this.gameMenuOverlay) this.gameMenuOverlay.hidden = true;
    this.gameOverlay.hidden = false;

    if (mode === 'gameover') {
      this.overlayTitle.textContent = 'GAME OVER';
      this.overlaySubtitle.textContent = 'Đừng bỏ cuộc! Thử chinh phục lại màn chơi này.';
      this.overlayStats.innerHTML = `<span>Điểm: ${data.score}</span><span>Xu: ${data.coins}</span>`;
      this.btnOverlayPrimary.textContent = '🔄 Chơi lại';
      this.btnOverlayPrimary.onclick = () => {
        this.hideOverlay();
        this.engine.restart();
      };
      return;
    }

    if (mode === 'victory') {
      const profile = storage.getProfile();
      this.overlayTitle.textContent = 'CHIẾN THẮNG! 🎉';
      this.overlaySubtitle.textContent = profile.isLoggedIn
        ? `Hoàn thành ${data.levelName}! Tiến độ & thành tựu của @${profile.username} đã được lưu lại.`
        : `Hoàn thành ${data.levelName}! Đăng nhập tài khoản để giữ tiến độ vĩnh viễn.`;
      const achBadges = Array.isArray(data.unlockedAchievements) && data.unlockedAchievements.length > 0
        ? data.unlockedAchievements.map((a) => `<span style="border-color:var(--mario-yellow);color:var(--mario-yellow)">${a.icon} ${this.escapeHTML(a.title)}</span>`).join('')
        : '';
      this.overlayStats.innerHTML = `
        <span>Điểm: ${data.score}</span>
        <span>Xu: ${data.coins}</span>
        <span>Thời gian: ${data.timeSpent}s</span>
        ${achBadges}
      `;

      const nextMap = { '1-1': '1-2', '1-2': '1-3' };
      const nextId = nextMap[data.levelId];
      if (nextId) {
        this.btnOverlayPrimary.textContent = `▶ Màn tiếp (${nextId})`;
        this.btnOverlayPrimary.onclick = () => {
          this.hideOverlay();
          this.playLevelSelect.value = nextId;
          this.engine.loadLevel(nextId);
        };
      } else {
        this.btnOverlayPrimary.textContent = '👤 Xem Hồ sơ & Thành tựu';
        this.btnOverlayPrimary.onclick = () => {
          this.hideOverlay();
          window.location.hash = '#profile';
        };
      }
    }
  }

  hideOverlay() {
    this.gameOverlay.hidden = true;
    if (this.gameMenuOverlay) this.gameMenuOverlay.hidden = true;
  }

  renderHome() {
    storage.checkAchievements();
    const profile = storage.getProfile();
    const { stats, achievements, unlockedLevels } = storage.state;
    const unlockedCount = Object.keys(achievements).length;
    const totalAch = ACHIEVEMENTS_CATALOG.length;
    const achPct = Math.round((unlockedCount / totalAch) * 100);
    const charMeta = CHARACTERS[profile.character] || CHARACTERS.mario;

    const statusBadge = document.getElementById('home-account-status-badge');
    if (statusBadge) {
      statusBadge.textContent = profile.isLoggedIn ? `@${profile.username.toUpperCase()}` : 'CHẾ ĐỘ KHÁCH';
      statusBadge.className = `account-pill ${profile.isLoggedIn ? 'logged-in' : 'guest'}`;
    }

    const heroCharName = document.getElementById('home-hero-char-name');
    if (heroCharName) heroCharName.textContent = `${charMeta.name} • ${charMeta.title}`;
    const heroProgBar = document.getElementById('home-hero-progress-bar');
    if (heroProgBar) heroProgBar.style.width = `${Math.max(12, achPct)}%`;

    document.getElementById('home-stat-coins').textContent = String(stats.totalCoins);
    document.getElementById('home-stat-enemies').textContent = String(stats.totalEnemies);
    document.getElementById('home-stat-achievements').textContent = `${unlockedCount}/${totalAch}`;
    const usersPill = document.getElementById('home-stat-users-pill');
    if (isFirebaseConfigured()) {
      if (usersPill) {
        usersPill.innerHTML = profile.isLoggedIn
          ? 'Đồng bộ: <strong id="home-stat-users">Firebase Cloud</strong>'
          : 'Chế độ: <strong id="home-stat-users">Cloud sẵn sàng</strong>';
      }
    } else {
      document.getElementById('home-stat-users').textContent = String(auth.getUserCount());
    }

    // Cập nhật Vòng tròn Tiến độ & Danh sách Nhiệm vụ trên Trang chủ
    const ringEl = document.getElementById('home-ring-progress');
    if (ringEl) {
      const circumference = 2 * Math.PI * 50;
      ringEl.style.strokeDashoffset = String((circumference - (achPct / 100) * circumference).toFixed(2));
      document.getElementById('home-ring-percent').textContent = `${achPct}%`;
      document.getElementById('home-kpi-cleared').textContent = `${stats.levelsCleared} màn`;
      document.getElementById('home-kpi-coins').textContent = `${stats.totalCoins} xu`;
      document.getElementById('home-kpi-enemies').textContent = `${stats.totalEnemies} quái`;

      const officialUnlocked = ['1-1', '1-2', '1-3'].filter((id) => unlockedLevels.includes(id)).length;
      document.getElementById('home-worlds-unlocked-text').textContent = `${officialUnlocked} / 3 Thế giới`;
      document.getElementById('home-worlds-bar').style.width = `${Math.round((officialUnlocked / 3) * 100)}%`;

      const questList = document.getElementById('home-quest-list');
      const progressTextMap = {
        first_step: `${Math.min(1, stats.levelsCleared)}/1 màn`,
        coin_hunter: `${Math.min(50, stats.totalCoins)}/50 xu`,
        invincible: '0 mạng mất',
        speedrunner: 'Speedrun 90s',
        goomba_stomper: `${Math.min(20, stats.totalEnemies)}/20 quái`,
        world_champion: 'World 1-3'
      };
      questList.innerHTML = ACHIEVEMENTS_CATALOG.map((ach) => {
        const done = Boolean(achievements[ach.id]);
        return `
          <div class="quest-row ${done ? 'done' : ''}">
            <div class="quest-left">
              <span class="quest-check-bubble" aria-hidden="true">${done ? '✓' : ach.icon}</span>
              <div>
                <span class="quest-title">${ach.title}</span>
                <span class="quest-sub">${ach.desc}</span>
              </div>
            </div>
            <span class="quest-status-pill">${done ? 'Hoàn thành' : progressTextMap[ach.id]}</span>
          </div>
        `;
      }).join('');
    }

    this.renderHomeCatalog();
  }

  /**
   * Chụp trực tiếp ảnh map thật 100% từ GameEngine cho thẻ xem trước từng màn chơi.
   * @param {HTMLCanvasElement} canvas
   * @param {object} lvl
   */
  drawLevelPreviewCanvas(canvas, lvl) {
    GameEngine.renderLevelSnapshot(canvas, lvl);
  }

  /**
   * Render danh mục màn chơi bằng ảnh chụp map thật từ game (đã bỏ nhãn "Đi cảnh").
   */
  renderHomeCatalog() {
    const grid = document.getElementById('home-catalog-grid');
    const { unlockedLevels, bestScores } = storage.state;
    const cat = this.selectedCategory;
    grid.innerHTML = '';

    const officialList = OFFICIAL_LEVELS.filter((lvl) => cat === 'all' || lvl.category === cat);

    officialList.forEach((lvl) => {
      const isUnlocked = unlockedLevels.includes(lvl.id);
      const best = bestScores[lvl.id] || 0;
      const stars = '★'.repeat(lvl.difficulty) + '☆'.repeat(3 - lvl.difficulty);
      const speedBadge = lvl.category === 'speedrun'
        ? '<span class="pixel-tag tag-gold">⚡ Tốc độ 90s</span>'
        : `<span>WORLD ${lvl.world} &nbsp;/&nbsp; <span class="meta-accent">Super Mario</span></span>`;

      const card = document.createElement('article');
      card.className = `level-card ${isUnlocked ? '' : 'locked'}`;
      card.setAttribute('role', 'listitem');
      card.innerHTML = `
        <div class="level-card-banner">
          <canvas class="level-map-canvas" width="480" height="270" aria-label="Ảnh bản đồ trong game ${this.escapeHTML(lvl.name)}"></canvas>
          <div class="level-banner-overlay">
            <span class="level-world-pill">WORLD ${lvl.world}</span>
            <span class="level-lock-pill">${isUnlocked ? '🔓' : '🔒'}</span>
          </div>
        </div>
        <div class="level-card-body">
          <div class="top-meta">
            ${speedBadge}
            <span class="level-stars" aria-label="Độ khó ${lvl.difficulty} trên 3 sao">${stars}</span>
          </div>
          <h3>${this.escapeHTML(lvl.name)}</h3>
          <p class="level-desc">${this.escapeHTML(lvl.description)}</p>
          <div class="level-card-meta">
            <span>Điểm cao: <strong>${best}</strong></span>
            <span>⏱ ${lvl.timeLimit}s • ❤️ x${lvl.lives}</span>
          </div>
          <div class="level-card-actions">
            <button type="button" class="read-more" ${isUnlocked ? '' : 'disabled'}>
              ${isUnlocked
                ? 'Chơi ngay <img src="./assets/icons/double-arrow.png" alt="" aria-hidden="true" />'
                : '🔒 Hoàn thành màn trước để mở'}
            </button>
          </div>
        </div>
      `;

      const previewCanvas = card.querySelector('.level-map-canvas');
      this.drawLevelPreviewCanvas(previewCanvas, lvl);

      if (isUnlocked) {
        card.querySelector('button').addEventListener('click', () => {
          eventBus.emit(EVENTS.PLAY_LEVEL, lvl.id);
        });
      }
      grid.appendChild(card);
    });
  }

  renderLevelSelectDropdown() {
    const prev = this.playLevelSelect.value;
    this.playLevelSelect.innerHTML = '';

    const officialGroup = document.createElement('optgroup');
    officialGroup.label = 'Chiến dịch & Speedrun';
    OFFICIAL_LEVELS.forEach((lvl) => {
      const opt = document.createElement('option');
      opt.value = lvl.id;
      const unlocked = storage.state.unlockedLevels.includes(lvl.id);
      opt.textContent = unlocked ? lvl.name : `🔒 ${lvl.name}`;
      opt.disabled = !unlocked;
      officialGroup.appendChild(opt);
    });
    this.playLevelSelect.appendChild(officialGroup);
    if (prev) this.playLevelSelect.value = prev;
  }

  renderControlsLegend() {
    const k = storage.getSettings().keybindings;
    document.getElementById('game-controls-legend').innerHTML = `
      <span><kbd>${k.left}</kbd><kbd>${k.right}</kbd> Di chuyển</span>
      <span><kbd>${k.jump}</kbd> Nhảy (giữ để nhảy cao)</span>
      <span><kbd>${k.down}</kbd> Ngồi xuống (Big Mario)</span>
      <span><kbd>${k.run}</kbd> Chạy nhanh / Bắn lửa</span>
      <span><kbd>${k.pause}</kbd> Tạm dừng</span>
    `;
  }

  bindProfileControls() {
    const form = document.getElementById('profile-form');
    const nameInput = document.getElementById('profile-name');
    const errorEl = document.getElementById('profile-name-error');

    const validateLive = () => {
      const check = storage.validatePlayerName(nameInput.value);
      nameInput.classList.toggle('invalid', !check.valid);
      errorEl.textContent = check.valid ? '' : check.error;
      return check.valid;
    };

    nameInput.addEventListener('input', validateLive);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!validateLive()) {
        audioManager.playSFX('hurt');
        return;
      }
      const res = storage.updateProfile({
        name: nameInput.value,
        avatar: this.selectedAvatar,
        character: this.selectedCharacter
      });
      if (res.valid) {
        audioManager.playSFX('powerup');
        this.showToast({
          type: 'success',
          title: 'Đã lưu hồ sơ',
          message: `Hồ sơ của ${storage.getProfile().displayName} đã được cập nhật!`
        });
      }
    });

    // Form Đổi mật khẩu thật (SHA-256)
    const pwForm = document.getElementById('change-password-form');
    const pwError = document.getElementById('pw-error');
    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      pwError.textContent = '';
      const res = await auth.changePassword({
        currentPassword: document.getElementById('pw-current').value,
        newPassword: document.getElementById('pw-new').value,
        confirmPassword: document.getElementById('pw-confirm').value
      });
      if (!res.ok) {
        pwError.textContent = res.error;
        audioManager.playSFX('hurt');
        return;
      }
      pwForm.reset();
      audioManager.playSFX('powerup');
      this.showToast({ type: 'success', title: 'Đổi mật khẩu thành công', message: 'Mật khẩu mới của tài khoản đã được cập nhật an toàn.' });
    });
  }

  renderProfile() {
    const profile = storage.getProfile();
    const { stats, achievements } = storage.state;
    this.selectedAvatar = profile.avatar;
    this.selectedCharacter = profile.character;

    // Render Banner trạng thái Tài khoản thật
    const banner = document.getElementById('profile-account-banner');
    const pwForm = document.getElementById('change-password-form');

    if (profile.isLoggedIn) {
      const unlockedWorlds = ['1-1', '1-2', '1-3'].filter((id) => storage.state.unlockedLevels.includes(id)).length;
      const joinedDate = profile.createdAt ? profile.createdAt.slice(0, 10) : '';
      const activeUser = auth.getCurrentUser();
      const pillLabel = activeUser && activeUser.isCloud
        ? 'TÀI KHOẢN CLOUD ĐỒNG BỘ (FIREBASE)'
        : 'TÀI KHOẢN ĐÃ XÁC THỰC (SHA-256)';
      banner.innerHTML = `
        <div>
          <span class="account-pill logged-in">${pillLabel}</span>
          <h2 style="margin-top: 8px;">${profile.avatar} ${this.escapeHTML(profile.displayName)} <small style="color:var(--mario-yellow)">@${this.escapeHTML(profile.username)}</small></h2>
          <p style="font-size:0.86rem; color:var(--text-secondary);">Ngày tạo: ${joinedDate} • Đã mở khóa: <strong>${unlockedWorlds} / 3 Thế giới</strong> • Tự động đồng bộ đa thiết bị</p>
        </div>
        <div class="account-banner-actions">
          <button type="button" id="btn-profile-switch" class="btn btn-outline btn-sm">🔄 Đổi tài khoản</button>
          <button type="button" id="btn-profile-logout" class="btn btn-danger btn-sm">🚪 Đăng xuất</button>
        </div>
      `;
      banner.querySelector('#btn-profile-switch').addEventListener('click', () => this.openAuthModal('login'));
      banner.querySelector('#btn-profile-logout').addEventListener('click', () => {
        auth.logout();
        this.showToast({ type: 'info', title: 'Đã đăng xuất', message: 'Đã chuyển về chế độ Khách.' });
      });
      pwForm.hidden = false;
    } else {
      banner.innerHTML = `
        <div>
          <span class="account-pill guest">ĐANG DÙNG CHẾ ĐỘ KHÁCH</span>
          <h2 style="margin-top: 8px;">Tạo tài khoản thật để sở hữu kho lưu trữ riêng!</h2>
          <p style="font-size:0.86rem; color:var(--text-secondary);">Mỗi tài khoản lưu riêng tiến độ mở khóa màn chơi, xu thu thập, 6 thành tựu và quyền gửi đánh giá thật.</p>
        </div>
        <div class="account-banner-actions">
          <button type="button" id="btn-banner-register" class="btn btn-success btn-sm">✨ Tạo tài khoản mới</button>
          <button type="button" id="btn-banner-login" class="btn btn-primary btn-sm">🔑 Đăng nhập</button>
        </div>
      `;
      banner.querySelector('#btn-banner-register').addEventListener('click', () => this.openAuthModal('register'));
      banner.querySelector('#btn-banner-login').addEventListener('click', () => this.openAuthModal('login'));
      pwForm.hidden = true;
    }

    document.getElementById('profile-name').value = profile.displayName;

    // Avatar Picker
    const avatarPicker = document.getElementById('avatar-picker');
    avatarPicker.innerHTML = '';
    AVATARS.forEach((av) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `picker-option ${av === this.selectedAvatar ? 'selected' : ''}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(av === this.selectedAvatar));
      btn.innerHTML = `<span style="font-size:1.5rem">${av}</span>`;
      btn.addEventListener('click', () => {
        this.selectedAvatar = av;
        avatarPicker.querySelectorAll('.picker-option').forEach((el) => {
          el.classList.toggle('selected', el === btn);
          el.setAttribute('aria-checked', String(el === btn));
        });
        audioManager.playSFX('click');
      });
      avatarPicker.appendChild(btn);
    });

    // Character Picker (có ảnh pixel thật & chọn áp dụng ngay lập tức!)
    const charPicker = document.getElementById('character-picker');
    charPicker.innerHTML = '';
    Object.values(CHARACTERS).forEach((ch) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `picker-option ${ch.id === this.selectedCharacter ? 'selected' : ''}`;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(ch.id === this.selectedCharacter));
      btn.innerHTML = `
        <canvas class="char-portrait-canvas" width="44" height="44" aria-hidden="true"></canvas>
        <strong>${ch.name}</strong>
        <span class="pixel-tag">${ch.title}</span>
        <small>${ch.desc}</small>
      `;
      drawCharacterPortrait(btn.querySelector('canvas'), ch.id);
      btn.addEventListener('click', () => {
        this.selectedCharacter = ch.id;
        storage.setCharacter(ch.id);
        audioManager.playSFX('powerup');
        this.showToast({
          type: 'success',
          title: `Đã đổi sang ${ch.name}!`,
          message: `Vào game ngay để trải nghiệm nhân vật ${ch.name}.`
        });
      });
      charPicker.appendChild(btn);
    });

    // Thống kê
    const mins = Math.floor(stats.totalPlayTime / 60);
    const secs = stats.totalPlayTime % 60;
    document.getElementById('profile-stats-cards').innerHTML = `
      <div class="stat-box"><span class="stat-box-label">Tổng xu đã ăn</span><strong class="stat-box-value">${stats.totalCoins}</strong></div>
      <div class="stat-box"><span class="stat-box-label">Quái tiêu diệt</span><strong class="stat-box-value">${stats.totalEnemies}</strong></div>
      <div class="stat-box"><span class="stat-box-label">Màn đã vượt qua</span><strong class="stat-box-value">${stats.levelsCleared}</strong></div>
      <div class="stat-box"><span class="stat-box-label">Tổng thời gian chơi</span><strong class="stat-box-value">${mins}p ${secs}s</strong></div>
    `;

    // Biểu đồ thanh
    const chartData = [
      { label: 'Xu (mục tiêu 50)', value: stats.totalCoins, max: Math.max(50, stats.totalCoins) },
      { label: 'Quái (mục tiêu 20)', value: stats.totalEnemies, max: Math.max(20, stats.totalEnemies) },
      { label: 'Qua màn', value: stats.levelsCleared, max: Math.max(5, stats.levelsCleared) },
      { label: 'Thành tựu', value: Object.keys(achievements).length, max: ACHIEVEMENTS_CATALOG.length }
    ];
    document.getElementById('profile-chart').innerHTML = chartData
      .map((item) => {
        const pct = Math.min(100, Math.round((item.value / item.max) * 100));
        return `
          <div class="chart-row">
            <span>${item.label}</span>
            <div class="chart-track"><div class="chart-fill" style="width:${pct}%"></div></div>
            <strong>${item.value}</strong>
          </div>
        `;
      })
      .join('');

    // Thành tựu (đồng bộ tự động & hiển thị tiến độ thực tế)
    storage.checkAchievements();
    const freshAchievements = storage.state.achievements;
    const unlockedCount = Object.keys(freshAchievements).length;
    document.getElementById('achievements-progress-text').textContent = `${unlockedCount} / ${ACHIEVEMENTS_CATALOG.length} đã mở khóa`;

    const progressMap = {
      first_step: `${Math.min(1, stats.levelsCleared)} / 1 màn`,
      coin_hunter: `${Math.min(50, stats.totalCoins)} / 50 xu`,
      invincible: freshAchievements.invincible ? 'Hoàn thành!' : 'Qua màn không mất mạng',
      speedrunner: freshAchievements.speedrunner ? 'Hoàn thành!' : 'Qua Speedrun 90s',
      goomba_stomper: `${Math.min(20, stats.totalEnemies)} / 20 quái`,
      world_champion: freshAchievements.world_champion ? 'Hoàn thành!' : 'Qua World 1-3'
    };

    document.getElementById('achievements-grid').innerHTML = ACHIEVEMENTS_CATALOG.map((ach) => {
      const unlockedAt = freshAchievements[ach.id];
      return `
        <article class="achievement-card ${unlockedAt ? 'unlocked' : 'locked'}">
          <div class="achievement-icon" aria-hidden="true">${ach.icon}</div>
          <div class="achievement-info">
            <h3>${ach.title}</h3>
            <p>${ach.desc}</p>
            <small>${unlockedAt ? '✅ Đã mở khóa' : `🔒 ${progressMap[ach.id] || 'Chưa mở khóa'}`}</small>
          </div>
        </article>
      `;
    }).join('');
  }

  bindSettingsModal() {
    const openModal = () => {
      const s = storage.getSettings();
      this.bgmSlider.value = String(Math.round(s.bgmVolume * 100));
      this.bgmVal.textContent = `${this.bgmSlider.value}%`;
      this.sfxSlider.value = String(Math.round(s.sfxVolume * 100));
      this.sfxVal.textContent = `${this.sfxSlider.value}%`;
      this.settingsModal.hidden = false;
    };

    const closeModal = () => {
      this.listeningAction = null;
      this.settingsModal.hidden = true;
    };

    document.getElementById('btn-open-settings').addEventListener('click', openModal);
    document.getElementById('btn-close-settings').addEventListener('click', closeModal);
    this.settingsModal.addEventListener('click', (e) => {
      if (e.target === this.settingsModal) closeModal();
    });

    this.bgmSlider.addEventListener('input', () => {
      const val = Number(this.bgmSlider.value) / 100;
      this.bgmVal.textContent = `${this.bgmSlider.value}%`;
      audioManager.setBgmVolume(val);
      storage.updateSettings({ bgmVolume: val });
    });

    this.sfxSlider.addEventListener('input', () => {
      const val = Number(this.sfxSlider.value) / 100;
      this.sfxVal.textContent = `${this.sfxSlider.value}%`;
      audioManager.setSfxVolume(val);
      storage.updateSettings({ sfxVolume: val });
    });

    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.listeningAction || this.settingsModal.hidden) return;
        e.preventDefault();
        e.stopPropagation();
        const action = this.listeningAction;
        this.listeningAction = null;
        storage.updateSettings({ keybindings: { [action]: e.code } });
        audioManager.playSFX('coin');
      },
      true
    );

    document.getElementById('btn-reset-keys').addEventListener('click', () => {
      storage.updateSettings({ keybindings: { ...DEFAULT_KEYBINDINGS } });
      audioManager.playSFX('click');
    });

    document.getElementById('btn-export-save').addEventListener('click', () => {
      storage.exportSaveToJSON();
      this.showToast({ type: 'success', title: 'Sao lưu thành công', message: 'Đã xuất tệp save .json của tài khoản hiện tại.' });
    });

    const saveFileInput = document.getElementById('save-import-file');
    document.getElementById('btn-import-save').addEventListener('click', () => {
      saveFileInput.value = '';
      saveFileInput.click();
    });

    saveFileInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        await storage.importSaveFromFile(file);
        this.showToast({ type: 'success', title: 'Khôi phục thành công', message: 'Dữ liệu đã được nạp vào tài khoản hiện tại.' });
      } catch (err) {
        this.showToast({ type: 'error', title: 'Tệp save lỗi', message: err.message });
      }
    });

    document.getElementById('btn-reset-all-data').addEventListener('click', () => {
      if (window.confirm('Đặt lại toàn bộ tiến độ và thành tựu của tài khoản hiện tại?')) {
        storage.resetCurrentVault();
        this.showToast({ type: 'info', title: 'Đã đặt lại tiến độ', message: 'Kho tiến độ của tài khoản đã về mặc định.' });
      }
    });
  }

  renderKeybindingsList() {
    const keys = storage.getSettings().keybindings;
    this.keybindingsList.innerHTML = '';

    Object.entries(KEY_LABELS).forEach(([action, label]) => {
      const row = document.createElement('div');
      row.className = 'keybind-row';
      row.innerHTML = `
        <span>${label}</span>
        <button type="button" class="keybind-btn">${keys[action]}</button>
      `;
      const btn = row.querySelector('button');
      btn.addEventListener('click', () => {
        this.listeningAction = action;
        this.keybindingsList.querySelectorAll('.keybind-btn').forEach((el) => el.classList.remove('listening'));
        btn.classList.add('listening');
        btn.textContent = 'Nhấn phím...';
      });
      this.keybindingsList.appendChild(row);
    });
  }

  escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
