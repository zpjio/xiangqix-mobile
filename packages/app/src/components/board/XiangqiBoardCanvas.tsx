import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Taro from '@tarojs/taro';
import { Canvas, View, Text } from '@tarojs/components';
import {
  AppTheme,
  BoardMaterial,
  BoardMatrix,
  FoulWarningInfo,
  iccsToCoords,
  Piece,
  resolvePieceGlyph,
  PieceCraftStyle,
} from '@xiangqix/core';
import { getTaroSystemSafeInsets } from '@/adapters/taroAdapter';
import { unlockAudioContext } from '@/adapters/soundEffects';
import { useAppStoreSelector } from '@/store/appStore';
import type { BoardArrow, BoardMoveEffect, SealStampInfo } from './XiangqiBoard';

export interface XiangqiBoardCanvasProps {
  board: BoardMatrix;
  flipped: boolean;
  craftStyle: PieceCraftStyle;
  boardMaterial?: BoardMaterial;
  showCoordinates: boolean;
  selectedSquare: { row: number; col: number } | null;
  legalTargets: { toRow: number; toCol: number }[];
  lastMove: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null;
  hintSquare?: { row: number; col: number } | null;
  arrows?: BoardArrow[];
  moveEffect?: BoardMoveEffect | null;
  inkEffectsEnabled?: boolean;
  inCheckCamp?: 'red' | 'black' | null;
  sandboxActive?: boolean;
  foulWarningTargets?: Map<string, FoulWarningInfo>;
  pendingConfirmTarget?: { row: number; col: number } | null;
  sealStamp?: SealStampInfo | null;
  onDismissSeal?: () => void;
  setupMode?: boolean;
  setupAllowedTargets?: Set<string>;
  canDragPiece?: (piece: Piece) => boolean;
  getLegalTargetsForDrag?: (row: number, col: number) => { toRow: number; toCol: number }[];
  onDropMove?: (fromRow: number, fromCol: number, toRow: number, toCol: number) => void;
  onIllegalDrop?: (fromRow: number, fromCol: number, toRow: number, toCol: number) => void;
  onSquareClick: (row: number, col: number) => void;
  radarThreatSquares?: { row: number; col: number; reason: string; severity: 'high' | 'medium' }[];
  radarUnsafeTargets?: Map<string, { reason: string }>;
  radarCaptureTargets?: Map<string, 'free' | 'good' | 'trade' | 'risky'>;
  blockedHintSquare?: { row: number; col: number; blockerPos?: { row: number; col: number }; label: string } | null;
  blindfoldMode?: 'none' | 'hide-pieces';
  onSwipeStep?: (dir: 'prev' | 'next') => void;
  isDarkTheme?: boolean;
}

const RED_FILES_LABEL = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const BLACK_FILES_LABEL = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

interface BoardPaletteColors {
  paper1: string;
  paper2: string;
  line: string;
  frame1: string;
  frame2: string;
}

const BOARD_PALETTE: Record<BoardMaterial, Record<AppTheme, BoardPaletteColors>> = {
  xuanpaper: {
    eyecare: {
      paper1: '#E6D2AB',
      paper2: '#D8BE8F',
      line: '#3C2D20',
      frame1: '#4B3224',
      frame2: '#24160F',
    },
    light: {
      paper1: '#ECDAC0',
      paper2: '#DFC59C',
      line: '#34281E',
      frame1: '#422B20',
      frame2: '#231610',
    },
    dark: {
      paper1: '#DEC79F',
      paper2: '#CCA978',
      line: '#2B2017',
      frame1: '#342219',
      frame2: '#1B110D',
    },
  },
  nanmu: {
    eyecare: {
      paper1: '#DFB06E',
      paper2: '#C28A48',
      line: '#2F1D0E',
      frame1: '#4B3224',
      frame2: '#24160F',
    },
    light: {
      paper1: '#DFB06E',
      paper2: '#C28A48',
      line: '#2F1D0E',
      frame1: '#422B20',
      frame2: '#231610',
    },
    dark: {
      paper1: '#C89656',
      paper2: '#A67338',
      line: '#24160A',
      frame1: '#342219',
      frame2: '#1B110D',
    },
  },
  qinghua: {
    eyecare: {
      paper1: '#E3EBE8',
      paper2: '#CBD9D6',
      line: '#1E3442',
      frame1: '#2C3E4A',
      frame2: '#141E24',
    },
    light: {
      paper1: '#E3EBE8',
      paper2: '#CBD9D6',
      line: '#1E3442',
      frame1: '#2C3E4A',
      frame2: '#141E24',
    },
    dark: {
      paper1: '#C5D2D0',
      paper2: '#A8B8B8',
      line: '#182B38',
      frame1: '#24323B',
      frame2: '#11181D',
    },
  },
};

const PIECE_PALETTE: Record<
  PieceCraftStyle,
  {
    redStops: [string, string, string, string];
    darkRedStops?: [string, string, string, string];
    blackStops: [string, string, string, string];
    redGlyph: string;
    darkRedGlyph?: string;
    blackGlyph: string;
    darkBlackGlyph?: string;
    redRing: string;
    darkRedRing?: string;
    blackRing: string;
  }
> = {
  'boxwood-ebony': {
    redStops: ['#F0DEC0', '#DFC397', '#C5A370', '#9E7C4F'],
    darkRedStops: ['#EAD4B2', '#D8BA8E', '#BE9A68', '#967248'],
    blackStops: ['#413A34', '#2C2622', '#1F1B18', '#151210'],
    redGlyph: '#9E2623',
    darkRedGlyph: '#9E2D29',
    blackGlyph: '#D4AE54',
    darkBlackGlyph: '#CFA952',
    redRing: '#9E2623',
    darkRedRing: '#9E2D29',
    blackRing: '#CFA952',
  },
  'ebony-gilt': {
    redStops: ['#522521', '#3B1815', '#290F0D', '#1A0908'],
    blackStops: ['#413A34', '#2C2622', '#1F1B18', '#151210'],
    redGlyph: '#DF6652',
    darkRedGlyph: '#D96552',
    blackGlyph: '#D4AE54',
    darkBlackGlyph: '#CFA952',
    redRing: '#D45F4C',
    blackRing: '#CFA952',
  },
  'jade-white': {
    redStops: ['#F5F1E8', '#E8E1D2', '#D4C9B5', '#B8AB94'],
    blackStops: ['#F5F1E8', '#E8E1D2', '#D4C9B5', '#B8AB94'],
    redGlyph: '#9E2623',
    darkRedGlyph: '#9E2D29',
    blackGlyph: '#24201C',
    darkBlackGlyph: '#231F1B',
    redRing: '#9E2623',
    darkRedRing: '#9E2D29',
    blackRing: '#2E2924',
  },
};

const CANNON_PAWN_STARS: [number, number][] = [
  [2, 1], [2, 7],
  [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
  [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
  [7, 1], [7, 7],
];

let canvasInstanceCounter = 1;

function resolveBoardDimensions(): { width: number; height: number; fill: boolean } {
  const insets = getTaroSystemSafeInsets();
  // 窄屏（<640px）抵消父容器 main 的 px-2.5，左右各留 4px 呼吸 → 宽 = 屏宽 - 8；
  // 宽屏保留 px-2.5 由 mx-auto 居中，不额外扣减。
  const fill = insets.windowWidth < 640;
  // 高度预留 216→150、系数 0.9→0.96，避免矮屏/多 UI 页面把棋盘压小；
  // 常规竖屏宽度先到顶，该分支仅在矮屏生效。
  const maxHBased = (insets.windowHeight - insets.statusBarTopPx - insets.safeBottomPx - 150) * 0.96;
  const maxWBased = insets.windowWidth - (fill ? 8 : 20);
  const width = Math.round(Math.max(256, Math.min(Math.min(maxWBased, maxHBased), 600)));
  const height = Math.round(width / 0.9);
  return { width, height, fill };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export const XiangqiBoardCanvas: React.FC<XiangqiBoardCanvasProps> = React.memo((props) => {
  const {
    board,
    flipped,
    craftStyle,
    boardMaterial = 'xuanpaper',
    showCoordinates,
    selectedSquare,
    legalTargets,
    lastMove,
    hintSquare,
    arrows = [],
    moveEffect,
    inkEffectsEnabled = true,
    inCheckCamp,
    sandboxActive,
    foulWarningTargets,
    pendingConfirmTarget,
    sealStamp,
    onDismissSeal,
    setupMode = false,
    setupAllowedTargets,
    canDragPiece,
    getLegalTargetsForDrag,
    onDropMove,
    onIllegalDrop,
    onSquareClick,
    radarThreatSquares = [],
    radarUnsafeTargets,
    radarCaptureTargets,
    blockedHintSquare,
    blindfoldMode = 'none',
    onSwipeStep,
    isDarkTheme = false,
  } = props;

  const storeTheme = useAppStoreSelector((s) => s.prefs.theme);
  const useTraditionalChar = useAppStoreSelector((s) => !!s.prefs.useTraditionalChar);
  const hideNativeCanvas = useAppStoreSelector(
    (s) =>
      process.env.TARO_ENV === 'weapp' &&
      (s.openModalCount > 0 ||
        s.settingsOpen ||
        s.accountDrawerOpen ||
        s.loginModalOpen ||
        (!s.progress.onboardingTriageCompleted && !s.triageSuppressedForDuel))
  );
  const activeTheme: AppTheme = isDarkTheme ? 'dark' : storeTheme;
  const activeIsDark = activeTheme === 'dark';

  const instanceIdRef = useRef<number | null>(null);
  if (instanceIdRef.current === null) {
    instanceIdRef.current = canvasInstanceCounter++;
  }
  const staticCanvasId = `xq-static-${instanceIdRef.current}`;
  const dynamicCanvasId = `xq-dynamic-${instanceIdRef.current}`;

  const [dims, setDims] = useState(resolveBoardDimensions);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dynamicCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  const dprRef = useRef<number>(2);
  const [checkShake, setCheckShake] = useState(false);

  // 拖拽状态保存在 ref 中，移动过程 0 次 React setState / setData，保证 60fps
  const gestureRef = useRef<{
    active: boolean;
    dragging: boolean;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    fromRow: number;
    fromCol: number;
    piece: Piece | null;
    dragTargets: { toRow: number; toCol: number }[];
    rafId: number | null;
  }>({
    active: false,
    dragging: false,
    startX: 0,
    startY: 0,
    curX: 0,
    curY: 0,
    fromRow: -1,
    fromCol: -1,
    piece: null,
    dragTargets: [],
    rafId: null,
  });

  const latestPropsRef = useRef(props);
  latestPropsRef.current = props;

  const [effectRipple, setEffectRipple] = useState<{
    row: number;
    col: number;
    isCapture: boolean;
    isCheck: boolean;
    calloutText?: string;
    startedAt: number;
  } | null>(null);

  useEffect(() => {
    if (!moveEffect) return;
    if (moveEffect.isCheck) {
      setCheckShake(true);
      const t = setTimeout(() => setCheckShake(false), 260);
      return () => clearTimeout(t);
    }
  }, [moveEffect]);

  useEffect(() => {
    if (!moveEffect || !inkEffectsEnabled) return;
    setEffectRipple({
      row: moveEffect.row,
      col: moveEffect.col,
      isCapture: moveEffect.isCapture,
      isCheck: moveEffect.isCheck,
      calloutText: moveEffect.calloutText,
      startedAt: Date.now(),
    });
    const t = setTimeout(() => setEffectRipple(null), 520);
    return () => clearTimeout(t);
  }, [moveEffect, inkEffectsEnabled]);

  useEffect(() => {
    if (process.env.TARO_ENV === 'weapp' || typeof window === 'undefined') return;
    // 移动端 H5 地址栏伸缩会触发 resize，但宽度未变；仅在宽度变化或高度大幅变化（横竖屏）时重算，
    // 避免棋盘尺寸随浏览器 UI 收放反复跳变。
    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w === lastW && Math.abs(h - lastH) < 120) return;
      lastW = w;
      lastH = h;
      setDims(resolveBoardDimensions());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const geometry = useMemo(() => {
    const W = dims.width;
    const H = dims.height;
    const framePad = Math.max(8, Math.round(W * 0.024));
    const innerW = W - framePad * 2;
    const innerH = H - framePad * 2;
    const cellW = innerW / 9;
    const cellH = innerH / 10;
    const ox = framePad + cellW / 2;
    const oy = framePad + cellH / 2;
    // 棋子直径由格子的 87% 提升到 94%，吃掉大部分格间留白（相邻棋子仍留约 6% 间隙）。
    const pieceRadius = Math.min(cellW, cellH) * 0.47;
    return { W, H, framePad, innerW, innerH, cellW, cellH, ox, oy, pieceRadius, fill: dims.fill };
  }, [dims]);

  const toCanvasXY = useCallback(
    (row: number, col: number) => {
      const vc = flipped ? 8 - col : col;
      const vr = flipped ? 9 - row : row;
      return {
        x: geometry.ox + vc * geometry.cellW,
        y: geometry.oy + vr * geometry.cellH,
      };
    },
    [flipped, geometry]
  );

  const fromLocalXY = useCallback(
    (x: number, y: number): { row: number; col: number } | null => {
      const vc = Math.round((x - geometry.ox) / geometry.cellW);
      const vr = Math.round((y - geometry.oy) / geometry.cellH);
      if (vc < 0 || vc > 8 || vr < 0 || vr > 9) return null;
      return {
        row: flipped ? 9 - vr : vr,
        col: flipped ? 8 - vc : vc,
      };
    },
    [flipped, geometry]
  );

  const drawStaticLayer = useCallback(() => {
    const canvas = staticCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = dprRef.current;
    const { W, H, framePad, innerW, innerH, cellW, cellH, ox, oy } = geometry;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const matPalette = BOARD_PALETTE[boardMaterial] || BOARD_PALETTE.xuanpaper;
    const pal = matPalette[activeTheme] || matPalette.eyecare;
    const paper1 = pal.paper1;
    const paper2 = pal.paper2;
    const lineColor = pal.line;

    // 1. 紫檀外框
    const frameGrad = ctx.createLinearGradient(0, 0, W, H);
    frameGrad.addColorStop(0, pal.frame1);
    frameGrad.addColorStop(1, pal.frame2);
    ctx.fillStyle = frameGrad;
    drawRoundedRect(ctx, 0, 0, W, H, 12);
    ctx.fill();

    // 内嵌金边线
    ctx.strokeStyle = 'rgba(207, 169, 82, 0.28)';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, framePad - 2, framePad - 2, innerW + 4, innerH + 4, 8);
    ctx.stroke();

    // 2. 盘面底纹
    const boardGrad = ctx.createRadialGradient(W * 0.42, H * 0.35, 16, W * 0.5, H * 0.5, W * 0.8);
    boardGrad.addColorStop(0, paper1);
    boardGrad.addColorStop(1, paper2);
    ctx.fillStyle = boardGrad;
    drawRoundedRect(ctx, framePad, framePad, innerW, innerH, 6);
    ctx.fill();

    // 3. 棋盘十横九纵网格线
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.25;
    for (let r = 0; r < 10; r++) {
      const y = oy + r * cellH;
      ctx.beginPath();
      ctx.moveTo(ox, y);
      ctx.lineTo(ox + 8 * cellW, y);
      ctx.stroke();
    }
    for (let c = 0; c < 9; c++) {
      const x = ox + c * cellW;
      ctx.beginPath();
      if (c === 0 || c === 8) {
        ctx.moveTo(x, oy);
        ctx.lineTo(x, oy + 9 * cellH);
      } else {
        ctx.moveTo(x, oy);
        ctx.lineTo(x, oy + 4 * cellH);
        ctx.moveTo(x, oy + 5 * cellH);
        ctx.lineTo(x, oy + 9 * cellH);
      }
      ctx.stroke();
    }

    // 外框加粗双线
    ctx.lineWidth = 2.1;
    ctx.strokeRect(ox - 2.5, oy - 2.5, 8 * cellW + 5, 9 * cellH + 5);

    // 4. 九宫斜线
    ctx.lineWidth = 1.15;
    const palaceLines: [number, number, number, number][] = [
      [3, 0, 5, 2],
      [5, 0, 3, 2],
      [3, 7, 5, 9],
      [5, 7, 3, 9],
    ];
    for (const [c1, r1, c2, r2] of palaceLines) {
      ctx.beginPath();
      ctx.moveTo(ox + c1 * cellW, oy + r1 * cellH);
      ctx.lineTo(ox + c2 * cellW, oy + r2 * cellH);
      ctx.stroke();
    }

    // 5. 炮兵十字星花标
    const arm = Math.max(4, cellW * 0.14);
    const gap = Math.max(2.5, cellW * 0.08);
    ctx.lineWidth = 1.05;
    for (const [sr, sc] of CANNON_PAWN_STARS) {
      const cx = ox + sc * cellW;
      const cy = oy + sr * cellH;
      const drawCorner = (sx: number, sy: number) => {
        ctx.beginPath();
        ctx.moveTo(cx + sx * gap, cy + sy * (gap + arm));
        ctx.lineTo(cx + sx * gap, cy + sy * gap);
        ctx.lineTo(cx + sx * (gap + arm), cy + sy * gap);
        ctx.stroke();
      };
      if (sc > 0) {
        drawCorner(-1, -1);
        drawCorner(-1, 1);
      }
      if (sc < 8) {
        drawCorner(1, -1);
        drawCorner(1, 1);
      }
    }

    // 6. 楚河汉界
    ctx.fillStyle = lineColor;
    ctx.globalAlpha = 0.78;
    const riverFontPx = Math.max(13, Math.round(cellH * 0.44));
    // 与 H5 SVG 楚河汉界文字使用同一字体栈，避免两端书体不一致
    ctx.font = `bold ${riverFontPx}px "Noto Serif SC", "Songti SC", "SimSun", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const riverY = oy + 4.5 * cellH;
    ctx.fillText(flipped ? '漢  界' : '楚  河', ox + 2 * cellW, riverY);
    ctx.fillText(flipped ? '楚  河' : '漢  界', ox + 6 * cellW, riverY);
    ctx.globalAlpha = 1;

    // 7. 纵线坐标刻字
    if (showCoordinates) {
      const topCoords = flipped ? [...RED_FILES_LABEL].reverse() : BLACK_FILES_LABEL;
      const bottomCoords = flipped ? [...BLACK_FILES_LABEL].reverse() : RED_FILES_LABEL;
      const coordPx = Math.max(9, Math.round(cellW * 0.24));
      ctx.font = `600 ${coordPx}px "PingFang SC", "Noto Serif SC", sans-serif`;
      ctx.fillStyle = lineColor;
      ctx.globalAlpha = 0.7;
      for (let c = 0; c < 9; c++) {
        const x = ox + c * cellW;
        ctx.fillText(topCoords[c], x, framePad + cellH * 0.16);
        ctx.fillText(bottomCoords[c], x, H - framePad - cellH * 0.14);
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }, [activeTheme, boardMaterial, flipped, geometry, showCoordinates]);

  const drawSinglePiece = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      piece: Piece,
      cx: number,
      cy: number,
      radius: number,
      craft: PieceCraftStyle,
      opts: { isSelected?: boolean; isLastMove?: boolean; isHinted?: boolean; scale?: number; alpha?: number } = {}
    ) => {
      const pal = PIECE_PALETTE[craft] || PIECE_PALETTE['boxwood-ebony'];
      const isRed = piece.camp === 'red';
      const stops = isRed
        ? activeIsDark && pal.darkRedStops
          ? pal.darkRedStops
          : pal.redStops
        : pal.blackStops;
      const ringColor = isRed
        ? activeIsDark && pal.darkRedRing
          ? pal.darkRedRing
          : pal.redRing
        : pal.blackRing;
      const glyphColor = isRed
        ? activeIsDark && pal.darkRedGlyph
          ? pal.darkRedGlyph
          : pal.redGlyph
        : activeIsDark && pal.darkBlackGlyph
          ? pal.darkBlackGlyph
          : pal.blackGlyph;
      const r = radius * (opts.scale || 1);

      ctx.save();
      if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;

      // 高速软投影（避免每帧 32 次 shadowBlur 离屏高斯模糊造成的卡顿）
      ctx.fillStyle = opts.isSelected ? 'rgba(154, 99, 22, 0.34)' : 'rgba(28, 20, 12, 0.24)';
      ctx.beginPath();
      ctx.arc(cx, cy + (opts.isSelected ? 3.2 : 2.2), r * (opts.isSelected ? 1.05 : 1.01), 0, Math.PI * 2);
      ctx.fill();

      // 四阶径向立体木雕/白玉渐层。
      // H5 CSS 为 radial-gradient(circle at 32% 28%, ...)：相对棋子直径 2r，
      // 高光中心偏移 = 32%*2r - r = -0.36r / 28%*2r - r = -0.44r。
      const grad = ctx.createRadialGradient(
        cx - 0.36 * r,
        cy - 0.44 * r,
        r * 0.04,
        cx,
        cy,
        r
      );
      grad.addColorStop(0, stops[0]);
      grad.addColorStop(0.44, stops[1]);
      grad.addColorStop(0.76, stops[2]);
      grad.addColorStop(1, stops[3]);

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      // 选中 / 上手 / 提示外环。
      // 选中态对齐 H5 的 boxShadow：gold 外圈 + 整体放大上移（放大上移在 drawPieces 调用处处理）。
      // Canvas 2D 不解析 CSS 变量，这里按 activeTheme 取 --xq-accent-gold 的对应色值。
      if (opts.isSelected) {
        ctx.strokeStyle = activeIsDark ? '#D4A148' : activeTheme === 'light' ? '#9C6615' : '#9A6316';
        ctx.lineWidth = Math.max(1.8, r * 0.05);
        ctx.stroke();
      } else if (opts.isHinted) {
        ctx.strokeStyle = '#226E50';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else if (opts.isLastMove) {
        ctx.strokeStyle = 'rgba(154, 99, 22, 0.8)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // SVG viewBox 为 100、棋子半径按 50 计，Canvas 半径 r 对应 50 单位：
      // SVG r=47.5/44/38 -> Canvas 0.95r/0.88r/0.76r（此前 0.94/0.85/0.72 偏小，棋子显得更瘦）。
      // 外缘高光倒角线
      ctx.strokeStyle = isRed ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = Math.max(0.7, r * 0.02);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.95, 0, Math.PI * 2);
      ctx.stroke();

      // 外弦纹阴刻圈（SVG r=44、strokeWidth 2.4 -> 0.88r / 2.4% 直径）
      ctx.strokeStyle = ringColor;
      ctx.globalAlpha = (opts.alpha ?? 1) * 0.88;
      ctx.lineWidth = Math.max(1, r * 0.048);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
      ctx.stroke();

      // 红方内圆圈 vs 黑方八角八卦内纹（与 SVG XiangqiPiece 保持一致，r=38 -> 0.76r）
      ctx.lineWidth = Math.max(0.8, r * 0.024);
      ctx.globalAlpha = (opts.alpha ?? 1) * 0.65;
      ctx.beginPath();
      if (isRed) {
        ctx.arc(cx, cy, r * 0.76, 0, Math.PI * 2);
      } else {
        const octR = r * 0.76;
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4;
          const vx = cx + Math.cos(ang) * octR;
          const vy = cy + Math.sin(ang) * octR;
          if (k === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
      }
      ctx.stroke();

      // 四方位刻痕：H5 红方为 4 个菱形（尖端 r=44 → 0.88r），黑方为 4 个方块（中心 r=40 → 0.80r）
      // 4 个图形合并为一条路径，只 fill 一次（小程序 Canvas 2D 每次路径提交都有开销）
      ctx.globalAlpha = (opts.alpha ?? 1) * (isRed ? 0.72 : 0.75);
      ctx.fillStyle = ringColor;
      const tick = r * (isRed ? 0.88 : 0.8);
      const tickSize = r * 0.06;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2 - Math.PI / 2;
        const tx = cx + Math.cos(ang) * tick;
        const ty = cy + Math.sin(ang) * tick;
        if (isRed) {
          ctx.moveTo(tx, ty - tickSize * 1.35);
          ctx.lineTo(tx + tickSize, ty);
          ctx.lineTo(tx, ty + tickSize * 1.35);
          ctx.lineTo(tx - tickSize, ty);
          ctx.closePath();
        } else {
          const half = tickSize * 0.83;
          ctx.rect(tx - half, ty - half, half * 2, half * 2);
        }
      }
      ctx.fill();

      // 将/帅额外四角小刻线（SVG M27,27 L33,27 M27,27 L27,33 -> 0.34r~0.46r 象限）
      if (piece.type === 'general') {
        ctx.globalAlpha = (opts.alpha ?? 1) * (isRed ? 0.65 : 0.7);
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = Math.max(0.8, r * 0.024);
        const inner = r * 0.34;
        const outer = r * 0.46;
        ctx.beginPath();
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            const ax = cx + sx * inner;
            const ay = cy + sy * inner;
            ctx.moveTo(ax, ay);
            ctx.lineTo(ax + sx * (outer - inner), ay);
            ctx.moveTo(ax, ay);
            ctx.lineTo(ax, ay + sy * (outer - inner));
          }
        }
        ctx.stroke();
      }

      // 棋子文字阴刻：字体栈与 H5 SVG 的 .font-serif-sc 保持一致（宋体优先），
      // 字重对齐 H5 的 font-black(900)；字号对齐 .xq-piece-glyph 的 52cqi ≈ 1.02r。
      ctx.globalAlpha = opts.alpha ?? 1;
      ctx.fillStyle = glyphColor;
      ctx.font = `900 ${Math.round(r * 1.02)}px "Noto Serif SC", "Songti SC", "SimSun", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // H5 textShadow：浅底亮边 + 暗侧阴影，Canvas 用两层错位 fillText 近似
      const glyph = resolvePieceGlyph(piece.camp, piece.type, useTraditionalChar);
      const isDarkGlyph = craft === 'ebony-gilt' || (!isRed && craft === 'boxwood-ebony');
      if (!isDarkGlyph) {
        ctx.fillStyle = 'rgba(255, 250, 240, 0.62)';
        ctx.fillText(glyph, cx, cy + Math.max(0.6, r * 0.02));
      } else {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.fillText(glyph, cx, cy + Math.max(0.8, r * 0.03));
      }
      ctx.fillStyle = glyphColor;
      ctx.fillText(glyph, cx, cy + 0.5 - Math.max(0.3, r * 0.008));

      ctx.restore();
    },
    // activeTheme 未列入依赖会导致 eyecare ↔ light 互切时选中金环沿用旧色（两者 isDark 都为 false）
    [activeIsDark, activeTheme, useTraditionalChar]
  );

  const drawDynamicLayer = useCallback(() => {
    const canvas = dynamicCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const p = latestPropsRef.current;
    const dpr = dprRef.current;
    const { W, H, cellW, cellH, pieceRadius } = geometry;
    const g = gestureRef.current;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 1. 上一步起止角标
    if (p.lastMove) {
      for (const pt of [
        { row: p.lastMove.fromRow, col: p.lastMove.fromCol },
        { row: p.lastMove.toRow, col: p.lastMove.toCol },
      ]) {
        const { x, y } = toCanvasXY(pt.row, pt.col);
        const half = pieceRadius * 1.04;
        const corner = Math.max(4, half * 0.34);
        ctx.strokeStyle = 'rgba(154, 99, 22, 0.78)';
        ctx.lineWidth = 1.8;
        for (const [sx, sy] of [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ]) {
          ctx.beginPath();
          ctx.moveTo(x + sx * half, y + sy * (half - corner));
          ctx.lineTo(x + sx * half, y + sy * half);
          ctx.lineTo(x + sx * (half - corner), y + sy * half);
          ctx.stroke();
        }
      }
    }

    // 2. 危险雷达己方受攻警报环
    for (const threat of p.radarThreatSquares || []) {
      const { x, y } = toCanvasXY(threat.row, threat.col);
      ctx.save();
      ctx.strokeStyle = threat.severity === 'high' ? '#A62E28' : '#B85A24';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(x, y, pieceRadius * 1.12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. 合法落点提示 (拖拽中优先使用 dragTargets)
    const activeLegalTargets = g.dragging ? g.dragTargets : p.legalTargets;
    const legalSet = new Set(activeLegalTargets.map((m) => `${m.toRow},${m.toCol}`));

    for (const target of activeLegalTargets) {
      const { x, y } = toCanvasXY(target.toRow, target.toCol);
      const key = `${target.toRow},${target.toCol}`;
      const occ = p.board[target.toRow]?.[target.toCol];
      const unsafe = p.radarUnsafeTargets?.get(key);
      const captureTag = p.radarCaptureTargets?.get(key);
      const foul = p.foulWarningTargets?.get(key);

      if (occ) {
        ctx.save();
        ctx.strokeStyle = unsafe || foul ? '#B85A24' : '#226E50';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(x, y, pieceRadius * 1.08, 0, Math.PI * 2);
        ctx.stroke();
        if (captureTag === 'free' || captureTag === 'good') {
          ctx.fillStyle = '#226E50';
          ctx.fillRect(x + pieceRadius * 0.45, y - pieceRadius * 1.05, 22, 13);
          ctx.fillStyle = '#FAF6EE';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(captureTag === 'free' ? '白吃' : '好吃', x + pieceRadius * 0.45 + 11, y - pieceRadius * 1.05 + 6.5);
        }
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle = unsafe || foul ? 'rgba(184, 90, 36, 0.85)' : 'rgba(34, 110, 80, 0.82)';
        ctx.beginPath();
        ctx.arc(x, y, Math.max(4.5, pieceRadius * 0.25), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 摆局模式允许落点
    if (p.setupMode && p.setupAllowedTargets) {
      for (const key of p.setupAllowedTargets) {
        const [rStr, cStr] = key.split(',');
        const r = Number(rStr);
        const c = Number(cStr);
        if (!Number.isNaN(r) && !Number.isNaN(c)) {
          const { x, y } = toCanvasXY(r, c);
          ctx.save();
          ctx.strokeStyle = 'rgba(154, 99, 22, 0.55)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(x, y, pieceRadius * 0.42, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 4. 二次确认金色呼吸环
    if (p.pendingConfirmTarget) {
      const { x, y } = toCanvasXY(p.pendingConfirmTarget.row, p.pendingConfirmTarget.col);
      ctx.save();
      ctx.strokeStyle = '#D9923B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, pieceRadius * 1.15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. 引擎建议 / 威胁箭头
    for (const arrow of p.arrows || []) {
      const coords = iccsToCoords(arrow.iccs);
      if (!coords) continue;
      const fromPt = toCanvasXY(coords.fromRow, coords.fromCol);
      const toPt = toCanvasXY(coords.toRow, coords.toCol);
      const dx = toPt.x - fromPt.x;
      const dy = toPt.y - fromPt.y;
      const len = Math.hypot(dx, dy);
      if (len < 6) continue;
      const ux = dx / len;
      const uy = dy / len;
      const startX = fromPt.x + ux * (pieceRadius * 0.42);
      const startY = fromPt.y + uy * (pieceRadius * 0.42);
      const endX = toPt.x - ux * (pieceRadius * 0.48);
      const endY = toPt.y - uy * (pieceRadius * 0.48);

      ctx.save();
      ctx.strokeStyle = arrow.color;
      ctx.fillStyle = arrow.color;
      ctx.globalAlpha = 0.86;
      ctx.lineWidth = Math.max(3, cellW * 0.1);
      ctx.lineCap = 'round';
      if (arrow.dashed) ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);

      const headLen = Math.max(9, cellW * 0.25);
      const angle = Math.atan2(dy, dx);
      ctx.beginPath();
      ctx.moveTo(toPt.x - ux * (pieceRadius * 0.2), toPt.y - uy * (pieceRadius * 0.2));
      ctx.lineTo(
        endX - headLen * Math.cos(angle - Math.PI / 6),
        endY - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        endX - headLen * Math.cos(angle + Math.PI / 6),
        endY - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 6. 绘制 32 枚立体棋子 (非盲棋全盲遮盖时)
    if (p.blindfoldMode !== 'hide-pieces') {
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 9; c++) {
          const piece = p.board[r]?.[c];
          if (!piece) continue;
          if (g.dragging && g.fromRow === r && g.fromCol === c) continue;
          const { x, y } = toCanvasXY(r, c);
          const isSelected = p.selectedSquare?.row === r && p.selectedSquare?.col === c;
          const isLastMove =
            p.lastMove !== null &&
            ((p.lastMove.fromRow === r && p.lastMove.fromCol === c) ||
              (p.lastMove.toRow === r && p.lastMove.toCol === c));
          const isHinted = p.hintSquare?.row === r && p.hintSquare?.col === c;
          // 选中态对齐 H5：外层容器 scale-[1.07] × 棋子内部 scale-[1.09] ≈ 1.166，
          // 加上 -translate-y-1(4px)。相对格子高度换算以适配不同屏幕。
          drawSinglePiece(
            ctx,
            piece,
            x,
            isSelected ? y - Math.max(3, cellH * 0.09) : y,
            pieceRadius,
            p.craftStyle,
            {
              isSelected,
              isLastMove,
              isHinted,
              scale: isSelected ? 1.166 : 1,
            }
          );
        }
      }
    }

    // 将军高亮圈
    if (p.inCheckCamp) {
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 9; c++) {
          const kp = p.board[r]?.[c];
          if (kp && kp.camp === p.inCheckCamp && kp.type === 'general') {
            const { x, y } = toCanvasXY(r, c);
            ctx.save();
            ctx.strokeStyle = '#A62E28';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(x, y, pieceRadius * 1.15, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    // 7. 阻塞诊断 (蹩马腿 / 塞象眼)
    if (p.blockedHintSquare) {
      if (p.blockedHintSquare.blockerPos) {
        const bp = toCanvasXY(p.blockedHintSquare.blockerPos.row, p.blockedHintSquare.blockerPos.col);
        ctx.save();
        ctx.strokeStyle = '#D9923B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, pieceRadius * 1.15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const tp = toCanvasXY(p.blockedHintSquare.row, p.blockedHintSquare.col);
      ctx.save();
      ctx.strokeStyle = '#A62E28';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(tp.x - 8, tp.y - 8);
      ctx.lineTo(tp.x + 8, tp.y + 8);
      ctx.moveTo(tp.x + 8, tp.y - 8);
      ctx.lineTo(tp.x - 8, tp.y + 8);
      ctx.stroke();
      ctx.restore();
    }

    // 8. 拖拽中的悬浮放大棋子 (1.18x)
    if (g.dragging && g.piece) {
      const hoverTarget = fromLocalXY(g.curX, g.curY);
      if (hoverTarget && legalSet.has(`${hoverTarget.row},${hoverTarget.col}`)) {
        const hp = toCanvasXY(hoverTarget.row, hoverTarget.col);
        ctx.save();
        ctx.strokeStyle = '#226E50';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, pieceRadius * 1.1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      drawSinglePiece(ctx, g.piece, g.curX, g.curY - 8, pieceRadius, p.craftStyle, {
        isSelected: true,
        scale: 1.18,
      });
    }

    // 9. 落子/吃子瞬时水墨涟漪
    if (effectRipple) {
      const ep = toCanvasXY(effectRipple.row, effectRipple.col);
      ctx.save();
      ctx.strokeStyle = effectRipple.isCheck ? '#A62E28' : effectRipple.isCapture ? '#2D2821' : '#9A6316';
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, pieceRadius * 1.38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (sandboxActive) {
      ctx.save();
      ctx.strokeStyle = 'rgba(154, 99, 22, 0.72)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, W - 4, H - 4);
      ctx.restore();
    }

    ctx.restore();
    void cellH;
  }, [drawSinglePiece, effectRipple, fromLocalXY, geometry, sandboxActive, toCanvasXY]);

  const drawStaticLayerRef = useRef(drawStaticLayer);
  drawStaticLayerRef.current = drawStaticLayer;
  const drawDynamicLayerRef = useRef(drawDynamicLayer);
  drawDynamicLayerRef.current = drawDynamicLayer;

  // 初始化双层 Canvas 2D 实例 (同时兼容微信小程序节点查询与 H5 DOM Canvas)
  useEffect(() => {
    let cancelled = false;

    const setupCanvas = async () => {
      if (process.env.TARO_ENV === 'weapp' || Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
        const sys = Taro.getSystemInfoSync();
        dprRef.current = Math.min(2, sys.pixelRatio || 2);
        const query = Taro.createSelectorQuery();
        query
          .select(`#${staticCanvasId}`)
          .fields({ node: true, size: true, rect: true })
          .select(`#${dynamicCanvasId}`)
          .fields({ node: true, size: true, rect: true })
          .exec((res) => {
            if (cancelled || !Array.isArray(res) || !res[0]?.node || !res[1]?.node) return;
            const sNode = res[0].node as HTMLCanvasElement;
            const dNode = res[1].node as HTMLCanvasElement;
            const dpr = dprRef.current;
            sNode.width = Math.round(geometry.W * dpr);
            sNode.height = Math.round(geometry.H * dpr);
            dNode.width = Math.round(geometry.W * dpr);
            dNode.height = Math.round(geometry.H * dpr);
            staticCanvasRef.current = sNode;
            dynamicCanvasRef.current = dNode;
            if (typeof res[1].left === 'number' && typeof res[1].top === 'number') {
              canvasRectRef.current = {
                left: res[1].left,
                top: res[1].top,
                width: res[1].width || geometry.W,
                height: res[1].height || geometry.H,
              };
            }
            drawStaticLayerRef.current();
            drawDynamicLayerRef.current();
          });
      } else if (typeof document !== 'undefined') {
        dprRef.current = Math.min(3, window.devicePixelRatio || 2);
        const sNode = document.getElementById(staticCanvasId)?.querySelector('canvas') || (document.getElementById(staticCanvasId) as HTMLCanvasElement | null);
        const dNode = document.getElementById(dynamicCanvasId)?.querySelector('canvas') || (document.getElementById(dynamicCanvasId) as HTMLCanvasElement | null);
        if (sNode && dNode && typeof sNode.getContext === 'function' && typeof dNode.getContext === 'function') {
          const dpr = dprRef.current;
          sNode.width = Math.round(geometry.W * dpr);
          sNode.height = Math.round(geometry.H * dpr);
          dNode.width = Math.round(geometry.W * dpr);
          dNode.height = Math.round(geometry.H * dpr);
          staticCanvasRef.current = sNode;
          dynamicCanvasRef.current = dNode;
          drawStaticLayerRef.current();
          drawDynamicLayerRef.current();
        }
      }
    };

    const timer = setTimeout(() => void setupCanvas(), 30);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [dynamicCanvasId, geometry.H, geometry.W, staticCanvasId]);

  useEffect(() => {
    drawStaticLayer();
  }, [drawStaticLayer]);

  useEffect(() => {
    drawDynamicLayer();
  }, [
    board,
    flipped,
    craftStyle,
    selectedSquare,
    legalTargets,
    lastMove,
    hintSquare,
    arrows,
    inCheckCamp,
    pendingConfirmTarget,
    radarThreatSquares,
    radarUnsafeTargets,
    radarCaptureTargets,
    blockedHintSquare,
    blindfoldMode,
    setupMode,
    setupAllowedTargets,
    effectRipple,
    activeTheme,
    drawDynamicLayer,
  ]);

  useEffect(() => {
    if (!hideNativeCanvas) {
      drawStaticLayerRef.current();
      drawDynamicLayerRef.current();
    }
  }, [hideNativeCanvas]);

  const extractTouchPoint = (e: unknown): { x: number; y: number } | null => {
    const ev = e as {
      touches?: Array<{ x?: number; y?: number; clientX?: number; clientY?: number }>;
      changedTouches?: Array<{ x?: number; y?: number; clientX?: number; clientY?: number }>;
      detail?: { x?: number; y?: number };
      clientX?: number;
      clientY?: number;
    };
    const t = ev.touches?.[0] || ev.changedTouches?.[0];
    if (t && typeof t.x === 'number' && typeof t.y === 'number') {
      return { x: t.x, y: t.y };
    }
    const cx = t?.clientX ?? ev.clientX;
    const cy = t?.clientY ?? ev.clientY;
    if (typeof cx === 'number' && typeof cy === 'number') {
      if (process.env.TARO_ENV !== 'weapp' && dynamicCanvasRef.current) {
        const rect = dynamicCanvasRef.current.getBoundingClientRect();
        return { x: cx - rect.left, y: cy - rect.top };
      }
      if (canvasRectRef.current) {
        return { x: cx - canvasRectRef.current.left, y: cy - canvasRectRef.current.top };
      }
      return { x: cx, y: cy };
    }
    if (ev.detail && typeof ev.detail.x === 'number' && typeof ev.detail.y === 'number') {
      return { x: ev.detail.x, y: ev.detail.y };
    }
    return null;
  };

  const scheduleDragDraw = () => {
    const g = gestureRef.current;
    if (g.rafId !== null) return;
    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn: FrameRequestCallback) => setTimeout(() => fn(Date.now()), 16) as unknown as number;
    g.rafId = raf(() => {
      g.rafId = null;
      drawDynamicLayer();
    });
  };

  const handleTouchStart = (e: unknown) => {
    unlockAudioContext();
    const pt = extractTouchPoint(e);
    if (!pt) return;
    const sq = fromLocalXY(pt.x, pt.y);
    const g = gestureRef.current;
    g.active = true;
    g.dragging = false;
    g.startX = pt.x;
    g.startY = pt.y;
    g.curX = pt.x;
    g.curY = pt.y;
    g.fromRow = sq ? sq.row : -1;
    g.fromCol = sq ? sq.col : -1;
    const piece = sq ? board[sq.row]?.[sq.col] ?? null : null;
    if (piece && (!canDragPiece || canDragPiece(piece))) {
      g.piece = piece;
      g.dragTargets = getLegalTargetsForDrag ? getLegalTargetsForDrag(sq!.row, sq!.col) : [];
    } else {
      g.piece = null;
      g.dragTargets = [];
    }
  };

  const handleTouchMove = (e: unknown) => {
    const g = gestureRef.current;
    if (!g.active) return;
    const pt = extractTouchPoint(e);
    if (!pt) return;
    g.curX = pt.x;
    g.curY = pt.y;
    if (!g.dragging && g.piece && Math.hypot(pt.x - g.startX, pt.y - g.startY) > 6) {
      g.dragging = true;
    }
    if (g.dragging) {
      scheduleDragDraw();
    }
  };

  const handleTouchEnd = (e: unknown) => {
    const g = gestureRef.current;
    if (!g.active) return;
    const pt = extractTouchPoint(e) || { x: g.curX, y: g.curY };
    const wasDragging = g.dragging;
    const fromRow = g.fromRow;
    const fromCol = g.fromCol;
    const dragTargets = g.dragTargets;
    const dx = pt.x - g.startX;
    const dy = pt.y - g.startY;

    g.active = false;
    g.dragging = false;
    g.piece = null;
    g.dragTargets = [];
    drawDynamicLayer();

    if (wasDragging && fromRow >= 0) {
      const dropSq = fromLocalXY(pt.x, pt.y);
      if (dropSq && (dropSq.row !== fromRow || dropSq.col !== fromCol)) {
        const isLegal = dragTargets.some((m) => m.toRow === dropSq.row && m.toCol === dropSq.col);
        if (isLegal) {
          onDropMove?.(fromRow, fromCol, dropSq.row, dropSq.col);
        } else {
          onIllegalDrop?.(fromRow, fromCol, dropSq.row, dropSq.col);
        }
      }
      return;
    }

    if (!g.piece && onSwipeStep && Math.abs(dx) > 56 && Math.abs(dy) < 36) {
      onSwipeStep(dx > 0 ? 'prev' : 'next');
      return;
    }

    const clickSq = fromLocalXY(pt.x, pt.y);
    if (clickSq) {
      onSquareClick(clickSq.row, clickSq.col);
    }
  };

  const offscreenCanvasStyle = hideNativeCanvas
    ? {
        position: 'fixed' as const,
        left: '-9999px',
        top: '-9999px',
        pointerEvents: 'none' as const,
      }
    : undefined;

  return (
    <View
      className={`relative mx-auto select-none ${checkShake ? 'animate-board-check-shake' : ''}`}
      style={{
        width: `${geometry.W}px`,
        height: `${geometry.H}px`,
        // 仅窄屏抵消 NavigationShell main 的 px-2.5，左右各留 4px；宽屏保留 mx-auto 居中。
        ...(geometry.fill ? { marginLeft: -6, marginRight: -6 } : {}),
      }}
    >
      {hideNativeCanvas && (
        <View
          className="w-full h-full rounded-xl"
          style={{ backgroundColor: '#3B271B', opacity: 0.22 }}
        />
      )}
      <Canvas
        id={staticCanvasId}
        canvasId={staticCanvasId}
        type="2d"
        className="absolute inset-0 pointer-events-none"
        style={{ width: `${geometry.W}px`, height: `${geometry.H}px`, ...offscreenCanvasStyle }}
      />
      <div
        className="relative z-10"
        onMouseDown={handleTouchStart}
        onMouseMove={handleTouchMove}
        onMouseUp={handleTouchEnd}
      >
        <Canvas
          id={dynamicCanvasId}
          canvasId={dynamicCanvasId}
          type="2d"
          disableScroll
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="block"
          style={{
            width: `${geometry.W}px`,
            height: `${geometry.H}px`,
            touchAction: 'none',
            ...offscreenCanvasStyle,
          }}
        />
      </div>

      {/* 阻塞提示气泡 */}
      {blockedHintSquare && (
        <View
          className="absolute z-20 left-1/2 bottom-3 -translate-x-1/2 px-3 py-1.5 rounded-lg shadow-lg pointer-events-none"
          style={{ backgroundColor: 'rgba(38, 32, 24, 0.92)' }}
        >
          <Text className="text-[11px] font-medium text-[#FAF6EE] whitespace-nowrap">
            {blockedHintSquare.label}
          </Text>
        </View>
      )}

      {/* 吃子 / 将军 书法浮现 */}
      {effectRipple?.calloutText && (
        <View
          className="absolute z-20 pointer-events-none animate-calligraphy-callout"
          style={{
            left: `${toCanvasXY(effectRipple.row, effectRipple.col).x}px`,
            top: `${toCanvasXY(effectRipple.row, effectRipple.col).y}px`,
          }}
        >
          <Text
            className="font-calligraphy text-2xl font-bold"
            style={{
              color: effectRipple.isCheck ? '#A62E28' : '#2D2821',
              textShadow: '0 1px 4px rgba(255,250,238,0.9)',
            }}
          >
            {effectRipple.calloutText}
          </Text>
        </View>
      )}

      {/* 绝杀 / 胜定 朱砂方印浮层 */}
      {sealStamp && (
        <View
          onClick={onDismissSeal}
          className="absolute inset-0 z-30 flex items-center justify-center"
          style={{
            backgroundColor:
              sealStamp.variant === 'mate' ? 'rgba(18, 12, 8, 0.42)' : 'rgba(0, 0, 0, 0.12)',
          }}
        >
          <View
            className="animate-mate-seal-slam px-6 py-4 rounded-xl border-2 flex flex-col items-center gap-1"
            style={{
              backgroundColor: 'rgba(248, 244, 234, 0.96)',
              borderColor:
                sealStamp.tone === 'red' ? '#9E2623' : sealStamp.tone === 'black' ? '#26211C' : '#8E5D16',
            }}
          >
            <Text
              className="font-calligraphy text-4xl tracking-widest leading-none"
              style={{
                color:
                  sealStamp.tone === 'red' ? '#9E2623' : sealStamp.tone === 'black' ? '#26211C' : '#8E5D16',
              }}
            >
              {sealStamp.text}
            </Text>
            {sealStamp.subtitle && (
              <Text className="text-xs font-serif-sc font-semibold mt-1 text-[#5A4732]">
                {sealStamp.subtitle}
              </Text>
            )}
            <Text className="text-[10px] mt-0.5 text-[#746959]">轻触收起印章</Text>
          </View>
        </View>
      )}
    </View>
  );
});
