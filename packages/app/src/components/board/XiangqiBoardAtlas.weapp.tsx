import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Taro from '@tarojs/taro';
import { Canvas, Image, Text, View } from '@tarojs/components';
import { FontScheme, iccsToCoords, XiangqiThemeId } from '@xiangqix/core';
import { preloadWeappBoardSfx } from '@/adapters/soundEffects';
import { setLastMoveFlightMs } from '@/adapters/sound/moveTempo';
import { getTaroSystemSafeInsets, invalidateSystemSafeInsets } from '@/adapters/taroAdapter';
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
} from '@/xiangqi-kit/raster/boardMetrics';
import type { RuntimeAtlasSource } from '@/xiangqi-kit/raster/deterministicBaker';
import type {
  Camp,
  CombatEffect,
  ImpactEffect,
  MoveRecord,
  Piece as CraftPiece,
  Position,
} from '@/xiangqi-kit/core';
import type { BoardArrow, SealStampInfo, XiangqiBoardProps } from './XiangqiBoard.types';
import { computeBoardArrowGeometry } from './arrowGeometry';
import {
  boardToCraftPieces,
  flipCoord,
  resolveCombatEffect,
  resolveCraftLastMove,
  resolveImpactEffect,
  resolveLegalMoves,
  resolveSelectedPieceId,
} from './atlas/bridgeBoardProps';
import { getCachedWeappAtlas, getWeappBoardPreviewUrl, loadWeappPrebakedAtlas, preloadWeappAtlas } from './atlas/loadWeappAtlas';

const ATLAS_SCALE = 1 as const;

function captureCanvasSnapshot(canvas: HTMLCanvasElement | null): string | null {
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) return null;
  const toDataURL = (canvas as unknown as { toDataURL?: (type?: string, quality?: number) => string }).toDataURL;
  if (typeof toDataURL !== 'function') return null;
  try {
    const jpeg = toDataURL.call(canvas, 'image/jpeg', 0.72);
    if (typeof jpeg === 'string' && jpeg.startsWith('data:image/')) return jpeg;
  } catch {
    // 某些基础库不支持 image/jpeg，回退 PNG
  }
  try {
    const png = toDataURL.call(canvas, 'image/png');
    if (typeof png === 'string' && png.startsWith('data:image/')) return png;
  } catch {
    // 导出失败时静默回退静态空底板图
  }
  return null;
}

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
export const XiangqiBoardAtlas: React.FC<XiangqiBoardProps> = React.memo((props) => {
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
    if (sealStamp && onDismissSeal) {
      onDismissSeal();
      return;
    }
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
              transform: 'translate(-50%, -50%)',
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
              style={{ left: pct.left, top: pct.top, width: `${pieceWidthPct}%`, aspectRatio: '1', transform: 'translate(-50%, -50%)' }}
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
              style={{ left: pct.left, top: pct.top, width: `${pieceWidthPct}%`, aspectRatio: '1', transform: 'translate(-50%, -50%)' }}
            />
          );
        })()}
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
              style={{ left: pct.left, top: pct.top, transform: 'translate(-50%, -50%)' }}
            >
              <Text className="text-xs font-bold text-[var(--xq-foul-text)]">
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
              style={{ left: pct.left, top: pct.top, transform: 'translate(-50%, -50%)' }}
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
              style={{ left: pct.left, top: pct.top, backgroundColor: color, transform: 'translate(-50%, -50%)' }}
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
        sealStamp={sealStamp}
        checkedCamp={inCheckCamp}
        arrows={arrows}
        flipped={flipped}
        showCoordinates={atlasShowCoordinates}
        viewH={viewH}
        onSelect={handleSelect}
        overlay={overlay}
      />

      {blockedHintSquare && (
        <View
          className="absolute z-30 left-1/2 bottom-3 -translate-x-1/2 px-3 py-1.5 rounded-lg pointer-events-none"
          style={{ backgroundColor: 'var(--xq-toast-bg)' }}
        >
          <Text className="text-xs font-medium text-[var(--xq-toast-text)]">{blockedHintSquare.label}</Text>
        </View>
      )}



      {sealStamp?.variant === 'mate' && (
        <View onClick={onDismissSeal} className="absolute inset-0 z-40" />
      )}
    </View>
  );
});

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
  sealStamp?: SealStampInfo | null;
  checkedCamp: Camp | null | undefined;
  arrows: BoardArrow[];
  flipped?: boolean;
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
  sealStamp,
  checkedCamp,
  arrows,
  flipped,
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
  const appTheme = useAppStoreSelector((s) => s.prefs.theme);
  const suppressNativeCanvas = useAppStoreSelector((s) => s.openModalCount > 0);
  const boardPreviewUrl = useMemo(
    () => getWeappBoardPreviewUrl(atlasKey),
    [atlasKey.themeId, atlasKey.fontScheme, atlasKey.useTraditionalChar, atlasKey.showCoordinates, atlasKey.scale],
  );
  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!suppressNativeCanvas) {
      // 延迟至 Canvas 恢复可见并完成首帧绘制后再清空快照，消除弹窗关闭 1~2 帧露底闪烁；
      // 同时设 220ms 兜底清理，防止异常/快速开关弹窗导致旧快照滞留遮挡实盘
      const failsafe = setTimeout(() => setSnapshotUrl(null), 220);
      return () => clearTimeout(failsafe);
    }
    if (!ready) return;
    // 中低端机跳过同步 toDataURL 编码，避免弹窗展开瞬间阻塞主线程掉帧
    if (getTaroSystemSafeInsets().isLowEndDevice) return;
    const captured = captureCanvasSnapshot(canvasRef.current);
    if (captured) {
      setSnapshotUrl(captured);
    }
  }, [suppressNativeCanvas, ready]);
  useEffect(() => {
    setSnapshotUrl(null);
  }, [atlasKey.themeId, atlasKey.fontScheme, atlasKey.useTraditionalChar, atlasKey.showCoordinates]);
  useEffect(() => {
    if (ready || error) {
      setSlowLoading(false);
      return;
    }
    const timer = setTimeout(() => setSlowLoading(true), 1200);
    return () => clearTimeout(timer);
  }, [ready, error]);
  const impactStartRef = useRef(0);
  const combatStartRef = useRef(0);
  const moveStartRef = useRef(0);
  const moveDurationRef = useRef(360);
  const prevMoveKeyRef = useRef<string | null>(null);
  const prevFlippedRef = useRef<boolean | undefined>(flipped);

  useEffect(() => {
    preloadWeappBoardSfx();
  }, []);
  const latestRef = useRef({
    pieces,
    selectedPieceId,
    legalMoves,
    lastMove,
    impactEffect,
    combatEffect,
    sealStamp,
    checkedCamp,
    arrows,
    flipped,
    appTheme,
  });
  latestRef.current = {
    pieces,
    selectedPieceId,
    legalMoves,
    lastMove,
    impactEffect,
    combatEffect,
    sealStamp,
    checkedCamp,
    arrows,
    flipped,
    appTheme,
  };

  const nowMonotonicMs = () =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();

  useEffect(() => {
    if (!impactEffect) return;
    const now = nowMonotonicMs();
    const matchesGlide =
      ready &&
      Boolean(lastMove) &&
      lastMove?.to.row === impactEffect.row &&
      lastMove?.to.col === impactEffect.col;
    const gridDist = lastMove
      ? Math.hypot(lastMove.from.col - lastMove.to.col, lastMove.from.row - lastMove.to.row)
      : 0;
    const baseMs = Math.min(340, Math.max(225, 210 + gridDist * 22));
    const glideMs = Math.round((baseMs + (impactEffect.isCapture ? 16 : 0)) * 1.5);
    impactStartRef.current = matchesGlide ? now + Math.max(0, glideMs - 28) : now;
  }, [impactEffect?.id]);
  useEffect(() => {
    if (combatEffect) combatStartRef.current = nowMonotonicMs();
  }, [combatEffect?.id]);
  useEffect(() => {
    const moveKey = lastMove
      ? `${lastMove.from.row},${lastMove.from.col}->${lastMove.to.row},${lastMove.to.col}`
      : null;
    const flipChanged = prevFlippedRef.current !== flipped;
    prevFlippedRef.current = flipped;
    if (!moveKey) {
      prevMoveKeyRef.current = null;
      moveStartRef.current = 0;
      return;
    }
    if ((!flipChanged && prevMoveKeyRef.current !== null && prevMoveKeyRef.current !== moveKey) || (!flipChanged && prevMoveKeyRef.current === null && ready)) {
      const gridDist = lastMove
        ? Math.hypot(lastMove.from.col - lastMove.to.col, lastMove.from.row - lastMove.to.row)
        : 0;
      const baseMs = Math.min(340, Math.max(225, 210 + gridDist * 22));
      const glideMs = Math.round((baseMs + (impactEffect?.isCapture ? 16 : 0)) * 1.5);
      moveDurationRef.current = glideMs;
      moveStartRef.current = nowMonotonicMs();
      setLastMoveFlightMs(glideMs);
    }
    prevMoveKeyRef.current = moveKey;
  }, [lastMove?.from.row, lastMove?.from.col, lastMove?.to.row, lastMove?.to.col, flipped, ready]);

  const draw = () => {
    const canvas = canvasRef.current;
    const bundle = bundleRef.current;
    if (!canvas || !bundle) return;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!ctx) return;
    const physW = bundle.boardCanvas.width;
    const physH = bundle.boardCanvas.height;
    if (physW <= 0 || physH <= 0) return;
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
      nowMs: nowMonotonicMs(),
      impactStartMs: impactStartRef.current,
      combatStartMs: combatStartRef.current,
      moveStartMs: moveStartRef.current,
    });

    if (snap.arrows.length > 0) {
      const scale = atlasKey.scale;
      const isFlipped = Boolean(snap.flipped);
      for (const arrow of snap.arrows) {
        const coords = iccsToCoords(arrow.iccs);
        if (!coords) continue;
        const from = flipCoord(coords.fromRow, coords.fromCol, isFlipped);
        const to = flipCoord(coords.toRow, coords.toCol, isFlipped);
        const hasOriginPiece = snap.pieces.some((p) => p.row === from.row && p.col === from.col);
        const hasTargetPiece = snap.pieces.some((p) => p.row === to.row && p.col === to.col);
        const geom = computeBoardArrowGeometry({
          arrow,
          flipped: isFlipped,
          showCoordinates,
          hasOriginPiece,
          hasTargetPiece,
        });
        if (!geom) continue;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Origin highlight ring
        if (arrow.showOriginRing) {
          ctx.globalAlpha = geom.opacity * 0.24;
          ctx.strokeStyle = arrow.color;
          ctx.lineWidth = 5 * scale;
          ctx.beginPath();
          ctx.arc(geom.ox * scale, geom.oy * scale, (geom.originRingR + 3) * scale, 0, Math.PI * 2);
          ctx.stroke();

          ctx.globalAlpha = geom.opacity * 0.94;
          ctx.lineWidth = 2.8 * scale;
          ctx.beginPath();
          ctx.arc(geom.ox * scale, geom.oy * scale, geom.originRingR * scale, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Subtle dark outer halo for crisp contrast on light/dark boards
        ctx.globalAlpha = geom.opacity * 0.34;
        ctx.strokeStyle = '#15110E';
        ctx.fillStyle = '#15110E';
        ctx.lineWidth = geom.haloWidth * scale;
        ctx.setLineDash(arrow.dashed ? [11 * scale, 7 * scale] : []);
        ctx.beginPath();
        ctx.moveTo(geom.startX * scale, geom.startY * scale);
        ctx.lineTo(geom.lineEndX * scale, geom.lineEndY * scale);
        ctx.stroke();

        // Main colored shaft
        ctx.globalAlpha = geom.opacity;
        ctx.strokeStyle = arrow.color;
        ctx.fillStyle = arrow.color;
        ctx.lineWidth = geom.strokeWidth * scale;
        ctx.beginPath();
        ctx.moveTo(geom.startX * scale, geom.startY * scale);
        ctx.lineTo(geom.lineEndX * scale, geom.lineEndY * scale);
        ctx.stroke();

        // Arrowhead (halo + fill)
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(geom.tipX * scale, geom.tipY * scale);
        ctx.lineTo(geom.tip1X * scale, geom.tip1Y * scale);
        ctx.lineTo(geom.tip2X * scale, geom.tip2Y * scale);
        ctx.closePath();
        ctx.lineWidth = 2.5 * scale;
        ctx.strokeStyle = 'rgba(21, 17, 14, 0.34)';
        ctx.stroke();
        ctx.fill();

        // Destination ring
        ctx.strokeStyle = arrow.color;
        ctx.lineWidth = 2.8 * scale;
        if (arrow.dashed) {
          ctx.setLineDash([7 * scale, 5 * scale]);
        }
        ctx.beginPath();
        ctx.arc(geom.tx * scale, geom.ty * scale, geom.targetRingR * scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Clamped label badge
        if (geom.badge) {
          const b = geom.badge;
          ctx.globalAlpha = Math.min(0.96, geom.opacity + 0.06);
          const fontSize = Math.round(b.fontSize * scale);
          ctx.font = `bold ${fontSize}px sans-serif`;
          const boxW = b.width * scale;
          const boxH = b.height * scale;
          const bx = b.cx * scale - boxW / 2;
          const by = b.cy * scale - boxH / 2;
          const r = boxH / 2;
          ctx.fillStyle = arrow.color;
          ctx.beginPath();
          ctx.moveTo(bx + r, by);
          ctx.lineTo(bx + boxW - r, by);
          ctx.arc(bx + boxW - r, by + r, r, -Math.PI / 2, Math.PI / 2);
          ctx.lineTo(bx + r, by + boxH);
          ctx.arc(bx + r, by + r, r, Math.PI / 2, -Math.PI / 2);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(21, 17, 14, 0.78)';
          ctx.lineWidth = 1.8 * scale;
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(b.text, b.cx * scale, b.cy * scale + 0.5 * scale);
        }
        ctx.restore();
      }
    }

    // 暗色主题柔光蒙层直接绘入 Canvas，彻底消除原生层穿透风险及弹窗快照亮度跳闪
    if (snap.appTheme === 'dark') {
      ctx.save();
      ctx.fillStyle = 'rgba(18, 13, 9, 0.12)';
      ctx.fillRect(0, 0, physW, physH);
      ctx.restore();
    }

    // 非将杀终局印章（和棋/认输/超时）直接绘制在 Canvas 2D 层，避免小程序原生 Canvas 遮挡 DOM 浮层
    if (snap.sealStamp && snap.sealStamp.variant !== 'mate') {
      const scale = atlasKey.scale;
      const seal = snap.sealStamp;
      const accent =
        seal.tone === 'red' ? '#9E2623' : seal.tone === 'black' ? '#26211C' : '#8E5D16';
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.fillRect(0, 0, physW, physH);

      const titleSize = Math.round(52 * scale);
      const subSize = Math.round(20 * scale);
      ctx.font = `bold ${titleSize}px serif`;
      const titleW = ctx.measureText(seal.text).width;
      let subW = 0;
      if (seal.subtitle) {
        ctx.font = `500 ${subSize}px sans-serif`;
        subW = ctx.measureText(seal.subtitle).width;
      }
      const padX = 44 * scale;
      const padY = 28 * scale;
      const boxW = Math.max(titleW, subW) + padX * 2;
      const boxH = titleSize + (seal.subtitle ? subSize + 14 * scale : 0) + padY * 2;
      const bx = (physW - boxW) / 2;
      const by = (physH - boxH) / 2;
      const r = 14 * scale;

      const traceRoundRect = (x: number, y: number, w: number, h: number, rad: number) => {
        ctx.beginPath();
        ctx.moveTo(x + rad, y);
        ctx.lineTo(x + w - rad, y);
        ctx.arcTo(x + w, y, x + w, y + rad, rad);
        ctx.lineTo(x + w, y + h - rad);
        ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
        ctx.lineTo(x + rad, y + h);
        ctx.arcTo(x, y + h, x, y + h - rad, rad);
        ctx.lineTo(x, y + rad);
        ctx.arcTo(x, y, x + rad, y, rad);
        ctx.closePath();
      };

      // 外印宣纸底板与柔和浮影
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
      ctx.shadowBlur = 18 * scale;
      ctx.shadowOffsetY = 5 * scale;
      traceRoundRect(bx, by, boxW, boxH, r);
      ctx.fillStyle = 'rgba(248, 243, 232, 0.97)';
      ctx.fill();
      ctx.restore();

      // 双层古风印章细框
      traceRoundRect(bx, by, boxW, boxH, r);
      ctx.lineWidth = 3 * scale;
      ctx.strokeStyle = accent;
      ctx.stroke();

      const inset = 6 * scale;
      traceRoundRect(bx + inset, by + inset, boxW - inset * 2, boxH - inset * 2, Math.max(4, r - inset * 0.6));
      ctx.lineWidth = 1.2 * scale;
      ctx.globalAlpha = 0.52;
      ctx.strokeStyle = accent;
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold ${titleSize}px serif`;
      const titleY = seal.subtitle ? by + padY + titleSize * 0.5 : physH / 2;
      ctx.fillText(seal.text, physW / 2, titleY);

      if (seal.subtitle) {
        ctx.fillStyle = 'rgba(92, 64, 40, 0.85)';
        ctx.font = `500 ${subSize}px sans-serif`;
        ctx.fillText(seal.subtitle, physW / 2, by + boxH - padY - subSize * 0.45);
      }
      ctx.restore();
    }
  };

  useEffect(() => {
    // 弹窗打开期间原生 Canvas 处于 display:none（iOS 微信无有效 GPU 表面），等弹窗关闭后再查询并绑定可见节点
    if (suppressNativeCanvas) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let repaintTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleSurfaceRepaint = () => {
      draw();
      Taro.nextTick(() => {
        if (!cancelled) setSnapshotUrl(null);
      });
      if (repaintTimer) clearTimeout(repaintTimer);
      repaintTimer = setTimeout(() => {
        if (!cancelled) draw();
      }, 60);
    };
    const attemptLoad = (attempt: number) => {
      if (cancelled) return;
      Taro.createSelectorQuery()
        .select(`#${canvasId}`)
        .fields({ node: true, size: true })
        .exec((res) => {
          if (cancelled) return;
          const node = res?.[0]?.node as HTMLCanvasElement | undefined;
          if (!node) {
            if (attempt < 6) {
              retryTimer = setTimeout(() => attemptLoad(attempt + 1), 32);
              return;
            }
            setSnapshotUrl(null);
            setError('Canvas 节点未就绪');
            return;
          }
          canvasRef.current = node;
          const cachedBundle = getCachedWeappAtlas(atlasKey);
          if (cachedBundle) {
            bundleRef.current = cachedBundle;
            setReady(true);
            setError(null);
            scheduleSurfaceRepaint();
            return;
          }
          void loadWeappPrebakedAtlas(atlasKey, node)
            .then((bundle) => {
              if (cancelled) return;
              bundleRef.current = bundle;
              setReady(true);
              setError(null);
              scheduleSurfaceRepaint();
            })
            .catch((err) => {
              if (cancelled) return;
              setSnapshotUrl(null);
              setError(err instanceof Error ? err.message : '图集加载失败');
            });
        });
    };
    // 先并行启动离屏图集解码，再同步发起 SelectorQuery 取 Canvas 节点，消除串行等待
    preloadWeappAtlas(atlasKey);
    attemptLoad(0);
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (repaintTimer) clearTimeout(repaintTimer);
    };
  }, [
    atlasKey.themeId,
    atlasKey.fontScheme,
    atlasKey.useTraditionalChar,
    atlasKey.showCoordinates,
    canvasId,
    suppressNativeCanvas,
  ]);

  useEffect(() => {
    if (!ready || suppressNativeCanvas) return;
    draw();
    const hasContinuousAnim = Boolean(selectedPieceId || checkedCamp);
    const hasMoveGlide =
      Boolean(lastMove) &&
      moveStartRef.current > 0 &&
      nowMonotonicMs() - moveStartRef.current < moveDurationRef.current + 30;
    const hasOneShotAnim = Boolean(combatEffect || impactEffect || hasMoveGlide);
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

    // 仅在存在瞬态滑行/撞击/将军特效时以 60fps rAF 驱动；纯选子/将军呼吸态降频节流且 8s 无操作自动休眠省电
    const idleIntervalMs = getTaroSystemSafeInsets().isLowEndDevice ? 140 : 80;
    const scheduleIdle = (cb: () => void) => {
      fallbackTimer = setTimeout(cb, idleIntervalMs);
    };
    const tick = () => {
      if (!active) return;
      draw();
      const now = nowMonotonicMs();
      const snap = latestRef.current;
      const moveStillRunning =
        Boolean(snap.lastMove) &&
        moveStartRef.current > 0 &&
        now - moveStartRef.current < moveDurationRef.current + 40;
      const impactStillRunning =
        Boolean(snap.impactEffect) &&
        impactStartRef.current > 0 &&
        now < impactStartRef.current + 520;
      const combatStillRunning =
        Boolean(snap.combatEffect) && combatStartRef.current > 0 && now - combatStartRef.current < 950;
      if (moveStillRunning || impactStillRunning || combatStillRunning) {
        scheduleNext(tick);
      } else if (hasContinuousAnim) {
        scheduleIdle(tick);
      } else {
        active = false;
        cancelPending();
      }
    };
    if (hasOneShotAnim) {
      scheduleNext(tick);
    } else {
      scheduleIdle(tick);
    }

    const stopTimer = setTimeout(
      () => {
        active = false;
        cancelPending();
      },
      !hasContinuousAnim && hasOneShotAnim ? 1500 : 8000
    );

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
    sealStamp,
    checkedCamp,
    arrows,
    flipped,
    appTheme,
  ]);

  const boardBoxRef = useRef<{
    absLeft: number;
    absTop: number;
    width: number;
    height: number;
    measuredAt: number;
  } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const hitId = `${canvasId}-hit`;

  const measureBoardBox = () => {
    Taro.createSelectorQuery()
      .select(`#${hitId}`)
      .boundingClientRect()
      .selectViewport()
      .scrollOffset()
      .exec((res) => {
        const box = res?.[0] as { left?: number; top?: number; width?: number; height?: number } | null;
        const scroll = res?.[1] as { scrollLeft?: number; scrollTop?: number } | null;
        if (box?.width && box?.height && typeof box.left === 'number' && typeof box.top === 'number') {
          boardBoxRef.current = {
            absLeft: box.left + (scroll?.scrollLeft || 0),
            absTop: box.top + (scroll?.scrollTop || 0),
            width: box.width,
            height: box.height,
            measuredAt: Date.now(),
          };
        }
      });
  };

  useEffect(() => {
    if (!ready || suppressNativeCanvas) return;
    measureBoardBox();
    const settleTimer = setTimeout(() => {
      measureBoardBox();
    }, 260);
    let resizeRepaintTimer: ReturnType<typeof setTimeout> | null = null;
    const handleResize = () => {
      invalidateSystemSafeInsets();
      boardBoxRef.current = null;
      measureBoardBox();
      if (resizeRepaintTimer) clearTimeout(resizeRepaintTimer);
      resizeRepaintTimer = setTimeout(() => {
        measureBoardBox();
        draw();
      }, 80);
    };
    if (typeof Taro.onWindowResize === 'function') {
      Taro.onWindowResize(handleResize);
    }
    return () => {
      clearTimeout(settleTimer);
      if (resizeRepaintTimer) clearTimeout(resizeRepaintTimer);
      if (typeof Taro.offWindowResize === 'function') {
        Taro.offWindowResize(handleResize);
      }
    };
  }, [ready, suppressNativeCanvas, hitId, viewH, showCoordinates]);

  // 顶部状态条（将军/终局/建议箭头）变化可能引起棋盘纵向位移，主动失效坐标缓存防点击偏移
  useEffect(() => {
    boardBoxRef.current = null;
  }, [checkedCamp, sealStamp?.text, arrows.length]);

  const onTouchCancel = () => {
    touchStartRef.current = null;
  };

  const onTouchStart = (e: unknown) => {
    const ev = e as {
      touches?: Array<{ pageX?: number; pageY?: number; clientX?: number; clientY?: number }>;
    };
    const t = ev.touches?.[0];
    const x = t?.pageX ?? t?.clientX;
    const y = t?.pageY ?? t?.clientY;
    if (typeof x === 'number' && typeof y === 'number') {
      touchStartRef.current = { x, y };
    }
  };

  const onTouch = (e: unknown) => {
    const ev = e as {
      detail?: { x?: number; y?: number };
      touches?: Array<{ x?: number; y?: number; clientX?: number; clientY?: number; pageX?: number; pageY?: number }>;
      changedTouches?: Array<{ x?: number; y?: number; clientX?: number; clientY?: number; pageX?: number; pageY?: number }>;
    };
    const touch = ev.changedTouches?.[0] || ev.touches?.[0];
    const pageX = touch?.pageX;
    const pageY = touch?.pageY;
    const clientX = touch?.clientX;
    const clientY = touch?.clientY;
    const fallbackX = touch?.x ?? ev.detail?.x;
    const fallbackY = touch?.y ?? ev.detail?.y;

    // 过滤页面滑动手势，防止小屏滚动时误触落子
    if (touchStartRef.current) {
      const endX = pageX ?? clientX;
      const endY = pageY ?? clientY;
      if (typeof endX === 'number' && typeof endY === 'number') {
        const moved = Math.hypot(endX - touchStartRef.current.x, endY - touchStartRef.current.y);
        if (moved > 18) {
          touchStartRef.current = null;
          return;
        }
      }
      touchStartRef.current = null;
    }

    const hasPage = typeof pageX === 'number' && typeof pageY === 'number';
    const hasClient = typeof clientX === 'number' && typeof clientY === 'number';
    if (!hasPage && !hasClient && (typeof fallbackX !== 'number' || typeof fallbackY !== 'number')) return;

    const applyHit = (localX: number, localY: number, width: number, height: number) => {
      const hit = hitTestBoardIntersection(localX, localY, width, height, showCoordinates);
      if (hit) onSelect(hit.row, hit.col);
    };

    // 优先使用缓存的页面绝对坐标 0ms 同步命中，避免每次点击都等待跨线程 SelectorQuery IPC
    const cached = boardBoxRef.current;
    if (cached && hasPage) {
      const hit = hitTestBoardIntersection(
        pageX - cached.absLeft,
        pageY - cached.absTop,
        cached.width,
        cached.height,
        showCoordinates
      );
      if (hit) {
        onSelect(hit.row, hit.col);
        if (Date.now() - cached.measuredAt > 3000) {
          measureBoardBox();
        }
        return;
      }
      // 缓存坐标未命中（可能受切页动画/布局偏移影响），失效缓存并回退到实时测量
      boardBoxRef.current = null;
    }

    if (!hasClient && cached) {
      applyHit(fallbackX!, fallbackY!, cached.width, cached.height);
      return;
    }

    Taro.createSelectorQuery()
      .select(`#${hitId}`)
      .boundingClientRect()
      .selectViewport()
      .scrollOffset()
      .exec((res) => {
        const box = res?.[0] as { left?: number; top?: number; width?: number; height?: number } | null;
        const scroll = res?.[1] as { scrollLeft?: number; scrollTop?: number } | null;
        if (!box?.width || !box?.height) return;
        if (typeof box.left === 'number' && typeof box.top === 'number') {
          boardBoxRef.current = {
            absLeft: box.left + (scroll?.scrollLeft || 0),
            absTop: box.top + (scroll?.scrollTop || 0),
            width: box.width,
            height: box.height,
            measuredAt: Date.now(),
          };
        }
        if (hasClient && typeof box.left === 'number' && typeof box.top === 'number') {
          applyHit(clientX - box.left, clientY - box.top, box.width, box.height);
        } else if (typeof fallbackX === 'number' && typeof fallbackY === 'number') {
          applyHit(fallbackX, fallbackY, box.width, box.height);
        }
      });
  };

  return (
    <View className="relative w-full box-border rounded-xl xq-board-shell" style={{ padding: '5px' }}>
      <View
        id={hitId}
        className="relative w-full overflow-hidden rounded-lg"
        style={{ aspectRatio: `${BOARD_VIEW_W} / ${viewH}`, backgroundColor: 'var(--xq-board-shell-bg)' }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouch}
        onTouchCancel={onTouchCancel}
      >
        <Canvas
          id={canvasId}
          canvasId={canvasId}
          type="2d"
          className="absolute inset-0 w-full h-full"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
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
        {(!ready || suppressNativeCanvas || Boolean(snapshotUrl)) && (() => {
          const fallbackBoardUrl = snapshotUrl || boardPreviewUrl;
          return (
            <View className="absolute inset-0 z-20" style={{ backgroundColor: 'var(--xq-board-shell-bg, #2A1F18)' }}>
              {fallbackBoardUrl && (
                <Image
                  src={fallbackBoardUrl}
                  mode="scaleToFill"
                  className="w-full h-full block"
                  style={{ width: '100%', height: '100%' }}
                />
              )}
            </View>
          );
        })()}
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
