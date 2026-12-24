import React, { useEffect, useMemo } from 'react';
import { View, Text } from '@tarojs/components';
import { FontScheme, iccsToCoords, XiangqiThemeId } from '@xiangqix/core';
import { useAppStoreSelector } from '@/store/appStore';
import { computeMoveFlightMs, setLastMoveFlightMs } from '@/adapters/sound/moveTempo';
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

  // 将本步真实滑行时长同步给落木声/震动/语音对齐器，消除长距离跨盘吃子时声画早响 150-200ms 的偏差
  useEffect(() => {
    if (!lastMove) return;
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
            const from = flipCoord(coords.fromRow, coords.fromCol, flipped);
            const to = flipCoord(coords.toRow, coords.toCol, flipped);
            const offsetY = getBoardOffsetY(showCoordinates);
            const x1 = BOARD_OFFSET_X + from.col * BOARD_STEP;
            const y1 = offsetY + from.row * BOARD_STEP;
            const x2 = BOARD_OFFSET_X + to.col * BOARD_STEP;
            const y2 = offsetY + to.row * BOARD_STEP;
            const angle = Math.atan2(y2 - y1, x2 - x1);
            const headLen = 18;
            const lineEndX = x2 - Math.cos(angle) * headLen * 0.55;
            const lineEndY = y2 - Math.sin(angle) * headLen * 0.55;
            const tip1X = x2 - headLen * Math.cos(angle - Math.PI / 6);
            const tip1Y = y2 - headLen * Math.sin(angle - Math.PI / 6);
            const tip2X = x2 - headLen * Math.cos(angle + Math.PI / 6);
            const tip2Y = y2 - headLen * Math.sin(angle + Math.PI / 6);
            const hasTargetPiece = Boolean(board[coords.toRow]?.[coords.toCol]);
            const pillW = arrow.label
              ? hasTargetPiece
                ? Math.max(32, arrow.label.length * 17 + 14)
                : Math.max(46, arrow.label.length * 19 + 18)
              : 0;
            const pillH = hasTargetPiece ? 24 : 26;
            const badgeCx = hasTargetPiece ? x2 + BOARD_PIECE_DIAMETER * 0.34 : x2;
            const badgeCy = hasTargetPiece ? y2 - BOARD_PIECE_DIAMETER * 0.34 : y2;
            return (
              <g key={`arrow-${idx}-${arrow.iccs}`} opacity={arrow.dashed ? 0.88 : 0.94}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={lineEndX}
                  y2={lineEndY}
                  stroke={arrow.color}
                  strokeWidth={6}
                  strokeLinecap="round"
                  strokeDasharray={arrow.dashed ? '12 8' : undefined}
                />
                <polygon
                  points={`${x2},${y2} ${tip1X},${tip1Y} ${tip2X},${tip2Y}`}
                  fill={arrow.color}
                />
                <circle
                  cx={x2}
                  cy={y2}
                  r={BOARD_PIECE_DIAMETER * 0.46}
                  fill="none"
                  stroke={arrow.color}
                  strokeWidth={3}
                />
                {arrow.label && (
                  <g>
                    <rect
                      x={badgeCx - pillW / 2}
                      y={badgeCy - pillH / 2}
                      width={pillW}
                      height={pillH}
                      rx={pillH / 2}
                      fill={arrow.color}
                      stroke={hasTargetPiece ? '#15110E' : undefined}
                      strokeWidth={hasTargetPiece ? 2 : undefined}
                    />
                    <text
                      x={badgeCx}
                      y={badgeCy + 1}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#FFFFFF"
                      fontSize={hasTargetPiece ? 16 : 18}
                      fontWeight={700}
                    >
                      {arrow.label}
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
