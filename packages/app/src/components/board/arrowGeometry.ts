import { iccsToCoords } from '@xiangqix/core';
import {
  BOARD_OFFSET_X,
  BOARD_PIECE_DIAMETER,
  BOARD_STEP,
  BOARD_VIEW_W,
  getBoardLogicalHeight,
  getBoardOffsetY,
} from '@/xiangqi-kit/raster/boardMetrics';
import type { BoardArrow } from './XiangqiBoard.types';
import { flipCoord } from './atlas/bridgeBoardProps';

export interface ComputedBoardArrowGeometry {
  ox: number;
  oy: number;
  tx: number;
  ty: number;
  startX: number;
  startY: number;
  lineEndX: number;
  lineEndY: number;
  tipX: number;
  tipY: number;
  tip1X: number;
  tip1Y: number;
  tip2X: number;
  tip2Y: number;
  strokeWidth: number;
  haloWidth: number;
  opacity: number;
  originRingR: number;
  targetRingR: number;
  hasTargetPiece: boolean;
  badge: {
    cx: number;
    cy: number;
    width: number;
    height: number;
    fontSize: number;
    text: string;
    isCompactIndex: boolean;
  } | null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * H5 SVG 与微信小程序 Canvas 2D 共用的棋盘箭头几何计算：
 * - 起手点缩进至棋子外缘，避免粗线劈开棋子汉字；
 * - 吃子目标点缩进至目标棋子外缘，不遮挡被吃棋子字面；
 * - 标签胶囊智能避让并做画布边界 clamp，防止边路裁切。
 */
export function computeBoardArrowGeometry(params: {
  arrow: BoardArrow;
  flipped: boolean;
  showCoordinates: boolean;
  hasOriginPiece: boolean;
  hasTargetPiece: boolean;
}): ComputedBoardArrowGeometry | null {
  const { arrow, flipped, showCoordinates, hasOriginPiece, hasTargetPiece } = params;
  const coords = iccsToCoords(arrow.iccs);
  if (!coords) return null;

  const from = flipCoord(coords.fromRow, coords.fromCol, flipped);
  const to = flipCoord(coords.toRow, coords.toCol, flipped);
  const offsetY = getBoardOffsetY(showCoordinates);
  const viewH = getBoardLogicalHeight(showCoordinates);

  const ox = BOARD_OFFSET_X + from.col * BOARD_STEP;
  const oy = offsetY + from.row * BOARD_STEP;
  const tx = BOARD_OFFSET_X + to.col * BOARD_STEP;
  const ty = offsetY + to.row * BOARD_STEP;

  const dx = tx - ox;
  const dy = ty - oy;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return null;

  const ux = dx / dist;
  const uy = dy / dist;
  const angle = Math.atan2(dy, dx);

  const pieceR = BOARD_PIECE_DIAMETER * 0.45;
  const isSecondary = arrow.weight === 'secondary' || Boolean(arrow.dashed);
  const headLen = isSecondary ? 15 : 18;
  const strokeWidth = isSecondary ? 4.8 : 6.2;
  const haloWidth = strokeWidth + 3.2;

  const startOffset =
    hasOriginPiece && dist > pieceR * 1.4
      ? Math.min(pieceR * 0.9, dist * 0.34)
      : 0;
  const endOffset =
    hasTargetPiece && dist > pieceR * 1.4
      ? Math.min(pieceR * 0.86, dist * 0.3)
      : Math.min(4, dist * 0.12);

  const startX = ox + ux * startOffset;
  const startY = oy + uy * startOffset;
  const tipX = tx - ux * endOffset;
  const tipY = ty - uy * endOffset;

  const shaftLen = Math.hypot(tipX - startX, tipY - startY);
  const effectiveHead = Math.min(headLen, Math.max(10, shaftLen * 0.65));
  const lineEndX = tipX - ux * effectiveHead * 0.56;
  const lineEndY = tipY - uy * effectiveHead * 0.56;

  const tip1X = tipX - effectiveHead * Math.cos(angle - Math.PI / 6);
  const tip1Y = tipY - effectiveHead * Math.sin(angle - Math.PI / 6);
  const tip2X = tipX - effectiveHead * Math.cos(angle + Math.PI / 6);
  const tip2Y = tipY - effectiveHead * Math.sin(angle + Math.PI / 6);

  const opacity = arrow.dimmed
    ? 0.34
    : arrow.weight === 'secondary'
    ? 0.76
    : arrow.dashed
    ? 0.86
    : 0.94;

  let badge: ComputedBoardArrowGeometry['badge'] = null;
  if (arrow.label) {
    const text = arrow.label;
    const isCompactIndex = text.length === 1 && /^[0-9A-Za-z]$/.test(text);
    const fontSize = isCompactIndex ? 15 : hasTargetPiece ? 15 : 16;
    const height = isCompactIndex ? 22 : 24;
    const width = isCompactIndex
      ? 22
      : Math.max(36, text.length * (fontSize + 1) + 14);

    let rawCx: number;
    let rawCy: number;
    if (isCompactIndex) {
      rawCx = (startX + lineEndX) / 2;
      rawCy = (startY + lineEndY) / 2;
    } else if (hasTargetPiece) {
      rawCx = tx + BOARD_PIECE_DIAMETER * 0.36;
      rawCy = ty - BOARD_PIECE_DIAMETER * 0.36;
    } else {
      rawCx = tx;
      rawCy = ty;
    }

    const margin = 8;
    badge = {
      cx: clamp(rawCx, margin + width / 2, BOARD_VIEW_W - margin - width / 2),
      cy: clamp(rawCy, margin + height / 2, viewH - margin - height / 2),
      width,
      height,
      fontSize,
      text,
      isCompactIndex,
    };
  }

  return {
    ox,
    oy,
    tx,
    ty,
    startX,
    startY,
    lineEndX,
    lineEndY,
    tipX,
    tipY,
    tip1X,
    tip1Y,
    tip2X,
    tip2Y,
    strokeWidth,
    haloWidth,
    opacity,
    originRingR: BOARD_PIECE_DIAMETER * 0.5,
    targetRingR: BOARD_PIECE_DIAMETER * 0.46,
    hasTargetPiece,
    badge,
  };
}
