import React, { useEffect, useMemo } from 'react';
import { View, Text } from '@tarojs/components';
import { FontScheme, iccsToCoords, XiangqiThemeId } from '@xiangqix/core';
import { useAppStoreSelector } from '@/store/appStore';
import {
  computeMoveFlightMs,
  consumeImmediateDropTouchdown,
  markImmediateDropTouchdown,
  setLastMoveFlightMs,
} from '@/adapters/sound/moveTempo';
import { triggerHapticFeedback } from '@/adapters/sound/haptics';
import {
  BOARD_OFFSET_X,
  BOARD_PIECE_DIAMETER,
  BOARD_STEP,
  BOARD_VIEW_W,
  getBoardLogicalHeight,
  getBoardOffsetY,
} from '@/xiangqi-kit/raster/boardMetrics';
import { XiangqiBoard as CraftXiangqiBoard } from '@/xiangqi-kit/components/XiangqiBoard';
import '@/xiangqi-kit/styles/xiangqi-kit.css';
import type { XiangqiBoardProps } from './XiangqiBoard.types';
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

/**
 * H5 SVG/DOM design-source host (craft XiangqiBoard).
 * Spec §4: Web/H5 uses vector board; weapp stays on prebaked atlas.
 */
export const XiangqiBoardCraft: React.FC<XiangqiBoardProps> = React.memo((props) => {
  const {
    board,
    flipped,
    themeId: themeIdProp,
    fontScheme: fontSchemeProp,
    showCoordinates,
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
    canDragPiece,
    onDropMove,
    onIllegalDrop,
    onSquareClick,
    radarThreatSquares = [],
    radarUnsafeTargets,
    radarCaptureTargets,
    blockedHintSquare,
    blindfoldMode = 'none',
  } = props;

  const prefsThemeId = useAppStoreSelector((s) => s.prefs.boardThemeId || s.prefs.themeId);
  const prefsFontScheme = useAppStoreSelector((s) => s.prefs.fontScheme);
  const useTraditionalChar = useAppStoreSelector((s) => s.prefs.useTraditionalChar !== false);
  const hapticsEnabled = useAppStoreSelector((s) => s.prefs.hapticsEnabled);
  const themeId = (prefsThemeId || themeIdProp) as XiangqiThemeId;
  const fontScheme = (prefsFontScheme || fontSchemeProp || 'kaiti-serif') as FontScheme;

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

  // 将本步真实滑行时长同步给落木声/震动/语音对齐器（拖拽松手保持 0ms 即时触发，点选/AI 按实际飞行时长合拍）
  useEffect(() => {
    if (!lastMove) return;
    if (consumeImmediateDropTouchdown()) {
      setLastMoveFlightMs(0);
      return;
    }
    const gridDist = Math.hypot(
      lastMove.fromCol - lastMove.toCol,
      lastMove.fromRow - lastMove.toRow,
    );
    if (gridDist < 0.1) return;
    setLastMoveFlightMs(computeMoveFlightMs(gridDist, moveEffect?.isCapture === true));
  }, [
    lastMove?.fromRow,
    lastMove?.fromCol,
    lastMove?.toRow,
    lastMove?.toCol,
    moveEffect?.isCapture,
  ]);

  const handleSelect = (row: number, col: number) => {
    const logical = flipCoord(row, col, flipped);
    onSquareClick(logical.row, logical.col);
  };

  const handleCanDragPiece = canDragPiece
    ? (craftPiece: { row: number; col: number }) => {
        const logical = flipCoord(craftPiece.row, craftPiece.col, flipped);
        const corePiece = board[logical.row]?.[logical.col];
        return Boolean(corePiece && canDragPiece(corePiece));
      }
    : undefined;

  const handleDragHoverLegal = () => {
    triggerHapticFeedback('select', hapticsEnabled);
  };

  const handleDragDropMove = (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
    markImmediateDropTouchdown();
    const fromLogical = flipCoord(fromRow, fromCol, flipped);
    const toLogical = flipCoord(toRow, toCol, flipped);
    if (onDropMove) {
      onDropMove(fromLogical.row, fromLogical.col, toLogical.row, toLogical.col);
    } else {
      onSquareClick(toLogical.row, toLogical.col);
    }
  };

  const handleIllegalDrop = onIllegalDrop
    ? (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
        const fromLogical = flipCoord(fromRow, fromCol, flipped);
        const toLogical = flipCoord(toRow, toCol, flipped);
        onIllegalDrop(fromLogical.row, fromLogical.col, toLogical.row, toLogical.col);
      }
    : () => {
        triggerHapticFeedback('invalid', hapticsEnabled);
      };

  const pieceWidthPct = (BOARD_PIECE_DIAMETER / BOARD_VIEW_W) * 100;
  const viewH = getBoardLogicalHeight(showCoordinates);

  const pctAt = (row: number, col: number) => {
    const offsetY = getBoardOffsetY(showCoordinates);
    const left = ((BOARD_OFFSET_X + col * BOARD_STEP) / BOARD_VIEW_W) * 100;
    const top = ((offsetY + row * BOARD_STEP) / viewH) * 100;
    return { left: `${left}%`, top: `${top}%` };
  };

  const overlay = (
    <>
      {radarThreatSquares.map((t, i) => {
        const pos = flipCoord(t.row, t.col, flipped);
        const pct = pctAt(pos.row, pos.col);
        return (
          <View
            key={`radar-${i}-${t.row}-${t.col}`}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 pointer-events-none"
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
          const pct = pctAt(pos.row, pos.col);
          return (
            <View
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#3E6B52] pointer-events-none"
              style={{ left: pct.left, top: pct.top, width: `${pieceWidthPct}%`, aspectRatio: '1' }}
            />
          );
        })()}
      {pendingConfirmTarget &&
        (() => {
          const pos = flipCoord(pendingConfirmTarget.row, pendingConfirmTarget.col, flipped);
          const pct = pctAt(pos.row, pos.col);
          return (
            <View
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#E8C55A] pointer-events-none"
              style={{ left: pct.left, top: pct.top, width: `${pieceWidthPct}%`, aspectRatio: '1' }}
            />
          );
        })()}
      {arrows.length > 0 && (
        <svg
          viewBox={`0 0 ${BOARD_VIEW_W} ${viewH}`}
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {arrows.map((arrow, idx) => {
            const coords = iccsToCoords(arrow.iccs);
            if (!coords) return null;
            const geom = computeBoardArrowGeometry({
              arrow,
              flipped,
              showCoordinates,
              hasOriginPiece: Boolean(board[coords.fromRow]?.[coords.fromCol]),
              hasTargetPiece: Boolean(board[coords.toRow]?.[coords.toCol]),
            });
            if (!geom) return null;
            const dashArr = arrow.dashed ? '11 7' : undefined;
            return (
              <g key={`arrow-${idx}-${arrow.iccs}`} opacity={geom.opacity}>
                {arrow.showOriginRing && (
                  <>
                    <circle
                      cx={geom.ox}
                      cy={geom.oy}
                      r={geom.originRingR + 3}
                      fill="none"
                      stroke={arrow.color}
                      strokeWidth={5}
                      opacity={0.22}
                    />
                    <circle
                      cx={geom.ox}
                      cy={geom.oy}
                      r={geom.originRingR}
                      fill="none"
                      stroke={arrow.color}
                      strokeWidth={2.8}
                      opacity={0.92}
                    />
                  </>
                )}
                {/* 深色外描边提升明暗盘面对比度 */}
                <line
                  x1={geom.startX}
                  y1={geom.startY}
                  x2={geom.lineEndX}
                  y2={geom.lineEndY}
                  stroke="#15110E"
                  strokeOpacity={0.34}
                  strokeWidth={geom.haloWidth}
                  strokeLinecap="round"
                  strokeDasharray={dashArr}
                />
                <polygon
                  points={`${geom.tipX},${geom.tipY} ${geom.tip1X},${geom.tip1Y} ${geom.tip2X},${geom.tip2Y}`}
                  fill="#15110E"
                  fillOpacity={0.34}
                  stroke="#15110E"
                  strokeOpacity={0.34}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                />
                <line
                  x1={geom.startX}
                  y1={geom.startY}
                  x2={geom.lineEndX}
                  y2={geom.lineEndY}
                  stroke={arrow.color}
                  strokeWidth={geom.strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={dashArr}
                />
                <polygon
                  points={`${geom.tipX},${geom.tipY} ${geom.tip1X},${geom.tip1Y} ${geom.tip2X},${geom.tip2Y}`}
                  fill={arrow.color}
                />
                <circle
                  cx={geom.tx}
                  cy={geom.ty}
                  r={geom.targetRingR}
                  fill="none"
                  stroke="#15110E"
                  strokeOpacity={0.28}
                  strokeWidth={5}
                  strokeDasharray={arrow.dashed ? '7 5' : undefined}
                />
                <circle
                  cx={geom.tx}
                  cy={geom.ty}
                  r={geom.targetRingR}
                  fill="none"
                  stroke={arrow.color}
                  strokeWidth={2.8}
                  strokeDasharray={arrow.dashed ? '7 5' : undefined}
                />
                {geom.badge && (
                  <g>
                    <rect
                      x={geom.badge.cx - geom.badge.width / 2}
                      y={geom.badge.cy - geom.badge.height / 2}
                      width={geom.badge.width}
                      height={geom.badge.height}
                      rx={geom.badge.height / 2}
                      fill={arrow.color}
                      stroke="#15110E"
                      strokeOpacity={0.78}
                      strokeWidth={1.8}
                    />
                    <text
                      x={geom.badge.cx}
                      y={geom.badge.cy + 0.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#FFFFFF"
                      fontSize={geom.badge.fontSize}
                      fontWeight={700}
                    >
                      {geom.badge.text}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {foulWarningTargets &&
        [...foulWarningTargets.entries()].map(([key, info]) => {
          const [rs, cs] = key.split(',').map(Number);
          if (Number.isNaN(rs) || Number.isNaN(cs)) return null;
          const pos = flipCoord(rs, cs, flipped);
          const pct = pctAt(pos.row, pos.col);
          return (
            <View
              key={`foul-${key}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{ left: pct.left, top: pct.top }}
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
          const pct = pctAt(pos.row, pos.col);
          return (
            <View
              key={`unsafe-${key}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#C8372D]/70 pointer-events-none"
              style={{ left: pct.left, top: pct.top }}
            />
          );
        })}
      {radarCaptureTargets &&
        [...radarCaptureTargets.entries()].map(([key, kind]) => {
          const [rs, cs] = key.split(',').map(Number);
          if (Number.isNaN(rs) || Number.isNaN(cs)) return null;
          const pos = flipCoord(rs, cs, flipped);
          const pct = pctAt(pos.row, pos.col);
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
              className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-[#F4EFE6] pointer-events-none"
              style={{ left: pct.left, top: pct.top, backgroundColor: color }}
            />
          );
        })}
    </>
  );

  return (
    <View className="relative w-full box-border rounded-xl xq-board-shell overflow-hidden" style={{ padding: '5px' }}>
      <View className="relative w-full overflow-hidden rounded-lg">
      <CraftXiangqiBoard
        pieces={pieces}
        selectedPieceId={selectedPieceId}
        legalMoves={legalMoves}
        lastMove={craftLastMove}
        impactEffect={impactEffect}
        combatEffect={combatEffect}
        checkedCamp={inCheckCamp}
        themeId={themeId as XiangqiThemeId}
        fontScheme={fontScheme as FontScheme}
        useTraditionalChar={useTraditionalChar}
        showCoordinates={showCoordinates}
        compact
        frameless
        onSelectIntersection={handleSelect}
        canDragPiece={handleCanDragPiece}
        onDragHoverLegal={handleDragHoverLegal}
        onDragDropMove={handleDragDropMove}
        onIllegalDrop={handleIllegalDrop}
      />
      <View className="absolute inset-0 pointer-events-none z-10 xq-board-night-veil" />
      <View className="absolute inset-0 pointer-events-none z-20">
        <View className="relative w-full h-full" style={{ aspectRatio: `${BOARD_VIEW_W} / ${viewH}` }}>
          {overlay}
        </View>
      </View>

      {blockedHintSquare && (
        <View
          className="absolute z-30 left-1/2 bottom-3 -translate-x-1/2 px-3 py-1.5 rounded-lg pointer-events-none"
          style={{ backgroundColor: 'var(--xq-toast-bg)' }}
        >
          <Text className="text-xs font-medium text-[var(--xq-toast-text)]">{blockedHintSquare.label}</Text>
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
                fontFamily: 'XiangqiCalligraphySubset, Kaiti SC, serif',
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
    </View>
  );
});
