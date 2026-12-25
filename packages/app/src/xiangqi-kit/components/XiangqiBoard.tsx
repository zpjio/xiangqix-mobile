import React, { useEffect, useId, useState } from 'react';
import { DEFAULT_XIANGQI_THEME_ID, getXiangqiTheme } from '../themes';
import {
  Camp,
  CombatEffect,
  FontScheme,
  ImpactEffect,
  MoveRecord,
  Piece,
  Position,
  XiangqiThemeId,
} from '../types';
import { BLACK_ROAD_NUMERALS, RED_ROAD_NUMERALS, getPieceAt } from '../engine/rules';
import { XiangqiPiece } from './XiangqiPiece';

export interface XiangqiBoardProps {
  pieces: Piece[];
  selectedPieceId?: string | null;
  legalMoves?: Position[];
  lastMove?: MoveRecord | null;
  impactEffect?: ImpactEffect | null;
  /** 战局水墨朱印特效（吃子 / 将军 / 绝杀），支持内置自动识别或外部引擎直接驱动 */
  combatEffect?: CombatEffect | null;
  /** 当前处于被将军态势的阵营（高亮对应帅/将警示环） */
  checkedCamp?: Camp | null;
  /** 捆绑后的棋盘与棋子雅集套系 */
  themeId?: XiangqiThemeId;
  /** 独立可选的离线书法字体方案 */
  fontScheme?: FontScheme;
  useTraditionalChar?: boolean;
  showCoordinates?: boolean;
  /** 强制紧凑外框留白（移动端默认自动紧凑） */
  compact?: boolean;
  /** 隐藏外围木框与四角包角，直接输出纯棋盘画布（适用于自定义外框或双引擎像素卷帘对比） */
  frameless?: boolean;
  /** 只读观战/复盘模式（禁用点击交互） */
  disabled?: boolean;
  className?: string;
  onSelectIntersection?: (row: number, col: number) => void;
  /** 判定棋子是否允许拖拽（默认允许） */
  canDragPiece?: (piece: Piece) => boolean;
  /** 拖拽首次滑入新的合法目标交点时回调（用于磁吸轻触感 Detent） */
  onDragHoverLegal?: (row: number, col: number) => void;
  /** 拖拽松手落至合法目标交点时回调（不传则回退 onSelectIntersection） */
  onDragDropMove?: (fromRow: number, fromCol: number, toRow: number, toCol: number) => void;
  /** 拖拽松手落至非法交点时回调（用于非法触感与诊断提示） */
  onIllegalDrop?: (fromRow: number, fromCol: number, toRow: number, toCol: number) => void;
}

// 紧凑化棋盘几何常量：在不裁切边路棋子的前提下最大化盘面有效占比
const STEP = 98;
const OFFSET_X = 54;
const VIEW_W = OFFSET_X * 2 + STEP * 8; // 892
const PIECE_DIAMETER = 88;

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

/** 构建围绕某交叉点的四隅折角定位框 SVG 路径 */
function buildCornerBracketsPath(cx: number, cy: number, halfSize: number, arm: number): string {
  const x1 = cx - halfSize;
  const x2 = cx + halfSize;
  const y1 = cy - halfSize;
  const y2 = cy + halfSize;
  return [
    `M ${x1} ${y1 + arm} L ${x1} ${y1} L ${x1 + arm} ${y1}`,
    `M ${x2 - arm} ${y1} L ${x2} ${y1} L ${x2} ${y1 + arm}`,
    `M ${x1} ${y2 - arm} L ${x1} ${y2} L ${x1 + arm} ${y2}`,
    `M ${x2 - arm} ${y2} L ${x2} ${y2} L ${x2} ${y2 - arm}`,
  ].join(' ');
}

const ImpactDustBurst: React.FC<{
  camp: Camp;
  isCapture: boolean;
  effectId: number;
  delayMs?: number;
}> = ({
  camp,
  isCapture,
  effectId,
  delayMs = 0,
}) => {
  const count = isCapture ? 18 : 10;
  const particles = Array.from({ length: count }).map((_, idx) => {
    const seed = ((effectId * 31 + idx * 17) % 97) / 97;
    const baseAngle = (idx / count) * Math.PI * 2 + (seed - 0.5) * 0.42;
    const minRadius = isCapture ? 24 : 18;
    const maxRadius = isCapture ? 50 : 34;
    const dist = minRadius + seed * (maxRadius - minRadius);

    const tx = `${Math.round(Math.cos(baseAngle) * dist)}px`;
    const ty = `${Math.round(Math.sin(baseAngle) * dist)}px`;
    const rot = `${Math.round((seed - 0.5) * 260)}deg`;
    const dur = `${Math.round((isCapture ? 520 : 420) + seed * 160)}ms`;
    const scale = (0.75 + seed * 0.6).toFixed(2);

    const isWoodSplinter = idx % 3 === 0;
    let colorClass = 'bg-[#C8372D]';
    if (isWoodSplinter) {
      colorClass = idx % 2 === 0 ? 'bg-[#DFC196]' : 'bg-[#8C5A36]';
    } else if (camp === 'black' && idx % 2 === 1) {
      colorClass = 'bg-[#D4AF37]';
    } else if (isCapture && idx % 4 === 1) {
      colorClass = 'bg-[#E85D4A]';
    }

    return {
      key: `dust-${effectId}-${idx}`,
      isWoodSplinter,
      colorClass,
      style: {
        '--tx': tx,
        '--ty': ty,
        '--rot': rot,
        '--dur': dur,
        '--scale': scale,
        animationDelay: `${delayMs + (idx % 4) * 12}ms`,
      } as React.CSSProperties,
    };
  });

  return (
    <div
      key={`burst-${effectId}`}
      className="absolute inset-0 pointer-events-none flex items-center justify-center z-20"
      aria-hidden="true"
    >
      <span
        style={{ '--impact-delay': `${delayMs}ms` } as React.CSSProperties}
        className={`absolute w-10 h-10 rounded-full border xq-animate-ring ${
          isCapture
            ? 'border-[#C8372D]/85 shadow-[0_0_10px_rgba(200,55,45,0.45)]'
            : camp === 'red'
            ? 'border-[#A62626]/65'
            : 'border-[#D4AF37]/65'
        }`}
      />

      {particles.map((p) => (
        <span
          key={p.key}
          style={p.style}
          className={`absolute xq-animate-dust ${p.colorClass} ${
            p.isWoodSplinter
              ? 'w-1.5 h-0.5 rounded-[1px] shadow-[0_0_2px_rgba(0,0,0,0.6)]'
              : 'w-1 h-1 rounded-full shadow-[0_0_3px_rgba(200,55,45,0.4)]'
          }`}
        />
      ))}
    </div>
  );
};

/** 吃子 / 将军 / 绝杀 水墨朱印弹字覆层（pointer-events-none，克制雅致不锁死交互） */
const CombatSealOverlay: React.FC<{
  effect: CombatEffect;
  useTraditionalChar: boolean;
  offsetY: number;
  viewH: number;
}> = ({ effect, useTraditionalChar, offsetY, viewH }) => {
  if (effect.type === 'capture') {
    const row = effect.target?.row ?? 4;
    const col = effect.target?.col ?? 4;
    const leftPct = Math.min(88, Math.max(12, ((OFFSET_X + col * STEP) / VIEW_W) * 100));
    const topPct = Math.min(88, Math.max(14, ((offsetY + row * STEP) / viewH) * 100));

    return (
      <div
        key={`combat-capture-${effect.id}`}
        style={{ left: `${leftPct}%`, top: `${topPct}%` }}
        className="absolute z-40 pointer-events-none xq-animate-capture-seal"
        aria-live="polite"
      >
        <div className="relative flex items-center justify-center">
          {/* 水墨淡晕外圈 */}
          <span
            aria-hidden="true"
            className="absolute w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-[#A62626]/55 bg-[#1B120E]/20 xq-animate-ink-ripple"
          />
          {/* 辰州朱文方印「吃」 */}
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-[5px] bg-[#9E2424]/95 border border-[#F4EFE6]/85 shadow-[0_8px_18px_rgba(12,5,3,0.72)] flex items-center justify-center p-0.5">
            <div className="w-full h-full rounded-[3px] border border-[#F4EFE6]/60 flex items-center justify-center">
              <span className="xq-font-calligraphy text-xl sm:text-2xl text-[#F7F1E4] leading-none">
                吃
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isMate = effect.type === 'checkmate';
  const mainText = isMate
    ? useTraditionalChar
      ? '絕殺'
      : '绝杀'
    : useTraditionalChar
    ? '將軍'
    : '将军';
  const subText =
    effect.subtitle ||
    (isMate
      ? effect.camp === 'red'
        ? useTraditionalChar
          ? '紅方勝'
          : '红方胜'
        : useTraditionalChar
        ? '黑方勝'
        : '黑方胜'
      : effect.camp === 'red'
      ? '红方叫将'
      : '黑方叫将');

  return (
    <div
      key={`combat-${effect.type}-${effect.id}`}
      className="absolute inset-0 z-40 pointer-events-none flex items-center justify-center px-4"
      aria-live="assertive"
    >
      {/* 极淡径向水墨晕圈 */}
      <span
        aria-hidden="true"
        className={`absolute rounded-full border xq-animate-ink-ripple ${
          isMate
            ? 'w-32 h-32 sm:w-44 sm:h-44 border-[#D4AF37]/65 bg-[#120A08]/35'
            : 'w-24 h-24 sm:w-32 sm:h-32 border-[#B83227]/60 bg-[#120A08]/20'
        }`}
      />

      {/* 水墨横带 + 朱印主牌匾 */}
      <div
        className={`relative w-full max-w-[320px] sm:max-w-[380px] py-3 sm:py-4 flex flex-col items-center justify-center ${
          isMate ? 'xq-animate-banner-mate' : 'xq-animate-banner-check'
        }`}
      >
        {/* 水墨笔刷横幅底衬 */}
        <div
          aria-hidden="true"
          className={`absolute inset-x-0 top-1/2 -translate-y-1/2 ${
            isMate
              ? 'h-24 sm:h-28 bg-gradient-to-r from-transparent via-[#140B09]/92 to-transparent border-y border-[#D4AF37]/40'
              : 'h-16 sm:h-20 bg-gradient-to-r from-transparent via-[#160D0A]/86 to-transparent border-y border-[#B83227]/40'
          }`}
        />

        {/* 朱文印章主字 */}
        <div
          className={`relative flex items-center gap-2.5 sm:gap-3.5 px-5 sm:px-7 py-2 sm:py-2.5 rounded-md border shadow-[0_12px_28px_rgba(0,0,0,0.78)] ${
            isMate
              ? 'bg-[#8E1E1E]/95 border-[#E2BF59] ring-1 ring-[#F4EFE6]/35'
              : 'bg-[#9E2424]/92 border-[#F4EFE6]/70'
          }`}
        >
          {/* 左侧竖线装饰 */}
          <span
            aria-hidden="true"
            className={`w-0.5 h-7 sm:h-9 rounded-full ${
              isMate ? 'bg-[#E2BF59]/80' : 'bg-[#F4EFE6]/55'
            }`}
          />

          <span
            className={`xq-font-calligraphy tracking-[0.26em] pl-[0.26em] leading-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)] ${
              isMate
                ? 'text-4xl sm:text-5xl text-[#FDF6E4]'
                : 'text-3xl sm:text-4xl text-[#F8F1E3]'
            }`}
          >
            {mainText}
          </span>

          {/* 右侧竖线装饰 */}
          <span
            aria-hidden="true"
            className={`w-0.5 h-7 sm:h-9 rounded-full ${
              isMate ? 'bg-[#E2BF59]/80' : 'bg-[#F4EFE6]/55'
            }`}
          />
        </div>

        {/* 简洁副铭 */}
        <span
          className={`relative mt-1.5 text-xs sm:text-sm font-semibold tracking-[0.24em] pl-[0.24em] ${
            isMate ? 'text-[#E8C55A]' : 'text-[#F2DEC0]'
          }`}
        >
          {subText}
        </span>
      </div>
    </div>
  );
};

export const XiangqiBoard: React.FC<XiangqiBoardProps> = ({
  pieces,
  selectedPieceId = null,
  legalMoves = [],
  lastMove = null,
  impactEffect = null,
  combatEffect = null,
  checkedCamp = null,
  themeId = DEFAULT_XIANGQI_THEME_ID,
  fontScheme = 'kaiti-serif',
  useTraditionalChar = true,
  showCoordinates = true,
  compact = false,
  frameless = false,
  disabled = false,
  className = '',
  onSelectIntersection,
  canDragPiece,
  onDragHoverLegal,
  onDragDropMove,
  onIllegalDrop,
}) => {
  const uid = useId().replace(/:/g, '');
  const surfaceGradId = `xq-surface-${uid}`;
  const paperFilterId = `xq-paper-${uid}`;
  const riverWaveId = `xq-river-${uid}`;

  // 触发非重挂载微震动效（每次新 combatEffect.id 触发后自动复位）
  const [shakeClass, setShakeClass] = useState<string>('');
  useEffect(() => {
    if (!combatEffect || (combatEffect.type !== 'check' && combatEffect.type !== 'checkmate')) {
      return;
    }
    setShakeClass('');
    const rafId = window.requestAnimationFrame(() => {
      setShakeClass(combatEffect.type === 'checkmate' ? 'xq-shake-checkmate' : 'xq-shake-check');
    });
    const clearTimer = window.setTimeout(
      () => setShakeClass(''),
      combatEffect.type === 'checkmate' ? 360 : 280
    );
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(clearTimer);
    };
  }, [combatEffect?.id, combatEffect?.type]);

  const theme = getXiangqiTheme(themeId);
  const { board } = theme;

  const offsetY = showCoordinates ? 70 : 54;
  const viewH = offsetY * 2 + STEP * 9;
  const pieceWidthPct = (PIECE_DIAMETER / VIEW_W) * 100;
  const pieceHeightPct = (PIECE_DIAMETER / viewH) * 100;

  // 持久 DOM 棋子层 + 绘制前 FLIP Web Animations API 驱动：
  // 通过 lastMove 起止几何 + 单步盘面差分定位落子 DOM，彻底免疫 parseFen 重编 piece.id 导致的漏播，
  // 且在 useLayoutEffect（首帧绘制前）直接触发纯 transform 合成层动画，零闪现、零重挂载、零二次跳动
  const lastMoveKey = lastMove
    ? `${lastMove.from.row}-${lastMove.from.col}-${lastMove.to.row}-${lastMove.to.col}`
    : '';
  const pieceElsRef = React.useRef<Map<string, HTMLDivElement>>(new Map());
  const activeAnimationsRef = React.useRef<Map<string, Animation>>(new Map());
  const prevPiecesRef = React.useRef<Piece[]>(pieces);
  const prevMoveKeyRef = React.useRef<string>(lastMoveKey);
  const prevSelectedPosRef = React.useRef<{ row: number; col: number } | null>(null);
  const recentDragDropRef = React.useRef<{
    toRow: number;
    toCol: number;
    ts: number;
  } | null>(null);
  const ghostSeqRef = React.useRef<number>(0);
  const ghostTimerRef = React.useRef<number | null>(null);

  const [capturedGhost, setCapturedGhost] = useState<{
    piece: Piece;
    row: number;
    col: number;
    durationMs: number;
    sig: string;
  } | null>(null);

  const readMotionPrefs = React.useCallback(() => {
    const tempoMult = 1.0;
    let reduced = false;
    if (typeof window !== 'undefined') {
      try {
        reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      } catch {
        // ignore
      }
    }
    return { tempoMult, reduced };
  }, []);

  // 同步计算落点特效延迟（拖拽落子即时触发 0ms；点选/AI 滑行对齐到落木帧）
  const impactDelayMs = React.useMemo(() => {
    if (!lastMove) return 0;
    const dropInfo = recentDragDropRef.current;
    if (
      dropInfo &&
      dropInfo.toRow === lastMove.to.row &&
      dropInfo.toCol === lastMove.to.col &&
      Date.now() - dropInfo.ts < 800
    ) {
      return 0;
    }
    const { tempoMult, reduced } = readMotionPrefs();
    if (reduced) return 0;
    const gridDist = Math.hypot(
      lastMove.from.col - lastMove.to.col,
      lastMove.from.row - lastMove.to.row
    );
    if (gridDist < 0.1) return 0;
    const baseMs = Math.min(235, Math.max(155, 145 + gridDist * 16));
    return Math.max(0, Math.round(baseMs * tempoMult) - 22);
  }, [lastMove, readMotionPrefs]);

  React.useLayoutEffect(() => {
    const prevPieces = prevPiecesRef.current;
    const prevSelectedPos = prevSelectedPosRef.current;
    const prevMoveKey = prevMoveKeyRef.current;

    if (lastMoveKey !== prevMoveKey) {
      prevMoveKeyRef.current = lastMoveKey;

      if (lastMove && prevPieces.length > 0) {
        // 校验是否为单步走子（绝大多数棋子留在原位）；翻转棋盘/新开局/切题时跳过滑行
        const prevSlotSet = new Set<string>();
        for (const p of prevPieces) {
          prevSlotSet.add(`${p.row}-${p.col}-${p.camp}-${p.type}`);
        }
        let unchangedCount = 0;
        for (const p of pieces) {
          if (prevSlotSet.has(`${p.row}-${p.col}-${p.camp}-${p.type}`)) {
            unchangedCount += 1;
          }
        }
        const isSingleMoveTransition = unchangedCount >= Math.max(0, pieces.length - 2);

        const destPiece = getPieceAt(pieces, lastMove.to.row, lastMove.to.col);
        const el = destPiece ? pieceElsRef.current.get(destPiece.id) : undefined;
        const { tempoMult, reduced } = readMotionPrefs();

        const dropInfo = recentDragDropRef.current;
        const isJustDragged = Boolean(
          dropInfo &&
            dropInfo.toRow === lastMove.to.row &&
            dropInfo.toCol === lastMove.to.col &&
            Date.now() - dropInfo.ts < 800
        );
        if (isJustDragged) {
          recentDragDropRef.current = null;
        }

        const prevAtDest = getPieceAt(prevPieces, lastMove.to.row, lastMove.to.col);
        const capturedPiece =
          prevAtDest && destPiece && (prevAtDest.camp !== destPiece.camp || prevAtDest.type !== destPiece.type)
            ? prevAtDest
            : null;
        const isCaptureMove = Boolean(capturedPiece);

        const dCol = lastMove.from.col - lastMove.to.col;
        const dRow = lastMove.from.row - lastMove.to.row;
        const gridDist = Math.hypot(dCol, dRow);

        if (
          isSingleMoveTransition &&
          destPiece &&
          el &&
          !reduced &&
          typeof el.animate === 'function' &&
          gridDist >= 0.1
        ) {
          const prevAnim = activeAnimationsRef.current.get(destPiece.id);
          if (prevAnim) {
            prevAnim.cancel();
            activeAnimationsRef.current.delete(destPiece.id);
          }

          if (isJustDragged) {
            // 拖拽落子：已在目标位松手，仅做轻盈压盘回弹，绝不倒退重飞
            el.style.zIndex = '30';
            const settleAnim = el.animate(
              [
                { transform: 'translate3d(-50%, -50%, 0) scale(1.07)', offset: 0 },
                { transform: 'translate3d(-50%, calc(-50% + 1.5px), 0) scale(0.975)', offset: 0.56 },
                { transform: 'translate3d(-50%, -50%, 0) scale(1)', offset: 1 },
              ],
              {
                duration: 110,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                fill: 'none',
              }
            );
            activeAnimationsRef.current.set(destPiece.id, settleAnim);
            const cleanup = () => {
              if (activeAnimationsRef.current.get(destPiece.id) === settleAnim) {
                activeAnimationsRef.current.delete(destPiece.id);
                el.style.zIndex = '';
              }
            };
            settleAnim.onfinish = cleanup;
            settleAnim.oncancel = cleanup;
          } else {
            const dxPct = ((dCol * STEP) / PIECE_DIAMETER) * 100;
            const dyPct = ((dRow * STEP) / PIECE_DIAMETER) * 100;
            const baseMs = Math.min(235, Math.max(155, 145 + gridDist * 16));
            const durationMs = Math.round((baseMs + (isCaptureMove ? 14 : 0)) * tempoMult);
            const peakScale = isCaptureMove ? 1.16 : 1.11;
            const liftPx = isCaptureMove ? -12 : -8;
            const wasSelected = Boolean(
              prevSelectedPos &&
                prevSelectedPos.row === lastMove.from.row &&
                prevSelectedPos.col === lastMove.from.col
            );

            // 起手若已选中提子则顺畅衔接悬浮高度；若是 AI 落子则从盘面自然提起再弧线滑行
            const startLiftPx = wasSelected ? -8 : 0;
            const startScale = wasSelected ? 1.1 : 1.0;

            el.style.zIndex = '30';
            const anim = el.animate(
              [
                {
                  transform: `translate3d(calc(-50% + ${dxPct.toFixed(2)}%), calc(-50% + ${dyPct.toFixed(2)}% + ${startLiftPx}px), 0) scale(${startScale})`,
                  offset: 0,
                },
                {
                  transform: `translate3d(calc(-50% + ${(dxPct * 0.78).toFixed(2)}%), calc(-50% + ${(dyPct * 0.78).toFixed(2)}% + ${liftPx}px), 0) scale(${peakScale})`,
                  offset: 0.22,
                },
                {
                  transform: 'translate3d(-50%, calc(-50% - 2px), 0) scale(1.03)',
                  offset: 0.85,
                },
                {
                  transform: 'translate3d(-50%, calc(-50% + 1.5px), 0) scale(0.975)',
                  offset: 0.94,
                },
                {
                  transform: 'translate3d(-50%, -50%, 0) scale(1)',
                  offset: 1,
                },
              ],
              {
                duration: durationMs,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                fill: 'none',
              }
            );
            activeAnimationsRef.current.set(destPiece.id, anim);
            const cleanup = () => {
              if (activeAnimationsRef.current.get(destPiece.id) === anim) {
                activeAnimationsRef.current.delete(destPiece.id);
                el.style.zIndex = '';
              }
            };
            anim.onfinish = cleanup;
            anim.oncancel = cleanup;

            if (capturedPiece && durationMs > 0) {
              ghostSeqRef.current += 1;
              setCapturedGhost({
                piece: capturedPiece,
                row: lastMove.to.row,
                col: lastMove.to.col,
                durationMs,
                sig: `${ghostSeqRef.current}`,
              });
              if (ghostTimerRef.current !== null && typeof window !== 'undefined') {
                window.clearTimeout(ghostTimerRef.current);
              }
              if (typeof window !== 'undefined') {
                ghostTimerRef.current = window.setTimeout(() => {
                  setCapturedGhost(null);
                  ghostTimerRef.current = null;
                }, durationMs + 50);
              }
            }
          }
        }
      }
    }

    prevPiecesRef.current = pieces;
    const curSelected = selectedPieceId ? pieces.find((p) => p.id === selectedPieceId) : null;
    prevSelectedPosRef.current = curSelected ? { row: curSelected.row, col: curSelected.col } : null;
  }, [lastMoveKey, lastMove, pieces, selectedPieceId, readMotionPrefs]);

  useEffect(() => {
    return () => {
      for (const anim of activeAnimationsRef.current.values()) {
        anim.cancel();
      }
      activeAnimationsRef.current.clear();
      if (ghostTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(ghostTimerRef.current);
      }
    };
  }, []);

  // 拖拽走子状态（App/H5 端支持，与点选走子共存；触屏抬升 46px 避开拇指遮挡，rAF 直写浮子 DOM 零逐帧重渲染）
  const boardGridRef = React.useRef<HTMLDivElement | null>(null);
  const floatingPieceRef = React.useRef<HTMLDivElement | null>(null);
  const dragRafRef = React.useRef<number | null>(null);
  const suppressNextClickRef = React.useRef<boolean>(false);
  const dragSessionRef = React.useRef<{
    piece: Piece;
    fromRow: number;
    fromCol: number;
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    clientX: number;
    clientY: number;
    isDragging: boolean;
    hoverRow: number;
    hoverCol: number;
    boardRect: DOMRect | null;
  } | null>(null);
  const [dragRender, setDragRender] = useState<{
    piece: Piece;
    fromRow: number;
    fromCol: number;
    hoverRow: number;
    hoverCol: number;
    initLeftPct: number;
    initTopPct: number;
  } | null>(null);
  const [dragActiveToken, setDragActiveToken] = useState(0);

  const dragCallbacksRef = React.useRef({
    onSelectIntersection,
    onDragHoverLegal,
    onDragDropMove,
    onIllegalDrop,
    legalMoves,
    selectedPieceId,
    offsetY,
    viewH,
    readMotionPrefs,
  });
  dragCallbacksRef.current = {
    onSelectIntersection,
    onDragHoverLegal,
    onDragDropMove,
    onIllegalDrop,
    legalMoves,
    selectedPieceId,
    offsetY,
    viewH,
    readMotionPrefs,
  };

  useEffect(() => {
    if (dragActiveToken === 0 || !dragSessionRef.current || typeof window === 'undefined') return;

    const getBoardRect = () => {
      const s = dragSessionRef.current;
      if (s?.boardRect && s.boardRect.width > 0 && s.boardRect.height > 0) return s.boardRect;
      const el = boardGridRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      if (s) s.boardRect = rect;
      return rect;
    };

    const mapClientToGrid = (clientX: number, clientY: number, pointerType: string) => {
      const rect = getBoardRect();
      if (!rect) return null;
      const liftOffset = pointerType === 'touch' ? 46 : 0;
      const visualY = clientY - liftOffset;
      const { offsetY: curOffsetY, viewH: curViewH } = dragCallbacksRef.current;
      const svgX = ((clientX - rect.left) / rect.width) * VIEW_W;
      const svgY = ((visualY - rect.top) / rect.height) * curViewH;
      const col = Math.max(0, Math.min(8, Math.round((svgX - OFFSET_X) / STEP)));
      const row = Math.max(0, Math.min(9, Math.round((svgY - curOffsetY) / STEP)));
      const leftPct = ((clientX - rect.left) / rect.width) * 100;
      const topPct = ((visualY - rect.top) / rect.height) * 100;
      return { row, col, leftPct, topPct, rect, visualY };
    };

    const flushFloatingPosition = () => {
      dragRafRef.current = null;
      const s = dragSessionRef.current;
      const node = floatingPieceRef.current;
      if (!s || !s.isDragging || !node) return;
      const rect = getBoardRect();
      if (!rect) return;
      const liftOffset = s.pointerType === 'touch' ? 46 : 0;
      const leftPct = ((s.clientX - rect.left) / rect.width) * 100;
      const topPct = ((s.clientY - liftOffset - rect.top) / rect.height) * 100;
      node.style.left = `${leftPct}%`;
      node.style.top = `${topPct}%`;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const s = dragSessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;
      const dist = Math.hypot(e.clientX - s.startX, e.clientY - s.startY);
      const becameDragging = s.isDragging || dist >= 8;
      if (!becameDragging) return;
      if (e.cancelable) e.preventDefault();

      s.clientX = e.clientX;
      s.clientY = e.clientY;
      const mapped = mapClientToGrid(e.clientX, e.clientY, s.pointerType);

      if (!s.isDragging) {
        s.isDragging = true;
        if (dragCallbacksRef.current.selectedPieceId !== s.piece.id) {
          dragCallbacksRef.current.onSelectIntersection?.(s.fromRow, s.fromCol);
        }
        const nextRow = mapped ? mapped.row : s.fromRow;
        const nextCol = mapped ? mapped.col : s.fromCol;
        s.hoverRow = nextRow;
        s.hoverCol = nextCol;
        setDragRender({
          piece: s.piece,
          fromRow: s.fromRow,
          fromCol: s.fromCol,
          hoverRow: nextRow,
          hoverCol: nextCol,
          initLeftPct: mapped ? mapped.leftPct : ((OFFSET_X + s.fromCol * STEP) / VIEW_W) * 100,
          initTopPct: mapped
            ? mapped.topPct
            : ((dragCallbacksRef.current.offsetY + s.fromRow * STEP) / dragCallbacksRef.current.viewH) * 100,
        });
        return;
      }

      if (dragRafRef.current === null && typeof window.requestAnimationFrame === 'function') {
        dragRafRef.current = window.requestAnimationFrame(flushFloatingPosition);
      } else if (typeof window.requestAnimationFrame !== 'function') {
        flushFloatingPosition();
      }

      if (mapped && (mapped.row !== s.hoverRow || mapped.col !== s.hoverCol)) {
        s.hoverRow = mapped.row;
        s.hoverCol = mapped.col;
        const isLegal = dragCallbacksRef.current.legalMoves.some(
          (m) => m.row === mapped.row && m.col === mapped.col
        );
        if (isLegal) {
          dragCallbacksRef.current.onDragHoverLegal?.(mapped.row, mapped.col);
        }
        setDragRender((prev) =>
          prev ? { ...prev, hoverRow: mapped.row, hoverCol: mapped.col } : prev
        );
      }
    };

    const handlePointerEnd = (e: PointerEvent) => {
      const s = dragSessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;
      if (dragRafRef.current !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
      if (s.isDragging) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 80);
        const mapped = mapClientToGrid(e.clientX, e.clientY, s.pointerType);
        const dropRow = mapped ? mapped.row : s.hoverRow;
        const dropCol = mapped ? mapped.col : s.hoverCol;
        const isSameSpot = dropRow === s.fromRow && dropCol === s.fromCol;
        const isLegal = dragCallbacksRef.current.legalMoves.some(
          (m) => m.row === dropRow && m.col === dropCol
        );
        if (!isSameSpot && isLegal) {
          recentDragDropRef.current = {
            toRow: dropRow,
            toCol: dropCol,
            ts: Date.now(),
          };
          if (dragCallbacksRef.current.onDragDropMove) {
            dragCallbacksRef.current.onDragDropMove(s.fromRow, s.fromCol, dropRow, dropCol);
          } else {
            dragCallbacksRef.current.onSelectIntersection?.(dropRow, dropCol);
          }
        } else if (!isSameSpot && !isLegal) {
          dragCallbacksRef.current.onIllegalDrop?.(s.fromRow, s.fromCol, dropRow, dropCol);
          // 非法落点弹性回弹归位，替代凭空闪回
          const originEl = pieceElsRef.current.get(s.piece.id);
          const { reduced } = dragCallbacksRef.current.readMotionPrefs();
          if (originEl && !reduced && typeof originEl.animate === 'function' && mapped?.rect) {
            const originCenterX =
              mapped.rect.left + ((OFFSET_X + s.fromCol * STEP) / VIEW_W) * mapped.rect.width;
            const originCenterY =
              mapped.rect.top +
              ((dragCallbacksRef.current.offsetY + s.fromRow * STEP) / dragCallbacksRef.current.viewH) *
                mapped.rect.height;
            const dxPx = e.clientX - originCenterX;
            const dyPx = mapped.visualY - originCenterY;
            if (Math.hypot(dxPx, dyPx) >= 8) {
              originEl.style.zIndex = '35';
              const bounce = originEl.animate(
                [
                  {
                    transform: `translate3d(calc(-50% + ${dxPx.toFixed(1)}px), calc(-50% + ${dyPx.toFixed(1)}px), 0) scale(1.12)`,
                  },
                  { transform: 'translate3d(-50%, -50%, 0) scale(1)' },
                ],
                {
                  duration: 165,
                  easing: 'cubic-bezier(0.22, 1.28, 0.36, 1)',
                  fill: 'none',
                }
              );
              const restore = () => {
                originEl.style.zIndex = '';
              };
              bounce.onfinish = restore;
              bounce.oncancel = restore;
            }
          }
        }
      }
      dragSessionRef.current = null;
      setDragRender(null);
      setDragActiveToken(0);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      if (dragRafRef.current !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [dragActiveToken]);

  const handleBoardClick = (row: number, col: number) => {
    if (disabled || suppressNextClickRef.current) return;
    onSelectIntersection?.(row, col);
  };

  const renderFiducialMark = (row: number, col: number) => {
    const cx = OFFSET_X + col * STEP;
    const cy = offsetY + row * STEP;
    const gap = 7;
    const len = 16;
    const paths: string[] = [];

    if (col > 0) {
      paths.push(
        `M ${cx - gap - len} ${cy - gap} L ${cx - gap} ${cy - gap} L ${cx - gap} ${cy - gap - len}`
      );
      paths.push(
        `M ${cx - gap - len} ${cy + gap} L ${cx - gap} ${cy + gap} L ${cx - gap} ${cy + gap + len}`
      );
    }
    if (col < 8) {
      paths.push(
        `M ${cx + gap + len} ${cy - gap} L ${cx + gap} ${cy - gap} L ${cx + gap} ${cy - gap - len}`
      );
      paths.push(
        `M ${cx + gap + len} ${cy + gap} L ${cx + gap} ${cy + gap} L ${cx + gap} ${cy + gap + len}`
      );
    }

    return (
      <path
        key={`mark-${row}-${col}`}
        d={paths.join(' ')}
        fill="none"
        stroke={board.inkLine}
        strokeWidth="2"
        strokeLinecap="square"
        strokeOpacity="0.82"
      />
    );
  };

  // 计算上一手走棋的起止四隅折角框与方向轨迹线几何
  const lastMoveGeometry = (() => {
    if (!lastMove) return null;
    const x1 = OFFSET_X + lastMove.from.col * STEP;
    const y1 = offsetY + lastMove.from.row * STEP;
    const x2 = OFFSET_X + lastMove.to.col * STEP;
    const y2 = offsetY + lastMove.to.row * STEP;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);

    let trail: {
      sx: number;
      sy: number;
      ex: number;
      ey: number;
      arrowPoints: string;
    } | null = null;

    if (dist > 44) {
      const ux = dx / dist;
      const uy = dy / dist;
      const startTrim = 26;
      const endTrim = 49;
      if (dist > startTrim + endTrim + 8) {
        const sx = x1 + ux * startTrim;
        const sy = y1 + uy * startTrim;
        const tipX = x2 - ux * endTrim;
        const tipY = y2 - uy * endTrim;
        const headLen = 13;
        const headHalfW = 7;
        const baseX = tipX - ux * headLen;
        const baseY = tipY - uy * headLen;
        const px = -uy * headHalfW;
        const py = ux * headHalfW;

        trail = {
          sx,
          sy,
          ex: baseX,
          ey: baseY,
          arrowPoints: `${tipX},${tipY} ${baseX + px},${baseY + py} ${baseX - px},${baseY - py}`,
        };
      }
    }

    return {
      x1,
      y1,
      x2,
      y2,
      fromBrackets: buildCornerBracketsPath(x1, y1, 29, 11),
      toBrackets: buildCornerBracketsPath(x2, y2, 47, 15),
      trail,
    };
  })();

  const boardViewport = (
    <div
      style={{ aspectRatio: `${VIEW_W} / ${viewH}` }}
      className={`relative w-full overflow-hidden ${
        frameless ? shakeClass : 'rounded-[4px] sm:rounded-md shadow-inner'
      }`}
    >
          {/* 第一层：SVG 盘面肌理、九路十线、九宫斜线、楚河汉界与上一手起止折角框及轨迹线 */}
          <svg
            viewBox={`0 0 ${VIEW_W} ${viewH}`}
            className="w-full h-full block"
            aria-label="中国象棋九路十线棋盘"
          >
            <defs>
              <radialGradient id={surfaceGradId} cx="50%" cy="48%" r="65%">
                <stop offset="0%" stopColor={board.surfaceStart} />
                <stop offset="65%" stopColor={board.surfaceMid} />
                <stop offset="100%" stopColor={board.surfaceEnd} />
              </radialGradient>

              <filter id={paperFilterId} x="0%" y="0%" width="100%" height="100%">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.04"
                  numOctaves="4"
                  seed="12"
                  result="noise"
                />
                <feColorMatrix
                  type="matrix"
                  values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.045 0"
                  in="noise"
                  result="tintedNoise"
                />
                <feComposite operator="in" in2="SourceGraphic" />
              </filter>

              <pattern
                id={riverWaveId}
                x="0"
                y="0"
                width="60"
                height="30"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 0 15 Q 15 5, 30 15 T 60 15"
                  fill="none"
                  stroke={board.inkLine}
                  strokeWidth="1"
                  strokeOpacity="0.1"
                />
              </pattern>
            </defs>

            <rect width={VIEW_W} height={viewH} fill={`url(#${surfaceGradId})`} />
            <rect
              width={VIEW_W}
              height={viewH}
              fill="#5C4028"
              filter={`url(#${paperFilterId})`}
              opacity="0.38"
            />

            {/* 顶部黑方九路数字坐标与底部红方汉字路标 */}
            {showCoordinates &&
              Array.from({ length: 9 }).map((_, col) => {
                const x = OFFSET_X + col * STEP;
                return (
                  <g key={`coord-${col}`}>
                    <text
                      x={x}
                      y={21}
                      textAnchor="middle"
                      fill={board.coordText}
                      fillOpacity="0.7"
                      className="xq-font-serif text-[18px] font-bold"
                    >
                      {BLACK_ROAD_NUMERALS[col]}
                    </text>
                    <text
                      x={x}
                      y={viewH - 7}
                      textAnchor="middle"
                      fill={board.coordText}
                      fillOpacity="0.76"
                      className="xq-font-serif text-[18px] font-bold"
                    >
                      {RED_ROAD_NUMERALS[col]}
                    </text>
                  </g>
                );
              })}

            {/* 外围双层重框 */}
            <rect
              x={OFFSET_X - 10}
              y={offsetY - 10}
              width={STEP * 8 + 20}
              height={STEP * 9 + 20}
              fill="none"
              stroke={board.inkLine}
              strokeWidth="4.2"
              strokeOpacity="0.9"
            />
            <rect
              x={OFFSET_X}
              y={offsetY}
              width={STEP * 8}
              height={STEP * 9}
              fill="none"
              stroke={board.inkLine}
              strokeWidth="2.2"
            />

            {/* 楚河汉界水波暗纹 */}
            <rect
              x={OFFSET_X}
              y={offsetY + 4 * STEP}
              width={STEP * 8}
              height={STEP}
              fill={`url(#${riverWaveId})`}
            />

            {/* 十条横线 */}
            {Array.from({ length: 10 }).map((_, row) => {
              const y = offsetY + row * STEP;
              return (
                <line
                  key={`rank-${row}`}
                  x1={OFFSET_X}
                  y1={y}
                  x2={OFFSET_X + 8 * STEP}
                  y2={y}
                  stroke={board.inkLine}
                  strokeWidth={row === 0 || row === 9 || row === 4 || row === 5 ? '2.5' : '1.8'}
                  strokeOpacity="0.88"
                />
              );
            })}

            {/* 九条纵线（中七路在河界断开） */}
            {Array.from({ length: 9 }).map((_, col) => {
              const x = OFFSET_X + col * STEP;
              if (col === 0 || col === 8) {
                return (
                  <line
                    key={`file-edge-${col}`}
                    x1={x}
                    y1={offsetY}
                    x2={x}
                    y2={offsetY + 9 * STEP}
                    stroke={board.inkLine}
                    strokeWidth="2.5"
                    strokeOpacity="0.9"
                  />
                );
              }
              return (
                <g key={`file-inner-${col}`}>
                  <line
                    x1={x}
                    y1={offsetY}
                    x2={x}
                    y2={offsetY + 4 * STEP}
                    stroke={board.inkLine}
                    strokeWidth="1.8"
                    strokeOpacity="0.85"
                  />
                  <line
                    x1={x}
                    y1={offsetY + 5 * STEP}
                    x2={x}
                    y2={offsetY + 9 * STEP}
                    stroke={board.inkLine}
                    strokeWidth="1.8"
                    strokeOpacity="0.85"
                  />
                </g>
              );
            })}

            {/* 北方黑营九宫米字斜线 */}
            <g stroke={board.inkLine} strokeWidth="1.8" strokeDasharray="6 3" strokeOpacity="0.8">
              <line
                x1={OFFSET_X + 3 * STEP}
                y1={offsetY + 0 * STEP}
                x2={OFFSET_X + 5 * STEP}
                y2={offsetY + 2 * STEP}
              />
              <line
                x1={OFFSET_X + 5 * STEP}
                y1={offsetY + 0 * STEP}
                x2={OFFSET_X + 3 * STEP}
                y2={offsetY + 2 * STEP}
              />
            </g>

            {/* 南方红营九宫米字斜线 */}
            <g stroke={board.inkLine} strokeWidth="1.8" strokeDasharray="6 3" strokeOpacity="0.8">
              <line
                x1={OFFSET_X + 3 * STEP}
                y1={offsetY + 7 * STEP}
                x2={OFFSET_X + 5 * STEP}
                y2={offsetY + 9 * STEP}
              />
              <line
                x1={OFFSET_X + 5 * STEP}
                y1={offsetY + 7 * STEP}
                x2={OFFSET_X + 3 * STEP}
                y2={offsetY + 9 * STEP}
              />
            </g>

            {/* 九宫中军宝座菱形花饰 */}
            {[1, 8].map((centerRow) => {
              const cx = OFFSET_X + 4 * STEP;
              const cy = offsetY + centerRow * STEP;
              return (
                <polygon
                  key={`palace-gem-${centerRow}`}
                  points={`${cx},${cy - 8} ${cx + 8},${cy} ${cx},${cy + 8} ${cx - 8},${cy}`}
                  fill={board.inkLine}
                  fillOpacity="0.32"
                />
              );
            })}

            {/* 十四星位直角折角标 */}
            {FIDUCIAL_POSITIONS.map(([r, c]) => renderFiducialMark(r, c))}

            {/* 楚河汉界离线书法榜书与朱文印 */}
            <g className="select-none pointer-events-none">
              <text
                x={OFFSET_X + 1.85 * STEP}
                y={offsetY + 4.66 * STEP}
                textAnchor="middle"
                fill={board.riverText}
                fillOpacity="0.88"
                className="xq-font-calligraphy text-[54px] tracking-[0.26em]"
              >
                楚河
              </text>

              <g transform={`translate(${OFFSET_X + 4 * STEP - 18}, ${offsetY + 4.5 * STEP - 18})`}>
                <rect width="36" height="36" rx="3" fill={board.sealRed} fillOpacity="0.84" />
                <rect
                  x="2.5"
                  y="2.5"
                  width="31"
                  height="31"
                  fill="none"
                  stroke="#F4EFE6"
                  strokeWidth="1"
                  strokeOpacity="0.72"
                />
                <text
                  x="18"
                  y="15"
                  textAnchor="middle"
                  fill="#F4EFE6"
                  className="xq-font-serif text-xs font-bold"
                >
                  {useTraditionalChar ? '觀棋' : '观棋'}
                </text>
                <text
                  x="18"
                  y="28"
                  textAnchor="middle"
                  fill="#F4EFE6"
                  className="xq-font-serif text-xs font-bold"
                >
                  {useTraditionalChar ? '不語' : '不语'}
                </text>
              </g>

              <text
                x={OFFSET_X + 6.25 * STEP}
                y={offsetY + 4.66 * STEP}
                textAnchor="middle"
                fill={board.riverText}
                fillOpacity="0.88"
                className="xq-font-calligraphy text-[54px] tracking-[0.26em]"
              >
                {useTraditionalChar ? '漢界' : '汉界'}
              </text>
            </g>

            {/* 上一手走棋高辨识度提示：起止四隅折角框 + 带箭头方向轨迹线 */}
            {lastMoveGeometry && (
              <g className="pointer-events-none">
                {/* 出发位淡色底晕与中心足迹圆点 */}
                <circle
                  cx={lastMoveGeometry.x1}
                  cy={lastMoveGeometry.y1}
                  r="20"
                  fill={board.lastMoveFromStroke}
                  fillOpacity="0.09"
                />
                <circle
                  cx={lastMoveGeometry.x1}
                  cy={lastMoveGeometry.y1}
                  r="7"
                  fill={board.lastMoveFromStroke}
                  fillOpacity="0.78"
                />
                <circle
                  cx={lastMoveGeometry.x1}
                  cy={lastMoveGeometry.y1}
                  r="12"
                  fill="none"
                  stroke={board.lastMoveFromStroke}
                  strokeWidth="1.6"
                  strokeOpacity="0.45"
                />

                {/* 出发位四隅内收折角框 */}
                <path
                  d={lastMoveGeometry.fromBrackets}
                  fill="none"
                  stroke={board.lastMoveFromStroke}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeOpacity="0.86"
                />

                {/* 起终点方向轨迹虚线与箭头 */}
                {lastMoveGeometry.trail && (
                  <>
                    <line
                      x1={lastMoveGeometry.trail.sx}
                      y1={lastMoveGeometry.trail.sy}
                      x2={lastMoveGeometry.trail.ex}
                      y2={lastMoveGeometry.trail.ey}
                      stroke={board.lastMoveTrailStroke}
                      strokeWidth="3"
                      strokeDasharray="8 5"
                      strokeLinecap="round"
                      strokeOpacity="0.76"
                    />
                    <polygon
                      points={lastMoveGeometry.trail.arrowPoints}
                      fill={board.lastMoveTrailStroke}
                      fillOpacity="0.88"
                    />
                  </>
                )}

                {/* 落子位外扩四隅折角框 */}
                <path
                  d={lastMoveGeometry.toBrackets}
                  fill="none"
                  stroke={board.lastMoveToStroke}
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeOpacity="0.94"
                />
              </g>
            )}
          </svg>

          {/* 第二层：DOM + CSS 交叉点触控层（2A）与持久棋子层（2B）分离，确保走子永不卸载重挂载 */}
          <div ref={boardGridRef} className="absolute inset-0">
            {/* 2A: 90 个空交叉点触控区与合法落点指示 */}
            {Array.from({ length: 10 }).map((_, row) =>
              Array.from({ length: 9 }).map((__, col) => {
                const piece = getPieceAt(pieces, row, col);
                if (piece) return null;
                const leftPct = ((OFFSET_X + col * STEP) / VIEW_W) * 100;
                const topPct = ((offsetY + row * STEP) / viewH) * 100;
                const isLegalTarget = legalMoves.some((m) => m.row === row && m.col === col);

                return (
                  <div
                    key={`intersection-${row}-${col}`}
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${pieceWidthPct}%`,
                      height: `${pieceHeightPct}%`,
                      transform: 'translate3d(-50%, -50%, 0)',
                    }}
                    className="absolute z-10 flex items-center justify-center"
                  >
                    <div
                      role="button"
                      tabIndex={disabled ? -1 : 0}
                      aria-disabled={disabled}
                      onClick={() => handleBoardClick(row, col)}
                      onKeyDown={(e) => {
                        if (disabled) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectIntersection?.(row, col);
                        }
                      }}
                      aria-label={`交叉点 第${row + 1}横 第${col + 1}路`}
                      className={`xq-board-intersection-hit w-full h-full rounded-full flex items-center justify-center group touch-manipulation ${
                        disabled ? 'cursor-default' : 'cursor-pointer'
                      }`}
                    >
                      {isLegalTarget ? (
                        <span className="relative flex items-center justify-center w-5 h-5">
                          <span className="w-3.5 h-3.5 rounded-full bg-[#2E6B52] border-[1.5px] border-[#F0D58C] shadow-[0_1px_6px_rgba(0,0,0,0.32),0_0_0_2px_rgba(46,107,82,0.22)] transition-transform duration-150 group-hover:scale-125" />
                        </span>
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-transparent group-hover:bg-[#9E2A2B]/25 transition-colors" />
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* 2A-Ghost: 被吃棋子退散残影（位于滑行棋子下方，互不干扰） */}
            {capturedGhost && capturedGhost.durationMs > 0 && (
              <div
                key={`ghost-${capturedGhost.sig}`}
                style={{
                  left: `${((OFFSET_X + capturedGhost.col * STEP) / VIEW_W) * 100}%`,
                  top: `${((offsetY + capturedGhost.row * STEP) / viewH) * 100}%`,
                  width: `${pieceWidthPct}%`,
                  height: `${pieceHeightPct}%`,
                  transform: 'translate3d(-50%, -50%, 0)',
                }}
                className="absolute z-10 pointer-events-none flex items-center justify-center"
                aria-hidden="true"
              >
                <div
                  className="w-full h-full flex items-center justify-center xq-animate-captured-vanish"
                  style={{ '--fly-dur': `${capturedGhost.durationMs}ms` } as React.CSSProperties}
                >
                  <XiangqiPiece
                    piece={capturedGhost.piece}
                    isSelected={false}
                    isLastMove={false}
                    isChecked={false}
                    themeId={themeId}
                    fontScheme={fontScheme}
                    useTraditionalChar={useTraditionalChar}
                  />
                </div>
              </div>
            )}

            {/* 2A-Impact: 落子木屑光环特效 */}
            {impactEffect && (
              <div
                style={{
                  left: `${((OFFSET_X + impactEffect.col * STEP) / VIEW_W) * 100}%`,
                  top: `${((offsetY + impactEffect.row * STEP) / viewH) * 100}%`,
                  width: `${pieceWidthPct}%`,
                  height: `${pieceHeightPct}%`,
                  transform: 'translate3d(-50%, -50%, 0)',
                }}
                className="absolute z-30 pointer-events-none flex items-center justify-center"
                aria-hidden="true"
              >
                <ImpactDustBurst
                  camp={impactEffect.camp}
                  isCapture={impactEffect.isCapture}
                  effectId={impactEffect.id}
                  delayMs={
                    lastMove?.to.row === impactEffect.row && lastMove?.to.col === impactEffect.col
                      ? impactDelayMs
                      : 0
                  }
                />
              </div>
            )}

            {/* 2B: 扁平持久棋子层（永久 key={piece.id}，由绘制前 WAAPI 直接驱动纯 transform 滑行） */}
            {pieces.map((piece) => {
              const { row, col } = piece;
              const leftPct = ((OFFSET_X + col * STEP) / VIEW_W) * 100;
              const topPct = ((offsetY + row * STEP) / viewH) * 100;
              const isSelected = piece.id === selectedPieceId;
              const isLegalTarget = legalMoves.some((m) => m.row === row && m.col === col);
              const isLastMoveDest = lastMove?.to.row === row && lastMove?.to.col === col;
              const isCheckedGeneral =
                Boolean(checkedCamp) && piece.type === 'general' && piece.camp === checkedCamp;

              return (
                <div
                  key={piece.id}
                  ref={(node) => {
                    if (node) pieceElsRef.current.set(piece.id, node);
                    else pieceElsRef.current.delete(piece.id);
                  }}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${pieceWidthPct}%`,
                    height: `${pieceHeightPct}%`,
                    transform: 'translate3d(-50%, -50%, 0)',
                    willChange: 'transform',
                  }}
                  onPointerDown={
                    !disabled && !isLegalTarget && process.env.TARO_ENV !== 'weapp'
                      ? (e) => {
                          if (e.button !== 0 && e.pointerType === 'mouse') return;
                          if (canDragPiece && !canDragPiece(piece)) return;
                          dragSessionRef.current = {
                            piece,
                            fromRow: row,
                            fromCol: col,
                            pointerId: e.pointerId,
                            pointerType: e.pointerType || 'touch',
                            startX: e.clientX,
                            startY: e.clientY,
                            clientX: e.clientX,
                            clientY: e.clientY,
                            isDragging: false,
                            hoverRow: row,
                            hoverCol: col,
                            boardRect: boardGridRef.current?.getBoundingClientRect() ?? null,
                          };
                          setDragActiveToken((t) => t + 1);
                        }
                      : undefined
                  }
                  className={`absolute flex items-center justify-center ${
                    isSelected ? 'z-30' : 'z-20'
                  } ${
                    !disabled && !isLegalTarget && process.env.TARO_ENV !== 'weapp' ? 'touch-none' : ''
                  } ${
                    dragRender && dragRender.piece.id === piece.id ? 'opacity-30' : ''
                  }`}
                >
                  <XiangqiPiece
                    piece={piece}
                    isSelected={isSelected}
                    isLastMove={isLastMoveDest}
                    isChecked={isCheckedGeneral}
                    themeId={themeId}
                    fontScheme={fontScheme}
                    useTraditionalChar={useTraditionalChar}
                    onClick={disabled ? undefined : () => handleBoardClick(row, col)}
                  />

                  {isLegalTarget && !disabled && (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectIntersection?.(row, col)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectIntersection?.(row, col);
                        }
                      }}
                      aria-label={`吃掉${piece.camp === 'red' ? '红' : '黑'}子`}
                      className="xq-board-intersection-hit absolute -inset-0.5 sm:-inset-1 z-40 cursor-pointer pointer-events-auto flex items-center justify-center touch-manipulation"
                    >
                      <span className="w-full h-full rounded-full border-[2.5px] border-[#C8372D] shadow-[0_0_0_2px_rgba(200,55,45,0.28)]" />
                    </div>
                  )}
                </div>
              );
            })}
            {dragRender && (() => {
              const isHoverLegal = legalMoves.some(
                (m) => m.row === dragRender.hoverRow && m.col === dragRender.hoverCol
              );
              const snapLeftPct = ((OFFSET_X + dragRender.hoverCol * STEP) / VIEW_W) * 100;
              const snapTopPct = ((offsetY + dragRender.hoverRow * STEP) / viewH) * 100;

              return (
                <>
                  {isHoverLegal && (
                    <div
                      aria-hidden="true"
                      style={{
                        left: `${snapLeftPct}%`,
                        top: `${snapTopPct}%`,
                        width: `${pieceWidthPct * 1.14}%`,
                        height: `${pieceHeightPct * 1.14}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none z-40 rounded-full border-2 border-[#D4AA61] bg-[#D4AA61]/18 shadow-[0_0_14px_rgba(212,170,97,0.5)]"
                    />
                  )}
                  <div
                    ref={floatingPieceRef}
                    aria-hidden="true"
                    style={{
                      left: `${dragRender.initLeftPct}%`,
                      top: `${dragRender.initTopPct}%`,
                      width: `${pieceWidthPct}%`,
                      height: `${pieceHeightPct}%`,
                      transform: 'translate3d(-50%, -50%, 0) scale(1.15)',
                      filter: 'drop-shadow(0 14px 16px rgba(0,0,0,0.48))',
                      willChange: 'left, top',
                    }}
                    className="absolute pointer-events-none z-40 flex items-center justify-center"
                  >
                    <XiangqiPiece
                      piece={dragRender.piece}
                      isSelected={true}
                      isLastMove={false}
                      isChecked={false}
                      themeId={themeId}
                      fontScheme={fontScheme}
                      useTraditionalChar={useTraditionalChar}
                    />
                  </div>
                </>
              );
            })()}
          </div>

          {/* 第三层：吃子 / 将军 / 绝杀 水墨朱印弹字覆层 */}
          {combatEffect && (
            <CombatSealOverlay
              effect={combatEffect}
              useTraditionalChar={useTraditionalChar}
              offsetY={offsetY}
              viewH={viewH}
            />
          )}
    </div>
  );

  if (frameless) {
    return <div className={`relative w-full select-none ${className}`}>{boardViewport}</div>;
  }

  return (
    <div className={`relative w-full max-w-[640px] mx-auto select-none ${className}`}>
      {/* 紧凑自适应外框（承载将军/绝杀时的克制微震动效） */}
      <div
        className={`relative rounded-lg sm:rounded-xl border sm:border-2 transition-colors duration-200 ${
          compact ? 'p-1 sm:p-2' : 'p-1.5 sm:p-3.5'
        } ${board.frameClass} ${shakeClass}`}
      >
        {/* 四角传统回纹包角 */}
        <span
          className={`absolute top-1 left-1 sm:top-1.5 sm:left-1.5 w-3.5 h-3.5 sm:w-5 sm:h-5 border-t-2 border-l-2 pointer-events-none ${board.cornerClass}`}
        />
        <span
          className={`absolute top-1 right-1 sm:top-1.5 sm:right-1.5 w-3.5 h-3.5 sm:w-5 sm:h-5 border-t-2 border-r-2 pointer-events-none ${board.cornerClass}`}
        />
        <span
          className={`absolute bottom-1 left-1 sm:bottom-1.5 sm:left-1.5 w-3.5 h-3.5 sm:w-5 sm:h-5 border-b-2 border-l-2 pointer-events-none ${board.cornerClass}`}
        />
        <span
          className={`absolute bottom-1 right-1 sm:bottom-1.5 sm:right-1.5 w-3.5 h-3.5 sm:w-5 sm:h-5 border-b-2 border-r-2 pointer-events-none ${board.cornerClass}`}
        />

        {boardViewport}
      </div>
    </div>
  );
};
