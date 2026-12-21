import { Camp, PieceType } from '../types/xiangqi';

export const STANDARD_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

export const PIECE_LABELS: Record<Camp, Record<PieceType, string>> = {
  red: {
    general: '帥',
    advisor: '仕',
    elephant: '相',
    horse: '傌',
    rook: '俥',
    cannon: '炮',
    pawn: '兵',
  },
  black: {
    general: '將',
    advisor: '士',
    elephant: '象',
    horse: '馬',
    rook: '車',
    cannon: '砲',
    pawn: '卒',
  },
};

/**
 * 棋子铭文简繁字形（对齐桌面版 xiangqiConstants 的 traditional/simplified 结构）。
 * PIECE_LABELS 保持繁体，用于记谱与文案；棋盘/棋子渲染走 resolvePieceGlyph。
 */
export const PIECE_GLYPHS: Record<Camp, Record<PieceType, { traditional: string; simplified: string }>> = {
  red: {
    general: { traditional: '帥', simplified: '帅' },
    advisor: { traditional: '仕', simplified: '仕' },
    elephant: { traditional: '相', simplified: '相' },
    horse: { traditional: '傌', simplified: '马' },
    rook: { traditional: '俥', simplified: '车' },
    cannon: { traditional: '炮', simplified: '炮' },
    pawn: { traditional: '兵', simplified: '兵' },
  },
  black: {
    general: { traditional: '將', simplified: '将' },
    advisor: { traditional: '士', simplified: '士' },
    elephant: { traditional: '象', simplified: '象' },
    horse: { traditional: '馬', simplified: '马' },
    rook: { traditional: '車', simplified: '车' },
    cannon: { traditional: '砲', simplified: '炮' },
    pawn: { traditional: '卒', simplified: '卒' },
  },
};

export function resolvePieceGlyph(camp: Camp, type: PieceType, useTraditionalChar: boolean): string {
  const glyph = PIECE_GLYPHS[camp][type];
  return useTraditionalChar ? glyph.traditional : glyph.simplified;
}

export const PIECE_LIMITS: Record<PieceType, number> = {
  general: 1,
  advisor: 2,
  elephant: 2,
  horse: 2,
  rook: 2,
  cannon: 2,
  pawn: 5,
};
