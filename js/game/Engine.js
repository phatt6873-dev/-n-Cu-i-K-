/**
 * @file Engine.js
 * @description Lõi Game Engine chuẩn hóa theo cơ chế Super Mario Bros (NES):
 * - Fixed-timestep 60Hz, nhảy tăng lực theo tốc độ chạy, ngồi xuống (crouch), trượt phanh (skid).
 * - Khối ? nhấp nháy, vật phẩm trồi lên mượt mà, húc gạch hạ quái đứng trên gạch.
 * - Combo dẫm quái (100→200→400→800→1000→1UP), 100 Xu = +1UP.
 * - Rùa Koopa quay đầu ở mép vực, rút mai, tỉnh lại sau 6s, đá mai trượt hạ quái.
 * - Tuột cột cờ, hạ lá cờ đỏ, đi bộ vào Lâu đài pixel & bắn pháo hoa chiến thắng.
 */

import { eventBus, EVENTS } from '../core/EventBus.js';
import { storage, CHARACTERS } from '../core/Storage.js';
import { audioManager } from '../core/AudioManager.js';
import { TILE_SIZE, LEVEL_ROWS, TILE_CHARS, LEVEL_THEMES, getOfficialLevelById } from './Levels.js';
import { ParticleSystem } from './Particles.js';
import { Player, Goomba, Koopa, MovingPlatform, Fireball, Item } from './Entities.js';

const GRAVITY = 1280;
const MAX_FALL_SPEED = 640;
const FIXED_DT = 1 / 60;
const STOMP_COMBO_SCORES = [100, 200, 400, 800, 1000];

// Nạp sẵn ảnh nền pixel Vương quốc Nấm Hoàng hôn (đồng bộ với ảnh nền Trang chủ)
const THEME_BG_CACHE = {};
function getThemeBgImage(theme) {
  const key = theme === 'underground' ? 'underground' : 'overworld';
  if (!THEME_BG_CACHE[key]) {
    const img = new Image();
    img.src = key === 'underground' ? './assets/featured-mario-bg.jpg' : './assets/hero-mario-bg1.jpg';
    THEME_BG_CACHE[key] = img;
  }
  return THEME_BG_CACHE[key];
}

/**
 * Lớp điều phối toàn bộ vòng lặp game trên Canvas 2D.
 */
export class GameEngine {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.viewWidth = canvas.width;
    this.viewHeight = canvas.height;

    this.particles = new ParticleSystem();

    this.input = { left: false, right: false, jump: false, down: false, run: false };
    this.jumpJustPressed = false;
    this.runJustPressed = false;

    this.rafId = null;
    this.lastTime = 0;
    this.accumulator = 0;
    this.worldTimer = 0;
    this.state = 'idle'; // 'idle' | 'playing' | 'paused' | 'flagpole' | 'victory' | 'gameover'

    this.level = null;
    this.tiles = [];
    this.bumpedBlocks = new Map();
    this.themePalette = LEVEL_THEMES.overworld;

    /** @type {Player | null} */
    this.player = null;
    this.enemies = [];
    this.platforms = [];
    this.fireballs = [];
    this.items = [];

    this.flagX = 0;
    this.flagTopY = 0;
    this.flagBottomY = 0;
    this.flagRibbonY = 0;
    this.castleX = 0;

    this.cameraX = 0;
    this.score = 0;
    this.coins = 0;
    this.lives = 3;
    this.timeLeft = 300;
    this.timeElapsed = 0;
    this.deathsInLevel = 0;
    this.spawnPoint = { x: 64, y: 320 };
    this.victoryPhase = 'slide';
    this.victoryTimer = 0;
    this.hudSyncTimer = 0;
    this.playTimeBuffer = 0;

    this.bindInputListeners();

    // Đồng bộ ngay nhân vật (Mario / Luigi / Toad) khi người chơi đổi nhân vật giữa ván
    eventBus.on(EVENTS.PROFILE_UPDATED, (profile) => {
      if (this.player && profile && profile.character) {
        this.player.charConfig = CHARACTERS[profile.character] || CHARACTERS.mario;
        this.emitHUD();
        this.render();
      }
    });
  }

  bindInputListeners() {
    this.onKeyDown = (e) => {
      if (this.state !== 'playing' && this.state !== 'paused') return;
      // Không chặn khi người dùng đang gõ trong input/modal
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      const keys = storage.getSettings().keybindings;

      if (e.code === keys.pause || e.code === 'Escape') {
        e.preventDefault();
        this.togglePause();
        return;
      }

      if (this.state !== 'playing') return;

      if (e.code === keys.left || e.code === 'KeyA') {
        e.preventDefault();
        this.input.left = true;
      } else if (e.code === keys.right || e.code === 'KeyD') {
        e.preventDefault();
        this.input.right = true;
      } else if (e.code === keys.down || e.code === 'KeyS') {
        e.preventDefault();
        this.input.down = true;
      } else if (e.code === keys.jump || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!this.input.jump) this.jumpJustPressed = true;
        this.input.jump = true;
      } else if (e.code === keys.run || e.code === 'ShiftRight' || e.code === 'KeyJ') {
        e.preventDefault();
        if (!this.input.run) this.runJustPressed = true;
        this.input.run = true;
      }
    };

    this.onKeyUp = (e) => {
      const keys = storage.getSettings().keybindings;
      if (e.code === keys.left || e.code === 'KeyA') this.input.left = false;
      if (e.code === keys.right || e.code === 'KeyD') this.input.right = false;
      if (e.code === keys.down || e.code === 'KeyS') this.input.down = false;
      if (e.code === keys.jump || e.code === 'ArrowUp' || e.code === 'KeyW') this.input.jump = false;
      if (e.code === keys.run || e.code === 'ShiftRight' || e.code === 'KeyJ') this.input.run = false;
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  setTouchAction(action, pressed) {
    audioManager.ensureContext();
    if (action === 'jump' && pressed && !this.input.jump) this.jumpJustPressed = true;
    if (action === 'run' && pressed && !this.input.run) this.runJustPressed = true;
    this.input[action] = pressed;
  }

  loadLevel(levelOrId) {
    const levelData = typeof levelOrId === 'string' ? getOfficialLevelById(levelOrId) : levelOrId;
    this.level = levelData;
    this.themePalette = LEVEL_THEMES[levelData.theme] || LEVEL_THEMES.overworld;
    this.timeLimit = levelData.timeLimit || 300;
    this.timeLeft = this.timeLimit;
    this.timeElapsed = 0;
    this.score = 0;
    this.coins = 0;
    this.lives = levelData.lives || 3;
    this.deathsInLevel = 0;
    this.victoryTimer = 0;
    this.victoryPhase = 'slide';

    if (levelData.isCustom) {
      storage.incrementStats({ customPlayed: 1 });
    }

    this.parseLevelGrid(levelData.grid);
    this.resetInput();
    this.state = 'playing';

    audioManager.ensureContext();
    audioManager.startBGM(levelData.theme || 'overworld');
    this.emitHUD();
    this.startLoop();
  }

  parseLevelGrid(grid) {
    this.tiles = [];
    this.bumpedBlocks.clear();
    this.enemies = [];
    this.platforms = [];
    this.fireballs = [];
    this.items = [];
    this.particles.clear();

    this.spawnPoint = { x: 64, y: 320 };
    const cols = grid[0].length;
    this.flagX = (cols - 9) * TILE_SIZE;
    this.flagTopY = 3 * TILE_SIZE;
    this.flagBottomY = (LEVEL_ROWS - 2) * TILE_SIZE;

    for (let r = 0; r < LEVEL_ROWS; r++) {
      const rowStr = grid[r] || '.'.repeat(cols);
      const tileRow = [];
      for (let c = 0; c < rowStr.length; c++) {
        const ch = rowStr[c];
        const px = c * TILE_SIZE;
        const py = r * TILE_SIZE;

        if (ch === TILE_CHARS.SPAWN) {
          this.spawnPoint = { x: px, y: py };
          tileRow.push(TILE_CHARS.EMPTY);
        } else if (ch === TILE_CHARS.GOOMBA) {
          this.enemies.push(new Goomba(px, py));
          tileRow.push(TILE_CHARS.EMPTY);
        } else if (ch === TILE_CHARS.KOOPA) {
          this.enemies.push(new Koopa(px, py));
          tileRow.push(TILE_CHARS.EMPTY);
        } else if (ch === TILE_CHARS.PLATFORM) {
          this.platforms.push(new MovingPlatform(px, py));
          tileRow.push(TILE_CHARS.EMPTY);
        } else if (ch === TILE_CHARS.COIN) {
          this.items.push(new Item(px, py, 'coin'));
          tileRow.push(TILE_CHARS.EMPTY);
        } else if (ch === TILE_CHARS.FLAG) {
          this.flagX = px;
          this.flagBottomY = Math.min((LEVEL_ROWS - 2) * TILE_SIZE, py + TILE_SIZE);
          this.flagTopY = Math.max(TILE_SIZE * 2, this.flagBottomY - TILE_SIZE * 8);
          tileRow.push(TILE_CHARS.EMPTY);
        } else {
          tileRow.push(ch);
        }
      }
      this.tiles.push(tileRow);
    }

    this.flagRibbonY = this.flagTopY + 10;
    this.castleX = Math.min((cols - 5) * TILE_SIZE, this.flagX + TILE_SIZE * 4);
    this.spawnPlayer();
  }

  spawnPlayer() {
    const profile = storage.getProfile();
    const charConfig = CHARACTERS[profile.character] || CHARACTERS.mario;
    this.player = new Player(this.spawnPoint.x, this.spawnPoint.y, charConfig);
    this.cameraX = Math.max(0, this.player.x - 180);
  }

  startLoop() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.lastTime = performance.now();
    this.accumulator = 0;

    const tick = (now) => {
      const frameDt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;

      if (this.state === 'playing' || this.state === 'flagpole' || this.state === 'victory') {
        this.accumulator += frameDt;
        while (this.accumulator >= FIXED_DT) {
          this.update(FIXED_DT);
          this.accumulator -= FIXED_DT;
        }
      }

      this.render();
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.state = 'idle';
    this.resetInput();
    audioManager.stopBGM();
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      audioManager.stopBGM();
      eventBus.emit(EVENTS.GAME_PAUSE, this.getSessionSnapshot());
    } else if (this.state === 'paused') {
      this.state = 'playing';
      audioManager.startBGM(this.level ? this.level.theme : 'overworld');
      eventBus.emit(EVENTS.GAME_RESUME);
    }
  }

  restart() {
    if (this.level) this.loadLevel(this.level);
  }

  resetInput() {
    this.input = { left: false, right: false, jump: false, down: false, run: false };
    this.jumpJustPressed = false;
    this.runJustPressed = false;
  }

  update(dt) {
    if (!this.player) return;
    this.worldTimer += dt;
    this.particles.update(dt);

    for (const [key, offset] of this.bumpedBlocks.entries()) {
      const next = offset + 58 * dt;
      if (next >= 0) this.bumpedBlocks.delete(key);
      else this.bumpedBlocks.set(key, next);
    }

    // Hoạt ảnh tuột cột cờ & đi vào lâu đài chuẩn Super Mario Bros
    if (this.state === 'flagpole') {
      this.updateFlagpoleSequence(dt);
      return;
    }

    if (this.state === 'victory') {
      this.victoryTimer += dt;
      if (Math.random() < 0.08) {
        this.particles.spawnFirework(this.castleX + 48 + (Math.random() - 0.5) * 140, 75 + Math.random() * 90);
      }
      return;
    }

    // Đếm ngược thời gian màn chơi
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.timeElapsed += dt;
    this.playTimeBuffer += dt;
    if (this.playTimeBuffer >= 5) {
      storage.incrementStats({ totalPlayTime: Math.floor(this.playTimeBuffer) });
      this.playTimeBuffer -= Math.floor(this.playTimeBuffer);
    }
    if (this.timeLeft <= 0 && !this.player.dead) {
      this.handlePlayerDeath();
    }

    for (const plat of this.platforms) plat.update(dt);

    this.updatePlayer(dt);
    this.updateEnemies(dt);
    this.updateFireballs(dt);
    this.updateItems(dt);
    this.updateCamera();

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.1) {
      this.hudSyncTimer = 0;
      this.emitHUD();
    }

    this.jumpJustPressed = false;
    this.runJustPressed = false;
  }

  /**
   * Chuỗi hoạt ảnh tuột cột cờ → hạ cờ → đi bộ vào cửa lâu đài.
   * @param {number} dt
   */
  updateFlagpoleSequence(dt) {
    const p = this.player;
    p.animTimer += dt;

    if (this.victoryPhase === 'slide') {
      const targetPlayerY = this.flagBottomY - p.height;
      const targetFlagY = this.flagBottomY - 38;
      p.x = this.flagX + 4;
      p.facing = 1;
      p.y = Math.min(targetPlayerY, p.y + 190 * dt);
      this.flagRibbonY = Math.min(targetFlagY, this.flagRibbonY + 190 * dt);

      if (p.y >= targetPlayerY && this.flagRibbonY >= targetFlagY) {
        this.victoryPhase = 'walk';
        p.x = this.flagX + 24;
      }
    } else if (this.victoryPhase === 'walk') {
      p.vx = 115;
      p.onGround = true;
      p.x += p.vx * dt;
      this.updateCamera();

      if (p.x >= this.castleX + 42 || p.x >= this.tiles[0].length * TILE_SIZE - TILE_SIZE) {
        this.completeVictory();
      }
    }
  }

  updatePlayer(dt) {
    const p = this.player;
    p.animTimer += dt;
    if (p.invincibleTimer > 0) p.invincibleTimer -= dt;
    if (p.starTimer > 0) p.starTimer -= dt;
    if (p.fireCooldown > 0) p.fireCooldown -= dt;

    if (p.dead) {
      p.vy += GRAVITY * dt;
      p.y += p.vy * dt;
      if (p.y > this.viewHeight + 80) this.finishDeathSequence();
      return;
    }

    // Tư thế ngồi xuống khi đang trên mặt đất và là Big/Fire Mario
    if (p.onGround && this.input.down && p.powerState !== 'small') {
      p.setCrouch(true);
    } else if (!this.input.down && p.crouching) {
      // Chỉ đứng dậy nếu không vướng trần gạch
      const headRow = Math.floor((p.y - 16) / TILE_SIZE);
      const colL = Math.floor((p.x + 2) / TILE_SIZE);
      const colR = Math.floor((p.x + p.width - 2) / TILE_SIZE);
      if (!this.isSolidTile(this.getTile(colL, headRow)) && !this.isSolidTile(this.getTile(colR, headRow))) {
        p.setCrouch(false);
      }
    }

    const maxSpeed = (this.input.run ? 280 : 195) * p.charConfig.speedMult;
    const accel = p.onGround ? 1500 : 980;
    const friction = p.onGround ? 1250 : 160;

    p.skidding = false;
    if (!p.crouching && this.input.left) {
      if (p.vx > 95 && p.onGround) {
        p.skidding = true;
        this.spawnBrakeDust(p);
      }
      p.vx = Math.max(-maxSpeed, p.vx - accel * dt);
      p.facing = -1;
    } else if (!p.crouching && this.input.right) {
      if (p.vx < -95 && p.onGround) {
        p.skidding = true;
        this.spawnBrakeDust(p);
      }
      p.vx = Math.min(maxSpeed, p.vx + accel * dt);
      p.facing = 1;
    } else {
      if (Math.abs(p.vx) <= friction * dt) p.vx = 0;
      else p.vx -= Math.sign(p.vx) * friction * dt;
    }

    // Bụi chạy tốc độ cao
    if (p.onGround && Math.abs(p.vx) > 215 && !p.crouching) {
      p.dustTimer += dt;
      if (p.dustTimer > 0.14) {
        p.dustTimer = 0;
        this.particles.spawnDust(p.x + p.width / 2, p.y + p.height, 2);
      }
    }

    // Coyote Time & Jump Buffer + tăng lực nhảy nhẹ khi chạy đà tốc độ cao (chuẩn NES!)
    if (p.onGround) {
      p.coyoteTimer = 0.1;
      p.stompCombo = 0;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }

    if (this.jumpJustPressed) p.jumpBufferTimer = 0.12;
    else p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);

    if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
      const sprintBonus = Math.abs(p.vx) > 210 ? 1.06 : 1.0;
      p.vy = -615 * p.charConfig.jumpMult * sprintBonus;
      p.onGround = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
      audioManager.playSFX('jump');
      this.particles.spawnDust(p.x + p.width / 2, p.y + p.height, 4);
    }

    if (!this.input.jump && p.vy < -260) {
      p.vy *= 0.9;
    }

    // Bắn cầu lửa khi có Hoa lửa
    if (this.runJustPressed && p.powerState === 'fire' && p.fireCooldown <= 0 && this.fireballs.length < 3) {
      const fx = p.facing > 0 ? p.x + p.width : p.x - 10;
      this.fireballs.push(new Fireball(fx, p.y + 12, p.facing));
      p.fireCooldown = 0.26;
      audioManager.playSFX('fireball');
    }

    // Trọng lực bất đối xứng kiểu Mario
    const activeGravity = p.vy < 0 && this.input.jump ? GRAVITY * 0.9 : GRAVITY;
    p.vy = Math.min(MAX_FALL_SPEED, p.vy + activeGravity * dt);

    // Di chuyển trục X
    p.x += p.vx * dt;
    if (p.x < 0) {
      p.x = 0;
      p.vx = 0;
    }
    const maxWorldX = this.tiles[0].length * TILE_SIZE - p.width;
    if (p.x > maxWorldX) p.x = maxWorldX;
    this.resolveTileCollisionX(p);

    // Di chuyển trục Y
    p.onGround = false;
    p.y += p.vy * dt;
    this.resolveTileCollisionY(p, true);

    // Đứng trên bệ di chuyển
    for (const plat of this.platforms) {
      const prevBottom = p.y + p.height - p.vy * dt;
      if (
        p.vy >= 0 &&
        p.x + p.width > plat.x + 2 &&
        p.x < plat.x + plat.width - 2 &&
        prevBottom <= plat.y + 10 &&
        p.y + p.height >= plat.y
      ) {
        p.y = plat.y - p.height;
        p.vy = 0;
        p.onGround = true;
        p.x += plat.x - plat.prevX;
      }
    }

    // Rơi xuống vực hoặc dung nham
    if (p.y > this.viewHeight + 32) {
      this.handlePlayerDeath();
      return;
    }

    // Chạm hoặc nhảy vượt qua cột cờ về đích (chuẩn NES: nhảy cao qua đỉnh vẫn tính chạm đỉnh cột cờ!)
    if (p.x + p.width >= this.flagX + 6) {
      this.startFlagpoleSequence();
    }
  }

  spawnBrakeDust(p) {
    p.dustTimer += 0.05;
    if (p.dustTimer > 0.1) {
      p.dustTimer = 0;
      this.particles.spawnDust(p.x + p.width / 2, p.y + p.height, 2);
    }
  }

  updateEnemies(dt) {
    const p = this.player;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      if (!enemy.active) {
        this.enemies.splice(i, 1);
        continue;
      }
      enemy.animTimer += dt;

      // Hiệu ứng văng lật ngược rơi xuống vực
      if (enemy.flipped) {
        enemy.vy += GRAVITY * dt;
        enemy.x += enemy.vx * dt;
        enemy.y += enemy.vy * dt;
        if (enemy.y > this.viewHeight + 80) enemy.active = false;
        continue;
      }

      if (Math.abs(enemy.x - this.cameraX) > this.viewWidth + 280) continue;

      if (enemy instanceof Goomba && enemy.squished) {
        enemy.squishTimer -= dt;
        if (enemy.squishTimer <= 0) enemy.active = false;
        continue;
      }

      if (enemy instanceof Koopa) {
        if (enemy.shellKickCooldown > 0) enemy.shellKickCooldown -= dt;
        if (enemy.state === 'shell' && enemy.shellWakeTimer > 0) {
          enemy.shellWakeTimer -= dt;
          if (enemy.shellWakeTimer <= 0) enemy.wakeUp();
        }
      }

      enemy.vy = Math.min(MAX_FALL_SPEED, enemy.vy + GRAVITY * dt);
      enemy.x += enemy.vx * dt;

      if (this.resolveTileCollisionX(enemy)) {
        enemy.vx = -enemy.vx;
      }

      enemy.y += enemy.vy * dt;
      this.resolveTileCollisionY(enemy, false);

      // Rùa Koopa đi bộ tự quay đầu ở mép vực để không tự rơi mất
      if (enemy instanceof Koopa && enemy.state === 'walk' && enemy.onGround) {
        const aheadX = enemy.vx > 0 ? enemy.x + enemy.width + 4 : enemy.x - 4;
        const aheadCol = Math.floor(aheadX / TILE_SIZE);
        const footRow = Math.floor((enemy.y + enemy.height + 4) / TILE_SIZE);
        if (!this.isSolidTile(this.getTile(aheadCol, footRow))) {
          enemy.vx = -enemy.vx;
        }
      }

      if (enemy.y > this.viewHeight + 60) {
        enemy.active = false;
        continue;
      }

      // Quái đi bộ đụng nhau tự quay đầu; mai rùa trượt tông văng quái khác
      for (let j = i - 1; j >= 0; j--) {
        const other = this.enemies[j];
        if (!other.active || other.flipped || (other instanceof Goomba && other.squished)) continue;
        if (!enemy.intersects(other)) continue;

        if (enemy instanceof Koopa && enemy.state === 'slide') {
          other.knockOut(Math.sign(enemy.vx));
          this.addScore(200, other.x, other.y);
          storage.incrementStats({ totalEnemies: 1 });
          audioManager.playSFX('stomp');
        } else if (other instanceof Koopa && other.state === 'slide') {
          enemy.knockOut(Math.sign(other.vx));
          this.addScore(200, enemy.x, enemy.y);
          storage.incrementStats({ totalEnemies: 1 });
          audioManager.playSFX('stomp');
        } else {
          enemy.vx = -enemy.vx;
          other.vx = -other.vx;
        }
      }

      // Va chạm Player <-> Quái
      if (!p.dead && !enemy.flipped && p.intersects(enemy)) {
        if (p.starTimer > 0) {
          enemy.knockOut(p.facing);
          this.addScore(200, enemy.x, enemy.y);
          storage.incrementStats({ totalEnemies: 1 });
          audioManager.playSFX('stomp');
          this.particles.spawnFireSpark(enemy.x + 14, enemy.y + 14);
          continue;
        }

        // Độ dung sai stomp chuẩn Mario: đang rơi xuống & chân ở trên 72% chiều cao quái
        const isStomp = p.vy > 0 && p.y + p.height <= enemy.y + enemy.height * 0.75;

        if (enemy instanceof Koopa && enemy.state === 'shell' && enemy.shellKickCooldown <= 0) {
          const kickDir = p.x + p.width / 2 < enemy.x + enemy.width / 2 ? 1 : -1;
          enemy.kickShell(kickDir);
          audioManager.playSFX('stomp');
          continue;
        }

        if (isStomp) {
          p.vy = this.input.jump ? -460 : -340;
          audioManager.playSFX('stomp');

          if (enemy instanceof Goomba) {
            enemy.squish();
            this.awardStompCombo(enemy.x, enemy.y);
            storage.incrementStats({ totalEnemies: 1 });
          } else if (enemy instanceof Koopa) {
            if (enemy.state === 'walk') {
              enemy.enterShell();
              this.awardStompCombo(enemy.x, enemy.y);
              storage.incrementStats({ totalEnemies: 1 });
            } else if (enemy.state === 'slide') {
              enemy.enterShell();
            }
          }
        } else {
          if (enemy instanceof Koopa && enemy.shellKickCooldown > 0) continue;
          const hurtResult = p.takeDamage();
          if (hurtResult === 'shrunk') {
            audioManager.playSFX('hurt');
            this.emitHUD();
          } else if (hurtResult === 'died') {
            this.handlePlayerDeath();
          }
        }
      }
    }
  }

  /**
   * Thưởng điểm combo khi dẫm liên tiếp nhiều quái không chạm đất (100→200→400→800→1000→1UP).
   */
  awardStompCombo(x, y) {
    const p = this.player;
    if (p.stompCombo >= STOMP_COMBO_SCORES.length) {
      this.lives += 1;
      this.particles.spawnFloatingText(x + 14, y, '1UP!', '#22c55e');
      audioManager.playSFX('powerup');
    } else {
      const pts = STOMP_COMBO_SCORES[p.stompCombo];
      this.addScore(pts, x + 14, y, '#fbd000');
    }
    p.stompCombo += 1;
  }

  updateFireballs(dt) {
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const fb = this.fireballs[i];
      fb.life -= dt;
      if (fb.life <= 0) {
        this.fireballs.splice(i, 1);
        continue;
      }

      fb.vy = Math.min(MAX_FALL_SPEED, fb.vy + GRAVITY * 0.85 * dt);
      fb.x += fb.vx * dt;
      if (this.resolveTileCollisionX(fb)) {
        this.particles.spawnFireSpark(fb.x, fb.y);
        this.fireballs.splice(i, 1);
        continue;
      }

      fb.y += fb.vy * dt;
      const hitY = this.resolveTileCollisionY(fb, false);
      if (hitY) {
        if (fb.onGround) {
          fb.vy = -275;
        } else {
          this.particles.spawnFireSpark(fb.x, fb.y);
          this.fireballs.splice(i, 1);
          continue;
        }
      }

      for (const enemy of this.enemies) {
        if (enemy.active && !enemy.flipped && !(enemy instanceof Goomba && enemy.squished) && fb.intersects(enemy)) {
          enemy.knockOut(Math.sign(fb.vx));
          this.fireballs.splice(i, 1);
          this.particles.spawnFireSpark(enemy.x + 14, enemy.y + 14);
          this.addScore(200, enemy.x, enemy.y);
          storage.incrementStats({ totalEnemies: 1 });
          audioManager.playSFX('stomp');
          break;
        }
      }
    }
  }

  updateItems(dt) {
    const p = this.player;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.animTimer += dt;

      // Hoạt ảnh trồi mượt lên từ khối ? chuẩn Mario NES
      if (item.emerging) {
        item.y -= 54 * dt;
        if (item.y <= item.emergeTargetY) {
          item.y = item.emergeTargetY;
          item.emerging = false;
        }
        continue;
      }

      if (item.itemType === 'mushroom' || item.itemType === 'star') {
        item.vy = Math.min(MAX_FALL_SPEED, item.vy + GRAVITY * dt);
        item.x += item.vx * dt;
        if (this.resolveTileCollisionX(item)) item.vx = -item.vx;
        item.y += item.vy * dt;
        const hitY = this.resolveTileCollisionY(item, false);
        if (hitY && item.onGround && item.itemType === 'star') {
          item.vy = -320;
        }
      }

      if (!p.dead && p.intersects(item)) {
        if (item.itemType === 'coin') {
          this.collectCoin(item.x + 12, item.y);
        } else if (item.itemType === 'mushroom') {
          p.applyPowerUp('big');
          this.addScore(1000, item.x, item.y, '#22c55e');
          audioManager.playSFX('powerup');
        } else if (item.itemType === 'fireflower') {
          p.applyPowerUp('fire');
          this.addScore(1000, item.x, item.y, '#ff9800');
          audioManager.playSFX('powerup');
        } else if (item.itemType === 'star') {
          p.applyPowerUp('star');
          this.addScore(1000, item.x, item.y, '#00e5ff');
          audioManager.playSFX('powerup');
        }
        this.items.splice(i, 1);
        this.emitHUD();
      }
    }
  }

  /**
   * Thu thập xu: cứ 100 xu tặng ngay +1 mạng (1UP) chuẩn Mario gốc!
   */
  collectCoin(x, y) {
    this.coins += 1;
    storage.incrementStats({ totalCoins: 1 });
    if (this.coins > 0 && this.coins % 100 === 0) {
      this.lives += 1;
      this.particles.spawnFloatingText(x, y, '1UP!', '#22c55e');
      audioManager.playSFX('powerup');
    } else {
      this.addScore(100, x, y, '#fbd000');
      audioManager.playSFX('coin');
    }
  }

  isSolidTile(ch) {
    return (
      ch === TILE_CHARS.GROUND ||
      ch === TILE_CHARS.BRICK ||
      ch === TILE_CHARS.QUESTION ||
      ch === TILE_CHARS.POWER_BLOCK ||
      ch === TILE_CHARS.STAR_BLOCK ||
      ch === TILE_CHARS.PIPE ||
      ch === 'U'
    );
  }

  getTile(col, row) {
    if (row < 0 || row >= LEVEL_ROWS || col < 0 || col >= this.tiles[0].length) return TILE_CHARS.EMPTY;
    return this.tiles[row][col];
  }

  resolveTileCollisionX(entity) {
    let collided = false;
    const topRow = Math.floor((entity.y + 2) / TILE_SIZE);
    const bottomRow = Math.floor((entity.y + entity.height - 2) / TILE_SIZE);

    if (entity.vx > 0) {
      const rightCol = Math.floor((entity.x + entity.width) / TILE_SIZE);
      for (let r = topRow; r <= bottomRow; r++) {
        if (this.isSolidTile(this.getTile(rightCol, r))) {
          entity.x = rightCol * TILE_SIZE - entity.width - 0.01;
          entity.vx = 0;
          collided = true;
          break;
        }
      }
    } else if (entity.vx < 0) {
      const leftCol = Math.floor(entity.x / TILE_SIZE);
      for (let r = topRow; r <= bottomRow; r++) {
        if (this.isSolidTile(this.getTile(leftCol, r))) {
          entity.x = (leftCol + 1) * TILE_SIZE + 0.01;
          entity.vx = 0;
          collided = true;
          break;
        }
      }
    }
    return collided;
  }

  resolveTileCollisionY(entity, isPlayer) {
    let collided = false;
    const leftCol = Math.floor((entity.x + 2) / TILE_SIZE);
    const rightCol = Math.floor((entity.x + entity.width - 2) / TILE_SIZE);

    if (entity.vy >= 0) {
      const bottomRow = Math.floor((entity.y + entity.height) / TILE_SIZE);
      for (let c = leftCol; c <= rightCol; c++) {
        if (this.isSolidTile(this.getTile(c, bottomRow))) {
          entity.y = bottomRow * TILE_SIZE - entity.height;
          entity.vy = 0;
          entity.onGround = true;
          collided = true;
          break;
        }
      }
    } else if (entity.vy < 0) {
      const topRow = Math.floor(entity.y / TILE_SIZE);
      // Chọn ô ở gần tâm đầu Mario nhất khi húc khối gạch (chuẩn NES!)
      const centerCol = Math.floor((entity.x + entity.width / 2) / TILE_SIZE);
      const checkCols = [centerCol, leftCol, rightCol].filter((v, idx, arr) => arr.indexOf(v) === idx);
      for (const c of checkCols) {
        const ch = this.getTile(c, topRow);
        if (this.isSolidTile(ch)) {
          entity.y = (topRow + 1) * TILE_SIZE + 0.01;
          entity.vy = 0;
          collided = true;
          if (isPlayer) this.handleHeadBump(c, topRow, ch);
          break;
        }
      }
    }
    return collided;
  }

  /**
   * Húc khối gạch từ bên dưới: hất văng quái & tự ăn xu nằm trên mặt gạch (cơ chế kinh điển SMB!).
   */
  bumpEntitiesAboveTile(col, row) {
    const bx = col * TILE_SIZE;
    const by = (row - 1) * TILE_SIZE;
    const bumpZone = { x: bx - 4, y: by, width: TILE_SIZE + 8, height: TILE_SIZE + 6 };

    for (const enemy of this.enemies) {
      if (enemy.active && !enemy.flipped && enemy.intersects(bumpZone)) {
        enemy.knockOut(enemy.x < bx ? -1 : 1);
        this.addScore(100, enemy.x, enemy.y);
        storage.incrementStats({ totalEnemies: 1 });
        audioManager.playSFX('stomp');
      }
    }

    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.itemType === 'coin' && item.intersects(bumpZone)) {
        this.collectCoin(item.x + 12, item.y);
        this.particles.spawnPopCoin(item.x, item.y);
        this.items.splice(i, 1);
      }
    }
  }

  handleHeadBump(col, row, ch) {
    const key = `${col},${row}`;
    const px = col * TILE_SIZE;
    const py = row * TILE_SIZE;

    if (ch === TILE_CHARS.BRICK) {
      this.bumpEntitiesAboveTile(col, row);
      if (this.player.powerState !== 'small') {
        this.tiles[row][col] = TILE_CHARS.EMPTY;
        this.particles.spawnBrickDebris(px, py, this.themePalette.brickMain);
        this.addScore(50, px + 16, py);
        audioManager.playSFX('brick');
      } else {
        this.bumpedBlocks.set(key, -9);
        audioManager.playSFX('brick');
      }
      return;
    }

    if (ch === TILE_CHARS.QUESTION || ch === TILE_CHARS.POWER_BLOCK || ch === TILE_CHARS.STAR_BLOCK) {
      this.bumpEntitiesAboveTile(col, row);
      this.tiles[row][col] = 'U';
      this.bumpedBlocks.set(key, -10);

      if (ch === TILE_CHARS.STAR_BLOCK) {
        this.items.push(new Item(px, py, 'star', true));
        audioManager.playSFX('powerup');
        return;
      }

      if (ch === TILE_CHARS.POWER_BLOCK) {
        const reward = this.player.powerState === 'small' ? 'mushroom' : 'fireflower';
        this.items.push(new Item(px, py, reward, true));
        audioManager.playSFX('powerup');
        return;
      }

      // Khối ? thường: bật đồng xu xoay lên trên
      this.particles.spawnPopCoin(px + 5, py - 18);
      this.collectCoin(px + 16, py - 16);
      this.emitHUD();
    }
  }

  handlePlayerDeath() {
    if (this.player.dead && this.player.vy !== 0) return;
    this.player.dead = true;
    this.player.vy = -440;
    this.player.vx = 0;
    this.deathsInLevel += 1;
    storage.incrementStats({ deaths: 1 });
    audioManager.playSFX('hurt');
  }

  finishDeathSequence() {
    this.lives -= 1;
    this.emitHUD();
    if (this.lives <= 0) {
      this.state = 'gameover';
      audioManager.stopBGM();
      audioManager.playSFX('gameover');
      eventBus.emit(EVENTS.GAME_OVER, this.getSessionSnapshot());
    } else {
      this.spawnPlayer();
    }
  }

  /**
   * Bắt đầu chuỗi tuột cột cờ khi chạm đích (thưởng điểm theo độ cao bám cột!).
   */
  startFlagpoleSequence() {
    if (this.state === 'flagpole' || this.state === 'victory') return;
    this.state = 'flagpole';
    this.victoryPhase = 'slide';
    audioManager.stopBGM();
    audioManager.playSFX('victory');

    // Tính điểm bám cột cờ theo độ cao (từ 200 đến 5000 điểm chuẩn NES)
    const ratio = 1 - Math.max(0, Math.min(1, (this.player.y - this.flagTopY) / Math.max(1, this.flagBottomY - this.flagTopY)));
    const poleBonus = ratio > 0.85 ? 5000 : ratio > 0.6 ? 2000 : ratio > 0.3 ? 800 : 400;
    this.addScore(poleBonus, this.flagX + 16, this.player.y, '#76ff03');
    this.emitHUD();
  }

  completeVictory() {
    if (this.state === 'victory') return;
    this.state = 'victory';

    const mult = this.level.scoreMult || 1;
    const timeBonus = Math.floor(this.timeLeft) * 10;
    this.score = Math.round((this.score + timeBonus) * mult);
    this.particles.spawnFirework(this.castleX + 48, 85);
    this.emitHUD();

    const result = {
      levelId: this.level.id,
      levelName: this.level.name,
      score: this.score,
      coins: this.coins,
      timeSpent: Math.max(1, Math.round(this.timeElapsed)),
      noDeath: this.deathsInLevel === 0,
      isCustom: Boolean(this.level.isCustom)
    };

    const unlockedNow = storage.recordLevelComplete(result);
    eventBus.emit(EVENTS.LEVEL_COMPLETE, { ...result, unlockedAchievements: unlockedNow });
  }

  addScore(points, x, y, color = '#ffffff') {
    this.score += points;
    this.particles.spawnFloatingText(x, y, `+${points}`, color);
  }

  updateCamera() {
    const worldWidth = this.tiles[0].length * TILE_SIZE;
    const targetX = this.player.x - this.viewWidth * 0.36;
    const clamped = Math.max(0, Math.min(worldWidth - this.viewWidth, targetX));
    this.cameraX += (clamped - this.cameraX) * 0.16;
  }

  getSessionSnapshot() {
    const profile = storage.getProfile();
    return {
      playerName: profile.displayName || profile.name || 'Guest',
      world: this.level ? this.level.world || 'CUSTOM' : '1-1',
      levelName: this.level ? this.level.name : '',
      levelId: this.level ? this.level.id : '1-1',
      score: this.score,
      coins: this.coins,
      timeLeft: Math.ceil(this.timeLeft),
      lives: this.lives,
      powerState: this.player ? this.player.powerState : 'small',
      starActive: Boolean(this.player && this.player.starTimer > 0)
    };
  }

  emitHUD() {
    eventBus.emit(EVENTS.HUD_UPDATE, this.getSessionSnapshot());
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.viewWidth, this.viewHeight);
    if (!this.level) return;

    this.renderParallaxBackground(ctx);
    this.renderCastle(ctx);
    this.renderTiles(ctx);
    this.renderFlagpole(ctx);

    for (const plat of this.platforms) plat.render(ctx, this.cameraX);
    for (const item of this.items) item.render(ctx, this.cameraX);
    for (const enemy of this.enemies) enemy.render(ctx, this.cameraX);
    for (const fb of this.fireballs) fb.render(ctx, this.cameraX);

    // Ẩn Mario sau khi đã bước vào cửa lâu đài
    if (this.player && !(this.state === 'victory')) {
      this.player.render(ctx, this.cameraX);
    }

    this.particles.render(ctx, this.cameraX);
  }

  renderParallaxBackground(ctx) {
    const t = this.themePalette;
    const W = this.viewWidth;
    const H = this.viewHeight;

    // 1. Nền trời hoàng hôn tím-chàm sâu giống ảnh nền Trang chủ
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, t.skyTop);
    grad.addColorStop(0.55, t.skyMid || t.skyTop);
    grad.addColorStop(1, t.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 2. Lớp ảnh nền nghệ thuật Trang chủ rõ nét (Parallax mượt 0.12x ghép gương liền mạch)
    const bgImg = getThemeBgImage(this.level ? this.level.theme : 'overworld');
    const hasArtBg = Boolean(bgImg && bgImg.complete && bgImg.naturalWidth > 0);
    if (hasArtBg) {
      ctx.save();
      ctx.globalAlpha = this.level && this.level.theme === 'castle' ? 0.62 : 0.82;
      const tileW = W;
      const shift = Math.floor(this.cameraX * 0.12) % (tileW * 2);
      for (let i = -1; i <= 2; i++) {
        const drawX = i * tileW - (shift % tileW);
        const mirrored = (Math.floor(shift / tileW) + i) % 2 !== 0;
        if (mirrored) {
          ctx.save();
          ctx.translate(drawX + tileW, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(bgImg, 0, 0, tileW, H);
          ctx.restore();
        } else {
          ctx.drawImage(bgImg, drawX, 0, tileW, H);
        }
      }
      ctx.restore();

      // Phủ màn đêm dịu giúp Mario, quái, gạch & khối ? luôn sắc nét rõ ràng
      const tintGrad = ctx.createLinearGradient(0, 0, 0, H);
      tintGrad.addColorStop(0, 'rgba(8, 4, 24, 0.34)');
      tintGrad.addColorStop(0.55, 'rgba(20, 6, 44, 0.2)');
      tintGrad.addColorStop(1, 'rgba(14, 4, 32, 0.52)');
      ctx.fillStyle = tintGrad;
      ctx.fillRect(0, 0, W, H);
    }

    // 3. Sao pixel & đom đóm vàng ấm bay nhẹ tăng chiều sâu sống động
    for (let i = 0; i < 26; i++) {
      const sx = ((i * 97 + 23) - Math.floor(this.cameraX * 0.04)) % W;
      const drawX = sx < 0 ? sx + W : sx;
      const sy = 18 + ((i * 53) % 140);
      const twinkle = 0.4 + 0.6 * Math.sin(this.worldTimer * 3.2 + i * 1.7);
      ctx.fillStyle = `rgba(255, 248, 255, ${twinkle.toFixed(2)})`;
      ctx.fillRect(drawX, sy, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2);
    }

    // Chỉ vẽ núi/trăng/mây dự phòng nếu ảnh nền chưa nạp xong
    if (!hasArtBg) {
      const cloudOffset = -(this.cameraX * 0.14) % 280;
      for (let x = cloudOffset - 280; x < W + 280; x += 280) {
        const cx = Math.round(x);
        ctx.fillStyle = t.cloudMid || '#3f1569';
        ctx.fillRect(cx + 46, 72, 74, 22);
        ctx.fillRect(cx + 60, 58, 46, 16);
      }
      const farOffset = -(this.cameraX * 0.24) % 360;
      ctx.fillStyle = t.hillFar;
      for (let x = farOffset - 360; x < W + 360; x += 360) {
        ctx.beginPath();
        ctx.moveTo(x, H);
        ctx.lineTo(x + 120, 235);
        ctx.lineTo(x + 260, H);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 4. Quầng sương hồng neon nhẹ sát mặt đất
    const mistGrad = ctx.createLinearGradient(0, H - 120, 0, H);
    mistGrad.addColorStop(0, 'rgba(176, 27, 165, 0)');
    mistGrad.addColorStop(0.6, t.mistGlow || 'rgba(217, 70, 239, 0.24)');
    mistGrad.addColorStop(1, 'rgba(12, 4, 28, 0.5)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, H - 120, W, 120);

    // 5. Đom đóm vàng ấm trôi lơ lửng gần mặt đất (Parallax 0.4x)
    const nearOffset = -(this.cameraX * 0.4) % 220;
    for (let x = nearOffset - 220; x < W + 220; x += 220) {
      const bx = Math.round(x);
      const bob = Math.round(Math.sin(this.worldTimer * 2.8 + bx * 0.03) * 6);
      const glow = 0.55 + 0.45 * Math.sin(this.worldTimer * 4 + bx * 0.02);
      ctx.fillStyle = `rgba(251, 191, 36, ${(glow * 0.28).toFixed(2)})`;
      ctx.fillRect(bx + 84, 342 + bob, 12, 12);
      ctx.fillStyle = t.lanternColor || '#fbbf24';
      ctx.fillRect(bx + 88, 346 + bob, 4, 4);
    }

    // 9. Dung nham sục sôi phát sáng cho màn Lâu đài (World 1-3)
    if (this.level && this.level.theme === 'castle') {
      const wave = Math.sin(this.worldTimer * 6) * 3;
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(0, H - 22, W, 22);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, H - 22 + wave * 0.4, W, 9);
      ctx.fillStyle = '#fde047';
      for (let lx = 0; lx < W; lx += 32) {
        ctx.fillRect(lx + ((this.worldTimer * 26) % 32), H - 19, 12, 4);
      }
    }
  }

  renderTiles(ctx) {
    const startCol = Math.max(0, Math.floor(this.cameraX / TILE_SIZE));
    const endCol = Math.min(this.tiles[0].length - 1, Math.ceil((this.cameraX + this.viewWidth) / TILE_SIZE));
    const t = this.themePalette;
    const qBlink = Math.floor(this.worldTimer * 4) % 3;
    const qColors = ['#f59e0b', '#fbbf24', '#fcd34d'];

    for (let r = 0; r < LEVEL_ROWS; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const ch = this.tiles[r][c];
        if (ch === TILE_CHARS.EMPTY) continue;

        const bump = this.bumpedBlocks.get(`${c},${r}`) || 0;
        const sx = Math.round(c * TILE_SIZE - this.cameraX);
        const sy = Math.round(r * TILE_SIZE + bump);

        if (ch === TILE_CHARS.GROUND) {
          // Vách đá tím đậm phủ ánh neon hồng đặc trưng của ảnh nền Trang chủ
          ctx.fillStyle = t.groundMain;
          ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = t.groundHighlight;
          ctx.fillRect(sx + 2, sy + 4, TILE_SIZE - 8, 4);
          ctx.fillRect(sx + 6, sy + 16, TILE_SIZE - 14, 3);
          ctx.fillStyle = t.groundShadow;
          ctx.fillRect(sx, sy + TILE_SIZE - 4, TILE_SIZE, 4);
          ctx.fillRect(sx + 15, sy + 8, 2, TILE_SIZE - 10);
          if (r === 0 || this.getTile(c, r - 1) !== TILE_CHARS.GROUND) {
            ctx.fillStyle = t.groundTop;
            ctx.fillRect(sx, sy, TILE_SIZE, 7);
            ctx.fillStyle = t.groundTopLight;
            ctx.fillRect(sx, sy, TILE_SIZE, 3);
          }
        } else if (ch === TILE_CHARS.BRICK) {
          ctx.fillStyle = t.brickMain;
          ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = t.brickHighlight || t.groundHighlight;
          ctx.fillRect(sx + 2, sy + 2, TILE_SIZE - 4, 3);
          ctx.fillStyle = t.brickMortar;
          ctx.fillRect(sx, sy + 15, TILE_SIZE, 2);
          ctx.fillRect(sx, sy + 30, TILE_SIZE, 2);
          ctx.fillRect(sx + 15, sy, 2, 16);
          ctx.fillRect(sx + 7, sy + 16, 2, 16);
          ctx.fillRect(sx + 23, sy + 16, 2, 16);
        } else if (ch === TILE_CHARS.QUESTION || ch === TILE_CHARS.POWER_BLOCK || ch === TILE_CHARS.STAR_BLOCK) {
          // Quầng sáng vàng ấm quanh khối ? lơ lửng (giống khối ? phát sáng trên ảnh Trang chủ)
          ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
          ctx.fillRect(sx - 4, sy - 4, TILE_SIZE + 8, TILE_SIZE + 8);
          ctx.fillStyle = qColors[qBlink];
          ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(sx + 2, sy + 2, TILE_SIZE - 6, 3);
          ctx.strokeStyle = '#5c2400';
          ctx.lineWidth = 2;
          ctx.strokeRect(sx + 1, sy + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.fillStyle = '#5c2400';
          ctx.fillRect(sx + 4, sy + 4, 2, 2);
          ctx.fillRect(sx + TILE_SIZE - 6, sy + 4, 2, 2);
          ctx.fillRect(sx + 4, sy + TILE_SIZE - 6, 2, 2);
          ctx.fillRect(sx + TILE_SIZE - 6, sy + TILE_SIZE - 6, 2, 2);
          ctx.font = 'bold 15px "Press Start 2P", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('?', sx + 16, sy + 23);
        } else if (ch === 'U') {
          ctx.fillStyle = '#3d2a4d';
          ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = '#180c24';
          ctx.lineWidth = 2;
          ctx.strokeRect(sx + 1, sy + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          ctx.fillStyle = '#180c24';
          ctx.fillRect(sx + 4, sy + 4, 2, 2);
          ctx.fillRect(sx + TILE_SIZE - 6, sy + 4, 2, 2);
          ctx.fillRect(sx + 4, sy + TILE_SIZE - 6, 2, 2);
          ctx.fillRect(sx + TILE_SIZE - 6, sy + TILE_SIZE - 6, 2, 2);
        } else if (ch === TILE_CHARS.PIPE) {
          // Ống cống xanh ngọc 3D nổi bật trên nền tím hoàng hôn
          const isTop = this.getTile(c, r - 1) !== TILE_CHARS.PIPE;
          const isLeft = this.getTile(c - 1, r) !== TILE_CHARS.PIPE;
          const isRight = this.getTile(c + 1, r) !== TILE_CHARS.PIPE;

          if (isTop) {
            const lipX = isLeft ? sx - 3 : sx;
            const lipW = TILE_SIZE + (isLeft ? 3 : 0) + (isRight ? 3 : 0);
            ctx.fillStyle = '#0f8a43';
            ctx.fillRect(lipX, sy, lipW, TILE_SIZE);
            ctx.fillStyle = '#4ade80';
            ctx.fillRect(lipX + (isLeft ? 5 : 2), sy + 2, 8, TILE_SIZE - 4);
            ctx.fillStyle = '#053b1c';
            ctx.fillRect(lipX + lipW - 7, sy + 2, 5, TILE_SIZE - 4);
            ctx.strokeStyle = '#031f0f';
            ctx.lineWidth = 2;
            ctx.strokeRect(lipX + 1, sy + 1, lipW - 2, TILE_SIZE - 2);
          } else {
            ctx.fillStyle = '#0f8a43';
            ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
            if (isLeft) {
              ctx.fillStyle = '#4ade80';
              ctx.fillRect(sx + 5, sy, 7, TILE_SIZE);
            }
            if (isRight) {
              ctx.fillStyle = '#053b1c';
              ctx.fillRect(sx + TILE_SIZE - 7, sy, 5, TILE_SIZE);
            }
            ctx.fillStyle = '#031f0f';
            if (isLeft) ctx.fillRect(sx, sy, 2, TILE_SIZE);
            if (isRight) ctx.fillRect(sx + TILE_SIZE - 2, sy, 2, TILE_SIZE);
          }
        }
      }
    }
  }

  renderFlagpole(ctx) {
    const sx = Math.round(this.flagX - this.cameraX);
    if (sx < -60 || sx > this.viewWidth + 60) return;

    // Đế đá tím-vàng cột cờ
    ctx.fillStyle = '#4c2178';
    ctx.fillRect(sx, this.flagBottomY - TILE_SIZE, TILE_SIZE, TILE_SIZE);
    ctx.strokeStyle = '#e879f9';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, this.flagBottomY - TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);

    // Thân cột cờ phát sáng ngọc lục bảo
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(sx + 13, this.flagTopY, 6, this.flagBottomY - TILE_SIZE - this.flagTopY);

    // Quả cầu vàng phát sáng đỉnh cột
    ctx.fillStyle = 'rgba(251, 208, 0, 0.35)';
    ctx.fillRect(sx + 7, this.flagTopY - 9, 18, 18);
    ctx.fillStyle = '#fbd000';
    ctx.fillRect(sx + 10, this.flagTopY - 6, 12, 12);

    // Lá cờ hồng-đỏ neon
    ctx.fillStyle = '#e52521';
    ctx.beginPath();
    ctx.moveTo(sx + 19, this.flagRibbonY);
    ctx.lineTo(sx + 56, this.flagRibbonY + 14);
    ctx.lineTo(sx + 19, this.flagRibbonY + 28);
    ctx.closePath();
    ctx.fill();
  }

  /**
   * Vẽ Lâu đài Gothic Tím – Vàng phát sáng đồng bộ với lâu đài trên ảnh nền Trang chủ!
   */
  renderCastle(ctx) {
    const sx = Math.round(this.castleX - this.cameraX);
    if (sx < -140 || sx > this.viewWidth + 140) return;
    const baseY = this.flagBottomY;

    // Hào quang tím phía sau lâu đài
    ctx.fillStyle = 'rgba(192, 38, 211, 0.2)';
    ctx.fillRect(sx - 10, baseY - 146, 132, 146);

    // Thân lâu đài đá tím sẫm
    ctx.fillStyle = '#2d1647';
    ctx.fillRect(sx, baseY - 96, 112, 96);
    ctx.fillRect(sx + 20, baseY - 134, 72, 38);

    // Chóp nhọn Gothic (giống lâu đài bên trái ảnh nền Trang chủ)
    ctx.fillStyle = '#1b0b33';
    ctx.beginPath();
    ctx.moveTo(sx + 56, baseY - 178);
    ctx.lineTo(sx + 34, baseY - 134);
    ctx.lineTo(sx + 78, baseY - 134);
    ctx.closePath();
    ctx.fill();

    // Răng cưa tường thành
    ctx.fillStyle = '#4c2178';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(sx + i * 24, baseY - 108, 14, 12);
    }

    // Viền sáng tím neon
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, baseY - 96, 110, 96);

    // Cửa vòm tối ấm ánh đèn
    ctx.fillStyle = '#090414';
    ctx.fillRect(sx + 40, baseY - 48, 32, 48);
    ctx.beginPath();
    ctx.arc(sx + 56, baseY - 48, 16, Math.PI, 0);
    ctx.fill();

    // Cửa sổ tháp phát ánh sáng vàng ấm
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(sx + 34, baseY - 120, 12, 18);
    ctx.fillRect(sx + 66, baseY - 120, 12, 18);
  }

  /**
   * Chụp trực tiếp 1 khung hình thật chuẩn 100% từ GameEngine (800x450) vào Canvas xem trước màn chơi!
   * Đảm bảo ảnh xem trước từng màn chơi giống hệt hình ảnh thực tế bên trong gameplay.
   * @param {HTMLCanvasElement} targetCanvas
   * @param {object} levelData
   */
  static renderLevelSnapshot(targetCanvas, levelData) {
    if (!targetCanvas || !levelData || !Array.isArray(levelData.grid)) return;
    const offscreen = document.createElement('canvas');
    offscreen.width = 800;
    offscreen.height = 450;

    // Khởi tạo renderer nhẹ không gắn event keyboard hay vòng lặp
    const preview = Object.create(GameEngine.prototype);
    preview.canvas = offscreen;
    preview.ctx = offscreen.getContext('2d');
    preview.viewWidth = 800;
    preview.viewHeight = 450;
    preview.particles = new ParticleSystem();
    preview.bumpedBlocks = new Map();
    preview.worldTimer = 0.6;
    preview.state = 'playing';
    preview.level = levelData;
    preview.themePalette = LEVEL_THEMES[levelData.theme] || LEVEL_THEMES.overworld;
    preview.parseLevelGrid(levelData.grid);

    // Chọn góc máy đẹp nhất cho từng màn chơi để thấy rõ địa hình đặc trưng
    const cameraColByLevel = {
      '1-1': 5,
      '1-2': 8,
      '1-3': 12,
      'speed-1': 26
    };
    const camCol = cameraColByLevel[levelData.id] ?? 4;
    const maxCam = Math.max(0, levelData.grid[0].length * TILE_SIZE - 800);
    preview.cameraX = Math.min(maxCam, camCol * TILE_SIZE);

    // Đặt nhân vật đang chọn vào giữa khung hình để ảnh chụp map thật sống động
    if (preview.player) {
      preview.player.x = preview.cameraX + 128;
      preview.player.facing = 1;
      // Tìm mặt đất gần vị trí player.x để nhân vật đứng chuẩn trên đất
      const col = Math.floor(preview.player.x / TILE_SIZE);
      for (let r = 2; r < LEVEL_ROWS; r++) {
        const ch = preview.getTile(col, r);
        if (ch === TILE_CHARS.GROUND || ch === TILE_CHARS.BRICK) {
          preview.player.y = r * TILE_SIZE - preview.player.height;
          break;
        }
      }
    }

    const blit = () => {
      preview.render();
      const tCtx = targetCanvas.getContext('2d');
      tCtx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
      tCtx.imageSmoothingEnabled = false;
      tCtx.drawImage(offscreen, 0, 0, targetCanvas.width, targetCanvas.height);
    };

    blit();

    const bgImg = getThemeBgImage(levelData.theme || 'overworld');
    if (bgImg && !bgImg.complete) {
      bgImg.addEventListener('load', blit, { once: true });
    }
  }
}
