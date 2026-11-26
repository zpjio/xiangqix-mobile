import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_XIANGQI_THEME_ID, getXiangqiTheme } from '../themes';
import { XiangqiBoardProps } from './XiangqiBoard';
import {
  BakeScale,
  bakeXiangqiAtlasBundle,
  BOARD_VIEW_W,
  getBoardLogicalHeight,
  RuntimeAtlasSource,
} from '../raster/deterministicBaker';
import {
  hitTestBoardIntersection,
  loadPrebakedAtlas,
  PrebakedAtlasInput,
} from '../raster/atlasLoader';
import { compositeXiangqiFrame } from '../raster/atlasCompositor';

export interface XiangqiCanvasBoardProps extends XiangqiBoardProps {
  /** 图集烘焙物理倍率，默认 @2x（仅实时烘焙模式生效） */
  bakeScale?: BakeScale;
  /** 外部直接传入已烘焙或已加载的图集源（实时烘焙或 CDN 预烘焙通用） */
  externalBundle?: RuntimeAtlasSource | null;
  /**
   * 生产环境推荐：直接指向预烘焙导出的 manifest.json 与 3 张 sRGB PNG，
   * 跳过浏览器端运行时烘焙与字体加载，实现全六端真正 0 差异。
   */
  prebakedAtlas?: PrebakedAtlasInput | null;
  /** 图集就绪回调（支持内联函数，不触发重复烘焙） */
  onAtlasReady?: (source: RuntimeAtlasSource) => void;
  /** 可选：锁定战局特效精确帧号（用于 0-126 帧确定性审片） */
  forcedCombatFrame?: number | null;
}

export const XiangqiCanvasBoard: React.FC<XiangqiCanvasBoardProps> = ({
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
  bakeScale = 2,
  externalBundle = null,
  prebakedAtlas = null,
  onAtlasReady,
  forcedCombatFrame = null,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [internalSource, setInternalSource] = useState<RuntimeAtlasSource | null>(null);
  const [isLoadingAtlas, setIsLoadingAtlas] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const onAtlasReadyRef = useRef(onAtlasReady);
  onAtlasReadyRef.current = onAtlasReady;

  const impactStartRef = useRef<number>(0);
  const combatStartRef = useRef<number>(0);

  const activeSource = externalBundle || internalSource;
  const resolvedThemeId = activeSource?.options.themeId ?? themeId;
  const resolvedShowCoordinates = activeSource?.options.showCoordinates ?? showCoordinates;

  const theme = getXiangqiTheme(resolvedThemeId);
  const { board } = theme;
  const viewH = getBoardLogicalHeight(resolvedShowCoordinates);

  // 记录最新特效触发时间戳（供 60fps 确定性时间轴驱动）
  useEffect(() => {
    if (impactEffect && typeof performance !== 'undefined') {
      impactStartRef.current = performance.now();
    }
  }, [impactEffect?.id]);

  useEffect(() => {
    if (combatEffect && typeof performance !== 'undefined') {
      combatStartRef.current = performance.now();
    }
  }, [combatEffect?.id]);

  const prebakedKey = prebakedAtlas
    ? JSON.stringify({
        m: typeof prebakedAtlas.manifest === 'string' ? prebakedAtlas.manifest : prebakedAtlas.manifest.sheets.board.sha256,
        b: prebakedAtlas.boardUrl,
        p: prebakedAtlas.piecesUrl,
        f: prebakedAtlas.fxUrl,
        base: prebakedAtlas.baseUrl,
      })
    : '';

  // 加载预烘焙外部图集或自动执行离屏确定性烘焙
  useEffect(() => {
    if (externalBundle) return;
    let cancelled = false;
    setIsLoadingAtlas(true);
    setLoadError(null);

    const task = prebakedAtlas
      ? loadPrebakedAtlas(prebakedAtlas)
      : bakeXiangqiAtlasBundle({
          themeId,
          fontScheme,
          useTraditionalChar,
          showCoordinates,
          scale: bakeScale,
        });

    task
      .then((source) => {
        if (cancelled) return;
        setInternalSource(source);
        setIsLoadingAtlas(false);
        onAtlasReadyRef.current?.(source);
      })
      .catch((err) => {
        if (cancelled) return;
        setIsLoadingAtlas(false);
        setLoadError(err instanceof Error ? err.message : '图集加载失败');
      });

    return () => {
      cancelled = true;
    };
  }, [
    externalBundle,
    prebakedKey,
    themeId,
    fontScheme,
    useTraditionalChar,
    showCoordinates,
    bakeScale,
  ]);

  // 统一合成绘制循环：仅在存在选中悬浮/将军警示/落子尘埃/战局特效时运行 rAF，静止零耗电
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeSource) return;

    const physW = activeSource.boardCanvas.width;
    const physH = activeSource.boardCanvas.height;
    if (canvas.width !== physW || canvas.height !== physH) {
      canvas.width = physW;
      canvas.height = physH;
    }

    const ctx =
      canvas.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true }) ||
      canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const drawOnce = (nowMs: number) => {
      compositeXiangqiFrame(ctx, {
        bundle: activeSource,
        pieces,
        selectedPieceId,
        legalMoves,
        lastMove,
        checkedCamp,
        impactEffect,
        combatEffect,
        nowMs,
        impactStartMs: impactStartRef.current,
        combatStartMs: combatStartRef.current,
        forcedCombatFrame,
        reducedMotion,
      });
    };

    const hasContinuousAnim =
      !reducedMotion &&
      forcedCombatFrame === null &&
      (Boolean(selectedPieceId) ||
        Boolean(checkedCamp) ||
        Boolean(combatEffect) ||
        Boolean(impactEffect));

    drawOnce(typeof performance !== 'undefined' ? performance.now() : 0);

    if (!hasContinuousAnim || typeof window === 'undefined') return;

    let rafId = 0;
    const tick = (t: number) => {
      drawOnce(t);
      const impactAlive = Boolean(impactEffect) && t - impactStartRef.current < 720;
      const combatMaxMs =
        combatEffect?.type === 'checkmate'
          ? 2200
          : combatEffect?.type === 'check'
          ? 1480
          : 980;
      const combatAlive = Boolean(combatEffect) && t - combatStartRef.current < combatMaxMs;

      if (selectedPieceId || checkedCamp || impactAlive || combatAlive) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    activeSource,
    pieces,
    selectedPieceId,
    legalMoves,
    lastMove,
    checkedCamp,
    impactEffect,
    combatEffect,
    forcedCombatFrame,
  ]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || !onSelectIntersection) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const hit = hitTestBoardIntersection(
      e.clientX - rect.left,
      e.clientY - rect.top,
      rect.width,
      rect.height,
      resolvedShowCoordinates
    );
    if (hit) {
      onSelectIntersection(hit.row, hit.col);
    }
  };

  const boardViewport = (
    <div
      style={{ aspectRatio: `${BOARD_VIEW_W} / ${viewH}` }}
      className={`relative w-full overflow-hidden bg-[#1A120E] ${
        frameless ? '' : 'rounded-[4px] sm:rounded-md shadow-inner'
      }`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        aria-label="中国象棋像素锁定图集引擎棋盘"
        className={`w-full h-full block touch-manipulation ${
          disabled ? 'cursor-default' : 'cursor-pointer'
        }`}
      />

      {isLoadingAtlas && !activeSource && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#16110E]/80 text-xs text-[#D4AF37]">
          {prebakedAtlas ? '正在加载预烘焙 sRGB 图集…' : '正在烘焙 sRGB 确定性图集…'}
        </div>
      )}

      {loadError && !activeSource && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#16110E]/90 px-4 text-center text-xs text-[#E25B4B]">
          图集加载失败：{loadError}
        </div>
      )}
    </div>
  );

  if (frameless) {
    return <div className={`relative w-full select-none ${className}`}>{boardViewport}</div>;
  }

  return (
    <div className={`relative w-full max-w-[640px] mx-auto select-none ${className}`}>
      <div
        className={`relative rounded-lg sm:rounded-xl border sm:border-2 transition-colors duration-200 ${
          compact ? 'p-1 sm:p-2' : 'p-1.5 sm:p-3.5'
        } ${board.frameClass}`}
      >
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
