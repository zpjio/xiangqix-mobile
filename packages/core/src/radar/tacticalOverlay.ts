import { Camp, Piece, PieceType } from '../types/xiangqi';
import {
  applyMoveOnBoard,
  areGeneralsFacing,
  BoardMatrix,
  coordsToIccs,
  findGeneral,
  formatChineseMove,
  getAllLegalMoves,
  getLegalMovesForSquare,
  isCampInCheck,
} from '../rules/xiangqiRules';

export interface ThreatSquareInfo {
  row: number;
  col: number;
  piece: Piece;
  reason: string;
  severity: 'high' | 'medium';
}

export interface UnsafeDropInfo {
  reason: string;
  lossValue: number;
}

export type CaptureQuality = 'free' | 'good' | 'trade' | 'risky';

export interface BoardTacticalOverlay {
  threatenedSquares: ThreatSquareInfo[];
  unsafeDropTargets: Map<string, UnsafeDropInfo>;
  captureTargets: Map<string, CaptureQuality>;
}

export interface BlockedSquareFeedback {
  row: number;
  col: number;
  blockerPos?: { row: number; col: number };
  label: string;
  detail: string;
}

export interface CoachCommentary {
  id: number;
  tag: string;
  headline: string;
  detail: string;
  tone: 'praise' | 'warn' | 'blunder' | 'info';
}

export const PIECE_DISPLAY_NAME: Record<PieceType, string> = {
  general: '老帅/老将',
  advisor: '仕/士',
  elephant: '相/象',
  horse: '马',
  rook: '大车',
  cannon: '炮',
  pawn: '兵/卒',
};

export function getPieceTacticalValue(piece: Piece): number {
  switch (piece.type) {
    case 'general':
      return 10000;
    case 'rook':
      return 900;
    case 'cannon':
      return 450;
    case 'horse':
      return 400;
    case 'advisor':
      return 200;
    case 'elephant':
      return 200;
    case 'pawn': {
      const crossed = piece.camp === 'red' ? piece.row <= 4 : piece.row >= 5;
      return crossed ? 180 : 100;
    }
  }
}

/**
 * 计算某个棋盘位置能直接攻击目标格的所有指定阵营棋子（包含假想保护己方子）
 */
export function getAttackersOnSquare(
  board: BoardMatrix,
  targetRow: number,
  targetCol: number,
  attackerCamp: Camp
): { row: number; col: number; piece: Piece; value: number }[] {
  const list: { row: number; col: number; piece: Piece; value: number }[] = [];

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.camp !== attackerCamp) continue;
      if (r === targetRow && c === targetCol) continue;

      if (canPiecePseudoAttack(board, r, c, p, targetRow, targetCol)) {
        list.push({ row: r, col: c, piece: p, value: getPieceTacticalValue(p) });
      }
    }
  }

  list.sort((a, b) => a.value - b.value);
  return list;
}

export function canPiecePseudoAttack(
  board: BoardMatrix,
  fromR: number,
  fromC: number,
  piece: Piece,
  toR: number,
  toC: number
): boolean {
  const dr = toR - fromR;
  const dc = toC - fromC;

  switch (piece.type) {
    case 'general': {
      if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
      const rMin = piece.camp === 'red' ? 7 : 0;
      const rMax = piece.camp === 'red' ? 9 : 2;
      return toR >= rMin && toR <= rMax && toC >= 3 && toC <= 5;
    }
    case 'advisor': {
      if (Math.abs(dr) !== 1 || Math.abs(dc) !== 1) return false;
      const rMin = piece.camp === 'red' ? 7 : 0;
      const rMax = piece.camp === 'red' ? 9 : 2;
      return toR >= rMin && toR <= rMax && toC >= 3 && toC <= 5;
    }
    case 'elephant': {
      if (Math.abs(dr) !== 2 || Math.abs(dc) !== 2) return false;
      const rMin = piece.camp === 'red' ? 5 : 0;
      const rMax = piece.camp === 'red' ? 9 : 4;
      if (toR < rMin || toR > rMax) return false;
      const eyeR = fromR + dr / 2;
      const eyeC = fromC + dc / 2;
      return !board[eyeR][eyeC];
    }
    case 'horse': {
      if (!((Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2))) {
        return false;
      }
      const legR = Math.abs(dr) === 2 ? fromR + dr / 2 : fromR;
      const legC = Math.abs(dc) === 2 ? fromC + dc / 2 : fromC;
      return !board[legR][legC];
    }
    case 'rook': {
      if (dr !== 0 && dc !== 0) return false;
      const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
      const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;
      let r = fromR + stepR;
      let c = fromC + stepC;
      while (r !== toR || c !== toC) {
        if (board[r][c]) return false;
        r += stepR;
        c += stepC;
      }
      return true;
    }
    case 'cannon': {
      if (dr !== 0 && dc !== 0) return false;
      const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
      const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;
      let r = fromR + stepR;
      let c = fromC + stepC;
      let screens = 0;
      while (r !== toR || c !== toC) {
        if (board[r][c]) screens++;
        r += stepR;
        c += stepC;
      }
      return screens === 1;
    }
    case 'pawn': {
      const forward = piece.camp === 'red' ? -1 : 1;
      const crossed = piece.camp === 'red' ? fromR <= 4 : fromR >= 5;
      if (dr === forward && dc === 0) return true;
      if (crossed && dr === 0 && Math.abs(dc) === 1) return true;
      return false;
    }
  }
}

/**
 * 计算当前轮次方视角下的「危险雷达」透视层（<10ms 同步完成）
 */
export function analyzeBoardTactics(
  board: BoardMatrix,
  turn: Camp,
  selectedSquare: { row: number; col: number } | null,
  legalTargets: { toRow: number; toCol: number }[]
): BoardTacticalOverlay {
  const enemy: Camp = turn === 'red' ? 'black' : 'red';
  const threatenedSquares: ThreatSquareInfo[] = [];

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.camp !== turn || p.type === 'general') continue;

      const attackers = getAttackersOnSquare(board, r, c, enemy);
      if (attackers.length === 0) continue;

      const defenders = getAttackersOnSquare(board, r, c, turn);
      const myVal = getPieceTacticalValue(p);
      const minAttacker = attackers[0];

      if (defenders.length === 0) {
        threatenedSquares.push({
          row: r,
          col: c,
          piece: p,
          severity: myVal >= 400 ? 'high' : 'medium',
          reason: `你的${PIECE_DISPLAY_NAME[p.type]}没人保护，正被对方${PIECE_DISPLAY_NAME[minAttacker.piece.type]}瞄着`,
        });
      } else if (minAttacker.value + 50 < myVal) {
        threatenedSquares.push({
          row: r,
          col: c,
          piece: p,
          severity: 'high',
          reason: `对方想用便宜的${PIECE_DISPLAY_NAME[minAttacker.piece.type]}换你的${PIECE_DISPLAY_NAME[p.type]}`,
        });
      }
    }
  }

  threatenedSquares.sort((a, b) => {
    const sevDiff = (b.severity === 'high' ? 1 : 0) - (a.severity === 'high' ? 1 : 0);
    if (sevDiff !== 0) return sevDiff;
    return getPieceTacticalValue(b.piece) - getPieceTacticalValue(a.piece);
  });

  const unsafeDropTargets = new Map<string, UnsafeDropInfo>();
  const captureTargets = new Map<string, CaptureQuality>();

  if (selectedSquare) {
    const moving = board[selectedSquare.row][selectedSquare.col];
    if (moving && moving.camp === turn) {
      const myVal = getPieceTacticalValue(moving);

      for (const t of legalTargets) {
        const targetEnemy = board[t.toRow][t.toCol];
        const { nextBoard } = applyMoveOnBoard(board, selectedSquare.row, selectedSquare.col, t.toRow, t.toCol);

        const attackersAfter = getAttackersOnSquare(nextBoard, t.toRow, t.toCol, enemy);
        const defendersAfter = getAttackersOnSquare(nextBoard, t.toRow, t.toCol, turn);

        const capturedVal = targetEnemy ? getPieceTacticalValue(targetEnemy) : 0;

        if (targetEnemy) {
          if (attackersAfter.length === 0) {
            captureTargets.set(`${t.toRow},${t.toCol}`, 'free');
          } else if (capturedVal > myVal + 50) {
            captureTargets.set(`${t.toRow},${t.toCol}`, 'good');
          } else if (Math.abs(capturedVal - myVal) <= 50) {
            captureTargets.set(`${t.toRow},${t.toCol}`, 'trade');
          } else {
            captureTargets.set(`${t.toRow},${t.toCol}`, 'risky');
          }
        }

        if (moving.type !== 'general' && attackersAfter.length > 0) {
          const minAtk = attackersAfter[0];
          const isUndefended = defendersAfter.length === 0;
          const isBadTrade = minAtk.value + 80 < myVal;

          // 如果走过去被白吃（净亏 >= 150）或者以大换小，标为高危送子点
          if (isUndefended && myVal - capturedVal >= 150) {
            unsafeDropTargets.set(`${t.toRow},${t.toCol}`, {
              lossValue: myVal - capturedVal,
              reason: `落这里会被对方${PIECE_DISPLAY_NAME[minAtk.piece.type]}白吃！`,
            });
          } else if (isBadTrade && myVal - minAtk.value - capturedVal >= 150) {
            unsafeDropTargets.set(`${t.toRow},${t.toCol}`, {
              lossValue: myVal - minAtk.value - capturedVal,
              reason: `落这里对方用${PIECE_DISPLAY_NAME[minAtk.piece.type]}换你大子，血亏！`,
            });
          }
        }
      }
    }
  }

  return { threatenedSquares, unsafeDropTargets, captureTargets };
}

/**
 * 零基础微关卡/新手点击无效落点时，给出「为什么不能走」的白话原理解释
 */
export function diagnoseBlockedMove(
  board: BoardMatrix,
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number
): BlockedSquareFeedback | null {
  const piece = board[fromRow][fromCol];
  if (!piece) return null;

  const dr = toRow - fromRow;
  const dc = toCol - fromCol;
  if (dr === 0 && dc === 0) return null;
  const target = board[toRow][toCol];

  if (target && target.camp === piece.camp) {
    return {
      row: toRow,
      col: toCol,
      label: '自己人',
      detail: '不能吃自己阵营的棋子哦',
    };
  }

  if (piece.type === 'general') {
    const rMin = piece.camp === 'red' ? 7 : 0;
    const rMax = piece.camp === 'red' ? 9 : 2;
    if (toRow < rMin || toRow > rMax || toCol < 3 || toCol > 5) {
      return {
        row: toRow,
        col: toCol,
        label: '不出九宫',
        detail: '老帅/老将只能在自家 3×3 的九宫格内活动。',
      };
    }
    if (Math.abs(dr) + Math.abs(dc) !== 1) {
      return {
        row: toRow,
        col: toCol,
        label: '帅走一步',
        detail: '老帅/老将只能横着或竖着走一格，不能斜走或连跨两格。',
      };
    }
  }

  if (piece.type === 'advisor') {
    const rMin = piece.camp === 'red' ? 7 : 0;
    const rMax = piece.camp === 'red' ? 9 : 2;
    if (toRow < rMin || toRow > rMax || toCol < 3 || toCol > 5) {
      return {
        row: toRow,
        col: toCol,
        label: '仕守九宫',
        detail: '仕/士是贴身侍卫，不能走出九宫格范围。',
      };
    }
    if (Math.abs(dr) !== 1 || Math.abs(dc) !== 1) {
      return {
        row: toRow,
        col: toCol,
        label: '仕走斜线',
        detail: '仕/士只能沿着九宫格的斜线走一格。',
      };
    }
  }

  if (piece.type === 'rook') {
    if (dr !== 0 && dc !== 0) {
      return {
        row: toRow,
        col: toCol,
        label: '车走直线',
        detail: '大车只能横冲直撞走直线，不能斜着走。',
      };
    }
    const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
    const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;
    let r = fromRow + stepR;
    let c = fromCol + stepC;
    while (r !== toRow || c !== toCol) {
      if (board[r][c]) {
        return {
          row: toRow,
          col: toCol,
          blockerPos: { row: r, col: c },
          label: '前方有子',
          detail: '大车不能隔子跳跃，必须停在挡路棋子之前或吃掉第一个敌子。',
        };
      }
      r += stepR;
      c += stepC;
    }
  }

  if (piece.type === 'horse') {
    if ((Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2)) {
      const legR = Math.abs(dr) === 2 ? fromRow + dr / 2 : fromRow;
      const legC = Math.abs(dc) === 2 ? fromCol + dc / 2 : fromCol;
      if (board[legR][legC]) {
        return {
          row: toRow,
          col: toCol,
          blockerPos: { row: legR, col: legC },
          label: '蹩马腿',
          detail: '马走“日”字，前面紧贴的这颗棋子把马腿绊住啦，绕个方向跳吧！',
        };
      }
    } else {
      return {
        row: toRow,
        col: toCol,
        label: '马走日',
        detail: '马只能走横一竖二或横二竖一的“日”字对角线。',
      };
    }
  }

  if (piece.type === 'elephant') {
    if (Math.abs(dr) === 2 && Math.abs(dc) === 2) {
      const crossedRiver = piece.camp === 'red' ? toRow <= 4 : toRow >= 5;
      if (crossedRiver) {
        return {
          row: toRow,
          col: toCol,
          label: '相不过河',
          detail: '相/象是守护自家地盘的，不能跨越楚河汉界！',
        };
      }
      const eyeR = fromRow + dr / 2;
      const eyeC = fromCVal(fromCol, dc);
      if (board[eyeR][eyeC]) {
        return {
          row: toRow,
          col: toCol,
          blockerPos: { row: eyeR, col: eyeC },
          label: '塞象眼',
          detail: '“田”字正中间有棋子挡住了象眼，飞不过去！',
        };
      }
    } else {
      return {
        row: toRow,
        col: toCol,
        label: '相走田',
        detail: '相/象只能沿着“田”字对角线斜飞两格。',
      };
    }
  }

  if (piece.type === 'cannon') {
    if (dr !== 0 && dc !== 0) {
      return {
        row: toRow,
        col: toCol,
        label: '炮走直线',
        detail: '炮只能横着或竖着走直线，不能斜走。',
      };
    }
    const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
    const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;
    let r = fromRow + stepR;
    let c = fromCol + stepC;
    let count = 0;
    while (r !== toRow || c !== toCol) {
      if (board[r][c]) count++;
      r += stepR;
      c += stepC;
    }
    if (target && count === 0) {
      return {
        row: toRow,
        col: toCol,
        label: '需炮架',
        detail: '“炮打隔子”！吃敌方棋子时，中间必须恰好隔着 1 颗棋子当炮架。',
      };
    }
    if (target && count > 1) {
      return {
        row: toRow,
        col: toCol,
        label: '隔太多',
        detail: '中间隔了超过 1 颗棋子，炮弹打不过去啦。',
      };
    }
    if (!target && count > 0) {
      return {
        row: toRow,
        col: toCol,
        label: '炮行无隔',
        detail: '炮不吃子移动时，路上不能越过任何棋子。',
      };
    }
  }

  if (piece.type === 'pawn') {
    const forward = piece.camp === 'red' ? -1 : 1;
    const crossed = piece.camp === 'red' ? fromRow <= 4 : fromRow >= 5;
    if (dr === -forward) {
      return {
        row: toRow,
        col: toCol,
        label: '兵不回头',
        detail: '小兵/卒勇往直前，永远不能往回退！',
      };
    }
    if (!crossed && dr === 0 && Math.abs(dc) === 1) {
      return {
        row: toRow,
        col: toCol,
        label: '未过河',
        detail: '过河之前的小兵只能直走一步，过了楚河汉界才能左右横走！',
      };
    }
    if (Math.abs(dr) + Math.abs(dc) !== 1 || (dr !== forward && dr !== 0)) {
      return {
        row: toRow,
        col: toCol,
        label: '兵走一格',
        detail: '小兵/卒每次只能走一格，不能斜走或跨两格。',
      };
    }
  }

  // 检查是否因会造成送将或将帅照面被禁止
  const legal = getLegalMovesForSquare(board, fromRow, fromCol);
  if (!legal.some((m) => m.toRow === toRow && m.toCol === toCol)) {
    const { nextBoard } = applyMoveOnBoard(board, fromRow, fromCol, toRow, toCol);
    if (areGeneralsFacing(nextBoard)) {
      return {
        row: toRow,
        col: toCol,
        label: '不可照面',
        detail: '红帅与黑将不能在同一直线上无遮挡直接碰面（白脸将规则）！',
      };
    }
    if (isCampInCheck(nextBoard, piece.camp)) {
      return {
        row: toRow,
        col: toCol,
        label: '必须应将',
        detail: '老帅正被攻击，或者这步走完老帅会被直接吃掉！',
      };
    }
  }

  return null;
}

function fromCVal(fromCol: number, dc: number): number {
  return fromCol + dc / 2;
}
