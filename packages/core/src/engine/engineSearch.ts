import type { EngineBackendKind, NnueWasmBackend } from "./nnueBackend";
import { getNnueBackend, installNnueBackend } from "./nnueBackend";
import type { SearchPositionOptions, SearchPositionResult } from "./engineProtocol";
import {
  EMPTY,
  ZOBRIST_HI,
  ZOBRIST_LO,
  ZOBRIST_TURN_HI,
  ZOBRIST_TURN_LO,
  computeHash,
  generatePseudoMoves,
  getLegalMovesFast,
  isInCheck,
  moveToIccs,
  nowMs,
  parseFenFast,
  sameSide,
} from "./engineBoard";
import {
  PIECE_VALUES,
  evaluateBoard,
  hasMajorPieces,
  scoreToWinRateRed,
} from "./engineEvaluation";

const TT_BUCKETS = 1 << 16; // 65536 buckets x 2 slots = 131072 entries
const TT_BUCKET_MASK = TT_BUCKETS - 1;
const TT_TOTAL_ENTRIES = TT_BUCKETS * 2;
const ttKeyHi = new Uint32Array(TT_TOTAL_ENTRIES);
const ttKeyLo = new Uint32Array(TT_TOTAL_ENTRIES);
const ttScore = new Int32Array(TT_TOTAL_ENTRIES);
const ttDepth = new Int8Array(TT_TOTAL_ENTRIES);
const ttFlag = new Uint8Array(TT_TOTAL_ENTRIES); // 0 empty, 1 exact, 2 lower, 3 upper
const ttAgeArr = new Uint8Array(TT_TOTAL_ENTRIES);
const ttBestMove = new Int32Array(TT_TOTAL_ENTRIES);
let currentTtAge = 1;

function toTtScore(score: number, ply: number): number {
  if (score > 25000) return score + ply;
  if (score < -25000) return score - ply;
  return score;
}

function fromTtScore(score: number, ply: number): number {
  if (score > 25000) return score - ply;
  if (score < -25000) return score + ply;
  return score;
}

function probeTt(
  hashHi: number,
  hashLo: number
): { hitSlot: number; move: number } {
  const base = ((hashLo ^ hashHi) & TT_BUCKET_MASK) << 1;
  for (let s = 0; s < 2; s++) {
    const idx = base + s;
    if (ttFlag[idx] !== 0 && ttKeyHi[idx] === hashHi && ttKeyLo[idx] === hashLo) {
      return { hitSlot: idx, move: ttBestMove[idx] };
    }
  }
  return { hitSlot: -1, move: 0 };
}

function storeTt(
  hashHi: number,
  hashLo: number,
  depth: number,
  ply: number,
  score: number,
  flag: number,
  bestMove: number
): void {
  const base = ((hashLo ^ hashHi) & TT_BUCKET_MASK) << 1;
  const slot0 = base;
  const slot1 = base + 1;

  // Slot 0: Depth + Current-Age Preferred; Slot 1: Always-Replace fallback
  let target = slot1;
  if (
    ttFlag[slot0] === 0 ||
    (ttKeyHi[slot0] === hashHi && ttKeyLo[slot0] === hashLo) ||
    ttAgeArr[slot0] !== currentTtAge ||
    depth >= ttDepth[slot0]
  ) {
    // Demote previous slot0 entry into slot1 if it was a different position from current search
    if (
      ttFlag[slot0] !== 0 &&
      (ttKeyHi[slot0] !== hashHi || ttKeyLo[slot0] !== hashLo) &&
      ttAgeArr[slot0] === currentTtAge
    ) {
      ttKeyHi[slot1] = ttKeyHi[slot0];
      ttKeyLo[slot1] = ttKeyLo[slot0];
      ttScore[slot1] = ttScore[slot0];
      ttDepth[slot1] = ttDepth[slot0];
      ttFlag[slot1] = ttFlag[slot0];
      ttAgeArr[slot1] = ttAgeArr[slot0];
      ttBestMove[slot1] = ttBestMove[slot0];
    }
    target = slot0;
  }

  // Preserve previous bestMove if an upper-bound fail-low didn't find a new move
  const prevMove =
    ttKeyHi[target] === hashHi && ttKeyLo[target] === hashLo ? ttBestMove[target] : 0;

  ttKeyHi[target] = hashHi;
  ttKeyLo[target] = hashLo;
  ttScore[target] = toTtScore(score, ply);
  ttDepth[target] = depth;
  ttFlag[target] = flag;
  ttAgeArr[target] = currentTtAge;
  ttBestMove[target] = bestMove !== 0 ? bestMove : prevMove;
}

const KILLER1 = new Int32Array(64);
const KILLER2 = new Int32Array(64);
const HISTORY = new Int32Array(90 * 90);

// Pre-allocated scratch buffer for move ordering scores (64 plies * 128 max moves)
const MOVE_SCORE_SCRATCH = new Int32Array(64 * 128);

let searchDeadline = 0;
// Date.now() 计算的第二重绝对截止时间：即使 performance.now() 缺失/恒定，也能保证搜索收敛
let searchWallDeadline = 0;
let searchAborted = false;
let nodeCount = 0;
const MAX_SEARCH_NODES = 600_000;

function isSearchExpired(): boolean {
  return nowMs() > searchDeadline || Date.now() > searchWallDeadline || nodeCount >= MAX_SEARCH_NODES;
}

function scoreMoveOrder(board: Int8Array, move: number, ttMove: number, ply: number): number {
  if (move === ttMove) return 2_000_000;
  const from = move >> 8;
  const to = move & 0xff;
  const captured = board[to];
  if (captured !== 0) {
    const attacker = board[from];
    const capVal = PIECE_VALUES[captured < 0 ? -captured : captured];
    const attVal = PIECE_VALUES[attacker < 0 ? -attacker : attacker];
    return 1_000_000 + capVal * 10 - attVal;
  }
  if (ply < 64) {
    if (move === KILLER1[ply]) return 900_000;
    if (move === KILLER2[ply]) return 800_000;
  }
  return HISTORY[from * 90 + to];
}

function orderMoves(board: Int8Array, moves: number[], ttMove: number, ply: number) {
  const len = moves.length;
  if (len <= 1) return;
  const baseOffset = (ply < 63 ? ply : 63) * 128;
  for (let i = 0; i < len; i++) {
    MOVE_SCORE_SCRATCH[baseOffset + i] = scoreMoveOrder(board, moves[i], ttMove, ply);
  }
  for (let i = 1; i < len; i++) {
    const m = moves[i];
    const s = MOVE_SCORE_SCRATCH[baseOffset + i];
    let j = i - 1;
    while (j >= 0 && MOVE_SCORE_SCRATCH[baseOffset + j] < s) {
      moves[j + 1] = moves[j];
      MOVE_SCORE_SCRATCH[baseOffset + j + 1] = MOVE_SCORE_SCRATCH[baseOffset + j];
      j--;
    }
    moves[j + 1] = m;
    MOVE_SCORE_SCRATCH[baseOffset + j + 1] = s;
  }
}

function quiescence(board: Int8Array, side: number, alpha: number, beta: number, qDepth: number): number {
  nodeCount++;
  if ((nodeCount & 1023) === 0 && isSearchExpired()) {
    searchAborted = true;
    return 0;
  }

  const standPat = evaluateBoard(board, side);
  if (standPat >= beta) return beta;
  if (alpha < standPat) alpha = standPat;
  if (qDepth >= 4) return alpha;

  const captures = generatePseudoMoves(board, side, true);
  orderMoves(board, captures, 0, 63);

  for (const m of captures) {
    const from = m >> 8;
    const to = m & 0xff;
    const cap = board[to];
    if ((cap < 0 ? -cap : cap) === 1) return 29000; // King captured

    const moving = board[from];
    board[to] = moving;
    board[from] = EMPTY;

    if (!isInCheck(board, side)) {
      const score = -quiescence(board, -side, -beta, -alpha, qDepth + 1);
      board[from] = moving;
      board[to] = cap;
      if (searchAborted) return 0;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    } else {
      board[from] = moving;
      board[to] = cap;
    }
  }
  return alpha;
}

function alphaBeta(
  board: Int8Array,
  side: number,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  hashHi: number,
  hashLo: number,
  allowNull = true
): number {
  nodeCount++;
  if ((nodeCount & 1023) === 0 && isSearchExpired()) {
    searchAborted = true;
    return 0;
  }

  const isPvNode = beta - alpha > 1;
  const ttProbe = probeTt(hashHi, hashLo);
  const ttMove = ttProbe.move;
  if (ttProbe.hitSlot >= 0 && !isPvNode && ttDepth[ttProbe.hitSlot] >= depth) {
    const hitIdx = ttProbe.hitSlot;
    const cached = fromTtScore(ttScore[hitIdx], ply);
    const flag = ttFlag[hitIdx];
    if (flag === 1) return cached;
    if (flag === 2 && cached >= beta) return cached;
    if (flag === 3 && cached <= alpha) return cached;
  }

  if (depth <= 0) {
    return quiescence(board, side, alpha, beta, 0);
  }

  const inCheck = isInCheck(board, side);
  const effectiveDepth = inCheck && ply < 10 ? depth + 1 : depth;

  // Null-Move Pruning (R = 2) in non-PV, non-check positions with major pieces
  if (allowNull && !isPvNode && !inCheck && effectiveDepth >= 3 && hasMajorPieces(board, side)) {
    const staticEval = evaluateBoard(board, side);
    if (staticEval >= beta) {
      const nullHi = (hashHi ^ ZOBRIST_TURN_HI) >>> 0;
      const nullLo = (hashLo ^ ZOBRIST_TURN_LO) >>> 0;
      const nullScore = -alphaBeta(
        board,
        -side,
        effectiveDepth - 3,
        -beta,
        -beta + 1,
        ply + 1,
        nullHi,
        nullLo,
        false
      );
      if (searchAborted) return 0;
      if (nullScore >= beta && nullScore < 25000) {
        return beta;
      }
    }
  }

  const moves = generatePseudoMoves(board, side, false);
  orderMoves(board, moves, ttMove, ply);

  let legalCount = 0;
  let bestMove = 0;
  let bestScore = -30000;
  const origAlpha = alpha;

  for (const m of moves) {
    const from = m >> 8;
    const to = m & 0xff;
    const moving = board[from];
    const cap = board[to];

    board[to] = moving;
    board[from] = EMPTY;

    if (isInCheck(board, side)) {
      board[from] = moving;
      board[to] = cap;
      continue;
    }
    legalCount++;

    // Update incremental hash
    const movIdx = (moving + 7) * 90;
    let nextHi = (hashHi ^ ZOBRIST_HI[movIdx + from] ^ ZOBRIST_HI[movIdx + to] ^ ZOBRIST_TURN_HI) >>> 0;
    let nextLo = (hashLo ^ ZOBRIST_LO[movIdx + from] ^ ZOBRIST_LO[movIdx + to] ^ ZOBRIST_TURN_LO) >>> 0;
    if (cap !== 0) {
      const capIdx = (cap + 7) * 90 + to;
      nextHi = (nextHi ^ ZOBRIST_HI[capIdx]) >>> 0;
      nextLo = (nextLo ^ ZOBRIST_LO[capIdx]) >>> 0;
    }

    let score: number;
    if (legalCount === 1) {
      score = -alphaBeta(board, -side, effectiveDepth - 1, -beta, -alpha, ply + 1, nextHi, nextLo, true);
    } else {
      const givesCheck = isInCheck(board, -side);
      const isKiller = ply < 64 && (m === KILLER1[ply] || m === KILLER2[ply]);
      const canReduce = effectiveDepth >= 3 && legalCount >= 4 && cap === 0 && !inCheck && !givesCheck && !isKiller;
      const reducedDepth = canReduce ? effectiveDepth - 2 : effectiveDepth - 1;

      score = -alphaBeta(board, -side, reducedDepth, -alpha - 1, -alpha, ply + 1, nextHi, nextLo, true);

      if (!searchAborted && score > alpha && canReduce) {
        score = -alphaBeta(board, -side, effectiveDepth - 1, -alpha - 1, -alpha, ply + 1, nextHi, nextLo, true);
      }
      if (!searchAborted && isPvNode && score > alpha && score < beta) {
        score = -alphaBeta(board, -side, effectiveDepth - 1, -beta, -alpha, ply + 1, nextHi, nextLo, true);
      }
    }

    board[from] = moving;
    board[to] = cap;

    if (searchAborted) return 0;

    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) {
          if (cap === 0 && ply < 64) {
            KILLER2[ply] = KILLER1[ply];
            KILLER1[ply] = m;
            HISTORY[from * 90 + to] += depth * depth;
          }
          break;
        }
      }
    }
  }

  if (legalCount === 0) {
    // Checkmate or stalemate: both lose in Xiangqi!
    return -29000 + ply;
  }

  const outFlag = bestScore <= origAlpha ? 3 : bestScore >= beta ? 2 : 1;
  storeTt(hashHi, hashLo, depth, ply, bestScore, outFlag, bestMove);

  return bestScore;
}

function extractPv(board: Int8Array, side: number, firstMove: number, maxLen = 5): string[] {
  const clone = new Int8Array(board);
  let curSide = side;
  const pv: string[] = [];
  let curMove = firstMove;
  const seen = new Set<string>();

  for (let i = 0; i < maxLen && curMove !== 0; i++) {
    const from = curMove >> 8;
    const to = curMove & 0xff;
    const moving = clone[from];
    if (moving === 0 || !sameSide(moving, curSide)) break;
    pv.push(moveToIccs(curMove));
    clone[to] = moving;
    clone[from] = EMPTY;
    curSide = -curSide;

    const [hi, lo] = computeHash(clone, curSide);
    const key = `${hi}:${lo}`;
    if (seen.has(key)) break;
    seen.add(key);

    const probe = probeTt(hi, lo);
    if (probe.hitSlot >= 0 && probe.move !== 0) {
      curMove = probe.move;
    } else {
      break;
    }
  }
  return pv;
}

/**
 * 对手下一手的最强威胁（吃子/照将，null-move 2-ply 粗算）。
 * 与后端无关：NNUE 与 TS 引擎共用，避免 NNUE 分支丢掉「威胁箭头」能力。
 */
function estimateThreatMoveIccs(board: Int8Array, side: number): string | null {
  if (isInCheck(board, side)) return null;
  const oppMoves = getLegalMovesFast(board, -side);
  let bestThreat = 0;
  let bestThreatGain = -1;
  for (const om of oppMoves) {
    const to = om & 0xff;
    const cap = board[to];
    const capVal = cap !== 0 ? PIECE_VALUES[cap < 0 ? -cap : cap] : 0;
    const moving = board[om >> 8];
    board[to] = moving;
    board[om >> 8] = EMPTY;
    const givesCheck = isInCheck(board, side) ? 200 : 0;
    board[om >> 8] = moving;
    board[to] = cap;
    const gain = capVal + givesCheck;
    if (gain > bestThreatGain && gain >= 200) {
      bestThreatGain = gain;
      bestThreat = om;
    }
  }
  return bestThreat !== 0 ? moveToIccs(bestThreat) : null;
}

/** 将 xiangqix-engine(wasm+NNUE/HCE) 搜索结果映射为与 TS 引擎一致的返回结构 */
function searchWithNnueBackend(
  backend: NnueWasmBackend,
  fen: string,
  side: number,
  options: SearchPositionOptions,
  t0: number
): SearchPositionResult {
  const multiPv = Math.max(1, options.multiPv || 1, options.rankedCount || 1);
  // maxDepth === 0 或 >= 6 视为「不限深度、由时间预算约束」，以充分发挥 WASM/NNUE 棋力
  const depth = options.maxDepth <= 0 || options.maxDepth >= 6 ? 0 : options.maxDepth;
  const r = backend.analyze(fen, {
    depth,
    movetimeMs: options.timeLimitMs,
    multiPv,
    skill: options.skill ?? 20,
  });
  const lines = r.lines.filter((l) => l.pv.length > 0);
  if (!r.bestmove || lines.length === 0) throw new Error('nnue backend returned no move');
  const toRed = (cp: number) => (side === 1 ? cp : -cp);
  const top = lines[0];
  const topRed = toRed(top.scoreCp);
  const wantPvs = Math.max(1, options.multiPv || 1);
  return {
    fen,
    depth: top.depth,
    nodes: r.nodes,
    timeMs: Math.round(nowMs() - t0),
    scoreCp: topRed,
    winRateRed: scoreToWinRateRed(topRed),
    bestMoveIccs: r.bestmove,
    threatMoveIccs: estimateThreatMoveIccs(parseFenFast(fen).board, side),
    pvs: lines.slice(0, wantPvs).map((l, idx) => ({
      rank: idx + 1,
      scoreCp: toRed(l.scoreCp),
      winRateRed: scoreToWinRateRed(toRed(l.scoreCp)),
      movesIccs: l.pv.slice(0, 8),
    })),
    mateIn: top.mateIn === null ? null : Math.max(1, Math.abs(top.mateIn)),
    rankedMoves: lines.slice(0, 6).map((l) => ({ iccs: l.pv[0], scoreSide: l.scoreCp })),
    engineBackend: r.nnue ? 'nnue' : 'wasm-hce',
  };
}

export function searchPosition(fen: string, options: SearchPositionOptions): SearchPositionResult {
  const t0 = nowMs();
  const { board, side } = parseFenFast(fen);
  const legalMoves = getLegalMovesFast(board, side);

  if (legalMoves.length === 0) {
    const redScore = side === 1 ? -29000 : 29000;
    return {
      fen,
      depth: 0,
      nodes: 1,
      timeMs: Math.round(nowMs() - t0),
      scoreCp: redScore,
      winRateRed: scoreToWinRateRed(redScore),
      bestMoveIccs: null,
      threatMoveIccs: null,
      pvs: [],
      mateIn: 0,
    };
  }

  const nnue = getNnueBackend();
  if (nnue) {
    try {
      return searchWithNnueBackend(nnue, fen, side, options, t0);
    } catch {
      // wasm 异常：永久退回内置 TS 引擎，保证对局不中断
      installNnueBackend(null);
    }
  }

  HISTORY.fill(0);
  KILLER1.fill(0);
  KILLER2.fill(0);
  currentTtAge = (currentTtAge + 1) & 0xff;
  if (currentTtAge === 0) currentTtAge = 1;

  nodeCount = 0;
  searchDeadline = t0 + options.timeLimitMs;
  // 给调度/消息传输留出余量，避免正常 Worker 往返被误判为超时
  searchWallDeadline = Date.now() + options.timeLimitMs + 250;
  searchAborted = false;

  const tsMaxDepth = options.maxDepth <= 0 ? 6 : options.maxDepth;
  const requestedRank = options.rankedCount ? Math.min(options.rankedCount, 3) : 1;
  const multiPv = Math.min(Math.max(options.multiPv || 1, requestedRank), legalMoves.length);
  let completedDepth = 1;
  let rootResults: { move: number; scoreSide: number; exact: boolean }[] = legalMoves.map((m) => ({
    move: m,
    scoreSide: 0,
    exact: false,
  }));

  const [rootHi, rootLo] = computeHash(board, side);
  const rootProbe = probeTt(rootHi, rootLo);

  for (let depth = 1; depth <= tsMaxDepth; depth++) {
    const iterResults: { move: number; scoreSide: number; exact: boolean }[] = [];
    let abortedThisDepth = false;

    const ordered = rootResults.map((r) => r.move);
    if (depth === 1) {
      orderMoves(board, ordered, rootProbe.move, 0);
    }

    const prevBestScore = rootResults[0]?.scoreSide ?? 0;
    const useAspiration = multiPv === 1 && depth >= 3 && Math.abs(prevBestScore) < 20000;
    let rootCutoffAlpha = -30000;

    for (let i = 0; i < ordered.length; i++) {
      const m = ordered[i];
      const from = m >> 8;
      const to = m & 0xff;
      const moving = board[from];
      const cap = board[to];

      board[to] = moving;
      board[from] = EMPTY;

      const movIdx = (moving + 7) * 90;
      let nextHi = (rootHi ^ ZOBRIST_HI[movIdx + from] ^ ZOBRIST_HI[movIdx + to] ^ ZOBRIST_TURN_HI) >>> 0;
      let nextLo = (rootLo ^ ZOBRIST_LO[movIdx + from] ^ ZOBRIST_LO[movIdx + to] ^ ZOBRIST_TURN_LO) >>> 0;
      if (cap !== 0) {
        const capIdx = (cap + 7) * 90 + to;
        nextHi = (nextHi ^ ZOBRIST_HI[capIdx]) >>> 0;
        nextLo = (nextLo ^ ZOBRIST_LO[capIdx]) >>> 0;
      }

      let score: number;
      let exact = true;
      if (i === 0 && useAspiration) {
        const aspAlpha = prevBestScore - 48;
        const aspBeta = prevBestScore + 48;
        score = -alphaBeta(board, -side, depth - 1, -aspBeta, -aspAlpha, 1, nextHi, nextLo);
        if (!searchAborted && (score <= aspAlpha || score >= aspBeta)) {
          score = -alphaBeta(board, -side, depth - 1, -30000, 30000, 1, nextHi, nextLo);
        }
      } else if (i < multiPv) {
        score = -alphaBeta(board, -side, depth - 1, -30000, 30000, 1, nextHi, nextLo);
      } else {
        // Principal Variation Search null-window cutoff for moves outside current top-K
        score = -alphaBeta(board, -side, depth - 1, -rootCutoffAlpha - 1, -rootCutoffAlpha, 1, nextHi, nextLo);
        if (!searchAborted && score > rootCutoffAlpha) {
          score = -alphaBeta(board, -side, depth - 1, -30000, -rootCutoffAlpha, 1, nextHi, nextLo);
        } else {
          // 空窗 fail-low 仅代表上界 (<= rootCutoffAlpha)，绝不能当作精确分参与平分抽选
          exact = false;
        }
      }

      board[from] = moving;
      board[to] = cap;

      if (searchAborted) {
        abortedThisDepth = true;
        break;
      }
      iterResults.push({ move: m, scoreSide: score, exact });

      if (multiPv === 1) {
        if (exact && score > rootCutoffAlpha) rootCutoffAlpha = score;
      } else if (iterResults.length >= multiPv) {
        // Maintain the K-th highest exact score as the Multi-PV cutoff bound
        const exactScores = iterResults
          .filter((r) => r.exact)
          .map((r) => r.scoreSide)
          .sort((a, b) => b - a);
        if (exactScores.length >= multiPv) {
          rootCutoffAlpha = exactScores[multiPv - 1];
        }
      }
    }

    if (abortedThisDepth) break;
    iterResults.sort((a, b) => {
      if (a.exact !== b.exact) return a.exact ? -1 : 1;
      return b.scoreSide - a.scoreSide;
    });
    rootResults = iterResults;
    completedDepth = depth;
    storeTt(rootHi, rootLo, depth, 0, rootResults[0].scoreSide, 1, rootResults[0].move);

    if (Math.abs(rootResults[0].scoreSide) > 25000) break;
  }

  const topScoreSide = rootResults[0].scoreSide;
  const topScoreRed = side === 1 ? topScoreSide : -topScoreSide;

  // Estimate opponent's immediate threat (null-move 2-ply look)
  const threatMoveIccs = estimateThreatMoveIccs(board, side);

  const wantPvs = Math.min(options.multiPv || 1, rootResults.length);
  const pvs = rootResults.slice(0, wantPvs).map((r, idx) => {
    const cpRed = side === 1 ? r.scoreSide : -r.scoreSide;
    return {
      rank: idx + 1,
      scoreCp: cpRed,
      winRateRed: scoreToWinRateRed(cpRed),
      movesIccs: extractPv(board, side, r.move, 6),
    };
  });

  const mateIn =
    Math.abs(topScoreSide) > 25000 ? Math.max(1, Math.ceil((29000 - Math.abs(topScoreSide)) / 2)) : null;

  const exactRanked = rootResults.filter((r) => r.exact);
  const safeRanked = exactRanked.length > 0 ? exactRanked : [rootResults[0]];

  return {
    fen,
    depth: completedDepth,
    nodes: nodeCount,
    timeMs: Math.round(nowMs() - t0),
    scoreCp: topScoreRed,
    winRateRed: scoreToWinRateRed(topScoreRed),
    bestMoveIccs: moveToIccs(rootResults[0].move),
    threatMoveIccs,
    pvs,
    mateIn,
    rankedMoves: safeRanked.slice(0, 6).map((r) => ({
      iccs: moveToIccs(r.move),
      scoreSide: r.scoreSide,
    })),
    engineBackend: 'ts',
  };
}
