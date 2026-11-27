import React, { useEffect, useMemo, useRef, useState } from 'react';
import Taro from '@tarojs/taro';
import { Canvas, Image, Text, View } from '@tarojs/components';
import { FontScheme, iccsToCoords, XiangqiThemeId } from '@xiangqix/core';
import { useAppStoreSelector } from '@/store/appStore';
import { compositeXiangqiFrame } from '@/xiangqi-kit/raster/atlasCompositor';
import { hitTestBoardIntersection } from '@/xiangqi-kit/raster/atlasLoader';
import {
  BOARD_OFFSET_X,
  BOARD_PIECE_DIAMETER,
  BOARD_STEP,
  BOARD_VIEW_W,
  getBoardLogicalHeight,
  getBoardOffsetY,
  type RuntimeAtlasSource,
} from '@/xiangqi-kit/raster/deterministicBaker';
import type {
  Camp,
  CombatEffect,
  ImpactEffect,
  MoveRecord,
  Piece as CraftPiece,
  Position,
} from '@/xiangqi-kit/core';
import type { XiangqiBoardProps } from './XiangqiBoard.types';
import {
  boardToCraftPieces,
  flipCoord,
  resolveCombatEffect,
  resolveCraftLastMove,
  resolveImpactEffect,
  resolveLegalMoves,
  resolveSelectedPieceId,
} from './atlas/bridgeBoardProps';
import { getWeappBoardPreviewUrl, loadWeappPrebakedAtlas } from './atlas/loadWeappAtlas';

const ATLAS_SCALE = 1 as const;

function pctAt(row: number, col: number, showCoordinates: boolean): { left: string; top: string } {
  const offsetY = getBoardOffsetY(showCoordinates);
  const viewH = getBoardLogicalHeight(showCoordinates);
  const left = ((BOARD_OFFSET_X + col * BOARD_STEP) / BOARD_VIEW_W) * 100;
  const top = ((offsetY + row * BOARD_STEP) / viewH) * 100;
  return { left: `${left}%`, top: `${top}%` };
}

/**
 * Weapp-only atlas host. Must NOT import craft React DOM boards (div/canvas → wx://not-found).
 */
export const XiangqiBoardAtlas: React.FC<XiangqiBoardProps> = (props) => {
  const {
    board,
    flipped,
    themeId: themeIdProp,
    fontScheme: _fontSchemeProp,
    showCoordinates: _showCoordinates,
    selectedSquare,
    legalTargets,
    lastMove,
    hintSquare,
    arrows = [],
    moveEffect,
    inkEffectsEnabled = true,
    inCheckCamp,
    foulWarningTargets,
    pendingConfirmTarget,
    sealStamp,
    onDismissSeal,
    onSquareClick,
    radarThreatSquares = [],
    radarUnsafeTargets,
    radarCaptureTargets,
    blockedHintSquare,
    blindfoldMode = 'none',
  } = props;

  // Prefer live prefs so Settings changes apply even if a parent passes a stale prop.
  // Weapp ships kaiti atlases only (calligraphy/seal are H5-SVG).
  const prefsThemeId = useAppStoreSelector((s) => s.prefs.boardThemeId || s.prefs.themeId);
  const useTraditionalChar = useAppStoreSelector((s) => s.prefs.useTraditionalChar !== false);
  const themeId = (prefsThemeId || themeIdProp) as XiangqiThemeId;
  const fontScheme = 'kaiti-serif' as FontScheme;

  const pieces = useMemo(
    () => boardToCraftPieces(board, flipped, blindfoldMode === 'hide-pieces'),
    [board, flipped, blindfoldMode],
  );
  const selectedPieceId = useMemo(
    () => resolveSelectedPieceId(pieces, selectedSquare, flipped),
    [pieces, selectedSquare, flipped],
  );
  const legalMoves = useMemo(() => resolveLegalMoves(legalTargets, flipped), [legalTargets, flipped]);
  const craftLastMove = useMemo(
    () => resolveCraftLastMove(lastMove, pieces, flipped),
    [lastMove, pieces, flipped],
  );
  const impactEffect = useMemo(
    () => resolveImpactEffect(moveEffect, inkEffectsEnabled, board, flipped),
    [moveEffect, inkEffectsEnabled, board, flipped],
  );
  const combatEffect = useMemo(
    () => resolveCombatEffect(sealStamp, moveEffect, inkEffectsEnabled, board, flipped),
    [sealStamp, moveEffect, inkEffectsEnabled, board, flipped],
  );

  const handleSelect = (row: number, col: number) => {
    const logical = flipCoord(row, col, flipped);
    onSquareClick(logical.row, logical.col);
  };

  // Packaged atlases are coords variants (plain would double package size).
  const atlasKey = useMemo(
    () => ({
      themeId: themeId as XiangqiThemeId,
      fontScheme: (fontScheme || 'kaiti-serif') as FontScheme,
      useTraditionalChar,
      showCoordinates: true,
      scale: ATLAS_SCALE,
    }),
    [themeId, fontScheme, useTraditionalChar],
  );

  const pieceWidthPct = (BOARD_PIECE_DIAMETER / BOARD_VIEW_W) * 100;
  // Packaged atlases are always the coords variant — keep hit-test / overlay in sync.
  const atlasShowCoordinates = true;
  const viewH = getBoardLogicalHeight(atlasShowCoordinates);

  const overlay = (
    <>
      {radarThreatSquares.map((t, i) => {
        const pos = flipCoord(t.row, t.col, flipped);
        const pct = pctAt(pos.row, pos.col, atlasShowCoordinates);
        return (
          <View
            key={`radar-${i}-${t.row}-${t.col}`}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
            style={{
              left: pct.left,
              top: pct.top,
              width: `${pieceWidthPct * 0.85}%`,
              aspectRatio: '1',
              borderColor: t.severity === 'high' ? 'rgba(200,55,45,0.85)' : 'rgba(232,197,90,0.75)',
            }}
          />
        );
      })}
      {hintSquare &&
        (() => {
          const pos = flipCoord(hintSquare.row, hintSquare.col, flipped);
          const pct = pctAt(pos.row, pos.col, atlasShowCoordinates);
          return (
            <View
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#3E6B52]"
              style={{ left: pct.left, top: pct.top, width: `${pieceWidthPct}%`, aspectRatio: '1' }}
            />
          );
        })()}
      {pendingConfirmTarget &&
        (() => {
          const pos = flipCoord(pendingConfirmTarget.row, pendingConfirmTarget.col, flipped);
          const pct = pctAt(pos.row, pos.col, atlasShowCoordinates);
          return (
            <View
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#E8C55A]"
              style={{ left: pct.left, top: pct.top, width: `${pieceWidthPct}%`, aspectRatio: '1' }}
            />
          );
        })()}
      {arrows.map((arrow, idx) => {
        const coords = iccsToCoords(arrow.iccs);
        if (!coords) return null;
        const from = flipCoord(coords.fromRow, coords.fromCol, flipped);
        const to = flipCoord(coords.toRow, coords.toCol, flipped);
        const a = pctAt(from.row, from.col, atlasShowCoordinates);
        const b = pctAt(to.row, to.col, atlasShowCoordinates);
        const len = Math.hypot(parseFloat(b.left) - parseFloat(a.left), parseFloat(b.top) - parseFloat(a.top));
        const angle =
          (Math.atan2(parseFloat(b.top) - parseFloat(a.top), parseFloat(b.left) - parseFloat(a.left)) * 180) /
          Math.PI;
        return (
          <View
            key={`arrow-${idx}-${arrow.iccs}`}
            className="absolute origin-left h-[3px]"
            style={{
              left: a.left,
              top: a.top,
              width: `${len}%`,
              backgroundColor: arrow.color,
              opacity: arrow.dashed ? 0.65 : 0.9,
              transform: `rotate(${angle}deg)`,
            }}
          />
        );
      })}
      {foulWarningTargets &&
        [...foulWarningTargets.entries()].map(([key, info]) => {
          const [rs, cs] = key.split(',').map(Number);
          if (Number.isNaN(rs) || Number.isNaN(cs)) return null;
          const pos = flipCoord(rs, cs, flipped);
          const pct = pctAt(pos.row, pos.col, atlasShowCoordinates);
          return (
            <View
              key={`foul-${key}`}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: pct.left, top: pct.top }}
            >
              <Text className="text-[10px] font-bold text-[#C8372D]">
                {info.level === 'loss' ? '禁' : '危'}
              </Text>
            </View>
          );
        })}
      {radarUnsafeTargets &&
        [...radarUnsafeTargets.keys()].map((key) => {
          const [rs, cs] = key.split(',').map(Number);
          if (Number.isNaN(rs) || Number.isNaN(cs)) return null;
          const pos = flipCoord(rs, cs, flipped);
          const pct = pctAt(pos.row, pos.col, atlasShowCoordinates);
          return (
            <View
              key={`unsafe-${key}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#C8372D]/70"
              style={{ left: pct.left, top: pct.top }}
            />
          );
        })}
      {radarCaptureTargets &&
        [...radarCaptureTargets.entries()].map(([key, kind]) => {
          const [rs, cs] = key.split(',').map(Number);
          if (Number.isNaN(rs) || Number.isNaN(cs)) return null;
          const pos = flipCoord(rs, cs, flipped);
          const pct = pctAt(pos.row, pos.col, atlasShowCoordinates);
          const color =
            kind === 'free'
              ? '#3E6B52'
              : kind === 'good'
                ? '#2F6F4E'
                : kind === 'trade'
                  ? '#C9A227'
                  : '#C8372D';
          return (
            <View
              key={`cap-${key}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-[#F4EFE6]"
              style={{ left: pct.left, top: pct.top, backgroundColor: color }}
            />
          );
        })}
    </>
  );

  return (
    <View className="relative w-full">
      <WeappAtlasCanvas
        atlasKey={atlasKey}
        pieces={pieces}
        selectedPieceId={selectedPieceId}
        legalMoves={legalMoves}
        lastMove={craftLastMove}
        impactEffect={impactEffect}
        combatEffect={combatEffect}
        checkedCamp={inCheckCamp}
        showCoordinates={atlasShowCoordinates}
        viewH={viewH}
        onSelect={handleSelect}
        overlay={overlay}
      />

      {blockedHintSquare && (
        <View
          className="absolute z-30 left-1/2 bottom-3 -translate-x-1/2 px-3 py-1.5 rounded-lg pointer-events-none"
          style={{ backgroundColor: 'rgba(38, 32, 24, 0.92)' }}
        >
          <Text className="text-[11px] font-medium text-[#FAF6EE]">{blockedHintSquare.label}</Text>
        </View>
      )}

      {sealStamp && sealStamp.variant !== 'mate' && (
        <View
          onClick={onDismissSeal}
          className="absolute inset-0 z-40 flex items-center justify-center"
          style={{ backgroundColor: 'rgba(0,0,0,0.12)' }}
        >
          <View
            className="px-6 py-4 rounded-xl border-2 flex flex-col items-center gap-1"
            style={{
              backgroundColor: 'rgba(248, 244, 234, 0.96)',
              borderColor:
                sealStamp.tone === 'red' ? '#9E2623' : sealStamp.tone === 'black' ? '#26211C' : '#8E5D16',
            }}
          >
            <Text
              className="text-4xl tracking-widest leading-none"
              style={{
                color:
                  sealStamp.tone === 'red' ? '#9E2623' : sealStamp.tone === 'black' ? '#26211C' : '#8E5D16',
              }}
            >
              {sealStamp.text}
            </Text>
            {sealStamp.subtitle && (
              <Text className="text-xs opacity-80" style={{ color: '#5C4028' }}>
                {sealStamp.subtitle}
              </Text>
            )}
          </View>
        </View>
      )}

      {sealStamp?.variant === 'mate' && (
        <View onClick={onDismissSeal} className="absolute inset-0 z-40" />
      )}
    </View>
  );
};

interface WeappAtlasCanvasProps {
  atlasKey: {
    themeId: XiangqiThemeId;
    fontScheme: FontScheme;
    useTraditionalChar: boolean;
    showCoordinates: boolean;
    scale: 1 | 1.5 | 2 | 3;
  };
  pieces: CraftPiece[];
  selectedPieceId: string | null;
  legalMoves: Position[];
  lastMove: MoveRecord | null;
  impactEffect: ImpactEffect | null;
  combatEffect: CombatEffect | null;
  checkedCamp: Camp | null | undefined;
  showCoordinates: boolean;
  viewH: number;
  onSelect: (row: number, col: number) => void;
  overlay?: React.ReactNode;
}

const WeappAtlasCanvas: React.FC<WeappAtlasCanvasProps> = ({
  atlasKey,
  pieces,
  selectedPieceId,
  legalMoves,
  lastMove,
  impactEffect,
  combatEffect,
  checkedCamp,
  showCoordinates,
  viewH,
  onSelect,
  overlay,
}) => {
  const canvasId = useRef(`xq-atlas-${Math.random().toString(36).slice(2, 9)}`).current;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bundleRef = useRef<RuntimeAtlasSource | null>(null);
  const [ready, setReady] = useState(false);
  const [slowLoading, setSlowLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // WeChat native Canvas 2D paints above WebView layers — hide while any modal is open.
  const suppressNativeCanvas = useAppStoreSelector((s) => s.openModalCount > 0);
  const boardPreviewUrl = useMemo(
    () => getWeappBoardPreviewUrl(atlasKey),
    [atlasKey.themeId, atlasKey.fontScheme, atlasKey.useTraditionalChar, atlasKey.showCoordinates, atlasKey.scale],
  );
  useEffect(() => {
    if (ready || error) {
      setSlowLoading(false);
      return;
    }
    const timer = setTimeout(() => setSlowLoading(true), 450);
    return () => clearTimeout(timer);
  }, [ready, error]);
  const impactStartRef = useRef(0);
  const combatStartRef = useRef(0);
  const latestRef = useRef({
    pieces,
    selectedPieceId,
    legalMoves,
    lastMove,
    impactEffect,
    combatEffect,
    checkedCamp,
  });
  latestRef.current = {
    pieces,
    selectedPieceId,
    legalMoves,
    lastMove,
    impactEffect,
    combatEffect,
    checkedCamp,
  };

  useEffect(() => {
    if (impactEffect) impactStartRef.current = Date.now();
  }, [impactEffect?.id]);
  useEffect(() => {
    if (combatEffect) combatStartRef.current = Date.now();
  }, [combatEffect?.id]);

  const draw = () => {
    const canvas = canvasRef.current;
    const bundle = bundleRef.current;
    if (!canvas || !bundle) return;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!ctx) return;
    const physW = bundle.boardCanvas.width;
    const physH = bundle.boardCanvas.height;
    if (canvas.width !== physW || canvas.height !== physH) {
      canvas.width = physW;
      canvas.height = physH;
    }
    const snap = latestRef.current;
    compositeXiangqiFrame(ctx, {
      bundle,
      pieces: snap.pieces,
      selectedPieceId: snap.selectedPieceId,
      legalMoves: snap.legalMoves,
      lastMove: snap.lastMove,
      checkedCamp: snap.checkedCamp,
      impactEffect: snap.impactEffect,
      combatEffect: snap.combatEffect,
      nowMs: Date.now(),
      impactStartMs: impactStartRef.current,
      combatStartMs: combatStartRef.current,
    });
  };

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const attemptLoad = (attempt: number) => {
      if (cancelled) return;
      Taro.createSelectorQuery()
        .select(`#${canvasId}`)
        .fields({ node: true, size: true })
        .exec((res) => {
          if (cancelled) return;
          const node = res?.[0]?.node as HTMLCanvasElement | undefined;
          if (!node) {
            if (attempt < 3) {
              retryTimer = setTimeout(() => attemptLoad(attempt + 1), 50);
              return;
            }
            setError('Canvas 节点未就绪');
            return;
          }
          canvasRef.current = node;
          void loadWeappPrebakedAtlas(atlasKey, node)
            .then((bundle) => {
              if (cancelled) return;
              bundleRef.current = bundle;
              setReady(true);
              setError(null);
              draw();
            })
            .catch((err) => {
              if (cancelled) return;
              setError(err instanceof Error ? err.message : '图集加载失败');
            });
        });
    };
    Taro.nextTick(() => attemptLoad(0));
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [atlasKey.themeId, atlasKey.fontScheme, atlasKey.useTraditionalChar, atlasKey.showCoordinates, canvasId]);

  useEffect(() => {
    if (!ready || suppressNativeCanvas) return;
    draw();
    const hasContinuousAnim = Boolean(selectedPieceId || checkedCamp);
    const hasOneShotAnim = Boolean(combatEffect || impactEffect);
    if (!hasContinuousAnim && !hasOneShotAnim) return;

    const rafHost = canvasRef.current as unknown as {
      requestAnimationFrame?: (cb: () => void) => number;
      cancelAnimationFrame?: (id: number) => void;
    } | null;

    let active = true;
    let rafId = 0;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = (cb: () => void) => {
      if (typeof rafHost?.requestAnimationFrame === 'function') {
        rafId = rafHost.requestAnimationFrame(cb);
      } else {
        fallbackTimer = setTimeout(cb, 16);
      }
    };
    const cancelPending = () => {
      if (rafId && typeof rafHost?.cancelAnimationFrame === 'function') {
        rafHost.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const tick = () => {
      if (!active) return;
      draw();
      scheduleNext(tick);
    };
    scheduleNext(tick);

    const stopTimer =
      !hasContinuousAnim && hasOneShotAnim
        ? setTimeout(() => {
            active = false;
            cancelPending();
          }, 1500)
        : null;

    return () => {
      active = false;
      cancelPending();
      if (stopTimer) clearTimeout(stopTimer);
    };
  }, [
    ready,
    suppressNativeCanvas,
    pieces,
    selectedPieceId,
    legalMoves,
    lastMove,
    impactEffect,
    combatEffect,
    checkedCamp,
  ]);

  const boardBoxRef = useRef<{ width: number; height: number } | null>(null);
  const hitId = `${canvasId}-hit`;

  useEffect(() => {
    if (!ready) return;
    Taro.createSelectorQuery()
      .select(`#${hitId}`)
      .boundingClientRect((rect) => {
        const box = rect as { width?: number; height?: number } | null;
        if (box?.width && box?.height) {
          boardBoxRef.current = { width: box.width, height: box.height };
        }
      })
      .exec();
  }, [ready, hitId, viewH]);

  const onTouch = (e: unknown) => {
    const ev = e as {
      detail?: { x?: number; y?: number };
      touches?: Array<{ x?: number; y?: number }>;
      changedTouches?: Array<{ x?: number; y?: number }>;
    };
    // touchend: touches is empty — prefer changedTouches (relative to this View)
    const touch = ev.changedTouches?.[0] || ev.touches?.[0];
    const x = touch?.x ?? ev.detail?.x;
    const y = touch?.y ?? ev.detail?.y;
    if (typeof x !== 'number' || typeof y !== 'number') return;

    const applyHit = (width: number, height: number) => {
      const hit = hitTestBoardIntersection(x, y, width, height, showCoordinates);
      if (hit) onSelect(hit.row, hit.col);
    };

    const cached = boardBoxRef.current;
    if (cached) {
      applyHit(cached.width, cached.height);
      return;
    }
    Taro.createSelectorQuery()
      .select(`#${hitId}`)
      .boundingClientRect((rect) => {
        const box = rect as { width?: number; height?: number } | null;
        if (!box?.width || !box?.height) return;
        boardBoxRef.current = { width: box.width, height: box.height };
        applyHit(box.width, box.height);
      })
      .exec();
  };

  return (
    <View className="relative w-full rounded-lg border border-[#3A2A22]" style={{ padding: '6px' }}>
      <View
        id={hitId}
        className="relative w-full overflow-hidden rounded"
        style={{ aspectRatio: `${BOARD_VIEW_W} / ${viewH}`, backgroundColor: '#2A1F18' }}
        onTouchEnd={onTouch}
      >
        <Canvas
          id={canvasId}
          canvasId={canvasId}
          type="2d"
          className="w-full h-full"
          style={{
            width: '100%',
            height: '100%',
            // display:none releases native-layer stacking so sheets/drawers can cover the board.
            display: suppressNativeCanvas ? 'none' : 'block',
          }}
        />
        {/* Decorative overlays only — parent View owns hit testing. */}
        {!suppressNativeCanvas && (
          <View className="absolute inset-0 z-10" style={{ pointerEvents: 'none' }}>
            {overlay}
          </View>
        )}
        {(!ready || suppressNativeCanvas) && (
          <View className="absolute inset-0 z-20" style={{ backgroundColor: '#2A1F18' }}>
            {boardPreviewUrl && (
              <Image
                src={boardPreviewUrl}
                mode="scaleToFill"
                className="w-full h-full block"
                style={{ width: '100%', height: '100%' }}
              />
            )}
          </View>
        )}
        {slowLoading && !ready && !error && !suppressNativeCanvas && (
          <View className="absolute inset-0 z-20 flex items-center justify-center bg-[#16110E]/55">
            <Text className="text-xs text-[#D4AF37]">加载像素锁定图集…</Text>
          </View>
        )}
        {error && !suppressNativeCanvas && (
          <View className="absolute inset-0 z-20 flex items-center justify-center bg-[#16110E]/90 px-3">
            <Text className="text-xs text-[#E25B4B] text-center">图集加载失败：{error}</Text>
          </View>
        )}
      </View>
    </View>
  );
};
