import { Camp, Piece } from '../types/xiangqi';
import { BoardMatrix, areGeneralsFacing, cloneBoard, findGeneral } from './board';

export function generatePseudoMovesForPiece(board: BoardMatrix, row: number, col: number): { toRow: number; toCol: number }[] {
  const piece = board[row][col];
  if (!piece) return [];
  const moves: { toRow: number; toCol: number }[] = [];
  const { camp, type } = piece;

  const canLand = (r: number, c: number) => {
    if (r < 0 || r > 9 || c < 0 || c > 8) return false;
    const target = board[r][c];
    return !target || target.camp !== camp;
  };

  if (type === 'general') {
    const rMin = camp === 'red' ? 7 : 0;
    const rMax = camp === 'red' ? 9 : 2;
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr >= rMin && nr <= rMax && nc >= 3 && nc <= 5 && canLand(nr, nc)) {
        moves.push({ toRow: nr, toCol: nc });
      }
    }
  } else if (type === 'advisor') {
    const rMin = camp === 'red' ? 7 : 0;
    const rMax = camp === 'red' ? 9 : 2;
    const dirs = [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ];
    for (const [dr, dc] of dirs) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr >= rMin && nr <= rMax && nc >= 3 && nc <= 5 && canLand(nr, nc)) {
        moves.push({ toRow: nr, toCol: nc });
      }
    }
  } else if (type === 'elephant') {
    const rMin = camp === 'red' ? 5 : 0;
    const rMax = camp === 'red' ? 9 : 4;
    const dirs = [
      [-2, -2, -1, -1],
      [-2, 2, -1, 1],
      [2, -2, 1, -1],
      [2, 2, 1, 1],
    ];
    for (const [dr, dc, er, ec] of dirs) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr >= rMin && nr <= rMax && nc >= 0 && nc <= 8 && !board[row + er][col + ec] && canLand(nr, nc)) {
        moves.push({ toRow: nr, toCol: nc });
      }
    }
  } else if (type === 'horse') {
    const jumps = [
      [-2, -1, -1, 0],
      [-2, 1, -1, 0],
      [2, -1, 1, 0],
      [2, 1, 1, 0],
      [-1, -2, 0, -1],
      [1, -2, 0, -1],
      [-1, 2, 0, 1],
      [1, 2, 0, 1],
    ];
    for (const [dr, dc, lr, lc] of jumps) {
      const nr = row + dr;
      const nc = col + dc;
      const legR = row + lr;
      const legC = col + lc;
      if (nr >= 0 && nr <= 9 && nc >= 0 && nc <= 8 && !board[legR][legC] && canLand(nr, nc)) {
        moves.push({ toRow: nr, toCol: nc });
      }
    }
  } else if (type === 'rook') {
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      let nr = row + dr;
      let nc = col + dc;
      while (nr >= 0 && nr <= 9 && nc >= 0 && nc <= 8) {
        const target = board[nr][nc];
        if (!target) {
          moves.push({ toRow: nr, toCol: nc });
        } else {
          if (target.camp !== camp) moves.push({ toRow: nr, toCol: nc });
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === 'cannon') {
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      let nr = row + dr;
      let nc = col + dc;
      let jumped = false;
      while (nr >= 0 && nr <= 9 && nc >= 0 && nc <= 8) {
        const target = board[nr][nc];
        if (!jumped) {
          if (!target) {
            moves.push({ toRow: nr, toCol: nc });
          } else {
            jumped = true;
          }
        } else {
          if (target) {
            if (target.camp !== camp) moves.push({ toRow: nr, toCol: nc });
            break;
          }
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === 'pawn') {
    const forward = camp === 'red' ? -1 : 1;
    const crossedRiver = camp === 'red' ? row <= 4 : row >= 5;
    if (canLand(row + forward, col)) {
      moves.push({ toRow: row + forward, toCol: col });
    }
    if (crossedRiver) {
      if (canLand(row, col - 1)) moves.push({ toRow: row, toCol: col - 1 });
      if (canLand(row, col + 1)) moves.push({ toRow: row, toCol: col + 1 });
    }
  }

  return moves;
}

export function isCampInCheck(board: BoardMatrix, camp: Camp): boolean {
  const gen = findGeneral(board, camp);
  if (!gen) return true;
  if (areGeneralsFacing(board)) return true;
  const enemy: Camp = camp === 'red' ? 'black' : 'red';
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (p && p.camp === enemy) {
        const attacks = generatePseudoMovesForPiece(board, r, c);
        if (attacks.some((m) => m.toRow === gen.row && m.toCol === gen.col)) {
          return true;
        }
      }
    }
  }
  return false;
}

export function applyMoveOnBoard(
  board: BoardMatrix,
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number
): { nextBoard: BoardMatrix; captured: Piece | null } {
  const nextBoard = cloneBoard(board);
  const moving = nextBoard[fromRow][fromCol];
  const captured = nextBoard[toRow][toCol];
  if (moving) {
    nextBoard[toRow][toCol] = { ...moving, row: toRow, col: toCol };
  }
  nextBoard[fromRow][fromCol] = null;
  return { nextBoard, captured };
}

export function getLegalMovesForSquare(board: BoardMatrix, row: number, col: number): { toRow: number; toCol: number }[] {
  const piece = board[row][col];
  if (!piece) return [];
  const pseudo = generatePseudoMovesForPiece(board, row, col);
  return pseudo.filter((m) => {
    const { nextBoard } = applyMoveOnBoard(board, row, col, m.toRow, m.toCol);
    return !isCampInCheck(nextBoard, piece.camp);
  });
}

export function getAllLegalMoves(
  board: BoardMatrix,
  camp: Camp
): { fromRow: number; fromCol: number; toRow: number; toCol: number }[] {
  const res: { fromRow: number; fromCol: number; toRow: number; toCol: number }[] = [];
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (p && p.camp === camp) {
        const targets = getLegalMovesForSquare(board, r, c);
        for (const t of targets) {
          res.push({ fromRow: r, fromCol: c, toRow: t.toRow, toCol: t.toCol });
        }
      }
    }
  }
  return res;
}

export function hasAttackingPieces(board: BoardMatrix): boolean {
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type === 'rook' || p.type === 'cannon' || p.type === 'horse' || p.type === 'pawn') {
        return true;
      }
    }
  }
  return false;
}
