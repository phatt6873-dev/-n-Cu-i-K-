/**
 * @file Levels.js
 * @description Định nghĩa hằng số bản đồ, trình kiểm tra hợp lệ và các màn chơi chuẩn
 * (World 1-1 Đồng cỏ, World 1-2 Hang ngầm, World 1-3 Lâu đài) cùng chế độ Speedrun.
 */

/** Kích thước mỗi ô gạch (pixel) */
export const TILE_SIZE = 32;

/** Chiều cao chuẩn của mọi bản đồ (14 hàng x 32px = 448px) */
export const LEVEL_ROWS = 14;

/** Bảng ký tự mã hóa bản đồ dùng chung giữa Engine và Level Editor */
export const TILE_CHARS = Object.freeze({
  EMPTY: '.',
  GROUND: '#',
  BRICK: 'B',
  QUESTION: '?',       // Khối ? chứa Xu (bật xu xoay bay lên)
  POWER_BLOCK: 'H',    // Khối ? chứa Power-up (Nấm lớn nếu Nhỏ, Hoa lửa nếu Lớn)
  STAR_BLOCK: 'S',     // Khối ? chứa Sao bất tử
  PIPE: 'P',           // Ống cống xanh
  PLATFORM: 'M',       // Bệ di chuyển
  COIN: 'C',           // Xu lơ lửng
  GOOMBA: 'G',         // Quái Goomba
  KOOPA: 'K',          // Rùa Koopa Troopa
  SPAWN: '@',          // Điểm xuất phát
  FLAG: 'F'            // Cột cờ về đích + Lâu đài
});

/** Bảng màu bối cảnh theo phong cách Vương Quốc Nấm Hoàng Hôn Tím – Hồng Neon chuẩn ảnh nền Trang chủ */
export const LEVEL_THEMES = Object.freeze({
  overworld: {
    name: 'Đồng cỏ Hoàng hôn',
    skyTop: '#08041c',
    skyMid: '#1f0a3f',
    skyBottom: '#5a136d',
    mistGlow: 'rgba(217, 70, 239, 0.34)',
    groundMain: '#24113d',
    groundHighlight: '#4c2178',
    groundShadow: '#110620',
    groundTop: '#a21caf',
    groundTopLight: '#f0abfc',
    brickMain: '#63294d',
    brickHighlight: '#a8467a',
    brickMortar: '#1b071c',
    hillFar: '#16092d',
    hillNear: '#230d45',
    bush: '#14532d',
    bushHighlight: '#22c55e',
    cloudDark: '#1b0b38',
    cloudMid: '#3f1569',
    cloudRim: '#c026d3',
    moonColor: '#f5f3ff',
    lanternColor: '#fbbf24'
  },
  underground: {
    name: 'Hang ngầm Ánh trăng',
    skyTop: '#040818',
    skyMid: '#0e1136',
    skyBottom: '#2d1254',
    mistGlow: 'rgba(139, 92, 246, 0.32)',
    groundMain: '#131d3d',
    groundHighlight: '#2e4480',
    groundShadow: '#070b1a',
    groundTop: '#6366f1',
    groundTopLight: '#a5b4fc',
    brickMain: '#1f2d59',
    brickHighlight: '#4f6bc2',
    brickMortar: '#080d1f',
    hillFar: '#0b1029',
    hillNear: '#151c45',
    bush: '#1e1b4b',
    bushHighlight: '#818cf8',
    cloudDark: '#0c122e',
    cloudMid: '#241c57',
    cloudRim: '#8b5cf6',
    moonColor: '#e0f2fe',
    lanternColor: '#38bdf8'
  },
  castle: {
    name: 'Lâu đài Dung nham',
    skyTop: '#0d0316',
    skyMid: '#2c0829',
    skyBottom: '#6b122b',
    mistGlow: 'rgba(249, 115, 22, 0.3)',
    groundMain: '#28182e',
    groundHighlight: '#54315c',
    groundShadow: '#120717',
    groundTop: '#c2410c',
    groundTopLight: '#fb923c',
    brickMain: '#47223d',
    brickHighlight: '#873660',
    brickMortar: '#160714',
    hillFar: '#1d081d',
    hillNear: '#330d24',
    bush: '#3b0e20',
    bushHighlight: '#f97316',
    cloudDark: '#1e071c',
    cloudMid: '#4c1033',
    cloudRim: '#e11d48',
    moonColor: '#fed7aa',
    lanternColor: '#fb923c'
  }
});

/**
 * Helper dựng ma trận bản đồ dạng mảng chuỗi không bao giờ lệch cột/hàng.
 * @param {number} width
 * @param {Function} builderFn
 * @returns {string[]}
 */
function buildLevelGrid(width, builderFn) {
  const matrix = Array.from({ length: LEVEL_ROWS }, () => Array(width).fill(TILE_CHARS.EMPTY));

  const api = {
    set(col, row, ch) {
      if (row >= 0 && row < LEVEL_ROWS && col >= 0 && col < width) {
        matrix[row][col] = ch;
      }
    },
    fillRect(c1, r1, c2, r2, ch) {
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          api.set(c, r, ch);
        }
      }
    },
    pipe(col, topRow) {
      api.fillRect(col, topRow, col + 1, LEVEL_ROWS - 3, TILE_CHARS.PIPE);
    },
    stairs(startCol, height, ascending = true) {
      for (let i = 0; i < height; i++) {
        const h = ascending ? i + 1 : height - i;
        api.fillRect(startCol + i, LEVEL_ROWS - 2 - h, startCol + i, LEVEL_ROWS - 3, TILE_CHARS.GROUND);
      }
    }
  };

  builderFn(api);
  return matrix.map((row) => row.join(''));
}

/**
 * Danh mục màn chơi chính thức (bao gồm phân loại Platformer & Speedrun).
 */
export const OFFICIAL_LEVELS = [
  {
    id: '1-1',
    world: '1-1',
    name: 'World 1-1: Đồng cỏ Nấm',
    category: 'platformer',
    categoryLabel: 'Đi cảnh',
    difficulty: 1,
    description: 'Màn mở đầu chuẩn mực kiểu NES: húc khối ? lấy Nấm lớn, dẫm Goomba, vượt ống cống và đá mai Koopa.',
    theme: 'overworld',
    timeLimit: 300,
    lives: 3,
    scoreMult: 1,
    width: 102,
    height: LEVEL_ROWS,
    grid: buildLevelGrid(102, (g) => {
      // Sàn đất chia thành 3 đảo an toàn (hố rộng tối đa 3 ô)
      g.fillRect(0, 12, 35, 13, '#');
      g.fillRect(38, 12, 64, 13, '#');
      g.fillRect(68, 12, 101, 13, '#');

      // Điểm xuất phát an toàn
      g.set(3, 11, '@');

      // Cụm khối mở đầu chuẩn SMB 1-1: khối ? đầu (xu), khối H (Nấm lớn/Hoa lửa)
      g.set(10, 8, '?');
      g.set(14, 8, 'B');
      g.set(15, 8, 'H');
      g.set(16, 8, 'B');
      g.set(17, 8, '?');
      g.set(18, 8, 'B');
      g.set(16, 4, '?');

      // Xu thưởng trên mái gạch
      g.set(15, 7, 'C');
      g.set(17, 7, 'C');

      // Goomba đầu tiên và 2 ống cống tăng dần chiều cao
      g.set(15, 11, 'G');
      g.pipe(22, 10);
      g.set(26, 11, 'G');
      g.pipe(30, 9);

      // Cung xu dẫn hướng qua hố 1 (rộng 2 ô: cột 36-37)
      g.set(35, 9, 'C');
      g.set(36, 8, 'C');
      g.set(37, 8, 'C');
      g.set(38, 9, 'C');

      // Đoạn giữa: gạch tầng cao + khối Power-up + Sao bất tử + Koopa
      g.fillRect(42, 8, 47, 8, 'B');
      g.set(44, 8, 'H');
      g.set(43, 11, 'G');
      g.set(47, 11, 'K');
      g.fillRect(50, 5, 55, 5, 'B');
      g.set(52, 5, 'S');
      g.set(51, 4, 'C');
      g.set(53, 4, 'C');
      g.set(54, 4, 'C');
      g.pipe(58, 9);
      g.set(61, 11, 'G');

      // Bệ di chuyển ngang qua hố 2 (cột 65-67)
      g.set(64, 9, 'M');

      // Đoạn cuối: thử thách Koopa + Goomba + bậc thang huyền thoại
      g.set(72, 8, '?');
      g.set(73, 8, 'B');
      g.set(74, 8, 'H');
      g.set(73, 11, 'K');
      g.set(77, 11, 'G');
      g.stairs(81, 5, true);

      // Cột cờ đích (có đủ không gian vẽ Lâu đài phía sau ở cột 95-99)
      g.set(91, 11, 'F');
    })
  },
  {
    id: '1-2',
    world: '1-2',
    name: 'World 1-2: Hang ngầm Bí ẩn',
    category: 'platformer',
    categoryLabel: 'Đi cảnh',
    difficulty: 2,
    description: 'Khám phá lòng đất với trần gạch, phòng kho báu xu, ống cống liên hoàn và các bệ di chuyển trên vực sâu.',
    theme: 'underground',
    timeLimit: 320,
    lives: 3,
    scoreMult: 1,
    width: 106,
    height: LEVEL_ROWS,
    grid: buildLevelGrid(106, (g) => {
      // Trần hang ngầm (để trống đầu và cuối màn)
      g.fillRect(5, 0, 90, 0, 'B');

      // Sàn đá hang ngầm
      g.fillRect(0, 12, 24, 13, '#');
      g.fillRect(28, 12, 48, 13, '#');
      g.fillRect(54, 12, 75, 13, '#');
      g.fillRect(81, 12, 105, 13, '#');

      g.set(2, 11, '@');

      // Khối ? mở màn cấp Power-up sớm
      g.set(9, 8, 'H');
      g.set(10, 8, '?');
      g.set(11, 8, '?');
      g.set(14, 11, 'G');
      g.set(18, 11, 'K');
      g.pipe(21, 9);

      // Cầu gạch qua vực 1
      g.fillRect(25, 9, 27, 9, 'B');
      g.set(26, 8, 'C');

      // Phòng kho báu xu & quái tuần tra
      g.fillRect(32, 8, 38, 8, 'B');
      g.fillRect(33, 7, 37, 7, 'C');
      g.set(34, 11, 'G');
      g.set(37, 11, 'G');
      g.set(41, 8, 'S');
      g.set(43, 11, 'K');
      g.pipe(45, 9);

      // Bệ di chuyển qua vực 2 (cột 49-53)
      g.set(49, 9, 'M');

      // Hành lang ống cống
      g.pipe(57, 10);
      g.set(61, 11, 'G');
      g.set(63, 8, 'H');
      g.set(64, 8, 'B');
      g.set(65, 8, '?');
      g.pipe(69, 9);
      g.set(73, 11, 'K');

      // Bệ di chuyển thứ 2 qua vực 3 (cột 76-80)
      g.set(76, 9, 'M');

      // Thang đá về đích
      g.set(84, 11, 'G');
      g.stairs(87, 5, true);
      g.set(96, 11, 'F');
    })
  },
  {
    id: '1-3',
    world: '1-3',
    name: 'World 1-3: Lâu đài Dung nham',
    category: 'platformer',
    categoryLabel: 'Đi cảnh',
    difficulty: 3,
    description: 'Thử thách đỉnh cao vượt hồ dung nham sục sôi, tận dụng Hoa lửa và Sao bất tử để phá đảo pháo đài.',
    theme: 'castle',
    timeLimit: 350,
    lives: 3,
    scoreMult: 1,
    width: 112,
    height: LEVEL_ROWS,
    grid: buildLevelGrid(112, (g) => {
      // Trần lâu đài
      g.fillRect(0, 0, 111, 0, '#');

      // Các khối sàn tách biệt bởi hồ dung nham
      g.fillRect(0, 12, 18, 13, '#');
      g.fillRect(22, 12, 35, 13, '#');
      g.fillRect(41, 12, 55, 13, '#');
      g.fillRect(62, 12, 78, 13, '#');
      g.fillRect(85, 12, 111, 13, '#');

      g.set(2, 11, '@');

      // Khởi đầu lâu đài
      g.set(8, 8, 'H');
      g.set(9, 8, 'B');
      g.set(10, 8, '?');
      g.set(13, 11, 'G');
      g.set(16, 11, 'K');

      // Cầu gạch qua hồ dung nham 1
      g.fillRect(19, 10, 21, 10, 'B');
      g.set(20, 9, 'C');

      // Hành lang pháo đài 1
      g.fillRect(25, 7, 32, 7, 'B');
      g.set(28, 7, 'H');
      g.set(26, 11, 'G');
      g.set(29, 11, 'K');
      g.set(33, 11, 'G');

      // Bệ di chuyển qua hồ dung nham 2
      g.set(36, 9, 'M');
      g.set(38, 6, 'C');
      g.set(39, 6, 'C');

      // Pháo đài giữa màn
      g.pipe(43, 9);
      g.set(47, 8, 'S');
      g.set(48, 11, 'K');
      g.set(51, 11, 'G');
      g.set(53, 11, 'G');

      // Bệ di chuyển + đảo gạch nhỏ
      g.set(56, 9, 'M');
      g.fillRect(60, 9, 61, 9, 'B');

      // Đoạn tăng tốc cuối
      g.set(65, 8, 'H');
      g.set(66, 8, '?');
      g.set(67, 11, 'K');
      g.set(71, 11, 'G');
      g.pipe(74, 9);

      // Bệ di chuyển cuối cùng
      g.set(79, 9, 'M');
      g.set(81, 6, 'C');
      g.set(82, 6, 'C');

      // Cầu thang chiến thắng & Cột cờ
      g.set(88, 11, 'K');
      g.stairs(91, 5, true);
      g.set(101, 11, 'F');
    })
  },
  {
    id: 'speed-1',
    world: 'SP-1',
    name: 'Speedrun 1-1: Thử thách 90s',
    category: 'speedrun',
    categoryLabel: 'Tốc độ',
    difficulty: 3,
    description: 'Chinh phục Đồng cỏ trong 90 giây với duy nhất 1 mạng! Điểm thưởng nhân x1.5 cho các tay đua tốc độ.',
    theme: 'overworld',
    timeLimit: 90,
    lives: 1,
    scoreMult: 1.5,
    width: 102,
    height: LEVEL_ROWS,
    grid: null // Kế thừa bản đồ 1-1
  }
];

// Chia sẻ dữ liệu bản đồ 1-1 cho chế độ Speedrun
OFFICIAL_LEVELS[3].grid = OFFICIAL_LEVELS[0].grid;

/**
 * Tìm màn chơi chính thức theo ID.
 * @param {string} id
 * @returns {object}
 */
export function getOfficialLevelById(id) {
  return OFFICIAL_LEVELS.find((lvl) => lvl.id === id) || OFFICIAL_LEVELS[0];
}

/**
 * Kiểm tra tính hợp lệ của lưới bản đồ (bắt buộc có Điểm xuất phát và Cột cờ).
 * @param {string[]} grid
 * @returns {{ valid: boolean, errors: string[], spawnCount: number, flagCount: number }}
 */
export function validateLevelGrid(grid) {
  let spawnCount = 0;
  let flagCount = 0;
  const errors = [];

  if (!Array.isArray(grid) || grid.length === 0) {
    return { valid: false, errors: ['Bản đồ trống.'], spawnCount: 0, flagCount: 0 };
  }

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === TILE_CHARS.SPAWN) spawnCount += 1;
      if (row[c] === TILE_CHARS.FLAG) flagCount += 1;
    }
  }

  if (spawnCount === 0) errors.push('Thiếu Điểm xuất phát (P) cho nhân vật.');
  if (flagCount === 0) errors.push('Thiếu Cột cờ về đích (F).');

  return { valid: errors.length === 0, errors, spawnCount, flagCount };
}
