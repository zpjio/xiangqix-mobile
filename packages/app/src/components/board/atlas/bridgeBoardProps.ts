import {
  BoardMatrix,
  Piece as CorePiece,
  PieceType as CorePieceType,
} from '@xiangqix/core';
import type {
  Camp,
  CombatEffect,
  ImpactEffect,
  MoveRecord,
  Piece as CraftPiece,
  PieceType as CraftPieceType,
  Position,
} from '@/xiangqi-kit/core';
import type { BoardMoveEffect, SealStampInfo } from '../XiangqiBoard.types';

export function toCraftType(type: CorePieceType): CraftPieceType {
  if (type === 'rook') return 'chariot';
  if (type === 'pawn') return 'soldier';
  return type as CraftPieceType;
}

export function flipCoord(row: number, col: number, flipped: boolean): { row: number; col: number } {
  if (!flipped) return { row, col };
  return { row: 9 - row, col: 8 - col };
}

export function boardToCraftPieces(
  board: BoardMatrix,
  flipped: boolean,
  hidePieces: boolean,
): CraftPiece[] {
  if (hidePieces) return [];
  const out: CraftPiece[] = [];
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r]?.[c];
      if (!p) continue;
      const pos = flipCoord(r, c, flipped);
      out.push({
        id: p.id,
        camp: p.camp,
        type: toCraftType(p.type),
        row: pos.row,
        col: pos.col,
      });
    }
  }
  return out;
}

export function resolveSelectedPieceId(
  pieces: CraftPiece[],
  selectedSquare: { row: number; col: number } | null,
  flipped: boolean,
): string | null {
  if (!selectedSquare) return null;
  const pos = flipCoord(selectedSquare.row, selectedSquare.col, flipped);
  return pieces.find((p) => p.row === pos.row && p.col === pos.col)?.id ?? null;
}

export function resolveLegalMoves(
  legalTargets: { toRow: number; toCol: number }[],
  flipped: boolean,
): Position[] {
  return legalTargets.map((t) => flipCoord(t.toRow, t.toCol, flipped));
}

export function resolveCraftLastMove(
  lastMove: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null,
  pieces: CraftPiece[],
  flipped: boolean,
): MoveRecord | null {
  if (!lastMove) return null;
  const from = flipCoord(lastMove.fromRow, lastMove.fromCol, flipped);
  const to = flipCoord(lastMove.toRow, lastMove.toCol, flipped);
  const moving =
    pieces.find((p) => p.row === to.row && p.col === to.col) ||
    ({
      id: 'last-move',
      camp: 'red' as Camp,
      type: 'soldier' as CraftPieceType,
      row: to.row,
      col: to.col,
    } satisfies CraftPiece);
  return { piece: moving, from, to, notation: '' };
}

export function resolveImpactEffect(
  moveEffect: BoardMoveEffect | null | undefined,
  inkEffectsEnabled: boolean,
  board: BoardMatrix,
  flipped: boolean,
): ImpactEffect | null {
  if (!moveEffect || !inkEffectsEnabled) return null;
  if (moveEffect.isCheck && !moveEffect.isCapture) return null;
  const pos = flipCoord(moveEffect.row, moveEffect.col, flipped);
  const camp =
    (board[moveEffect.row]?.[moveEffect.col]?.camp as Camp | undefined) ||
    (moveEffect.capturedPiece?.camp as Camp | undefined) ||
    'red';
  return {
    id: moveEffect.id,
    row: pos.row,
    col: pos.col,
    camp,
    isCapture: moveEffect.isCapture,
  };
}

export function resolveCombatEffect(
  sealStamp: SealStampInfo | null | undefined,
  moveEffect: BoardMoveEffect | null | undefined,
  inkEffectsEnabled: boolean,
  board: BoardMatrix,
  flipped: boolean,
): CombatEffect | null {
  if (sealStamp?.variant === 'mate') {
    return {
      id: moveEffect?.id ?? 1,
      type: 'checkmate',
      camp: sealStamp.tone === 'black' ? 'black' : 'red',
      subtitle: sealStamp.subtitle,
      target: sealStamp.defeatedKingPos
        ? flipCoord(sealStamp.defeatedKingPos.row, sealStamp.defeatedKingPos.col, flipped)
        : undefined,
    };
  }
  if (moveEffect?.isCheck && !sealStamp) {
    return {
      id: moveEffect.id,
      type: 'check',
      camp: (board[moveEffect.row]?.[moveEffect.col]?.camp as Camp) || 'red',
      target: flipCoord(moveEffect.row, moveEffect.col, flipped),
    };
  }
  if (moveEffect?.isCapture && inkEffectsEnabled) {
    return {
      id: moveEffect.id,
      type: 'capture',
      camp: (moveEffect.capturedPiece?.camp as Camp) || 'red',
      target: flipCoord(moveEffect.row, moveEffect.col, flipped),
    };
  }
  return null;
}

export type { CorePiece };
