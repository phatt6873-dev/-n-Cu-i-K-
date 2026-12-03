/**
 * @file Entities.js
 * @description Hệ thống thực thể OOP chuẩn Super Mario Bros (NES):
 * Entity, Player (ngồi xuống, trượt phanh, Nhỏ/Lớn/Hoa lửa/Sao), Goomba (lật ngược khi húc gạch),
 * Koopa (rút mai, tỉnh lại sau 6s, đá văng), MovingPlatform, Fireball, Item (trồi từ khối ?).
 */

import { drawPixelMatrix, SPRITES, getCharacterVisuals } from './Particles.js';

/**
 * Lớp cha cơ sở cho mọi thực thể trong thế giới game.
 */
export class Entity {
  constructor(x, y, width, height) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.facing = 1;
    this.active = true;
    this.animTimer = 0;
  }

  /**
   * Kiểm tra va chạm AABB với thực thể khác.
   * @param {Entity} other
   * @returns {boolean}
   */
  intersects(other) {
    return (
      this.x < other.x + other.width &&
      this.x + this.width > other.x &&
      this.y < other.y + other.height &&
      this.y + this.height > other.y
    );
  }

  update(_dt) {}
  render(_ctx, _cameraX) {}
}

/**
 * Nhân vật người chơi với cơ chế chuẩn NES: Small/Big/Fire, Ngồi xuống (Crouch),
 * Trượt phanh (Skid), Combo dẫm quái và Sao bất tử.
 */
export class Player extends Entity {
  constructor(x, y, characterConfig) {
    super(x, y + 4, 22, 28);
    this.charConfig = characterConfig;
    this.powerState = 'small'; // 'small' | 'big' | 'fire'
    this.crouching = false;
    this.skidding = false;
    this.invincibleTimer = 0;
    this.starTimer = 0;
    this.fireCooldown = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.stompCombo = 0;
    this.dustTimer = 0;
    this.dead = false;
  }

  /** Chiều cao đứng chuẩn theo trạng thái sức mạnh */
  get standingHeight() {
    return this.powerState === 'small' ? 28 : 44;
  }

  /**
   * Bật/tắt tư thế ngồi xuống (chỉ áp dụng khi nhân vật đang Lớn hoặc Hoa lửa).
   * @param {boolean} shouldCrouch
   */
  setCrouch(shouldCrouch) {
    if (this.powerState === 'small') {
      this.crouching = false;
      return;
    }
    if (shouldCrouch && !this.crouching) {
      this.crouching = true;
      this.y += 16;
      this.height = 28;
    } else if (!shouldCrouch && this.crouching) {
      this.crouching = false;
      this.y -= 16;
      this.height = 44;
    }
  }

  applyPowerUp(type) {
    if (type === 'star') {
      this.starTimer = 9.5;
      return;
    }
    if (type === 'big' && this.powerState === 'small') {
      this.powerState = 'big';
      this.y -= 16;
      this.height = 44;
    } else if (type === 'fire') {
      if (this.powerState === 'small') {
        this.y -= 16;
        this.height = 44;
      }
      this.powerState = 'fire';
    }
  }

  takeDamage() {
    if (this.invincibleTimer > 0 || this.starTimer > 0 || this.dead) {
      return 'ignored';
    }
    if (this.powerState === 'fire') {
      this.powerState = 'big';
      this.invincibleTimer = 2.2;
      return 'shrunk';
    }
    if (this.powerState === 'big') {
      this.setCrouch(false);
      this.powerState = 'small';
      this.y += 16;
      this.height = 28;
      this.invincibleTimer = 2.2;
      return 'shrunk';
    }
    this.dead = true;
    this.vy = -440;
    this.vx = 0;
    return 'died';
  }

  render(ctx, cameraX) {
    if (this.invincibleTimer > 0 && Math.floor(this.invincibleTimer * 18) % 2 === 0) {
      return;
    }

    let pose = 'idle';
    if (this.crouching) {
      pose = 'crouch';
    } else if (!this.onGround) {
      pose = 'jump';
    } else if (this.skidding) {
      pose = 'skid';
    } else if (Math.abs(this.vx) > 22) {
      pose = Math.floor(this.animTimer * 11) % 2 === 0 ? 'run1' : 'run2';
    }

    const charId = this.charConfig ? this.charConfig.id : 'mario';
    const { matrix, palette } = getCharacterVisuals(charId, pose, this.powerState, this.starTimer, this.animTimer);

    const drawW = this.width + 6;
    const drawX = Math.round(this.x - cameraX) - 3;
    const drawY = Math.round(this.y);
    drawPixelMatrix(ctx, matrix, palette, drawX, drawY, drawW, this.height, this.facing < 0);
  }
}

/**
 * Quái nấm Goomba: tuần tra, quay đầu khi đụng tường/quái khác, bị dẹp khi dẫm hoặc văng ngược khi bị húc gạch dưới chân.
 */
export class Goomba extends Entity {
  constructor(x, y) {
    super(x + 2, y + 4, 28, 28);
    this.vx = -64;
    this.squished = false;
    this.squishTimer = 0;
    this.flipped = false;
  }

  squish() {
    this.squished = true;
    this.squishTimer = 0.45;
    this.vx = 0;
  }

  /** Văng lật ngược khi bị gạch húc, cầu lửa hoặc mai rùa tông trúng */
  knockOut(dir = 1) {
    this.flipped = true;
    this.vx = dir * 85;
    this.vy = -290;
  }

  render(ctx, cameraX) {
    const palette = {
      B: '#9e4f1e',
      S: '#f5cfa0',
      W: '#ffffff',
      K: '#121212'
    };
    const matrix = this.squished
      ? SPRITES.goombaFlat
      : Math.floor(this.animTimer * 6) % 2 === 0
        ? SPRITES.goomba1
        : SPRITES.goomba2;

    const sx = Math.round(this.x - cameraX);
    const sy = Math.round(this.y);

    if (this.flipped) {
      ctx.save();
      ctx.translate(sx, sy + this.height);
      ctx.scale(1, -1);
      drawPixelMatrix(ctx, matrix, palette, 0, 0, this.width, this.height, false);
      ctx.restore();
      return;
    }

    drawPixelMatrix(ctx, matrix, palette, sx, sy, this.width, this.height, false);
  }
}

/**
 * Rùa Koopa Troopa: tự quay đầu ở mép vực để không tự rơi, rút vào mai khi bị dẫm,
 * rung báo hiệu và tỉnh lại sau 6 giây nếu không bị đá, trượt cực nhanh hạ gục quái khác khi bị đá.
 */
export class Koopa extends Entity {
  constructor(x, y) {
    super(x + 2, y, 28, 32);
    this.vx = -58;
    this.state = 'walk'; // 'walk' | 'shell' | 'slide'
    this.shellKickCooldown = 0;
    this.shellWakeTimer = 0;
    this.flipped = false;
  }

  enterShell() {
    if (this.state === 'walk') {
      this.y += 6;
      this.height = 26;
    }
    this.state = 'shell';
    this.vx = 0;
    this.shellKickCooldown = 0.22;
    this.shellWakeTimer = 6.0;
  }

  wakeUp() {
    this.state = 'walk';
    this.y -= 6;
    this.height = 32;
    this.vx = -58;
    this.shellWakeTimer = 0;
  }

  kickShell(dir) {
    this.state = 'slide';
    this.vx = dir * 340;
    this.shellKickCooldown = 0.2;
    this.shellWakeTimer = 0;
  }

  knockOut(dir = 1) {
    this.flipped = true;
    this.vx = dir * 90;
    this.vy = -300;
  }

  render(ctx, cameraX) {
    const palette = {
      G: '#00a800',
      Y: '#fbd000',
      W: '#ffffff',
      K: '#111111'
    };

    const matrix = this.state === 'walk'
      ? Math.floor(this.animTimer * 6) % 2 === 0 ? SPRITES.koopa1 : SPRITES.koopa2
      : SPRITES.koopaShell;

    // Rung nhẹ khi sắp tỉnh khỏi mai
    let shakeX = 0;
    if (this.state === 'shell' && this.shellWakeTimer > 0 && this.shellWakeTimer < 1.5) {
      shakeX = Math.floor(this.animTimer * 30) % 2 === 0 ? -2 : 2;
    }

    const sx = Math.round(this.x - cameraX) + shakeX;
    const sy = Math.round(this.y);

    if (this.flipped) {
      ctx.save();
      ctx.translate(sx, sy + this.height);
      ctx.scale(1, -1);
      drawPixelMatrix(ctx, SPRITES.koopaShell, palette, 0, 0, this.width, this.height, false);
      ctx.restore();
      return;
    }

    drawPixelMatrix(ctx, matrix, palette, sx, sy, this.width, this.height, this.vx < 0);
  }
}

/**
 * Bệ di chuyển ngang có đường ray gợi ý trực quan.
 */
export class MovingPlatform extends Entity {
  constructor(x, y, range = 96) {
    super(x, y, 92, 16);
    this.startX = x;
    this.minX = Math.max(0, x - 20);
    this.maxX = x + range;
    this.speed = 68;
    this.vx = this.speed;
    this.prevX = x;
  }

  update(dt) {
    this.prevX = this.x;
    this.x += this.vx * dt;
    if (this.x > this.maxX) {
      this.x = this.maxX;
      this.vx = -this.speed;
    } else if (this.x < this.minX) {
      this.x = this.minX;
      this.vx = this.speed;
    }
  }

  render(ctx, cameraX) {
    // Vẽ đường ray mờ để người chơi thấy biên độ di chuyển
    const railStart = Math.round(this.minX - cameraX) + 12;
    const railEnd = Math.round(this.maxX + this.width - cameraX) - 12;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(railStart, Math.round(this.y + 8));
    ctx.lineTo(railEnd, Math.round(this.y + 8));
    ctx.stroke();
    ctx.setLineDash([]);

    const sx = Math.round(this.x - cameraX);
    const sy = Math.round(this.y);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(sx, sy, this.width, this.height);
    ctx.fillStyle = '#fcd34d';
    ctx.fillRect(sx + 2, sy + 2, this.width - 4, 4);
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, this.width - 2, this.height - 2);
  }
}

/**
 * Cầu lửa nảy theo đường parabol chuẩn Mario gốc.
 */
export class Fireball extends Entity {
  constructor(x, y, dir) {
    super(x, y, 12, 12);
    this.vx = dir * 370;
    this.vy = 80;
    this.life = 2.6;
  }

  render(ctx, cameraX) {
    const sx = Math.round(this.x - cameraX) + 6;
    const sy = Math.round(this.y) + 6;
    ctx.save();
    ctx.fillStyle = '#ff3d00';
    ctx.fillRect(sx - 5, sy - 5, 10, 10);
    ctx.fillStyle = '#ffeb3b';
    ctx.fillRect(sx - 3, sy - 3, 6, 6);
    ctx.restore();
  }
}

/**
 * Vật phẩm: Xu (xoay nhẹ), Nấm lớn, Hoa lửa, Sao bất tử — hỗ trợ hiệu ứng trồi lên từ khối `?`.
 */
export class Item extends Entity {
  constructor(x, y, itemType, emerging = false) {
    super(x + 4, y + 4, 24, 24);
    this.itemType = itemType;
    this.baseY = y + 4;
    this.emerging = emerging;
    this.emergeTargetY = y - 28;
    if (emerging) {
      this.y = y + 2;
    }

    if (itemType === 'mushroom') {
      this.vx = 80;
    } else if (itemType === 'star') {
      this.vx = 105;
      this.vy = -240;
    }
  }

  render(ctx, cameraX) {
    const sx = Math.round(this.x - cameraX);
    const sy = Math.round(this.y);

    if (this.itemType === 'coin') {
      const spin = Math.max(0.3, Math.abs(Math.cos(this.animTimer * 5)));
      const w = Math.round(this.width * spin);
      const bob = Math.sin(this.animTimer * 5) * 2.5;
      drawPixelMatrix(
        ctx,
        SPRITES.coin,
        { Y: '#fbd000', O: '#d48806' },
        sx + Math.floor((this.width - w) / 2),
        Math.round(this.baseY + bob),
        w,
        this.height
      );
      return;
    }

    if (this.itemType === 'mushroom') {
      drawPixelMatrix(
        ctx,
        SPRITES.mushroom,
        { R: '#e52521', W: '#ffffff', S: '#ffe0b2', K: '#1a1a1a' },
        sx,
        sy,
        this.width,
        this.height
      );
      return;
    }

    if (this.itemType === 'fireflower') {
      drawPixelMatrix(
        ctx,
        SPRITES.fireFlower,
        { R: '#ff3d00', O: '#ff9800', Y: '#ffeb3b', K: '#111111', G: '#00a800' },
        sx,
        sy,
        this.width,
        this.height
      );
      return;
    }

    if (this.itemType === 'star') {
      const flash = Math.floor(this.animTimer * 14) % 2 === 0 ? '#fbd000' : '#fff59d';
      drawPixelMatrix(ctx, SPRITES.star, { Y: flash, K: '#111111' }, sx, sy, this.width, this.height);
    }
  }
}
