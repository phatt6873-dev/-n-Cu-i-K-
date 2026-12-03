/**
 * @file AudioManager.js
 * @description Bộ tổng hợp âm thanh 8-bit (BGM & SFX) thuần Web Audio API,
 * không cần bất kỳ tệp MP3/WAV bên ngoài nào, hỗ trợ điều chỉnh âm lượng độc lập.
 */

import { eventBus, EVENTS } from './EventBus.js';

/** Tần số nốt nhạc chuẩn (Hz) phục vụ tổng hợp chiptune */
const NOTES = {
  REST: 0,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, Bb3: 233.08, B3: 246.94,
  C4: 261.63, Db4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, Ab4: 415.30, A4: 440.00, Bb4: 466.16, B4: 493.88,
  C5: 523.25, Db5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77,
  C6: 1046.50
};

/** Giai điệu nhạc nền 8-bit cho 3 bối cảnh */
const BGM_TRACKS = {
  overworld: {
    tempoMs: 155,
    melody: [
      NOTES.E5, NOTES.E5, NOTES.REST, NOTES.E5, NOTES.REST, NOTES.C5, NOTES.E5, NOTES.REST,
      NOTES.G5, NOTES.REST, NOTES.REST, NOTES.REST, NOTES.G4, NOTES.REST, NOTES.REST, NOTES.REST,
      NOTES.C5, NOTES.REST, NOTES.REST, NOTES.G4, NOTES.REST, NOTES.REST, NOTES.E4, NOTES.REST,
      NOTES.REST, NOTES.A4, NOTES.REST, NOTES.B4, NOTES.REST, NOTES.Bb4, NOTES.A4, NOTES.REST,
      NOTES.G4, NOTES.E5, NOTES.G5, NOTES.A5, NOTES.REST, NOTES.F5, NOTES.G5, NOTES.REST,
      NOTES.E5, NOTES.REST, NOTES.C5, NOTES.D5, NOTES.B4, NOTES.REST, NOTES.REST, NOTES.REST
    ],
    bass: [
      NOTES.D3, NOTES.D3, NOTES.REST, NOTES.D3, NOTES.REST, NOTES.D3, NOTES.D3, NOTES.REST,
      NOTES.G3, NOTES.REST, NOTES.REST, NOTES.REST, NOTES.G3, NOTES.REST, NOTES.REST, NOTES.REST,
      NOTES.G3, NOTES.REST, NOTES.REST, NOTES.E3, NOTES.REST, NOTES.REST, NOTES.C3, NOTES.REST,
      NOTES.REST, NOTES.F3, NOTES.REST, NOTES.G3, NOTES.REST, NOTES.F3, NOTES.F3, NOTES.REST,
      NOTES.E3, NOTES.C4, NOTES.E3, NOTES.F3, NOTES.REST, NOTES.D3, NOTES.E3, NOTES.REST,
      NOTES.C3, NOTES.REST, NOTES.A3, NOTES.B3, NOTES.G3, NOTES.REST, NOTES.REST, NOTES.REST
    ]
  },
  underground: {
    tempoMs: 170,
    melody: [
      NOTES.C4, NOTES.C5, NOTES.A3, NOTES.A4, NOTES.Bb3, NOTES.Bb4, NOTES.REST, NOTES.REST,
      NOTES.REST, NOTES.REST, NOTES.REST, NOTES.REST, NOTES.C4, NOTES.C5, NOTES.A3, NOTES.A4,
      NOTES.Bb4, NOTES.A4, NOTES.REST, NOTES.REST, NOTES.F3, NOTES.F4, NOTES.D3, NOTES.D4,
      NOTES.Eb4, NOTES.D4, NOTES.REST, NOTES.REST, NOTES.G4, NOTES.Fs4, NOTES.F4, NOTES.Eb4
    ],
    bass: [
      NOTES.C3, NOTES.REST, NOTES.A3, NOTES.REST, NOTES.G3, NOTES.REST, NOTES.REST, NOTES.REST,
      NOTES.C3, NOTES.REST, NOTES.G3, NOTES.REST, NOTES.C3, NOTES.REST, NOTES.A3, NOTES.REST,
      NOTES.F3, NOTES.REST, NOTES.D3, NOTES.REST, NOTES.F3, NOTES.REST, NOTES.D3, NOTES.REST,
      NOTES.G3, NOTES.REST, NOTES.G3, NOTES.REST, NOTES.C3, NOTES.REST, NOTES.G3, NOTES.REST
    ]
  },
  castle: {
    tempoMs: 135,
    melody: [
      NOTES.D4, NOTES.Fs4, NOTES.A4, NOTES.Fs4, NOTES.D4, NOTES.Fs4, NOTES.A4, NOTES.Fs4,
      NOTES.Eb4, NOTES.G4, NOTES.Bb4, NOTES.G4, NOTES.Eb4, NOTES.G4, NOTES.Bb4, NOTES.G4,
      NOTES.D4, NOTES.F4, NOTES.Ab4, NOTES.F4, NOTES.D4, NOTES.F4, NOTES.Ab4, NOTES.F4,
      NOTES.C4, NOTES.E4, NOTES.G4, NOTES.E4, NOTES.A4, NOTES.G4, NOTES.F4, NOTES.E4
    ],
    bass: [
      NOTES.D3, NOTES.REST, NOTES.A3, NOTES.REST, NOTES.D3, NOTES.REST, NOTES.A3, NOTES.REST,
      NOTES.Eb4, NOTES.REST, NOTES.G3, NOTES.REST, NOTES.Eb4, NOTES.REST, NOTES.G3, NOTES.REST,
      NOTES.D3, NOTES.REST, NOTES.F3, NOTES.REST, NOTES.D3, NOTES.REST, NOTES.F3, NOTES.REST,
      NOTES.C3, NOTES.REST, NOTES.E3, NOTES.REST, NOTES.A3, NOTES.REST, NOTES.G3, NOTES.REST
    ]
  }
};

/**
 * Lớp quản lý toàn bộ âm thanh 8-bit qua Web Audio API.
 */
export class AudioManager {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    /** @type {GainNode | null} */
    this.bgmGain = null;
    /** @type {GainNode | null} */
    this.sfxGain = null;

    this.bgmVolume = 0.4;
    this.sfxVolume = 0.7;
    this.muted = false;

    this.bgmTimer = null;
    this.bgmStep = 0;
    this.currentTheme = null;

    eventBus.on(EVENTS.SFX_PLAY, (sfxName) => this.playSFX(sfxName));
  }

  /**
   * Khởi tạo AudioContext sau tương tác người dùng đầu tiên.
   */
  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();

      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.bgmGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  /**
   * Cập nhật mức gain thực tế cho kênh BGM và SFX.
   */
  applyVolumes() {
    if (!this.ctx || !this.bgmGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.bgmGain.gain.setTargetAtTime(this.muted ? 0 : this.bgmVolume * 0.22, now, 0.02);
    this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume * 0.35, now, 0.02);
  }

  /**
   * Thiết lập âm lượng nhạc nền (0.0 -> 1.0).
   * @param {number} value
   */
  setBgmVolume(value) {
    this.bgmVolume = Math.max(0, Math.min(1, Number(value)));
    this.applyVolumes();
  }

  /**
   * Thiết lập âm lượng hiệu ứng (0.0 -> 1.0).
   * @param {number} value
   */
  setSfxVolume(value) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(value)));
    this.applyVolumes();
  }

  /**
   * Bật hoặc tắt tiếng toàn cục.
   * @param {boolean} isMuted
   */
  setMuted(isMuted) {
    this.muted = Boolean(isMuted);
    this.applyVolumes();
  }

  /**
   * Bắt đầu phát nhạc nền 8-bit theo chủ đề màn chơi.
   * @param {'overworld' | 'underground' | 'castle'} theme
   */
  startBGM(theme = 'overworld') {
    const track = BGM_TRACKS[theme] || BGM_TRACKS.overworld;
    if (this.currentTheme === theme && this.bgmTimer !== null) return;

    this.stopBGM();
    this.currentTheme = theme;
    this.bgmStep = 0;

    this.bgmTimer = window.setInterval(() => {
      if (this.muted || this.bgmVolume <= 0) return;
      if (!this.ctx || this.ctx.state !== 'running') return;

      const idx = this.bgmStep % track.melody.length;
      const leadFreq = track.melody[idx];
      const bassFreq = track.bass[idx % track.bass.length];
      const dur = (track.tempoMs / 1000) * 0.85;

      if (leadFreq > 0) {
        this.playTone(leadFreq, dur, 'square', this.bgmGain, 0.5);
      }
      if (bassFreq > 0) {
        this.playTone(bassFreq, dur, 'triangle', this.bgmGain, 0.6);
      }

      this.bgmStep += 1;
    }, track.tempoMs);
  }

  /**
   * Dừng nhạc nền hiện tại.
   */
  stopBGM() {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.currentTheme = null;
  }

  /**
   * Phát một nốt âm thanh cơ bản.
   * @param {number} freq - Tần số (Hz).
   * @param {number} duration - Thời lượng (giây).
   * @param {OscillatorType} type - Dạng sóng ('square', 'triangle', 'sawtooth', 'sine').
   * @param {GainNode} targetGain - Kênh đích (bgmGain hoặc sfxGain).
   * @param {number} [volume=1] - Độ lớn tương đối.
   * @param {number} [delay=0] - Độ trễ khởi phát (giây).
   */
  playTone(freq, duration, type, targetGain, volume = 1, delay = 0) {
    if (!this.ctx || !targetGain) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    env.gain.setValueAtTime(0.001, start);
    env.gain.linearRampToValueAtTime(volume, start + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, start + duration);

    osc.connect(env);
    env.connect(targetGain);

    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  /**
   * Phát hiệu ứng âm thanh (SFX) theo tên.
   * @param {string} name - Tên hiệu ứng ('jump', 'coin', 'stomp', 'powerup', 'fireball', 'brick', 'hurt', 'gameover', 'victory', 'achievement', 'click').
   */
  playSFX(name) {
    if (this.muted || this.sfxVolume <= 0) return;
    if (!this.ensureContext()) return;

    const now = this.ctx.currentTime;

    switch (name) {
      case 'jump': {
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(620, now + 0.16);
        env.gain.setValueAtTime(0.45, now);
        env.gain.exponentialRampToValueAtTime(0.01, now + 0.17);
        osc.connect(env);
        env.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.18);
        break;
      }
      case 'coin':
        this.playTone(NOTES.B5, 0.08, 'square', this.sfxGain, 0.6, 0);
        this.playTone(NOTES.E5 * 2, 0.22, 'square', this.sfxGain, 0.6, 0.07);
        break;
      case 'stomp':
        this.playTone(180, 0.06, 'sawtooth', this.sfxGain, 0.7, 0);
        this.playTone(110, 0.09, 'square', this.sfxGain, 0.5, 0.05);
        break;
      case 'brick':
        this.playTone(140, 0.05, 'sawtooth', this.sfxGain, 0.65, 0);
        this.playTone(95, 0.08, 'square', this.sfxGain, 0.65, 0.04);
        break;
      case 'fireball':
        this.playTone(760, 0.05, 'sawtooth', this.sfxGain, 0.5, 0);
        this.playTone(440, 0.07, 'square', this.sfxGain, 0.45, 0.04);
        break;
      case 'powerup':
        [NOTES.C4, NOTES.E4, NOTES.G4, NOTES.C5, NOTES.E5, NOTES.G5].forEach((n, i) => {
          this.playTone(n, 0.09, 'square', this.sfxGain, 0.55, i * 0.06);
        });
        break;
      case 'hurt':
        [NOTES.G4, NOTES.Eb4, NOTES.C4].forEach((n, i) => {
          this.playTone(n, 0.1, 'sawtooth', this.sfxGain, 0.6, i * 0.08);
        });
        break;
      case 'gameover':
        [NOTES.C5, NOTES.G4, NOTES.E4, NOTES.A4, NOTES.B4, NOTES.A4, NOTES.Ab4, NOTES.Bb4, NOTES.Ab4, NOTES.G4].forEach((n, i) => {
          this.playTone(n, 0.16, 'triangle', this.sfxGain, 0.7, i * 0.13);
        });
        break;
      case 'victory':
        [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6, NOTES.G5, NOTES.C6].forEach((n, i) => {
          this.playTone(n, i === 5 ? 0.4 : 0.12, 'square', this.sfxGain, 0.6, i * 0.12);
        });
        break;
      case 'achievement':
        [NOTES.G4, NOTES.B4, NOTES.D5, NOTES.G5].forEach((n, i) => {
          this.playTone(n, 0.14, 'triangle', this.sfxGain, 0.7, i * 0.09);
        });
        break;
      case 'click':
      default:
        this.playTone(520, 0.04, 'square', this.sfxGain, 0.35, 0);
        break;
    }
  }
}

/** Singleton AudioManager */
export const audioManager = new AudioManager();
