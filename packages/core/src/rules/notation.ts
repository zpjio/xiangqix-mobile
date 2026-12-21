import { Camp } from '../types/xiangqi';
import { PIECE_LABELS, STANDARD_FEN } from './rulesMeta';
import {
  BLACK_ARABIC_NUMS,
  BoardMatrix,
  RED_CHINESE_NUMS,
  coordsToIccs,
  iccsToCoords,
  parseFen,
  serializeFen,
} from './board';
import {
  applyMoveOnBoard,
  getAllLegalMoves,
  getLegalMovesForSquare,
} from './movegen';

export function formatChineseMove(
  board: BoardMatrix,
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number
): string {
  const piece = board[fromRow][fromCol];
  if (!piece) return coordsToIccs(fromRow, fromCol, toRow, toCol);

  const { camp, type } = piece;
  const label = PIECE_LABELS[camp][type];
  const fileNames = camp === 'red' ? RED_CHINESE_NUMS : BLACK_ARABIC_NUMS;
  const fromFile = camp === 'red' ? fileNames[8 - fromCol] : fileNames[fromCol];
  const toFile = camp === 'red' ? fileNames[8 - toCol] : fileNames[toCol];

  // Check identical pieces on same file
  const sameFileRows: number[] = [];
  for (let r = 0; r < 10; r++) {
    const p = board[r][fromCol];
    if (p && p.camp === camp && p.type === type) {
      sameFileRows.push(r);
    }
  }
  // Order from front (enemy side) to back (own side)
  sameFileRows.sort((a, b) => (camp === 'red' ? a - b : b - a));

  let prefix = `${label}${fromFile}`;
  if (sameFileRows.length === 2) {
    const idx = sameFileRows.indexOf(fromRow);
    prefix = `${idx === 0 ? '前' : '后'}${label}`;
  } else if (sameFileRows.length >= 3) {
    const idx = sameFileRows.indexOf(fromRow);
    if (idx === 0) prefix = `前${label}`;
    else if (idx === sameFileRows.length - 1) prefix = `后${label}`;
    else if (sameFileRows.length === 3) prefix = `中${label}`;
    else prefix = `${RED_CHINESE_NUMS[idx]}${label}`;
  }

  let dir = '平';
  let suffix = toFile;
  if (toRow !== fromRow) {
    const isForward = camp === 'red' ? toRow < fromRow : toRow > fromRow;
    dir = isForward ? '进' : '退';
    if (type === 'general' || type === 'rook' || type === 'cannon' || type === 'pawn') {
      const dist = Math.abs(toRow - fromRow);
      suffix = camp === 'red' ? RED_CHINESE_NUMS[dist - 1] : BLACK_ARABIC_NUMS[dist - 1];
    } else {
      suffix = toFile;
    }
  }

  return `${prefix}${dir}${suffix}`;
}

export function parseChineseMove(
  board: BoardMatrix,
  camp: Camp,
  token: string
): { fromRow: number; fromCol: number; toRow: number; toCol: number } | null {
  const clean = token.trim().replace(/[+#!?]+$/g, '');
  if (!clean) return null;

  // Check if ICCS directly
  const iccsDirect = iccsToCoords(clean);
  if (iccsDirect) {
    const p = board[iccsDirect.fromRow][iccsDirect.fromCol];
    if (p && p.camp === camp) {
      const legal = getLegalMovesForSquare(board, iccsDirect.fromRow, iccsDirect.fromCol);
      if (legal.some((m) => m.toRow === iccsDirect.toRow && m.toCol === iccsDirect.toCol)) {
        return iccsDirect;
      }
    }
  }

  // Normalize character variants to compare against formatChineseMove
  const normalize = (s: string) =>
    s
      .replace(/帅/g, '帥')
      .replace(/将/g, '將')
      .replace(/马/g, '馬')
      .replace(/傌/g, '馬')
      .replace(/车/g, '車')
      .replace(/俥/g, '車')
      .replace(/砲/g, '炮')
      .replace(/１/g, '1')
      .replace(/２/g, '2')
      .replace(/３/g, '3')
      .replace(/４/g, '4')
      .replace(/５/g, '5')
      .replace(/６/g, '6')
      .replace(/７/g, '7')
      .replace(/８/g, '8')
      .replace(/９/g, '9')
      .replace(/仕/g, '士')
      .replace(/相/g, '象')
      .replace(/兵/g, '卒');

  const normTarget = normalize(clean);
  const allMoves = getAllLegalMoves(board, camp);
  for (const m of allMoves) {
    const formatted = formatChineseMove(board, m.fromRow, m.fromCol, m.toRow, m.toCol);
    if (normalize(formatted) === normTarget) {
      return m;
    }
  }
  return null;
}

export function parseImportText(input: string): {
  baseFen: string;
  movesIccs: string[];
  redName?: string;
  blackName?: string;
  title?: string;
  error?: string;
} {
  const text = input.trim();
  if (!text) return { baseFen: STANDARD_FEN, movesIccs: [], error: '请输入 FEN 串或 PGN 棋谱文本' };

  // Check if plain FEN
  const firstLine = text.split(/\r?\n/)[0].trim();
  if (!text.includes('[') && firstLine.includes('/') && firstLine.split('/').length === 10) {
    const parsed = parseFen(firstLine);
    if (parsed.error) return { baseFen: STANDARD_FEN, movesIccs: [], error: parsed.error };
    return { baseFen: serializeFen(parsed.board, parsed.turn, parsed.halfmove, parsed.fullmove), movesIccs: [] };
  }

  // Parse PGN headers
  const headers: Record<string, string> = {};
  const headerRegex = /^\s*\[([A-Za-z0-9_]+)\s+"([^"]*)"\]\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(text)) !== null) {
    headers[match[1].toLowerCase()] = match[2];
  }

  let baseFen = STANDARD_FEN;
  if (headers.fen) {
    const parsedFen = parseFen(headers.fen);
    if (parsedFen.error) {
      return { baseFen: STANDARD_FEN, movesIccs: [], error: `PGN 内置 FEN 无效：${parsedFen.error}` };
    }
    baseFen = serializeFen(parsedFen.board, parsedFen.turn, parsedFen.halfmove, parsedFen.fullmove);
  }

  // Strip headers, comments {...}, ; comments, and result tokens
  let body = text
    .replace(/^\s*\[[^\]]*\]\s*$/gm, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ')
    .replace(/\([^)]*\)/g, ' ');

  const rawTokens = body
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));

  // Strip leading move numbers attached like "1.炮二平五"
  const moveTokens = rawTokens.map((t) => t.replace(/^\d+\.+/, '')).filter(Boolean);

  const state = parseFen(baseFen);
  let board = state.board;
  let turn = state.turn;
  const movesIccs: string[] = [];

  for (let i = 0; i < moveTokens.length; i++) {
    const tok = moveTokens[i];
    const parsedMove = parseChineseMove(board, turn, tok);
    if (!parsedMove) {
      return {
        baseFen,
        movesIccs,
        error: `第 ${i + 1} 步着法「${tok}」在当前局面下不合法或无法识别`,
      };
    }
    movesIccs.push(coordsToIccs(parsedMove.fromRow, parsedMove.fromCol, parsedMove.toRow, parsedMove.toCol));
    board = applyMoveOnBoard(board, parsedMove.fromRow, parsedMove.fromCol, parsedMove.toRow, parsedMove.toCol).nextBoard;
    turn = turn === 'red' ? 'black' : 'red';
  }

  return {
    baseFen,
    movesIccs,
    redName: headers.red || headers.white,
    blackName: headers.black,
    title: headers.event || headers.title,
  };
}

export function exportPgnText(params: {
  title: string;
  redName: string;
  blackName: string;
  baseFen: string;
  moves: { notation: string; iccs: string }[];
  result?: string;
}): string {
  const lines = [
    `[Game "Chinese Chess"]`,
    `[Event "${params.title || '象棋X对局'}"]`,
    `[Red "${params.redName || '红方'}"]`,
    `[Black "${params.blackName || '黑方'}"]`,
    `[Result "${params.result || '*'}"]`,
  ];
  if (params.baseFen && params.baseFen !== STANDARD_FEN) {
    lines.push(`[FEN "${params.baseFen}"]`);
  }
  lines.push('');

  const moveParts: string[] = [];
  for (let i = 0; i < params.moves.length; i += 2) {
    const round = Math.floor(i / 2) + 1;
    const redMove = params.moves[i]?.notation || '';
    const blackMove = params.moves[i + 1]?.notation;
    if (blackMove) {
      moveParts.push(`${round}. ${redMove} ${blackMove}`);
    } else {
      moveParts.push(`${round}. ${redMove}`);
    }
  }
  if (params.result) moveParts.push(params.result);
  lines.push(moveParts.join(' '));
  return lines.join('\n');
}
