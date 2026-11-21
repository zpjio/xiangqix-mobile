import { Camp, Piece, PieceType } from '../types/xiangqi';
import {
  applyMoveOnBoard,
  areGeneralsFacing,
  BoardMatrix,
  cloneBoard,
  findGeneral,
  formatChineseMove,
  generatePseudoMovesForPiece,
  getAllLegalMoves,
  getLegalMovesForSquare,
  iccsToCoords,
  isCampInCheck,
  isSetupPiecePlacementAllowed,
  parseFen,
  PIECE_LIMITS,
} from './xiangqiRules';

export interface StrictValidateSetupResult {
  valid: boolean;
  reason?: string;
  hasBothGenerals: boolean;
  generalsFacing: boolean;
  inactiveCampInCheck?: Camp;
  redCheck: boolean;
  blackCheck: boolean;
}

export interface StrictAdjudicateResult {
  repetitionCount: number;
  isThreefoldRepetition: boolean;
  perpetualCheckViolator?: Camp;
  naturalHalfmoves: number;
  isDrawBy60Moves: boolean;
  insufficientMaterial: boolean;
}

export interface CanonicalZobristResult {
  exactHex: string;
  mirrorHex: string;
  isSymmetric: boolean;
}

const PIECE_FEN_CODE: Record<Camp, Record<PieceType, string>> = {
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

function boardCanonicalKey(board: BoardMatrix, turn: Camp): string {
  let out = '';
  for (let rank = 0; rank < 10; rank++) {
    const row = 9 - rank;
    for (let col = 0; col < 9; col++) {
      const p = board[row][col];
      out += p ? PIECE_FEN_CODE[p.camp][p.type] : '.';
    }
  }
  return `${out}:${turn}`;
}

export function hasInsufficientMaterial(board: BoardMatrix, turn: Camp): boolean {
  let hasRedKing = false;
  let hasBlackKing = false;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type === 'rook' || p.type === 'horse' || p.type === 'cannon' || p.type === 'pawn') {
        return false;
      }
      if (p.type === 'general') {
        if (p.camp === 'red') hasRedKing = true;
        else hasBlackKing = true;
      }
    }
  }
  return hasRedKing && hasBlackKing && getAllLegalMoves(board, turn).length > 0;
}

export function getLegalMovesUci(fen: string): string[] {
  const parsed = parseFen(fen);
  if (parsed.error) return [];
  const moves = getAllLegalMoves(parsed.board, parsed.turn);
  return moves.map((m) => {
    const fFile = String.fromCharCode(97 + m.fromCol);
    const fRank = String(9 - m.fromRow);
    const tFile = String.fromCharCode(97 + m.toCol);
    const tRank = String(9 - m.toRow);
    return `${fFile}${fRank}${tFile}${tRank}`;
  });
}

function isKingAttackedOnly(board: BoardMatrix, camp: Camp): boolean {
  const gen = findGeneral(board, camp);
  if (!gen) return false;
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

export function formatWxfStandard(
  board: BoardMatrix,
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number
): string {
  return formatChineseMove(board, fromRow, fromCol, toRow, toCol)
    .replace(/帥/g, '帅')
    .replace(/將/g, '将')
    .replace(/傌|馬/g, '马')
    .replace(/俥|車/g, '车')
    .replace(/砲/g, '炮');
}

/**
 * 与桌面端 crates/xq_rules Position::validate_setup 严格对齐的盘面合法性校验
 */
export function validateSetupStrict(fen: string): StrictValidateSetupResult {
  const parsed = parseFen(fen);
  if (parsed.error) {
    return {
      valid: false,
      reason: parsed.error,
      hasBothGenerals: false,
      generalsFacing: false,
      redCheck: false,
      blackCheck: false,
    };
  }

  const { board, turn } = parsed;
  const redCounts: Record<PieceType, number> = {
    general: 0,
    advisor: 0,
    elephant: 0,
    horse: 0,
    rook: 0,
    cannon: 0,
    pawn: 0,
  };
  const blackCounts: Record<PieceType, number> = {
    general: 0,
    advisor: 0,
    elephant: 0,
    horse: 0,
    rook: 0,
    cannon: 0,
    pawn: 0,
  };

  let placementError: string | undefined;

  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = board[row][col];
      if (!piece) continue;
      if (piece.camp === 'red') redCounts[piece.type] += 1;
      else blackCounts[piece.type] += 1;

      if (!placementError) {
        const check = isSetupPiecePlacementAllowed(piece.camp, piece.type, row, col);
        if (!check.allowed) {
          placementError = check.reason || '棋子位置不合法';
        }
      }
    }
  }

  const hasBothGenerals = redCounts.general === 1 && blackCounts.general === 1;
  const generalsFacing = hasBothGenerals ? areGeneralsFacing(board) : false;
  const redCheck = isKingAttackedOnly(board, 'red');
  const blackCheck = isKingAttackedOnly(board, 'black');
  const waitingCamp: Camp = turn === 'red' ? 'black' : 'red';
  const inactiveCheck = waitingCamp === 'red' ? redCheck : blackCheck;
  const inactiveCampInCheck = inactiveCheck ? waitingCamp : undefined;

  if (placementError) {
    return {
      valid: false,
      reason: placementError,
      hasBothGenerals,
      generalsFacing,
      inactiveCampInCheck,
      redCheck,
      blackCheck,
    };
  }

  if (!hasBothGenerals) {
    return {
      valid: false,
      reason: '红帅与黑将必须各有一枚',
      hasBothGenerals,
      generalsFacing,
      inactiveCampInCheck,
      redCheck,
      blackCheck,
    };
  }

  const types: PieceType[] = ['general', 'advisor', 'elephant', 'horse', 'rook', 'cannon', 'pawn'];
  for (const t of types) {
    if (redCounts[t] > PIECE_LIMITS[t] || blackCounts[t] > PIECE_LIMITS[t]) {
      return {
        valid: false,
        reason: '棋子数量超过象棋编制上限',
        hasBothGenerals,
        generalsFacing,
        inactiveCampInCheck,
        redCheck,
        blackCheck,
      };
    }
  }

  if (generalsFacing) {
    return {
      valid: false,
      reason: '将帅不可直接照面',
      hasBothGenerals,
      generalsFacing,
      inactiveCampInCheck,
      redCheck,
      blackCheck,
    };
  }

  if (inactiveCampInCheck) {
    return {
      valid: false,
      reason: '非行棋方不可处于被将军状态',
      hasBothGenerals,
      generalsFacing,
      inactiveCampInCheck,
      redCheck,
      blackCheck,
    };
  }

  return {
    valid: true,
    hasBothGenerals,
    generalsFacing,
    redCheck,
    blackCheck,
  };
}

/**
 * 与 crates/xq_rules adjudicate_history 对齐的历史裁决（三次重复 / 长将违例 / 60回合自然限着）
 */
export function adjudicateHistoryStrict(startFen: string, movesUci: string[]): StrictAdjudicateResult {
  const start = parseFen(startFen);
  if (start.error) {
    throw new Error(start.error);
  }

  let board = cloneBoard(start.board);
  let turn: Camp = start.turn;
  const keys: string[] = [boardCanonicalKey(board, turn)];
  const stepRecords: { mover: Camp; gaveCheck: boolean }[] = [];
  let naturalHalfmoves = 0;

  for (const rawUci of movesUci) {
    const coords = iccsToCoords(rawUci.trim());
    if (!coords) {
      throw new Error(`Invalid UCI move: ${rawUci}`);
    }
    const piece = board[coords.fromRow]?.[coords.fromCol];
    if (!piece || piece.camp !== turn) {
      throw new Error(`Illegal mover for ${rawUci}`);
    }
    const legal = getLegalMovesForSquare(board, coords.fromRow, coords.fromCol);
    if (!legal.some((m) => m.toRow === coords.toRow && m.toCol === coords.toCol)) {
      throw new Error(`Illegal move ${rawUci}`);
    }

    const isCapture = Boolean(board[coords.toRow][coords.toCol]);
    const res = applyMoveOnBoard(board, coords.fromRow, coords.fromCol, coords.toRow, coords.toCol);
    board = res.nextBoard;
    const opp: Camp = turn === 'red' ? 'black' : 'red';
    const gaveCheck = isCampInCheck(board, opp);

    if (isCapture) {
      naturalHalfmoves = 0;
    } else if (!gaveCheck) {
      naturalHalfmoves += 1;
    }

    stepRecords.push({ mover: turn, gaveCheck });
    turn = opp;
    keys.push(boardCanonicalKey(board, turn));
  }

  const finalKey = keys[keys.length - 1];
  const occ: number[] = [];
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] === finalKey) occ.push(i);
  }
  const repetitionCount = occ.length;

  let perpetualCheckViolator: Camp | undefined;
  let isThreefoldRepetition = false;

  if (repetitionCount >= 3) {
    const cycle = stepRecords.slice(occ[0]);
    let redCount = 0;
    let redAllCheck = true;
    let blackCount = 0;
    let blackAllCheck = true;
    for (const rec of cycle) {
      if (rec.mover === 'red') {
        redCount += 1;
        if (!rec.gaveCheck) redAllCheck = false;
      } else {
        blackCount += 1;
        if (!rec.gaveCheck) blackAllCheck = false;
      }
    }
    const redPerpetual = redCount > 0 && redAllCheck;
    const blackPerpetual = blackCount > 0 && blackAllCheck;
    if (redPerpetual && !blackPerpetual) {
      perpetualCheckViolator = 'red';
    } else if (blackPerpetual && !redPerpetual) {
      perpetualCheckViolator = 'black';
    } else {
      isThreefoldRepetition = true;
    }
  }

  return {
    repetitionCount,
    isThreefoldRepetition,
    perpetualCheckViolator,
    naturalHalfmoves,
    isDrawBy60Moves: naturalHalfmoves >= 120,
    insufficientMaterial: hasInsufficientMaterial(board, turn),
  };
}

// ============================================================================
// Zobrist 64-bit 散列 (严格对齐 crates/xq_rules::Position::canonical_zobrist)
// ============================================================================
const MASK64 = 0xffffffffffffffffn;
const LEGACY_ZOBRIST_SEED = 0x5849414e47514958n;

function splitmix64(x: bigint): bigint {
  x = (x + 0x9e3779b97f4a7c15n) & MASK64;
  x = ((x ^ (x >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  x = ((x ^ (x >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  return (x ^ (x >> 31n)) & MASK64;
}

const PIECE_KIND_INDEX: Record<PieceType, number> = {
  general: 0,
  advisor: 1,
  elephant: 2,
  horse: 3,
  rook: 4,
  cannon: 5,
  pawn: 6,
};

let zobristPiecesTable: bigint[][][] | null = null;
let zobristBlackToMove = 0n;

function ensureZobristTable(): void {
  if (zobristPiecesTable) return;
  let seed = LEGACY_ZOBRIST_SEED;
  const table: bigint[][][] = [];
  for (let c = 0; c < 2; c++) {
    const kinds: bigint[][] = [];
    for (let k = 0; k < 7; k++) {
      const squares: bigint[] = [];
      for (let sq = 0; sq < 90; sq++) {
        seed = splitmix64(seed);
        squares.push(seed);
      }
      kinds.push(squares);
    }
    table.push(kinds);
  }
  seed = splitmix64(seed);
  zobristPiecesTable = table;
  zobristBlackToMove = seed;
}

function computeBoardZobrist(board: BoardMatrix, turn: Camp): bigint {
  ensureZobristTable();
  const table = zobristPiecesTable!;
  let h = 0n;
  for (let row = 0; row < 10; row++) {
    const rank = 9 - row;
    for (let col = 0; col < 9; col++) {
      const p: Piece | null = board[row][col];
      if (!p) continue;
      const c = p.camp === 'red' ? 0 : 1;
      const k = PIECE_KIND_INDEX[p.type];
      const sqIdx = rank * 9 + col;
      h ^= table[c][k][sqIdx];
    }
  }
  if (turn === 'black') {
    h ^= zobristBlackToMove;
  }
  return h & MASK64;
}

export function canonicalZobristKeys(fen: string): CanonicalZobristResult {
  const parsed = parseFen(fen);
  if (parsed.error) {
    throw new Error(parsed.error);
  }
  const exact = computeBoardZobrist(parsed.board, parsed.turn);
  const mirrored: BoardMatrix = parsed.board.map((r) => [...r].reverse());
  const mirror = computeBoardZobrist(mirrored, parsed.turn);
  return {
    exactHex: exact.toString(16).padStart(16, '0'),
    mirrorHex: mirror.toString(16).padStart(16, '0'),
    isSymmetric: exact === mirror,
  };
}
