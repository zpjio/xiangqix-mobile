import { getXiangqiTheme } from '../themes';
import { BLACK_ROAD_NUMERALS, PIECE_LABELS, RED_ROAD_NUMERALS } from '../engine/rules';
import { Camp, CombatEffectType, FontScheme, PieceType, XiangqiThemeId } from '../types';
import { canvasToSrgbPng, EncodedSrgbPng } from './pngZipUtils';

/** 支持的烘焙物理倍率（含 Windows 150% 分数倍专属 1.5x 档位） */
export type BakeScale = 1 | 1.5 | 2 | 3;

export const BAKE_SCALE_OPTIONS: { scale: BakeScale; label: string; desc: string }[] = [
  { scale: 1, label: '@1x', desc: '892px 基准' },
  { scale: 1.5, label: '@1.5x', desc: 'Win 150% 锁步' },
  { scale: 2, label: '@2x', desc: 'Retina 推荐' },
  { scale: 3, label: '@3x', desc: '超清原生' },
];

export const BOARD_STEP = 98;
export const BOARD_OFFSET_X = 54;
export const BOARD_VIEW_W = BOARD_OFFSET_X * 2 + BOARD_STEP * 8; // 892
export const BOARD_PIECE_DIAMETER = 88;
export const PIECE_CELL_LOGICAL = 128; // 含立体外投影留白，确保切片绝不裁切

export const PIECE_TYPE_ORDER: PieceType[] = [
  'general',
  'advisor',
  'elephant',
  'horse',
  'chariot',
  'cannon',
  'soldier',
];

const FIDUCIAL_POSITIONS: [number, number][] = [
  [2, 1],
  [2, 7],
  [7, 1],
  [7, 7],
  [3, 0],
  [3, 2],
  [3, 4],
  [3, 6],
  [3, 8],
  [6, 0],
  [6, 2],
  [6, 4],
  [6, 6],
  [6, 8],
];

export interface SpriteRect {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
}

export interface IntersectionPixelCoord {
  row: number;
  col: number;
  x: number;
  y: number;
}

export interface CombatFramePose {
  frame: number;
  totalFrames: number;
  progress: number;
  scale: number;
  opacity: number;
  offsetY: number;
  rotationDeg: number;
  rippleScale: number;
  rippleOpacity: number;
  shakeX: number;
  shakeY: number;
}

export interface CrossPlatformAtlasManifest {
  specVersion: '1.0.0';
  generator: 'XiangqiX Deterministic Raster Baker';
  colorSpace: 'sRGB';
  srgbChunkInjected: boolean;
  themeId: XiangqiThemeId;
  fontScheme: FontScheme;
  useTraditionalChar: boolean;
  showCoordinates: boolean;
  scale: BakeScale;
  noiseAlgorithm: 'mulberry32-fbm-v1';
  noiseSeed: 12;
  geometry: {
    logicalWidth: number;
    logicalHeight: number;
    physicalWidth: number;
    physicalHeight: number;
    stepPx: number;
    offsetXPx: number;
    offsetYPx: number;
    pieceDiameterPx: number;
    intersections: IntersectionPixelCoord[];
  };
  sheets: {
    board: { filename: string; width: number; height: number; bytes: number; sha256: string };
    pieces: { filename: string; width: number; height: number; bytes: number; sha256: string };
    fx: { filename: string; width: number; height: number; bytes: number; sha256: string };
  };
  pieceSprites: Record<string, SpriteRect>;
  markerSprites: Record<string, SpriteRect>;
  fxSprites: Record<string, SpriteRect>;
  desktopDpiPolicy: {
    windowsFractionalScaling: 'device-pixel-integer-snapping';
    macosColorProfile: 'CGColorSpace.sRGB-strict';
    harmonyOsDensityPolicy: 'vp2px-integer-physical-blit';
    linuxWaylandPolicy: 'srgb-nearest-neighbor-no-fontconfig';
    interpolationOnIntegerScale: 'nearest-neighbor';
  };
  animationSpec: {
    fps: 60;
    captureFrames: 56;
    checkFrames: 84;
    checkmateFrames: 126;
    landBounceFrames: 12;
    dustParticleSeedRule: '(effectId * 31 + idx * 17) % 97 / 97';
  };
}

export interface BakeOptions {
  themeId: XiangqiThemeId;
  fontScheme: FontScheme;
  useTraditionalChar: boolean;
  showCoordinates: boolean;
  scale: BakeScale;
}

export interface RuntimeAtlasSource {
  options: BakeOptions;
  boardCanvas: HTMLCanvasElement;
  piecesCanvas: HTMLCanvasElement;
  fxCanvas: HTMLCanvasElement;
  manifest: CrossPlatformAtlasManifest;
}

export interface BakedAtlasBundle extends RuntimeAtlasSource {
  key: string;
  bakeDurationMs: number;
  boardPng: EncodedSrgbPng;
  piecesPng: EncodedSrgbPng;
  fxPng: EncodedSrgbPng;
}

/** 兼容旧版 Safari / Android WebView / 微信小程序 Canvas 2D 的圆角路径辅助函数（避免 ctx.roundRect 缺失） */
function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function getBoardLogicalHeight(showCoordinates: boolean): number {
  const offsetY = showCoordinates ? 70 : 54;
  return offsetY * 2 + BOARD_STEP * 9;
}

export function getBoardOffsetY(showCoordinates: boolean): number {
  return showCoordinates ? 70 : 54;
}

function createSrgbCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx =
    canvas.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true }) ||
    canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas context');
  }
  return { canvas, ctx };
}

/**
 * 确定性 2D 整数哈希值噪声（完全替代 SVG feTurbulence，跨浏览器/跨 OS 字节级一致）
 */
function deterministicHash2D(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function deterministicValueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = deterministicHash2D(ix, iy, seed);
  const b = deterministicHash2D(ix + 1, iy, seed);
  const c = deterministicHash2D(ix, iy + 1, seed);
  const d = deterministicHash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function deterministicFbmNoise(x: number, y: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let totalAmp = 0;
  let freq = 1;
  for (let oct = 0; oct < 4; oct++) {
    sum += deterministicValueNoise2D(x * freq, y * freq, seed + oct * 101) * amp;
    totalAmp += amp;
    freq *= 2;
    amp *= 0.5;
  }
  // 严格归一化到 [0, 1] 且均值为 0.5，杜绝全局偏暗或低频黑影斑块
  return sum / totalAmp;
}

/** 直接对盘面像素缓冲施加与 SVG feTurbulence (0.045×0.38) 等效的精细宣纸/大漆/汝窑微肌理 */
function applyDeterministicSurfaceGrain(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  themeId: XiangqiThemeId
): void {
  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  // 严格对齐 SVG feColorMatrix(0.045) * opacity(0.38) 的清透微纸纹振幅，杜绝黑影脏斑
  const strength = themeId === 'imperial-lacquer' ? 1.6 : themeId === 'song-celadon' ? 2.4 : 3.2;
  const invScale = 1 / scale;

  for (let py = 0; py < height; py++) {
    const ly = py * invScale * 0.11;
    const rowOff = py * width * 4;
    for (let px = 0; px < width; px++) {
      const lx = px * invScale * 0.11;
      const n = deterministicFbmNoise(lx, ly, 12);
      // 围绕 0 对称的细腻暖纤维微扰
      const centered = (n - 0.5) * 2 * strength;
      const dr = Math.round(centered);
      const dg = Math.round(centered * 0.94);
      const db = Math.round(centered * 0.86);
      const idx = rowOff + px * 4;
      data[idx] = Math.max(0, Math.min(255, data[idx] + dr));
      data[idx + 1] = Math.max(0, Math.min(255, data[idx + 1] + dg));
      data[idx + 2] = Math.max(0, Math.min(255, data[idx + 2] + db));
    }
  }
  ctx.putImageData(img, 0, 0);
}

function getCanvasFontFamily(fontScheme: FontScheme): { family: string; weight: string } {
  if (fontScheme === 'calligraphy-brush') {
    return {
      family: '"XiangqiCalligraphySubset", "Kaiti SC", "STKaiti", "KaiTi", serif',
      weight: '400',
    };
  }
  if (fontScheme === 'seal-script') {
    return {
      family: '"XiangqiCursiveSubset", "XiangqiCalligraphySubset", "Kaiti SC", serif',
      weight: '400',
    };
  }
  return {
    family: '"XiangqiSerifSubset", "Songti SC", "STSong", "Noto Serif CJK SC", serif',
    weight: '900',
  };
}

/** 烘焙图集 1：九路十线完整无损底盘（含确定性 FBM 肌理、坐标、九宫、星位、楚河汉界与朱印） */
function bakeBoardSheet(options: BakeOptions): {
  canvas: HTMLCanvasElement;
  intersections: IntersectionPixelCoord[];
} {
  const { themeId, useTraditionalChar, showCoordinates, scale } = options;
  const theme = getXiangqiTheme(themeId);
  const { board } = theme;
  const offsetY = getBoardOffsetY(showCoordinates);
  const viewH = getBoardLogicalHeight(showCoordinates);
  const physW = Math.round(BOARD_VIEW_W * scale);
  const physH = Math.round(viewH * scale);
  const s = (v: number) => Math.round(v * scale);
  const sf = (v: number) => v * scale;

  const { canvas, ctx } = createSrgbCanvas(physW, physH);

  // 1. 径向底色渐变（按 objectBoundingBox 宽高等比椭圆复刻 SVG radialGradient）
  ctx.save();
  ctx.scale(1, physH / physW);
  const grad = ctx.createRadialGradient(
    physW * 0.5,
    physW * 0.48,
    0,
    physW * 0.5,
    physW * 0.48,
    physW * 0.65
  );
  grad.addColorStop(0, board.surfaceStart);
  grad.addColorStop(0.65, board.surfaceMid);
  grad.addColorStop(1, board.surfaceEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, physW, physW);
  ctx.restore();

  // 2. 确定性像素级纸纹/漆面/釉面肌理（完全替代 feTurbulence）
  applyDeterministicSurfaceGrain(ctx, physW, physH, scale, themeId);

  // 3. 楚河汉界水波暗纹
  ctx.save();
  const riverX = s(BOARD_OFFSET_X);
  const riverY = s(offsetY + 4 * BOARD_STEP);
  const riverW = s(BOARD_STEP * 8);
  const riverH = s(BOARD_STEP);
  ctx.beginPath();
  ctx.rect(riverX, riverY, riverW, riverH);
  ctx.clip();
  ctx.strokeStyle = board.inkLine;
  ctx.globalAlpha = 0.1;
  ctx.lineWidth = Math.max(1, sf(1));
  const waveW = 60 * scale;
  const waveH = 30 * scale;
  for (let wy = riverY; wy < riverY + riverH + waveH; wy += waveH) {
    for (let wx = riverX - waveW; wx < riverX + riverW + waveW; wx += waveW) {
      ctx.beginPath();
      ctx.moveTo(wx, wy + waveH * 0.5);
      ctx.quadraticCurveTo(wx + waveW * 0.25, wy + waveH * 0.16, wx + waveW * 0.5, wy + waveH * 0.5);
      ctx.quadraticCurveTo(wx + waveW * 0.75, wy + waveH * 0.84, wx + waveW, wy + waveH * 0.5);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 4. 九路坐标（黑方顶部全角数字 / 红方底部中文路标）
  if (showCoordinates) {
    ctx.save();
    ctx.fillStyle = board.coordText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${Math.round(18 * scale)}px "XiangqiSerifSubset", "Songti SC", serif`;
    for (let col = 0; col < 9; col++) {
      const x = s(BOARD_OFFSET_X + col * BOARD_STEP);
      ctx.globalAlpha = 0.7;
      ctx.fillText(BLACK_ROAD_NUMERALS[col], x, s(21));
      ctx.globalAlpha = 0.76;
      ctx.fillText(RED_ROAD_NUMERALS[col], x, s(viewH - 7));
    }
    ctx.restore();
  }

  // 5. 外围双层重框（与 SVG 线宽比例严格一致）
  ctx.save();
  ctx.strokeStyle = board.inkLine;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = Math.max(1.5, sf(4.2));
  ctx.strokeRect(
    s(BOARD_OFFSET_X - 10),
    s(offsetY - 10),
    s(BOARD_STEP * 8 + 20),
    s(BOARD_STEP * 9 + 20)
  );
  ctx.globalAlpha = 1;
  ctx.lineWidth = Math.max(1, sf(2.2));
  ctx.strokeRect(s(BOARD_OFFSET_X), s(offsetY), s(BOARD_STEP * 8), s(BOARD_STEP * 9));
  ctx.restore();

  // 6. 十条横线
  ctx.save();
  ctx.strokeStyle = board.inkLine;
  ctx.globalAlpha = 0.88;
  for (let row = 0; row < 10; row++) {
    const y = s(offsetY + row * BOARD_STEP);
    const isMajor = row === 0 || row === 9 || row === 4 || row === 5;
    ctx.lineWidth = Math.max(1, sf(isMajor ? 2.5 : 1.8));
    ctx.beginPath();
    ctx.moveTo(s(BOARD_OFFSET_X), y);
    ctx.lineTo(s(BOARD_OFFSET_X + 8 * BOARD_STEP), y);
    ctx.stroke();
  }
  ctx.restore();

  // 7. 九条纵线（中七路在河界断开）
  ctx.save();
  ctx.strokeStyle = board.inkLine;
  for (let col = 0; col < 9; col++) {
    const x = s(BOARD_OFFSET_X + col * BOARD_STEP);
    if (col === 0 || col === 8) {
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(1, sf(2.5));
      ctx.beginPath();
      ctx.moveTo(x, s(offsetY));
      ctx.lineTo(x, s(offsetY + 9 * BOARD_STEP));
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = Math.max(1, sf(1.8));
      ctx.beginPath();
      ctx.moveTo(x, s(offsetY));
      ctx.lineTo(x, s(offsetY + 4 * BOARD_STEP));
      ctx.moveTo(x, s(offsetY + 5 * BOARD_STEP));
      ctx.lineTo(x, s(offsetY + 9 * BOARD_STEP));
      ctx.stroke();
    }
  }
  ctx.restore();

  // 8. 南北九宫米字斜线
  ctx.save();
  ctx.strokeStyle = board.inkLine;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = Math.max(1, sf(1.8));
  ctx.setLineDash([sf(6), sf(3)]);
  const drawPalace = (topRow: number) => {
    ctx.beginPath();
    ctx.moveTo(s(BOARD_OFFSET_X + 3 * BOARD_STEP), s(offsetY + topRow * BOARD_STEP));
    ctx.lineTo(s(BOARD_OFFSET_X + 5 * BOARD_STEP), s(offsetY + (topRow + 2) * BOARD_STEP));
    ctx.moveTo(s(BOARD_OFFSET_X + 5 * BOARD_STEP), s(offsetY + topRow * BOARD_STEP));
    ctx.lineTo(s(BOARD_OFFSET_X + 3 * BOARD_STEP), s(offsetY + (topRow + 2) * BOARD_STEP));
    ctx.stroke();
  };
  drawPalace(0);
  drawPalace(7);
  ctx.restore();

  // 9. 九宫宝座菱形花饰
  ctx.save();
  ctx.fillStyle = board.inkLine;
  ctx.globalAlpha = 0.32;
  for (const centerRow of [1, 8]) {
    const cx = s(BOARD_OFFSET_X + 4 * BOARD_STEP);
    const cy = s(offsetY + centerRow * BOARD_STEP);
    const d = sf(8);
    ctx.beginPath();
    ctx.moveTo(cx, cy - d);
    ctx.lineTo(cx + d, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx - d, cy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 10. 十四星位直角折角标
  ctx.save();
  ctx.strokeStyle = board.inkLine;
  ctx.globalAlpha = 0.82;
  ctx.lineWidth = Math.max(1, Math.round(2 * scale));
  ctx.lineCap = 'square';
  const gap = sf(7);
  const arm = sf(16);
  for (const [r, c] of FIDUCIAL_POSITIONS) {
    const cx = s(BOARD_OFFSET_X + c * BOARD_STEP);
    const cy = s(offsetY + r * BOARD_STEP);
    ctx.beginPath();
    if (c > 0) {
      ctx.moveTo(cx - gap - arm, cy - gap);
      ctx.lineTo(cx - gap, cy - gap);
      ctx.lineTo(cx - gap, cy - gap - arm);
      ctx.moveTo(cx - gap - arm, cy + gap);
      ctx.lineTo(cx - gap, cy + gap);
      ctx.lineTo(cx - gap, cy + gap + arm);
    }
    if (c < 8) {
      ctx.moveTo(cx + gap + arm, cy - gap);
      ctx.lineTo(cx + gap, cy - gap);
      ctx.lineTo(cx + gap, cy - gap - arm);
      ctx.moveTo(cx + gap + arm, cy + gap);
      ctx.lineTo(cx + gap, cy + gap);
      ctx.lineTo(cx + gap, cy + gap + arm);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 11. 楚河汉界榜书（离线书法子集在烘焙基准源一次性光栅化）
  ctx.save();
  ctx.fillStyle = board.riverText;
  ctx.globalAlpha = 0.88;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `400 ${Math.round(54 * scale)}px "XiangqiCalligraphySubset", "Kaiti SC", serif`;
  const drawTrackedText = (text: string, cx: number, cy: number, trackingPx: number) => {
    const chars = Array.from(text);
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const totalW =
      widths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * trackingPx;
    let cursorX = cx - totalW / 2;
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cursorX + widths[i] / 2, cy);
      cursorX += widths[i] + trackingPx;
    }
  };
  drawTrackedText(
    '楚河',
    s(BOARD_OFFSET_X + 1.85 * BOARD_STEP),
    s(offsetY + 4.66 * BOARD_STEP),
    Math.round(54 * 0.26 * scale)
  );
  drawTrackedText(
    useTraditionalChar ? '漢界' : '汉界',
    s(BOARD_OFFSET_X + 6.25 * BOARD_STEP),
    s(offsetY + 4.66 * BOARD_STEP),
    Math.round(54 * 0.26 * scale)
  );
  ctx.restore();

  // 12. 河界中宫「观棋不语」朱文印
  ctx.save();
  const sealX = s(BOARD_OFFSET_X + 4 * BOARD_STEP - 18);
  const sealY = s(offsetY + 4.5 * BOARD_STEP - 18);
  const sealSize = s(36);
  const sealRad = sf(3);
  ctx.fillStyle = board.sealRed;
  ctx.globalAlpha = 0.84;
  traceRoundedRect(ctx, sealX, sealY, sealSize, sealSize, sealRad);
  ctx.fill();

  ctx.strokeStyle = '#F4EFE6';
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = Math.max(1, sf(1));
  ctx.strokeRect(sealX + sf(2.5), sealY + sf(2.5), sealSize - sf(5), sealSize - sf(5));

  ctx.fillStyle = '#F4EFE6';
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${Math.round(10 * scale)}px "XiangqiSerifSubset", "Songti SC", serif`;
  ctx.fillText(useTraditionalChar ? '觀棋' : '观棋', sealX + sealSize / 2, sealY + sf(15));
  ctx.fillText(useTraditionalChar ? '不語' : '不语', sealX + sealSize / 2, sealY + sf(28));
  ctx.restore();

  // 13. 生成 90 个交叉点严格整数物理坐标表
  const intersections: IntersectionPixelCoord[] = [];
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 9; col++) {
      intersections.push({
        row,
        col,
        x: s(BOARD_OFFSET_X + col * BOARD_STEP),
        y: s(offsetY + row * BOARD_STEP),
      });
    }
  }

  return { canvas, intersections };
}

interface PiecePalette {
  stops: [number, string][];
  outerShadow: string;
  outerShadowSoft: string;
  insetTop: string;
  insetTopBlur: number;
  insetBottom: string;
  charColor: string;
  /** 'engraved': 浅胎阴刻（下亮边+上凹暗影）；'gilded': 深胎填金/银朱（下投影+柔和微光） */
  charStyle: 'engraved' | 'gilded';
  charShadowPrimary: string;
  charShadowSecondary: string;
}

function getPiecePalette(themeId: XiangqiThemeId, camp: Camp): PiecePalette {
  if (themeId === 'imperial-lacquer') {
    if (camp === 'red') {
      return {
        stops: [
          [0, '#52201C'],
          [0.48, '#381311'],
          [0.82, '#240A09'],
          [1, '#160504'],
        ],
        outerShadow: 'rgba(10, 6, 3, 0.8)',
        outerShadowSoft: 'rgba(10, 6, 3, 0.58)',
        insetTop: 'rgba(255, 200, 180, 0.22)',
        insetTopBlur: 3,
        insetBottom: 'rgba(0, 0, 0, 0.85)',
        charColor: '#E85D4A',
        charStyle: 'gilded',
        charShadowPrimary: 'rgba(0, 0, 0, 0.9)',
        charShadowSecondary: 'rgba(232, 93, 74, 0.3)',
      };
    }
    return {
      stops: [
        [0, '#3D3530'],
        [0.45, '#26201D'],
        [0.8, '#181412'],
        [1, '#0E0B0A'],
      ],
      outerShadow: 'rgba(10, 6, 3, 0.8)',
      outerShadowSoft: 'rgba(10, 6, 3, 0.58)',
      insetTop: 'rgba(255, 255, 255, 0.18)',
      insetTopBlur: 3,
      insetBottom: 'rgba(0, 0, 0, 0.85)',
      charColor: '#DFB654',
      charStyle: 'gilded',
      charShadowPrimary: 'rgba(0, 0, 0, 0.85)',
      charShadowSecondary: 'rgba(212, 175, 55, 0.25)',
    };
  }

  if (themeId === 'song-celadon') {
    const isRed = camp === 'red';
    return {
      stops: [
        [0, '#FAF6EE'],
        [0.48, '#ECE4D4'],
        [0.84, '#D6CBB8'],
        [1, '#B8AA93'],
      ],
      outerShadow: 'rgba(20, 14, 8, 0.62)',
      outerShadowSoft: 'rgba(20, 14, 8, 0.42)',
      insetTop: 'rgba(255, 255, 255, 0.9)',
      insetTopBlur: 4,
      insetBottom: 'rgba(130, 115, 95, 0.5)',
      charColor: isRed ? '#A62222' : '#1C1917',
      charStyle: 'engraved',
      charShadowPrimary: isRed ? 'rgba(255, 245, 225, 0.7)' : 'rgba(255, 255, 255, 0.75)',
      charShadowSecondary: isRed ? 'rgba(70, 10, 10, 0.65)' : 'rgba(0, 0, 0, 0.5)',
    };
  }

  // Default: xuan-rosewood (boxwood-ebony)
  if (camp === 'red') {
    return {
      stops: [
        [0, '#F3DFC1'],
        [0.42, '#DFC196'],
        [0.78, '#C5A06E'],
        [1, '#9C784C'],
      ],
      outerShadow: 'rgba(15, 8, 4, 0.72)',
      outerShadowSoft: 'rgba(15, 8, 4, 0.52)',
      insetTop: 'rgba(255, 248, 231, 0.75)',
      insetTopBlur: 3,
      insetBottom: 'rgba(92, 60, 28, 0.65)',
      charColor: '#A62222',
      charStyle: 'engraved',
      charShadowPrimary: 'rgba(255, 245, 225, 0.7)',
      charShadowSecondary: 'rgba(70, 10, 10, 0.65)',
    };
  }
  return {
    stops: [
      [0, '#3D3530'],
      [0.45, '#26201D'],
      [0.8, '#181412'],
      [1, '#0E0B0A'],
    ],
    outerShadow: 'rgba(10, 6, 3, 0.8)',
    outerShadowSoft: 'rgba(10, 6, 3, 0.58)',
    insetTop: 'rgba(255, 255, 255, 0.18)',
    insetTopBlur: 3,
    insetBottom: 'rgba(0, 0, 0, 0.85)',
    charColor: '#DFB654',
    charStyle: 'gilded',
    charShadowPrimary: 'rgba(0, 0, 0, 0.85)',
    charShadowSecondary: 'rgba(212, 175, 55, 0.25)',
  };
}

function drawSinglePieceIntoCell(
  ctx: CanvasRenderingContext2D,
  cellX: number,
  cellY: number,
  cellSize: number,
  camp: Camp,
  pieceType: PieceType,
  options: BakeOptions
): void {
  const { themeId, fontScheme, useTraditionalChar, scale } = options;
  const theme = getXiangqiTheme(themeId);
  const palette = getPiecePalette(themeId, camp);
  const isRed = camp === 'red';
  const isGeneral = pieceType === 'general';
  const ringColor = isRed ? theme.piece.redRingColor : theme.piece.blackRingColor;
  const rimHighlight = isRed ? theme.piece.redRimHighlight : theme.piece.blackRimHighlight;
  const labelObj = PIECE_LABELS[camp][pieceType];
  const char = useTraditionalChar ? labelObj.traditional : labelObj.simplified;

  const cx = cellX + cellSize / 2;
  const cy = cellY + cellSize / 2;
  const radius = (BOARD_PIECE_DIAMETER / 2) * scale;
  const unit = (BOARD_PIECE_DIAMETER / 100) * scale; // 100×100 SVG 坐标系等效缩放
  // CSS 盒模型投影在标准 640px 棋盘上 1px ≈ 1.35 逻辑单位
  const cssPx = 1.32 * scale;

  ctx.save();

  // 1. 立体外投影（双层复刻 CSS box-shadow：带 -2px 负扩展的主落影 + 紧贴底影，上缘零黑晕）
  ctx.save();
  ctx.shadowColor = palette.outerShadow;
  ctx.shadowBlur = 10 * cssPx;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 5 * cssPx;
  ctx.fillStyle = palette.stops[2][1];
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1, radius - 2 * cssPx), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = palette.outerShadowSoft;
  ctx.shadowBlur = 4 * cssPx;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 2 * cssPx;
  ctx.fillStyle = palette.stops[2][1];
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1, radius - 0.5 * cssPx), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. 棋子球面胎骨径向渐变（严格复刻 CSS radial-gradient(circle at 32% 28%, ...)，farthest-corner = 1.98R）
  const gx = cx - radius * 0.36;
  const gy = cy - radius * 0.44;
  const domeGrad = ctx.createRadialGradient(gx, gy, 0, gx, gy, radius * 1.98);
  for (const [stop, color] of palette.stops) {
    domeGrad.addColorStop(stop, color);
  }
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // 3. 胎骨柔和内倒角高光与底缘压暗（用圆外描边投射高斯模糊内阴影，1:1 复刻 CSS inset box-shadow，零边缘黑线）
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  const outerRingPad = 10 * scale;
  const outerRingRadius = radius + outerRingPad + 0.5 * scale;
  const outerRingWidth = outerRingPad * 2;

  // inset 0 2px 3px(or 4px) top highlight
  ctx.save();
  ctx.strokeStyle = '#FFFDF8';
  ctx.lineWidth = outerRingWidth;
  ctx.shadowColor = palette.insetTop;
  ctx.shadowBlur = palette.insetTopBlur * cssPx;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 2.4 * cssPx;
  ctx.beginPath();
  ctx.arc(cx, cy, outerRingRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // inset 0 -3px 5px bottom depth
  ctx.save();
  ctx.strokeStyle = palette.stops[3][1];
  ctx.lineWidth = outerRingWidth;
  ctx.shadowColor = palette.insetBottom;
  ctx.shadowBlur = 5 * cssPx;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = -3.4 * cssPx;
  ctx.beginPath();
  ctx.arc(cx, cy, outerRingRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  // 4. 极细外轮廓高光环（r = 46.5）
  ctx.strokeStyle = rimHighlight;
  ctx.lineWidth = 1 * unit;
  ctx.beginPath();
  ctx.arc(cx, cy, 46.5 * unit, 0, Math.PI * 2);
  ctx.stroke();

  // 5. 阴刻主外环（r = 42）
  ctx.save();
  ctx.strokeStyle = ringColor;
  ctx.globalAlpha = 0.88;
  ctx.lineWidth = 2.2 * unit;
  ctx.beginPath();
  ctx.arc(cx, cy, 42 * unit, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 6. 红黑双造型微差内纹饰（红：双圆环+四菱花；黑：八角棱框+四方钉）
  ctx.save();
  ctx.strokeStyle = ringColor;
  ctx.fillStyle = ringColor;
  if (isRed) {
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = (isGeneral ? 1.3 : 0.95) * unit;
    if (isGeneral) ctx.setLineDash([5 * unit, 2.5 * unit]);
    ctx.beginPath();
    ctx.arc(cx, cy, 37.2 * unit, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = 0.85;
    const drawDiamond = (dx: number, dy: number) => {
      const px = cx + (dx - 50) * unit;
      const py = cy + (dy - 50) * unit;
      ctx.beginPath();
      ctx.moveTo(px, py - 2.5 * unit);
      ctx.lineTo(px + 2 * unit, py);
      ctx.lineTo(px, py + 2.5 * unit);
      ctx.lineTo(px - 2 * unit, py);
      ctx.closePath();
      ctx.fill();
    };
    drawDiamond(50, 8);
    drawDiamond(50, 92);
    drawDiamond(8, 50);
    drawDiamond(92, 50);
  } else {
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = (isGeneral ? 1.4 : 1.05) * unit;
    ctx.lineJoin = 'round';
    const octPts: [number, number][] = [
      [50, 12],
      [77, 23],
      [88, 50],
      [77, 77],
      [50, 88],
      [23, 77],
      [12, 50],
      [23, 23],
    ];
    ctx.beginPath();
    octPts.forEach(([ox, oy], i) => {
      const px = cx + (ox - 50) * unit;
      const py = cy + (oy - 50) * unit;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    ctx.globalAlpha = 0.8;
    const drawNail = (nx: number, ny: number) => {
      ctx.fillRect(cx + (nx - 50) * unit, cy + (ny - 50) * unit, 2.8 * unit, 2.8 * unit);
    };
    drawNail(48.6, 6.8);
    drawNail(48.6, 90.4);
    drawNail(6.8, 48.6);
    drawNail(90.4, 48.6);
  }

  // 帅/将内圈尊位点状圆环
  if (isGeneral) {
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 0.6 * unit;
    ctx.setLineDash([2 * unit, 3 * unit]);
    ctx.beginPath();
    ctx.arc(cx, cy, 31 * unit, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // 7. 阴刻书法汉字（严格复刻 CSS text-shadow 与 SVG dominantBaseline="central" 居中）
  const fontSpec = getCanvasFontFamily(fontScheme);
  const fontSize = 49 * unit;
  ctx.font = `${fontSpec.weight} ${fontSize}px ${fontSpec.family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 基于实际墨迹包围盒做精准垂直居中（与 SVG dominantBaseline="central" 对齐）
  const metrics = ctx.measureText(char);
  let textY = cy;
  if (metrics.actualBoundingBoxAscent > 0 && metrics.actualBoundingBoxDescent > 0) {
    const rawCenterShift = (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) * 0.5;
    const clampedShift = Math.max(-fontSize * 0.1, Math.min(fontSize * 0.1, rawCenterShift));
    textY = cy + clampedShift * 0.85;
  }

  if (palette.charStyle === 'engraved') {
    // 浅色胎骨阴刻：下亮缘 (0 1px 0) + 上凹槽阴影 (0 -1px 1px)
    ctx.save();
    ctx.shadowColor = palette.charShadowPrimary;
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1 * cssPx;
    ctx.fillStyle = palette.charColor;
    ctx.fillText(char, cx, textY);
    ctx.restore();

    ctx.save();
    ctx.shadowColor = palette.charShadowSecondary;
    ctx.shadowBlur = 1 * cssPx;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = -1 * cssPx;
    ctx.fillStyle = palette.charColor;
    ctx.fillText(char, cx, textY);
    ctx.restore();
  } else {
    // 深色乌木填金/银朱：柔和微光 (0 0 6px) + 向下压底投影 (0 1px 1px)
    ctx.save();
    ctx.shadowColor = palette.charShadowSecondary;
    ctx.shadowBlur = 6 * cssPx;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = palette.charColor;
    ctx.fillText(char, cx, textY);
    ctx.restore();

    ctx.save();
    ctx.shadowColor = palette.charShadowPrimary;
    ctx.shadowBlur = 1 * cssPx;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1 * cssPx;
    ctx.fillStyle = palette.charColor;
    ctx.fillText(char, cx, textY);
    ctx.restore();
  }

  // 最顶层清透纯色字形，防止阴影渗色浑浊
  ctx.fillStyle = palette.charColor;
  ctx.fillText(char, cx, textY);

  ctx.restore();
}

/** 烘焙图集 2：14 枚红黑棋子 + 选子悬浮影/光晕/警示环/合法落点标示 */
function bakePiecesSheet(options: BakeOptions): {
  canvas: HTMLCanvasElement;
  pieceSprites: Record<string, SpriteRect>;
  markerSprites: Record<string, SpriteRect>;
} {
  const { scale, useTraditionalChar } = options;
  const cellSize = Math.round(PIECE_CELL_LOGICAL * scale);
  const cols = 7;
  const rows = 3;
  const { canvas, ctx } = createSrgbCanvas(cellSize * cols, cellSize * rows);

  const pieceSprites: Record<string, SpriteRect> = {};
  const markerSprites: Record<string, SpriteRect> = {};

  const camps: Camp[] = ['red', 'black'];
  camps.forEach((camp, rowIdx) => {
    PIECE_TYPE_ORDER.forEach((pType, colIdx) => {
      const x = colIdx * cellSize;
      const y = rowIdx * cellSize;
      drawSinglePieceIntoCell(ctx, x, y, cellSize, camp, pType, options);
      const id = `${camp}_${pType}`;
      const labelObj = PIECE_LABELS[camp][pType];
      const char = useTraditionalChar ? labelObj.traditional : labelObj.simplified;
      pieceSprites[id] = {
        id,
        label: `${camp === 'red' ? '红' : '黑'}·${char}`,
        x,
        y,
        w: cellSize,
        h: cellSize,
        anchorX: Math.round(cellSize / 2),
        anchorY: Math.round(cellSize / 2),
      };
    });
  });

  // Row 2: 6 个标示与悬浮辅助切片
  const rowY = 2 * cellSize;
  const radius = (BOARD_PIECE_DIAMETER / 2) * scale;

  // [0] selected_shadow: 选中态分离地面投影
  {
    const x = 0 * cellSize;
    const cx = x + cellSize / 2;
    const cy = rowY + cellSize / 2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.15);
    g.addColorStop(0, 'rgba(8, 4, 2, 0.78)');
    g.addColorStop(0.55, 'rgba(8, 4, 2, 0.36)');
    g.addColorStop(0.85, 'rgba(8, 4, 2, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.15, 0, Math.PI * 2);
    ctx.fill();
    markerSprites.selected_shadow = {
      id: 'selected_shadow',
      label: '选子分离投影',
      x,
      y: rowY,
      w: cellSize,
      h: cellSize,
      anchorX: Math.round(cellSize / 2),
      anchorY: Math.round(cellSize / 2),
    };
  }

  // [1] selected_halo: 选中态鎏金外扩光晕环
  {
    const x = 1 * cellSize;
    const cx = x + cellSize / 2;
    const cy = rowY + cellSize / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(242, 210, 114, 0.92)';
    ctx.lineWidth = Math.max(1.5, 2.4 * scale);
    ctx.shadowColor = 'rgba(212, 175, 55, 0.55)';
    ctx.shadowBlur = 10 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 3.5 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 243, 196, 0.55)';
    ctx.lineWidth = Math.max(1, 1.2 * scale);
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 1.2 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    markerSprites.selected_halo = {
      id: 'selected_halo',
      label: '选子鎏金光晕',
      x,
      y: rowY,
      w: cellSize,
      h: cellSize,
      anchorX: Math.round(cellSize / 2),
      anchorY: Math.round(cellSize / 2),
    };
  }

  // [2] check_ring: 被将军统帅朱砂呼吸警示环
  {
    const x = 2 * cellSize;
    const cx = x + cellSize / 2;
    const cy = rowY + cellSize / 2;
    ctx.save();
    ctx.strokeStyle = '#D9382E';
    ctx.lineWidth = Math.max(2, 3.2 * scale);
    ctx.shadowColor = 'rgba(217, 56, 46, 0.85)';
    ctx.shadowBlur = 14 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    markerSprites.check_ring = {
      id: 'check_ring',
      label: '将军朱砂警示环',
      x,
      y: rowY,
      w: cellSize,
      h: cellSize,
      anchorX: Math.round(cellSize / 2),
      anchorY: Math.round(cellSize / 2),
    };
  }

  // [3] legal_dot: 空位合法落点松绿金边圆点
  {
    const x = 3 * cellSize;
    const cx = x + cellSize / 2;
    const cy = rowY + cellSize / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(62, 107, 82, 0.85)';
    ctx.shadowBlur = 9 * scale;
    ctx.fillStyle = '#3E6B52';
    ctx.beginPath();
    ctx.arc(cx, cy, 11 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.stroke();
    ctx.restore();
    markerSprites.legal_dot = {
      id: 'legal_dot',
      label: '合法落点标示',
      x,
      y: rowY,
      w: cellSize,
      h: cellSize,
      anchorX: Math.round(cellSize / 2),
      anchorY: Math.round(cellSize / 2),
    };
  }

  // [4] legal_capture_ring: 可吃敌子朱砂狙击环
  {
    const x = 4 * cellSize;
    const cx = x + cellSize / 2;
    const cy = rowY + cellSize / 2;
    ctx.save();
    ctx.strokeStyle = '#C8372D';
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.shadowColor = 'rgba(200, 55, 45, 0.85)';
    ctx.shadowBlur = 12 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 3.5 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    markerSprites.legal_capture_ring = {
      id: 'legal_capture_ring',
      label: '吃子瞄准朱环',
      x,
      y: rowY,
      w: cellSize,
      h: cellSize,
      anchorX: Math.round(cellSize / 2),
      anchorY: Math.round(cellSize / 2),
    };
  }

  // [5] impact_ring_red: 落子水墨震波环
  {
    const x = 5 * cellSize;
    const cx = x + cellSize / 2;
    const cy = rowY + cellSize / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(200, 55, 45, 0.82)';
    ctx.lineWidth = Math.max(1.5, 2.2 * scale);
    ctx.shadowColor = 'rgba(200, 55, 45, 0.45)';
    ctx.shadowBlur = 8 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.85, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    markerSprites.impact_ring_red = {
      id: 'impact_ring_red',
      label: '落子震波环',
      x,
      y: rowY,
      w: cellSize,
      h: cellSize,
      anchorX: Math.round(cellSize / 2),
      anchorY: Math.round(cellSize / 2),
    };
  }

  // [6] impact_ring_gold: 黑方/鎏金落子震波环
  {
    const x = 6 * cellSize;
    const cx = x + cellSize / 2;
    const cy = rowY + cellSize / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.82)';
    ctx.lineWidth = Math.max(1.5, 2.2 * scale);
    ctx.shadowColor = 'rgba(212, 175, 55, 0.45)';
    ctx.shadowBlur = 8 * scale;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.85, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    markerSprites.impact_ring_gold = {
      id: 'impact_ring_gold',
      label: '鎏金震波环',
      x,
      y: rowY,
      w: cellSize,
      h: cellSize,
      anchorX: Math.round(cellSize / 2),
      anchorY: Math.round(cellSize / 2),
    };
  }

  return { canvas, pieceSprites, markerSprites };
}

/** 烘焙图集 3：战局水墨朱印特效图集（吃子方印 / 将军横幅 / 绝杀牌匾 / 水墨晕圈 / 尘埃木屑） */
function bakeCombatFxSheet(options: BakeOptions): {
  canvas: HTMLCanvasElement;
  fxSprites: Record<string, SpriteRect>;
} {
  const { scale, useTraditionalChar } = options;
  const s = (v: number) => Math.round(v * scale);
  const sf = (v: number) => v * scale;

  const sheetW = s(640);
  const sheetH = s(520);
  const { canvas, ctx } = createSrgbCanvas(sheetW, sheetH);
  const fxSprites: Record<string, SpriteRect> = {};

  // 1. 辰州朱文「吃」方印 (120×120 逻辑格)
  {
    const rx = s(16);
    const ry = s(16);
    const rw = s(120);
    const rh = s(120);
    const boxSize = s(72);
    const bx = rx + Math.round((rw - boxSize) / 2);
    const by = ry + Math.round((rh - boxSize) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(12, 5, 3, 0.72)';
    ctx.shadowBlur = sf(18);
    ctx.shadowOffsetY = sf(8);
    ctx.fillStyle = 'rgba(158, 36, 36, 0.96)';
    traceRoundedRect(ctx, bx, by, boxSize, boxSize, sf(7));
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(244, 239, 230, 0.88)';
    ctx.lineWidth = Math.max(1.5, sf(1.8));
    traceRoundedRect(ctx, bx, by, boxSize, boxSize, sf(7));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(244, 239, 230, 0.6)';
    ctx.lineWidth = Math.max(1, sf(1.2));
    traceRoundedRect(ctx, bx + sf(4.5), by + sf(4.5), boxSize - sf(9), boxSize - sf(9), sf(4));
    ctx.stroke();

    ctx.fillStyle = '#F7F1E4';
    ctx.font = `400 ${Math.round(42 * scale)}px "XiangqiCalligraphySubset", "Kaiti SC", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('吃', rx + rw / 2, ry + rh / 2 + sf(2));

    fxSprites.capture_seal = {
      id: 'capture_seal',
      label: '朱文「吃」方印',
      x: rx,
      y: ry,
      w: rw,
      h: rh,
      anchorX: Math.round(rw / 2),
      anchorY: Math.round(rh / 2),
    };
  }

  // 2. 水墨淡晕环（朱砂 / 鎏金，各 160×160）
  const drawInkRipple = (id: string, label: string, rx: number, stroke: string, fill: string) => {
    const ry = s(16);
    const size = s(140);
    const cx = rx + size / 2;
    const cy = ry + size / 2;
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, cy, s(56), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1.5, sf(2));
    ctx.stroke();
    ctx.restore();
    fxSprites[id] = {
      id,
      label,
      x: rx,
      y: ry,
      w: size,
      h: size,
      anchorX: Math.round(size / 2),
      anchorY: Math.round(size / 2),
    };
  };
  drawInkRipple('ink_ripple_red', '水墨朱晕环', s(156), 'rgba(184, 50, 39, 0.65)', 'rgba(18, 10, 8, 0.24)');
  drawInkRipple('ink_ripple_gold', '水墨金晕环', s(316), 'rgba(212, 175, 55, 0.7)', 'rgba(18, 10, 8, 0.34)');

  // 3. 粒子切片（朱砂尘 / 鎏金尘 / 浅木屑 / 深木屑）
  const particleSpecs: { id: string; label: string; color: string; isSplinter: boolean; ox: number }[] = [
    { id: 'dust_cinnabar', label: '朱砂飞屑', color: '#C8372D', isSplinter: false, ox: 480 },
    { id: 'dust_gold', label: '鎏金星屑', color: '#D4AF37', isSplinter: false, ox: 516 },
    { id: 'dust_wood_light', label: '黄杨木屑', color: '#DFC196', isSplinter: true, ox: 552 },
    { id: 'dust_wood_dark', label: '紫檀木屑', color: '#8C5A36', isSplinter: true, ox: 588 },
  ];
  for (const ps of particleSpecs) {
    const px = s(ps.ox);
    const py = s(52);
    const pw = s(28);
    const ph = s(28);
    ctx.save();
    ctx.fillStyle = ps.color;
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = sf(3);
    if (ps.isSplinter) {
      ctx.fillRect(px + s(8), py + s(11), s(12), s(5));
    } else {
      ctx.beginPath();
      ctx.arc(px + pw / 2, py + ph / 2, sf(4.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    fxSprites[ps.id] = {
      id: ps.id,
      label: ps.label,
      x: px,
      y: py,
      w: pw,
      h: ph,
      anchorX: Math.round(pw / 2),
      anchorY: Math.round(ph / 2),
    };
  }

  // 4. 通用战局横幅牌匾烘焙（「將軍」与「絕殺」）
  const drawCombatBanner = (
    id: string,
    label: string,
    ry: number,
    mainText: string,
    subText: string,
    isMate: boolean
  ) => {
    const rx = s(20);
    const rw = s(600);
    const rh = s(156);
    const cy = ry + rh / 2;

    // 渐变水墨横带
    const bandH = isMate ? s(112) : s(84);
    const bandY = Math.round(cy - bandH / 2);
    const bandGrad = ctx.createLinearGradient(rx, 0, rx + rw, 0);
    bandGrad.addColorStop(0, 'rgba(20, 11, 9, 0)');
    bandGrad.addColorStop(0.24, isMate ? 'rgba(20, 11, 9, 0.92)' : 'rgba(22, 13, 10, 0.86)');
    bandGrad.addColorStop(0.76, isMate ? 'rgba(20, 11, 9, 0.92)' : 'rgba(22, 13, 10, 0.86)');
    bandGrad.addColorStop(1, 'rgba(20, 11, 9, 0)');
    ctx.fillStyle = bandGrad;
    ctx.fillRect(rx, bandY, rw, bandH);

    // 上下金/朱细边线
    const lineGrad = ctx.createLinearGradient(rx, 0, rx + rw, 0);
    const lineColor = isMate ? 'rgba(212, 175, 55, 0.45)' : 'rgba(184, 50, 39, 0.45)';
    lineGrad.addColorStop(0, 'rgba(0,0,0,0)');
    lineGrad.addColorStop(0.3, lineColor);
    lineGrad.addColorStop(0.7, lineColor);
    lineGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lineGrad;
    ctx.fillRect(rx, bandY, rw, Math.max(1, sf(1.5)));
    ctx.fillRect(rx, bandY + bandH - Math.max(1, sf(1.5)), rw, Math.max(1, sf(1.5)));

    // 居中朱印主牌匾
    const plaqueW = isMate ? s(280) : s(238);
    const plaqueH = isMate ? s(84) : s(72);
    const px = rx + Math.round((rw - plaqueW) / 2);
    const py = Math.round(cy - plaqueH / 2 - sf(8));

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = sf(24);
    ctx.shadowOffsetY = sf(10);
    ctx.fillStyle = isMate ? 'rgba(142, 30, 30, 0.96)' : 'rgba(158, 36, 36, 0.93)';
    traceRoundedRect(ctx, px, py, plaqueW, plaqueH, sf(8));
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = isMate ? '#E2BF59' : 'rgba(244, 239, 230, 0.72)';
    ctx.lineWidth = Math.max(1.5, sf(isMate ? 2.2 : 1.6));
    traceRoundedRect(ctx, px, py, plaqueW, plaqueH, sf(8));
    ctx.stroke();

    // 左右竖线装饰
    ctx.fillStyle = isMate ? 'rgba(226, 191, 89, 0.82)' : 'rgba(244, 239, 230, 0.58)';
    const barW = Math.max(2, sf(2.5));
    const barH = isMate ? s(44) : s(36);
    const barY = py + Math.round((plaqueH - barH) / 2);
    ctx.fillRect(px + s(24), barY, barW, barH);
    ctx.fillRect(px + plaqueW - s(24) - barW, barY, barW, barH);

    // 主书法字
    ctx.save();
    ctx.fillStyle = isMate ? '#FDF6E4' : '#F8F1E3';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = sf(4);
    ctx.shadowOffsetY = sf(2);
    ctx.font = `400 ${Math.round((isMate ? 54 : 46) * scale)}px "XiangqiCalligraphySubset", "Kaiti SC", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = Array.from(mainText);
    const gapX = isMate ? s(74) : s(62);
    ctx.fillText(chars[0], rx + rw / 2 - gapX / 2, py + plaqueH / 2 + sf(2));
    if (chars[1]) {
      ctx.fillText(chars[1], rx + rw / 2 + gapX / 2, py + plaqueH / 2 + sf(2));
    }
    ctx.restore();

    // 副铭文字
    ctx.fillStyle = isMate ? '#E8C55A' : '#F2DEC0';
    ctx.font = `700 ${Math.round(16 * scale)}px "XiangqiSerifSubset", "Songti SC", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subText, rx + rw / 2, py + plaqueH + sf(20));

    fxSprites[id] = {
      id,
      label,
      x: rx,
      y: ry,
      w: rw,
      h: rh,
      anchorX: Math.round(rw / 2),
      anchorY: Math.round(rh / 2),
    };
  };

  drawCombatBanner(
    'check_banner',
    useTraditionalChar ? '將軍水墨横幅' : '将军水墨横幅',
    s(176),
    useTraditionalChar ? '將軍' : '将军',
    '战局叫将',
    false
  );

  drawCombatBanner(
    'checkmate_banner',
    useTraditionalChar ? '絕殺定鼎牌匾' : '绝杀定鼎牌匾',
    s(348),
    useTraditionalChar ? '絕殺' : '绝杀',
    useTraditionalChar ? '勝局已定' : '胜局已定',
    true
  );

  return { canvas, fxSprites };
}

/**
 * 确定性 60fps 战局特效帧曲线（六端共用同一数学公式，指定 frameIndex 输出完全一致）
 */
export function evaluateDeterministicCombatFrame(
  type: CombatEffectType,
  frameIndex: number
): CombatFramePose {
  const totalFrames = type === 'checkmate' ? 126 : type === 'check' ? 84 : 56;
  const f = Math.max(0, Math.min(totalFrames, Math.round(frameIndex)));
  const p = f / totalFrames;

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

  let scale = 1;
  let opacity = 1;
  let offsetY = 0;
  let rotationDeg = 0;

  if (type === 'capture') {
    if (p < 0.18) {
      const k = easeOutExpo(p / 0.18);
      opacity = lerp(0, 0.98, k);
      scale = lerp(1.45, 1.0, k);
      offsetY = lerp(-8, -32, k);
      rotationDeg = lerp(-8, -3, k);
    } else if (p < 0.72) {
      const k = (p - 0.18) / 0.54;
      opacity = lerp(0.98, 0.94, k);
      scale = lerp(1.0, 1.02, k);
      offsetY = lerp(-32, -40, k);
      rotationDeg = lerp(-3, -2, k);
    } else {
      const k = (p - 0.72) / 0.28;
      opacity = lerp(0.94, 0, k);
      scale = lerp(1.02, 0.92, k);
      offsetY = lerp(-40, -56, k);
      rotationDeg = lerp(-2, 0, k);
    }
  } else {
    const enterEnd = type === 'checkmate' ? 0.14 : 0.15;
    const holdEnd = type === 'checkmate' ? 0.82 : 0.78;
    const startScale = type === 'checkmate' ? 1.32 : 1.26;
    if (p < enterEnd) {
      const k = easeOutExpo(p / enterEnd);
      opacity = lerp(0, 1, k);
      scale = lerp(startScale, 1, k);
    } else if (p < holdEnd) {
      const k = (p - enterEnd) / (holdEnd - enterEnd);
      opacity = 1;
      scale = lerp(1, type === 'checkmate' ? 1.02 : 1.01, k);
    } else {
      const k = (p - holdEnd) / (1 - holdEnd);
      opacity = lerp(1, 0, k);
      scale = lerp(type === 'checkmate' ? 1.02 : 1.01, 0.96, k);
    }
  }

  // 水墨晕圈前 44 帧扩散消隐
  const rp = Math.min(1, f / 44);
  const rippleScale = lerp(0.45, 2.15, easeOutExpo(rp));
  const rippleOpacity = lerp(0.72, 0, rp);

  // 克制棋盘微震（仅将军/绝杀前 16~20 帧）
  let shakeX = 0;
  let shakeY = 0;
  if (type === 'check' && f <= 15) {
    const sp = f / 15;
    shakeX = Math.round(Math.sin(sp * Math.PI * 4) * 2.5 * (1 - sp) * 10) / 10;
    shakeY = Math.round(Math.cos(sp * Math.PI * 3) * 1.5 * (1 - sp) * 10) / 10;
  } else if (type === 'checkmate' && f <= 20) {
    const sp = f / 20;
    shakeX = Math.round(Math.sin(sp * Math.PI * 5) * 4 * (1 - sp) * 10) / 10;
    shakeY = Math.round(Math.cos(sp * Math.PI * 4) * 2.5 * (1 - sp) * 10) / 10;
  }

  return {
    frame: f,
    totalFrames,
    progress: Math.round(p * 1000) / 1000,
    scale: Math.round(scale * 1000) / 1000,
    opacity: Math.round(opacity * 1000) / 1000,
    offsetY: Math.round(offsetY * 10) / 10,
    rotationDeg: Math.round(rotationDeg * 10) / 10,
    rippleScale: Math.round(rippleScale * 1000) / 1000,
    rippleOpacity: Math.round(rippleOpacity * 1000) / 1000,
    shakeX,
    shakeY,
  };
}

const ATLAS_CACHE = new Map<string, BakedAtlasBundle>();
const MAX_CACHE_ENTRIES = 8;

/** 清空内存中的离屏图集缓存（适用于长驻应用主题大批量切换或自动化测试收尾） */
export function clearAtlasCache(): void {
  ATLAS_CACHE.clear();
}

export function getBakeCacheKey(options: BakeOptions): string {
  return [
    options.themeId,
    options.fontScheme,
    options.useTraditionalChar ? 'trad' : 'simp',
    options.showCoordinates ? 'coord' : 'bare',
    `x${options.scale}`,
  ].join('|');
}

/**
 * 确定性离屏光栅烘焙主入口（带字体就绪等待、PNG sRGB 注入与 LRU 缓存）
 */
export async function bakeXiangqiAtlasBundle(
  options: BakeOptions,
  forceRebake = false
): Promise<BakedAtlasBundle> {
  const key = getBakeCacheKey(options);
  if (!forceRebake && ATLAS_CACHE.has(key)) {
    return ATLAS_CACHE.get(key)!;
  }

  // 等待离线 WOFF2 书法子集完全就绪，避免首次烘焙回退到系统字体
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      await Promise.all([
        document.fonts.load('900 48px "XiangqiSerifSubset"', '帥將車馬炮兵卒'),
        document.fonts.load('400 48px "XiangqiCalligraphySubset"', '楚河漢界吃將軍絕殺'),
        document.fonts.load('400 48px "XiangqiCursiveSubset"', '帥將傌砲'),
      ]);
      await document.fonts.ready;
    } catch {
      // Ignore font load errors in constrained headless environments
    }
  }

  const nowPerf = (): number =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  const startMs = nowPerf();

  const { canvas: boardCanvas, intersections } = bakeBoardSheet(options);
  const { canvas: piecesCanvas, pieceSprites, markerSprites } = bakePiecesSheet(options);
  const { canvas: fxCanvas, fxSprites } = bakeCombatFxSheet(options);

  const [boardPng, piecesPng, fxPng] = await Promise.all([
    canvasToSrgbPng(boardCanvas),
    canvasToSrgbPng(piecesCanvas),
    canvasToSrgbPng(fxCanvas),
  ]);

  const offsetY = getBoardOffsetY(options.showCoordinates);
  const logicalHeight = getBoardLogicalHeight(options.showCoordinates);
  const scriptTag = options.useTraditionalChar ? 'trad' : 'simp';
  const scaleTag = `@${options.scale}x`;

  const manifest: CrossPlatformAtlasManifest = {
    specVersion: '1.0.0',
    generator: 'XiangqiX Deterministic Raster Baker',
    colorSpace: 'sRGB',
    srgbChunkInjected:
      boardPng.srgbChunkVerified && piecesPng.srgbChunkVerified && fxPng.srgbChunkVerified,
    themeId: options.themeId,
    fontScheme: options.fontScheme,
    useTraditionalChar: options.useTraditionalChar,
    showCoordinates: options.showCoordinates,
    scale: options.scale,
    noiseAlgorithm: 'mulberry32-fbm-v1',
    noiseSeed: 12,
    geometry: {
      logicalWidth: BOARD_VIEW_W,
      logicalHeight,
      physicalWidth: boardCanvas.width,
      physicalHeight: boardCanvas.height,
      stepPx: Math.round(BOARD_STEP * options.scale),
      offsetXPx: Math.round(BOARD_OFFSET_X * options.scale),
      offsetYPx: Math.round(offsetY * options.scale),
      pieceDiameterPx: Math.round(BOARD_PIECE_DIAMETER * options.scale),
      intersections,
    },
    sheets: {
      board: {
        filename: `board-${options.themeId}-${scriptTag}${scaleTag}.png`,
        width: boardCanvas.width,
        height: boardCanvas.height,
        bytes: boardPng.bytes.byteLength,
        sha256: boardPng.sha256,
      },
      pieces: {
        filename: `pieces-${options.themeId}-${options.fontScheme}-${scriptTag}${scaleTag}.png`,
        width: piecesCanvas.width,
        height: piecesCanvas.height,
        bytes: piecesPng.bytes.byteLength,
        sha256: piecesPng.sha256,
      },
      fx: {
        filename: `fx-${scriptTag}${scaleTag}.png`,
        width: fxCanvas.width,
        height: fxCanvas.height,
        bytes: fxPng.bytes.byteLength,
        sha256: fxPng.sha256,
      },
    },
    pieceSprites,
    markerSprites,
    fxSprites,
    desktopDpiPolicy: {
      windowsFractionalScaling: 'device-pixel-integer-snapping',
      macosColorProfile: 'CGColorSpace.sRGB-strict',
      harmonyOsDensityPolicy: 'vp2px-integer-physical-blit',
      linuxWaylandPolicy: 'srgb-nearest-neighbor-no-fontconfig',
      interpolationOnIntegerScale: 'nearest-neighbor',
    },
    animationSpec: {
      fps: 60,
      captureFrames: 56,
      checkFrames: 84,
      checkmateFrames: 126,
      landBounceFrames: 12,
      dustParticleSeedRule: '(effectId * 31 + idx * 17) % 97 / 97',
    },
  };

  const bundle: BakedAtlasBundle = {
    key,
    options,
    bakeDurationMs: Math.max(1, Math.round(nowPerf() - startMs)),
    boardCanvas,
    piecesCanvas,
    fxCanvas,
    boardPng,
    piecesPng,
    fxPng,
    manifest,
  };

  if (ATLAS_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = ATLAS_CACHE.keys().next().value;
    if (oldestKey) ATLAS_CACHE.delete(oldestKey);
  }
  ATLAS_CACHE.set(key, bundle);

  return bundle;
}
