import { Camp, GameEndState, MoveRepetitionTag, Piece, PieceType } from '../types/xiangqi';
import { PIECE_LABELS, PIECE_LIMITS } from './rulesMeta';
import { BoardMatrix, areGeneralsFacing, findGeneral } from './board';
import {
  getAllLegalMoves,
  hasAttackingPieces,
  isCampInCheck,
} from './movegen';
import { adjudicateCycleRepetition } from './repetition';

const DISPLAY_PIECE_POINTS: Record<PieceType, number> = {
  general: 0,
  rook: 9,
  cannon: 4.5,
  horse: 4,
  advisor: 2,
  elephant: 2,
  pawn: 1,
};

export function computeCapturedAndMaterial(
  board: BoardMatrix,
  capturedMoves: { captured: Piece | null }[]
): {
  capturedByRed: Piece[];
  capturedByBlack: Piece[];
  redScore: number;
  blackScore: number;
  netRedAdvantage: number;
} {
  const capturedByRed: Piece[] = [];
  const capturedByBlack: Piece[] = [];
  for (const m of capturedMoves) {
    if (!m.captured) continue;
    if (m.captured.camp === 'black') capturedByRed.push(m.captured);
    else capturedByBlack.push(m.captured);
  }

  let redScore = 0;
  let blackScore = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) continue;
      let pts = DISPLAY_PIECE_POINTS[p.type];
      if (p.type === 'pawn') {
        const crossed = p.camp === 'red' ? r <= 4 : r >= 5;
        if (crossed) pts = 2;
      }
      if (p.camp === 'red') redScore += pts;
      else blackScore += pts;
    }
  }

  const orderScore = (p: Piece) => DISPLAY_PIECE_POINTS[p.type];
  capturedByRed.sort((a, b) => orderScore(b) - orderScore(a));
  capturedByBlack.sort((a, b) => orderScore(b) - orderScore(a));

  return {
    capturedByRed,
    capturedByBlack,
    redScore,
    blackScore,
    netRedAdvantage: Number((redScore - blackScore).toFixed(1)),
  };
}

export function evaluateBoardEndState(
  board: BoardMatrix,
  turn: Camp,
  halfmoveClock: number,
  recentTags?: MoveRepetitionTag[]
): GameEndState | null {
  const redG = findGeneral(board, 'red');
  const blackG = findGeneral(board, 'black');
  if (!redG) {
    return { winner: 'black', reason: 'checkmate', label: '黑方胜', detail: '红帅已被擒获' };
  }
  if (!blackG) {
    return { winner: 'red', reason: 'checkmate', label: '红方胜', detail: '黑将已被擒获' };
  }

  // 完整亚象联三次循环裁决（长将 / 长捉 / 一将一捉 / 双方不变作和）
  if (recentTags && recentTags.length >= 5) {
    const repEnd = adjudicateCycleRepetition(recentTags);
    if (repEnd) return repEnd;
  }

  const legal = getAllLegalMoves(board, turn);
  if (legal.length === 0) {
    const inCheck = isCampInCheck(board, turn);
    const winner: Camp = turn === 'red' ? 'black' : 'red';
    return {
      winner,
      reason: inCheck ? 'checkmate' : 'stalemate',
      label: winner === 'red' ? '红方胜' : '黑方胜',
      detail: inCheck
        ? `${turn === 'red' ? '红方' : '黑方'}被将死（绝杀）`
        : `${turn === 'red' ? '红方' : '黑方'}无子可动（困毙判负）`,
    };
  }

  if (!hasAttackingPieces(board)) {
    return {
      winner: 'draw',
      reason: 'draw-insufficient',
      label: '和棋',
      detail: '双方均无过河或进攻子力，自然和棋',
    };
  }

  if (halfmoveClock >= 120) {
    return {
      winner: 'draw',
      reason: 'draw-60-moves',
      label: '和棋',
      detail: '连续 60 回合无吃子，依规判和',
    };
  }

  return null;
}

export function isSetupPiecePlacementAllowed(
  camp: Camp,
  type: PieceType,
  row: number,
  col: number
): { allowed: boolean; reason?: string } {
  if (row < 0 || row > 9 || col < 0 || col > 8) {
    return { allowed: false, reason: '落点超出棋盘边界' };
  }
  if (type === 'general') {
    const inPalace = col >= 3 && col <= 5 && (camp === 'red' ? row >= 7 && row <= 9 : row >= 0 && row <= 2);
    return inPalace ? { allowed: true } : { allowed: false, reason: '将/帅仅可置于己方九宫内' };
  }
  if (type === 'advisor') {
    const valid =
      camp === 'red'
        ? (row === 9 && (col === 3 || col === 5)) || (row === 8 && col === 4) || (row === 7 && (col === 3 || col === 5))
        : (row === 0 && (col === 3 || col === 5)) || (row === 1 && col === 4) || (row === 2 && (col === 3 || col === 5));
    return valid ? { allowed: true } : { allowed: false, reason: '士/仕仅可置于己方九宫斜格' };
  }
  if (type === 'elephant') {
    const valid =
      camp === 'red'
        ? (row === 9 && (col === 2 || col === 6)) ||
          (row === 7 && (col === 0 || col === 4 || col === 8)) ||
          (row === 5 && (col === 2 || col === 6))
        : (row === 0 && (col === 2 || col === 6)) ||
          (row === 2 && (col === 0 || col === 4 || col === 8)) ||
          (row === 4 && (col === 2 || col === 6));
    return valid ? { allowed: true } : { allowed: false, reason: '相/象不能过河，且仅可置于七个象位' };
  }
  if (type === 'pawn') {
    if (camp === 'red') {
      if (row >= 7) return { allowed: false, reason: '红兵不可放置于底二线（第8、9行）' };
      if (row >= 5 && col % 2 !== 0) return { allowed: false, reason: '未过河红兵仅限一三五七九路' };
    } else {
      if (row <= 2) return { allowed: false, reason: '黑卒不可放置于底二线（第1、2行）' };
      if (row <= 4 && col % 2 !== 0) return { allowed: false, reason: '未过河黑卒仅限 1、3、5、7、9 路' };
    }
  }
  return { allowed: true };
}

export function validateSetupPosition(board: BoardMatrix, turn: Camp): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const counts: Record<Camp, Record<PieceType, number>> = {
    red: { general: 0, advisor: 0, elephant: 0, horse: 0, rook: 0, cannon: 0, pawn: 0 },
    black: { general: 0, advisor: 0, elephant: 0, horse: 0, rook: 0, cannon: 0, pawn: 0 },
  };
  let placementError: string | null = null;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) continue;
      counts[p.camp][p.type] += 1;
      if (!placementError) {
        const check = isSetupPiecePlacementAllowed(p.camp, p.type, r, c);
        if (!check.allowed) {
          placementError = check.reason || '棋子位置不符合象棋规则';
        }
      }
    }
  }

  if (counts.red.general === 0) errors.push('缺少红方「帥」');
  else if (counts.red.general > 1) errors.push('红方「帥」只能有一枚');
  if (counts.black.general === 0) errors.push('缺少黑方「將」');
  else if (counts.black.general > 1) errors.push('黑方「將」只能有一枚');

  if (placementError) {
    errors.push(placementError);
  }

  const nonGeneralTypes: PieceType[] = ['advisor', 'elephant', 'horse', 'rook', 'cannon', 'pawn'];
  for (const camp of ['red', 'black'] as const) {
    for (const type of nonGeneralTypes) {
      if (counts[camp][type] > PIECE_LIMITS[type]) {
        errors.push(
          `${camp === 'red' ? '红方' : '黑方'}${PIECE_LABELS[camp][type]}数量超出上限 (${PIECE_LIMITS[type]})`
        );
      }
    }
  }

  const hasBothGenerals = counts.red.general === 1 && counts.black.general === 1;
  if (hasBothGenerals && areGeneralsFacing(board)) {
    errors.push('红帥与黑將不可直接照面');
  }
  const waitingCamp: Camp = turn === 'red' ? 'black' : 'red';
  if (hasBothGenerals && isCampInCheck(board, waitingCamp)) {
    errors.push(`当前轮到${turn === 'red' ? '红方' : '黑方'}走棋，但${waitingCamp === 'red' ? '红方' : '黑方'}已处于被将军状态`);
  }
  return { valid: errors.length === 0, errors };
}
