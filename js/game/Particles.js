/**
 * @file Particles.js
 * @description Hệ thống hiệu ứng hạt (bụi chạy/phanh, gạch vỡ, xu bật khối ?, điểm bay lên,
 * pháo hoa) và bộ vẽ Sprite Pixel Art thuần Canvas 2D (thêm tư thế ngồi & trượt phanh chuẩn NES).
 */

/**
 * Vẽ ma trận pixel art sắc nét lên Canvas 2D.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string[]} matrix
 * @param {Record<string, string>} palette
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {boolean} [flipX=false]
 */
export function drawPixelMatrix(ctx, matrix, palette, x, y, width, height, flipX = false) {
  const rows = matrix.length;
  const cols = matrix[0].length;
  const pw = width / cols;
  const ph = height / rows;

  ctx.save();
  if (flipX) {
    ctx.translate(x + width, y);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(x, y);
  }

  for (let r = 0; r < rows; r++) {
    const rowStr = matrix[r];
    for (let c = 0; c < cols; c++) {
      const ch = rowStr[c];
      if (ch === '.' || !palette[ch]) continue;
      ctx.fillStyle = palette[ch];
      ctx.fillRect(Math.floor(c * pw), Math.floor(r * ph), Math.ceil(pw), Math.ceil(ph));
    }
  }
  ctx.restore();
}

/** Ma trận Sprite Pixel Art 12x12 chuẩn NES */
export const SPRITES = Object.freeze({
  playerIdle: [
    '....RRRRR...',
    '...RRRRRRRR.',
    '...BBBSSBS..',
    '..BSBSSSBS..',
    '..BSBBSSSBB.',
    '..BBSSSSBB..',
    '....SSSS....',
    '...RRARRR...',
    '..RRRARRRR..',
    '..SSAAAAASS.',
    '...AA..AA...',
    '..BBB..BBB..'
  ],
  playerRun1: [
    '....RRRRR...',
    '...RRRRRRRR.',
    '...BBBSSBS..',
    '..BSBSSSBS..',
    '..BSBBSSSBB.',
    '..BBSSSSBB..',
    '....SSSS....',
    '..RRRARRR...',
    '.SSAAAAAASS.',
    '....AAAA....',
    '..BBB..AAA..',
    '.BBB....BBB.'
  ],
  playerRun2: [
    '....RRRRR...',
    '...RRRRRRRR.',
    '...BBBSSBS..',
    '..BSBSSSBS..',
    '..BSBBSSSBB.',
    '..BBSSSSBB..',
    '....SSSS....',
    '...RRARRR...',
    '...AAAAAASS.',
    '...AAAAAA...',
    '....BB..BB..',
    '...BBB..BBB.'
  ],
  playerJump: [
    '....RRRRR..S',
    '...RRRRRRRSS',
    '...BBBSSBS..',
    '..BSBSSSBS..',
    '..BSBBSSSBB.',
    '..BBSSSSBB..',
    '..RRRRARRR..',
    '.SSAAAAAAA..',
    '...AAAAAAA..',
    '..BBB..AAA..',
    '.BBB....BBB.',
    '............'
  ],
  playerCrouch: [
    '............',
    '............',
    '....RRRRR...',
    '...RRRRRRRR.',
    '...BBBSSBS..',
    '..BSBSSSBS..',
    '..BBSSSSBB..',
    '..RRAAAAARR.',
    '.SSAAAAAAASS',
    '..BBB..BBB..',
    '............',
    '............'
  ],
  playerSkid: [
    '....RRRRR...',
    '...RRRRRRRR.',
    '...BBBSSBS..',
    '..BSBSSSBS..',
    '..BSBBSSSBB.',
    '..BBSSSSBB..',
    '.SSRRRRAR...',
    '..AAAAAAA...',
    '...AAAAAA...',
    '..BBB..BBB..',
    '.BBB....BBB.',
    '............'
  ],
  // Sprite riêng cho Toad (mũ nấm trắng chấm đỏ, áo ghi-lê xanh, không ria mép)
  toadIdle: [
    '...WWWWWW...',
    '..WRRWWWRW..',
    '.WWRRWWWRWW.',
    '.WWWWWWWWWW.',
    '..WWRWWWRW..',
    '...SKSSKS...',
    '...SSSSSS...',
    '..AAWWWWAA..',
    '.SSAWWWWASS.',
    '...WWWWWW...',
    '...WW..WW...',
    '..BBB..BBB..'
  ],
  toadRun1: [
    '...WWWWWW...',
    '..WRRWWWRW..',
    '.WWRRWWWRWW.',
    '.WWWWWWWWWW.',
    '..WWRWWWRW..',
    '...SKSSKS...',
    '...SSSSSS...',
    '.SSAWWWWASS.',
    '...AAWWAA...',
    '...WWWWWW...',
    '..BBB..WW...',
    '.BBB....BBB.'
  ],
  toadRun2: [
    '...WWWWWW...',
    '..WRRWWWRW..',
    '.WWRRWWWRWW.',
    '.WWWWWWWWWW.',
    '..WWRWWWRW..',
    '...SKSSKS...',
    '...SSSSSS...',
    '..AAWWWWAA..',
    '..SSWWWWSS..',
    '...WWWWWW...',
    '....WW..WW..',
    '...BBB..BBB.'
  ],
  toadJump: [
    '...WWWWWW..S',
    '..WRRWWWRWSS',
    '.WWRRWWWRWW.',
    '.WWWWWWWWWW.',
    '..WWRWWWRW..',
    '...SKSSKS...',
    '..AAWWWWAA..',
    '.SSWWWWWW...',
    '...WWWWWW...',
    '..BBB..WW...',
    '.BBB....BBB.',
    '............'
  ],
  toadCrouch: [
    '............',
    '............',
    '...WWWWWW...',
    '..WRRWWWRW..',
    '.WWRRWWWRWW.',
    '.WWWWWWWWWW.',
    '...SKSSKS...',
    '..AAWWWWAA..',
    '.SSWWWWWWSS.',
    '..BBB..BBB..',
    '............',
    '............'
  ],
  toadSkid: [
    '...WWWWWW...',
    '..WRRWWWRW..',
    '.WWRRWWWRWW.',
    '.WWWWWWWWWW.',
    '..WWRWWWRW..',
    '...SKSSKS...',
    '.SSAAWWAA...',
    '..WWWWWW....',
    '...WWWWWW...',
    '..BBB..BBB..',
    '.BBB....BBB.',
    '............'
  ],
  goomba1: [
    '....BBBB....',
    '...BBBBBB...',
    '..BBBBBBBB..',
    '.BBWBBBBWBB.',
    '.BWWKBBKWWB.',
    '.BWWKBBKWWB.',
    '.BBBBBBBBBB.',
    '..BBSSSSBB..',
    '...SSSSSS...',
    '..KKSSSSKK..',
    '.KKKK..KKKK.',
    '............'
  ],
  goomba2: [
    '....BBBB....',
    '...BBBBBB...',
    '..BBBBBBBB..',
    '.BBWBBBBWBB.',
    '.BWWKBBKWWB.',
    '.BWWKBBKWWB.',
    '.BBBBBBBBBB.',
    '..BBSSSSBB..',
    '...SSSSSS...',
    '...KKSSKK...',
    '..KKKK.KKKK.',
    '............'
  ],
  goombaFlat: [
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '..BBBBBBBB..',
    '.BBWBBBBWBB.',
    '.BBBBBBBBBB.',
    '.KKSSSSSSKK.',
    '............',
    '............'
  ],
  koopa1: [
    '.......YY...',
    '......YYYY..',
    '.....YYWKY..',
    '....GGGGYY..',
    '...GGGGGGY..',
    '..GGWGGWGG..',
    '..GGGGGGGG..',
    '..YYYYYYYY..',
    '...YYYYYY...',
    '..YY....YY..',
    '.YYY....YYY.',
    '............'
  ],
  koopa2: [
    '.......YY...',
    '......YYYY..',
    '.....YYWKY..',
    '....GGGGYY..',
    '...GGGGGGY..',
    '..GGWGGWGG..',
    '..GGGGGGGG..',
    '..YYYYYYYY..',
    '...YYYYYY...',
    '...YY..YY...',
    '..YYY..YYY..',
    '............'
  ],
  koopaShell: [
    '............',
    '............',
    '............',
    '....GGGG....',
    '..GGGGGGGG..',
    '.GGWGGGGWGG.',
    '.GGGGGGGGGG.',
    '.GGWGGGGWGG.',
    '..GGGGGGGG..',
    '..YYYYYYYY..',
    '............',
    '............'
  ],
  mushroom: [
    '...RRRRRR...',
    '..RRWWRRRR..',
    '.RRWWWWRRRR.',
    '.RRWWWWRRWW.',
    '.RRRRRRRRWW.',
    '.RRRRRRRRRR.',
    '..SSSSSSSS..',
    '..SSKSSKSS..',
    '..SSSSSSSS..',
    '...SSSSSS...',
    '............',
    '............'
  ],
  fireFlower: [
    '....RRRR....',
    '..RROOOORR..',
    '.ROOYYYYOOR.',
    '.ROYKYYKYOR.',
    '.ROOYYYYOOR.',
    '..RROOOORR..',
    '....GGGG....',
    '..GGGGGGGG..',
    '...GG..GG...',
    '....GGGG....',
    '............',
    '............'
  ],
  star: [
    '.....YY.....',
    '.....YY.....',
    '....YYYY....',
    '.YYYYYYYYYY.',
    '..YYKYYKYY..',
    '...YYYYYY...',
    '...YYYYYY...',
    '..YYY..YYY..',
    '.YYY....YYY.',
    '............',
    '............',
    '............'
  ],
  coin: [
    '....YYYY....',
    '...YOOOOY...',
    '..YOOYYOOY..',
    '..YOY..YOY..',
    '..YOY..YOY..',
    '..YOY..YOY..',
    '..YOOYYOOY..',
    '...YOOOOY...',
    '....YYYY....',
    '............'
  ]
});

/**
 * Bảng màu & sprite riêng cho từng nhân vật (Mario, Luigi, Toad).
 */
export function getCharacterVisuals(charId, pose = 'idle', powerState = 'small', starTimer = 0, animTimer = 0) {
  const isToad = charId === 'toad';
  const poseMap = isToad
    ? {
        idle: SPRITES.toadIdle,
        run1: SPRITES.toadRun1,
        run2: SPRITES.toadRun2,
        jump: SPRITES.toadJump,
        crouch: SPRITES.toadCrouch,
        skid: SPRITES.toadSkid
      }
    : {
        idle: SPRITES.playerIdle,
        run1: SPRITES.playerRun1,
        run2: SPRITES.playerRun2,
        jump: SPRITES.playerJump,
        crouch: SPRITES.playerCrouch,
        skid: SPRITES.playerSkid
      };

  const matrix = poseMap[pose] || poseMap.idle;
  let palette;

  if (isToad) {
    palette = {
      W: '#ffffff',
      R: '#e52521',
      A: '#2563eb',
      S: '#ffcca0',
      K: '#121212',
      B: '#5d3a1a'
    };
  } else if (charId === 'luigi') {
    palette = {
      R: '#16a34a',
      A: '#1d4ed8',
      S: '#ffcca0',
      B: '#4a2c10'
    };
  } else {
    palette = {
      R: '#e52521',
      A: '#2060df',
      S: '#ffcca0',
      B: '#5d3a1a'
    };
  }

  if (powerState === 'fire') {
    palette.R = '#e52521';
    palette.W = '#fff7ed';
    palette.A = '#f97316';
  }

  if (starTimer > 0) {
    const starColors = ['#fbd000', '#ff4081', '#00e5ff', '#76ff03'];
    const idx = Math.floor(animTimer * 18) % starColors.length;
    palette.R = starColors[idx];
    palette.A = starColors[(idx + 2) % starColors.length];
    if (palette.W) palette.W = starColors[(idx + 1) % starColors.length];
  }

  return { matrix, palette };
}

/**
 * Vẽ chân dung pixel sắc nét của Mario / Luigi / Toad lên Canvas (dùng cho Đội hình nhân vật, Hồ sơ & Menu Game).
 * @param {HTMLCanvasElement} canvas
 * @param {string} charId
 */
export function drawCharacterPortrait(canvas, charId) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;
  const { matrix, palette } = getCharacterVisuals(charId, 'idle');
  const pad = Math.round(w * 0.08);
  drawPixelMatrix(ctx, matrix, palette, pad, pad, w - pad * 2, h - pad * 2, false);
}

/**
 * Lớp quản lý toàn bộ hiệu ứng hạt, xu bật khối ? và chữ điểm số bay lên.
 */
export class ParticleSystem {
  constructor() {
    /** @type {Array<object>} */
    this.particles = [];
    /** @type {Array<object>} */
    this.floatingTexts = [];
    /** @type {Array<object>} */
    this.popCoins = [];
  }

  clear() {
    this.particles = [];
    this.floatingTexts = [];
    this.popCoins = [];
  }

  /**
   * Hiệu ứng đồng xu bật xoay lên khỏi khối `?` chuẩn Mario gốc.
   * @param {number} x
   * @param {number} y
   */
  spawnPopCoin(x, y) {
    this.popCoins.push({
      x,
      y,
      vy: -310,
      life: 0.45,
      timer: 0
    });
  }

  spawnDust(x, y, count = 4) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 65,
        vy: -20 - Math.random() * 45,
        size: 3 + Math.random() * 3,
        color: '#f1f5f9',
        gravity: 130,
        life: 0.24 + Math.random() * 0.18,
        maxLife: 0.42
      });
    }
  }

  spawnBrickDebris(x, y, color = '#c84c0c') {
    const velocities = [
      { vx: -115, vy: -310 },
      { vx: 115, vy: -310 },
      { vx: -75, vy: -200 },
      { vx: 75, vy: -200 }
    ];
    velocities.forEach((v) => {
      this.particles.push({
        x: x + 10,
        y: y + 10,
        vx: v.vx,
        vy: v.vy,
        size: 9,
        color,
        gravity: 900,
        life: 0.85,
        maxLife: 0.85
      });
    });
  }

  spawnFireSpark(x, y) {
    const colors = ['#ffeb3b', '#ff9800', '#ff3d00'];
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * (65 + Math.random() * 55),
        vy: Math.sin(angle) * (65 + Math.random() * 55),
        size: 4,
        color: colors[i % colors.length],
        gravity: 180,
        life: 0.28,
        maxLife: 0.28
      });
    }
  }

  spawnFirework(x, y) {
    const palette = ['#fbd000', '#e52521', '#22c55e', '#5c94fc', '#ff6ec7', '#ffffff'];
    const color = palette[Math.floor(Math.random() * palette.length)];
    for (let i = 0; i < 20; i++) {
      const angle = (Math.PI * 2 * i) / 20 + Math.random() * 0.2;
      const speed = 75 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 4 + Math.random() * 2,
        color,
        gravity: 220,
        life: 0.8 + Math.random() * 0.4,
        maxLife: 1.2
      });
    }
  }

  spawnFloatingText(x, y, text, color = '#fbd000') {
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      vy: -55,
      life: 0.9,
      maxLife: 0.9
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.popCoins.length - 1; i >= 0; i--) {
      const c = this.popCoins[i];
      c.life -= dt;
      c.timer += dt;
      if (c.life <= 0) {
        this.popCoins.splice(i, 1);
        continue;
      }
      c.vy += 1100 * dt;
      c.y += c.vy * dt;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
    }
  }

  render(ctx, cameraX) {
    for (const c of this.popCoins) {
      const spinScale = Math.max(0.25, Math.abs(Math.cos(c.timer * 24)));
      const w = 22 * spinScale;
      const sx = Math.round(c.x - cameraX + (22 - w) / 2);
      drawPixelMatrix(ctx, SPRITES.coin, { Y: '#fbd000', O: '#d48806' }, sx, Math.round(c.y), w, 22);
    }

    for (const p of this.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - cameraX), Math.round(p.y), p.size, p.size);
      ctx.restore();
    }

    ctx.save();
    ctx.font = 'bold 11px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    for (const t of this.floatingTexts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, t.life / t.maxLife));
      ctx.fillStyle = '#000000';
      ctx.fillText(t.text, Math.round(t.x - cameraX) + 2, Math.round(t.y) + 2);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, Math.round(t.x - cameraX), Math.round(t.y));
    }
    ctx.restore();
  }
}
