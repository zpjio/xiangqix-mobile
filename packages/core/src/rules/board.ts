import { Camp, HandicapMode, Piece, PieceType } from '../types/xiangqi';
import { STANDARD_FEN } from './rulesMeta';

const FEN_CHAR_MAP: Record<string, { camp: Camp; type: PieceType }> = {
  K: { camp: 'red', type: 'general' },
  A: { camp: 'red', type: 'advisor' },
  B: { camp: 'red', type: 'elephant' },
  E: { camp: 'red', type: 'elephant' },
  N: { camp: 'red', type: 'horse' },
  H: { camp: 'red', type: 'horse' },
  R: { camp: 'red', type: 'rook' },
  C: { camp: 'red', type: 'cannon' },
  P: { camp: 'red', type: 'pawn' },
  k: { camp: 'black', type: 'general' },
  a: { camp: 'black', type: 'advisor' },
  b: { camp: 'black', type: 'elephant' },
  e: { camp: 'black', type: 'elephant' },
  n: { camp: 'black', type: 'horse' },
  h: { camp: 'black', type: 'horse' },
  r: { camp: 'black', type: 'rook' },
  c: { camp: 'black', type: 'cannon' },
  p: { camp: 'black', type: 'pawn' },
};

const PIECE_TO_FEN: Record<Camp, Record<PieceType, string>> = {
  red: {
    general: 'K',
    advisor: 'A',
    elephant: 'B',
    horse: 'N',
    rook: 'R',
    cannon: 'C',
    pawn: 'P',
  },
  black: {
    general: 'k',
    advisor: 'a',
    elephant: 'b',
    horse: 'n',
    rook: 'r',
    cannon: 'c',
    pawn: 'p',
  },
};

export const RED_CHINESE_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
export const BLACK_ARABIC_NUMS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export type BoardMatrix = (Piece | null)[][];

export function createEmptyBoard(): BoardMatrix {
  return Array.from({ length: 10 }, () => Array<Piece | null>(9).fill(null));
}

export function cloneBoard(board: BoardMatrix): BoardMatrix {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

interface CachedFenResult {
  board: BoardMatrix;
  pieces: Piece[];
  turn: Camp;
  halfmove: number;
  fullmove: number;
}

const FEN_PARSE_CACHE = new Map<string, CachedFenResult>();
const MAX_FEN_CACHE_SIZE = 256;

export function parseFen(fen: string): {
  board: BoardMatrix;
  pieces: Piece[];
  turn: Camp;
  halfmove: number;
  fullmove: number;
  error?: string;
} {
  const trimmed = fen.trim();
  const cached = FEN_PARSE_CACHE.get(trimmed);
  if (cached) {
    const pieces = cached.pieces.map((p) => ({ ...p }));
    const board = createEmptyBoard();
    for (const p of pieces) {
      board[p.row][p.col] = p;
    }
    return {
      board,
      pieces,
      turn: cached.turn,
      halfmove: cached.halfmove,
      fullmove: cached.fullmove,
    };
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length === 0 || !parts[0]) {
    return { board: createEmptyBoard(), pieces: [], turn: 'red', halfmove: 0, fullmove: 1, error: 'FEN 字符串为空' };
  }
  const rows = parts[0].split('/');
  if (rows.length !== 10) {
    return {
      board: createEmptyBoard(),
      pieces: [],
      turn: 'red',
      halfmove: 0,
      fullmove: 1,
      error: `FEN 棋盘行数应为 10 行，当前为 ${rows.length} 行`,
    };
  }

  const board = createEmptyBoard();
  const pieces: Piece[] = [];
  let idSeq = 1;

  for (let r = 0; r < 10; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '9') {
        c += Number(ch);
      } else {
        const info = FEN_CHAR_MAP[ch];
        if (!info) {
          return {
            board: createEmptyBoard(),
            pieces: [],
            turn: 'red',
            halfmove: 0,
            fullmove: 1,
            error: `FEN 第 ${r + 1} 行包含非法字符 "${ch}"`,
          };
        }
        if (c >= 9) {
          return {
            board: createEmptyBoard(),
            pieces: [],
            turn: 'red',
            halfmove: 0,
            fullmove: 1,
            error: `FEN 第 ${r + 1} 行列数超过 9 列`,
          };
        }
        const piece: Piece = {
          id: `${info.camp[0]}${info.type[0]}${idSeq++}`,
          camp: info.camp,
          type: info.type,
          row: r,
          col: c,
        };
        board[r][c] = piece;
        pieces.push(piece);
        c++;
      }
    }
    if (c !== 9) {
      return {
        board: createEmptyBoard(),
        pieces: [],
        turn: 'red',
        halfmove: 0,
        fullmove: 1,
        error: `FEN 第 ${r + 1} 行列数不足 9 列（当前 ${c} 列）`,
      };
    }
  }

  const turnStr = (parts[1] || 'w').toLowerCase();
  const turn: Camp = turnStr === 'b' ? 'black' : 'red';
  const halfmove = Math.max(0, Number.parseInt(parts[4] || '0', 10) || 0);
  const fullmove = Math.max(1, Number.parseInt(parts[5] || '1', 10) || 1);

  if (FEN_PARSE_CACHE.size >= MAX_FEN_CACHE_SIZE) {
    const oldestKey = FEN_PARSE_CACHE.keys().next().value;
    if (oldestKey !== undefined) {
      FEN_PARSE_CACHE.delete(oldestKey);
    }
  }
  const snapPieces = pieces.map((p) => ({ ...p }));
  const snapBoard = createEmptyBoard();
  for (const p of snapPieces) {
    snapBoard[p.row][p.col] = p;
  }
  FEN_PARSE_CACHE.set(trimmed, {
    board: snapBoard,
    pieces: snapPieces,
    turn,
    halfmove,
    fullmove,
  });

  return { board, pieces, turn, halfmove, fullmove };
}

export function serializeFen(board: BoardMatrix, turn: Camp, halfmove = 0, fullmove = 1): string {
  const rows: string[] = [];
  for (let r = 0; r < 10; r++) {
    let rowStr = '';
    let empty = 0;
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += PIECE_TO_FEN[p.camp][p.type];
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }
  return `${rows.join('/')} ${turn === 'red' ? 'w' : 'b'} - - ${halfmove} ${fullmove}`;
}

export function createInitialBoardForHandicap(
  handicap: HandicapMode,
  concededBy: Camp = 'black'
): { board: BoardMatrix; turn: Camp } {
  const parsed = parseFen(STANDARD_FEN);
  const board = parsed.board;
  let turn: Camp = 'red';

  if (handicap === 'yield-first') {
    turn = 'black';
  } else if (handicap === 'left-horse') {
    if (concededBy === 'black') {
      board[0][7] = null; // Black's left horse (file 8 / col 7 from Black's seat)
    } else {
      board[9][1] = null; // Red's left horse (file 8 / col 1 from Red's seat)
    }
  } else if (handicap === 'double-horse') {
    if (concededBy === 'black') {
      board[0][1] = null;
      board[0][7] = null;
    } else {
      board[9][1] = null;
      board[9][7] = null;
    }
  }
  return { board, turn };
}

export function coordsToIccs(fromRow: number, fromCol: number, toRow: number, toCol: number): string {
  const files = 'abcdefghi';
  return `${files[fromCol]}${9 - fromRow}${files[toCol]}${9 - toRow}`;
}

export function iccsToCoords(iccs: string): {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
} | null {
  const s = iccs.trim().toLowerCase();
  if (!/^[a-i][0-9][a-i][0-9]$/.test(s)) return null;
  const files = 'abcdefghi';
  return {
    fromCol: files.indexOf(s[0]),
    fromRow: 9 - Number(s[1]),
    toCol: files.indexOf(s[2]),
    toRow: 9 - Number(s[3]),
  };
}

export function findGeneral(board: BoardMatrix, camp: Camp): { row: number; col: number } | null {
  const rStart = camp === 'red' ? 7 : 0;
  const rEnd = camp === 'red' ? 9 : 2;
  for (let r = rStart; r <= rEnd; r++) {
    for (let c = 3; c <= 5; c++) {
      const p = board[r][c];
      if (p && p.camp === camp && p.type === 'general') {
        return { row: r, col: c };
      }
    }
  }
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (p && p.camp === camp && p.type === 'general') {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function areGeneralsFacing(board: BoardMatrix): boolean {
  const redG = findGeneral(board, 'red');
  const blackG = findGeneral(board, 'black');
  if (!redG || !blackG || redG.col !== blackG.col) return false;
  const col = redG.col;
  const minR = Math.min(redG.row, blackG.row);
  const maxR = Math.max(redG.row, blackG.row);
  for (let r = minR + 1; r < maxR; r++) {
    if (board[r][col]) return false;
  }
  return true;
}
