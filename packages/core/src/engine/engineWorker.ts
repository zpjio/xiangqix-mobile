import type { EngineWorkerInboundMessage, EngineWorkerOutboundMessage } from "./engineProtocol";
import { getEngineBackendKind, getNnueBackend } from "./nnueBackend";
import {
  EMPTY,
  computeHash,
  isInCheck,
  parseFenFast,
  sameSide,
} from "./engineBoard";
import { BOOK_MAP } from "./engineBook";
import { evaluateBoard } from "./engineEvaluation";
import { searchPosition } from "./engineSearch";

export interface DifficultySearchProfile {
  skill: number;
  wasmDepth: number;
  tsDepth: number;
  timeLimitMs: number;
  bookProb: number;
  bookMaxPly: number;
  randomnessCp: number;
  rankedCount: number;
}

/**
 * 精细化 12 级棋力配置（基于 WASM 原生 skill 0..20 实测节点梯度校准）：
 * - am-1..pro-2：skill 2 → 19 阶梯递增，保持平滑 Elo 跨度与开局库变化；
 * - pro-3：唯一 skill=20 全力无削弱档，关闭手写小开局库（bookProb=0），2.8s 单 PV 纯权重直算，
 *   完整释放移动端 NNUE 默认权重（xiangqix_v6_0_small.xqnn）的真实棋力上限。
 */
export function resolveDifficultySearchProfile(diff: string): DifficultySearchProfile {
  switch (diff) {
    case 'am-1':
    case 'novice':
      return { skill: 2, wasmDepth: 3, tsDepth: 2, timeLimitMs: 180, bookProb: 0.25, bookMaxPly: 4, randomnessCp: 140, rankedCount: 3 };
    case 'am-2':
    case 'beginner':
      return { skill: 4, wasmDepth: 4, tsDepth: 3, timeLimitMs: 250, bookProb: 0.35, bookMaxPly: 6, randomnessCp: 100, rankedCount: 3 };
    case 'am-3':
    case 'casual':
      return { skill: 6, wasmDepth: 0, tsDepth: 3, timeLimitMs: 320, bookProb: 0.6, bookMaxPly: 6, randomnessCp: 55, rankedCount: 3 };
    case 'am-4':
    case 'amateur':
      return { skill: 8, wasmDepth: 0, tsDepth: 4, timeLimitMs: 420, bookProb: 0.7, bookMaxPly: 8, randomnessCp: 35, rankedCount: 3 };
    case 'am-5':
    case 'club':
      return { skill: 10, wasmDepth: 0, tsDepth: 4, timeLimitMs: 520, bookProb: 0.8, bookMaxPly: 10, randomnessCp: 20, rankedCount: 2 };
    case 'am-6':
    case 'advanced':
      return { skill: 12, wasmDepth: 0, tsDepth: 5, timeLimitMs: 650, bookProb: 0.9, bookMaxPly: 10, randomnessCp: 0, rankedCount: 1 };
    case 'am-7':
      return { skill: 14, wasmDepth: 0, tsDepth: 5, timeLimitMs: 800, bookProb: 1, bookMaxPly: 12, randomnessCp: 0, rankedCount: 1 };
    case 'am-8':
    case 'provincial':
      return { skill: 15, wasmDepth: 0, tsDepth: 5, timeLimitMs: 950, bookProb: 1, bookMaxPly: 12, randomnessCp: 0, rankedCount: 1 };
    case 'am-9':
      return { skill: 16, wasmDepth: 0, tsDepth: 6, timeLimitMs: 1150, bookProb: 1, bookMaxPly: 12, randomnessCp: 0, rankedCount: 1 };
    case 'pro-1':
      return { skill: 17, wasmDepth: 0, tsDepth: 6, timeLimitMs: 1350, bookProb: 1, bookMaxPly: 12, randomnessCp: 0, rankedCount: 1 };
    case 'pro-2':
      return { skill: 19, wasmDepth: 0, tsDepth: 6, timeLimitMs: 1700, bookProb: 0.85, bookMaxPly: 10, randomnessCp: 0, rankedCount: 1 };
    case 'pro-3':
    default:
      return { skill: 20, wasmDepth: 0, tsDepth: 6, timeLimitMs: 2800, bookProb: 0, bookMaxPly: 0, randomnessCp: 0, rankedCount: 1 };
  }
}

export function handleEngineWorkerMessage(
  msg: EngineWorkerInboundMessage,
  postMessage: (payload: EngineWorkerOutboundMessage) => void
): void {
  if (!msg || !msg.type) return;

  // 握手探针：小程序 Worker 在脚本初始化完成前可能丢弃首批消息，主线程据此确认 Worker 已就绪
  if (msg.type === 'ping') {
    postMessage({ type: 'pong', requestId: msg.requestId });
    return;
  }

  // 新对局重置：清空 WASM 置换表并解除任何潜在限力状态，避免跨局/跨难度缓存污染
  if (msg.type === 'newGame') {
    const backend = getNnueBackend();
    if (backend) {
      try {
        backend.clearHash();
        backend.setLimitStrength(false, 2800);
      } catch {
        // ignore
      }
    }
    return;
  }

  const hadWasmBefore = getNnueBackend() !== null;
  const notifyIfWasmDropped = () => {
    if (hadWasmBefore && getNnueBackend() === null) {
      postMessage({
        type: 'nnueStatus',
        requestId: -2,
        status: {
          state: 'failed',
          backend: 'ts',
          reason: 'wasm-runtime-error',
          updatedAt: Date.now(),
        },
      });
    }
  };

  if (msg.type === 'analyze') {
    const fen = msg.fen || "";
    const res = searchPosition(fen, {
      maxDepth: msg.maxDepth ?? 4,
      timeLimitMs: msg.timeLimitMs ?? 450,
      multiPv: msg.multiPv ?? 3,
    });
    notifyIfWasmDropped();
    postMessage({ type: 'analyzeResult', requestId: msg.requestId, result: res, engineBackend: res.engineBackend });
  } else if (msg.type === 'playMove') {
    const diff = msg.difficulty as string;
    const profile = resolveDifficultySearchProfile(diff || 'am-3');
    const recentFens: string[] = Array.isArray(msg.recentFens) ? msg.recentFens : [];

    // 优先查紧凑开局库（按棋力决定采用率与覆盖深度）
    const { board: rootBoardForBook, side: rootSideForBook } = parseFenFast(msg.fen || "");
    const [bookHi, bookLo] = computeHash(rootBoardForBook, rootSideForBook);
    const bookEntry = BOOK_MAP.get(`${bookHi}:${bookLo}`);
    if (bookEntry && bookEntry.moves.length > 0) {
      const allowBook =
        bookEntry.ply < profile.bookMaxPly && (profile.bookProb >= 1 || Math.random() < profile.bookProb);

      if (allowBook) {
        const recentKeys = new Set<string>();
        for (const rf of recentFens) {
          const parsedRf = parseFenFast(rf);
          const [rHi, rLo] = computeHash(parsedRf.board, parsedRf.side);
          recentKeys.add(`${rHi}:${rLo}`);
        }
        const files = 'abcdefghi';
        const candidates = bookEntry.moves.filter((iccs) => {
          const fc = files.indexOf(iccs[0]);
          const fr = 9 - Number(iccs[1]);
          const tc = files.indexOf(iccs[2]);
          const tr = 9 - Number(iccs[3]);
          const fromIdx = fr * 9 + fc;
          const toIdx = tr * 9 + tc;
          const moving = rootBoardForBook[fromIdx];
          if (!sameSide(moving, rootSideForBook)) return false;
          const cap = rootBoardForBook[toIdx];
          if (cap !== 0 && sameSide(cap, rootSideForBook)) return false;
          rootBoardForBook[toIdx] = moving;
          rootBoardForBook[fromIdx] = EMPTY;
          const illegal = isInCheck(rootBoardForBook, rootSideForBook);
          const [nHi, nLo] = computeHash(rootBoardForBook, -rootSideForBook);
          rootBoardForBook[fromIdx] = moving;
          rootBoardForBook[toIdx] = cap;
          return !illegal && !recentKeys.has(`${nHi}:${nLo}`);
        });

        if (candidates.length > 0) {
          const picked = candidates[Math.floor(Math.random() * candidates.length)];
          const staticScoreRed = evaluateBoard(rootBoardForBook, 1);
          postMessage({
            type: 'playMoveResult',
            requestId: msg.requestId,
            iccs: picked,
            scoreCp: staticScoreRed,
            fromBook: true,
            engineBackend: getEngineBackendKind(),
          });
          return;
        }
      }
    }

    const nnueBackend = getNnueBackend();
    const usingWasm = nnueBackend !== null;
    if (nnueBackend) {
      try {
        // 确保原生 limit_strength 不残留干扰；由 skill(0..20) 与时间预算统一控力
        nnueBackend.setLimitStrength(false, 2800);
      } catch {
        // ignore
      }
    }
    const cfg = {
      maxDepth: usingWasm ? profile.wasmDepth : profile.tsDepth,
      timeLimitMs: profile.timeLimitMs,
    };

    // 主线程兜底路径会传入更小的时间预算，避免阻塞 UI 线程
    if (typeof msg.timeLimitMs === 'number' && msg.timeLimitMs > 0) {
      cfg.timeLimitMs = Math.min(cfg.timeLimitMs, msg.timeLimitMs);
    }

    let res = searchPosition(msg.fen || "", {
      ...cfg,
      multiPv: 1,
      rankedCount: profile.rankedCount,
      skill: profile.skill,
    });
    notifyIfWasmDropped();
    let ranked = res.rankedMoves || [];

    // 若近期存在重复局面：仅当最佳着可能触发重复/长将时，才对候选着做重复罚分或补算避重着
    if (recentFens.length >= 2) {
      const repCountMap = new Map<string, number>();
      for (const rf of recentFens) {
        const parsedRf = parseFenFast(rf);
        const [rHi, rLo] = computeHash(parsedRf.board, parsedRf.side);
        const key = `${rHi}:${rLo}`;
        repCountMap.set(key, (repCountMap.get(key) || 0) + 1);
      }

      const { board: rootBoard, side: rootSide } = parseFenFast(msg.fen || "");
      const checkRepOcc = (iccs: string): { occ: number; givesCheck: boolean } => {
        const files = 'abcdefghi';
        const fc = files.indexOf(iccs[0]);
        const fr = 9 - Number(iccs[1]);
        const tc = files.indexOf(iccs[2]);
        const tr = 9 - Number(iccs[3]);
        const fromIdx = fr * 9 + fc;
        const toIdx = tr * 9 + tc;
        const moving = rootBoard[fromIdx];
        const cap = rootBoard[toIdx];
        rootBoard[toIdx] = moving;
        rootBoard[fromIdx] = EMPTY;
        const givesCheck = isInCheck(rootBoard, -rootSide);
        const [nHi, nLo] = computeHash(rootBoard, -rootSide);
        const occ = repCountMap.get(`${nHi}:${nLo}`) || 0;
        rootBoard[fromIdx] = moving;
        rootBoard[toIdx] = cap;
        return { occ, givesCheck };
      };

      const topIccs = ranked[0]?.iccs || res.bestMoveIccs;
      if (topIccs && ranked.length <= 1) {
        const { occ } = checkRepOcc(topIccs);
        if (occ >= 1) {
          // 仅在真的撞上重复局面时补搜前 3 手以避重，平时不浪费算力在 MultiPV 上
          const altRes = searchPosition(msg.fen || "", {
            maxDepth: cfg.maxDepth,
            timeLimitMs: Math.min(450, cfg.timeLimitMs),
            multiPv: 1,
            rankedCount: 3,
            skill: profile.skill,
          });
          notifyIfWasmDropped();
          if (altRes.rankedMoves && altRes.rankedMoves.length > 1) {
            res = altRes;
            ranked = altRes.rankedMoves;
          }
        }
      }

      if (ranked.length > 1) {
        ranked = ranked
          .map((r) => {
            const { occ, givesCheck } = checkRepOcc(r.iccs);
            let adjusted = r.scoreSide;
            if (occ >= 2) {
              if (givesCheck) adjusted -= 25000;
              else if (r.scoreSide > 20) adjusted -= 420;
            } else if (occ === 1 && givesCheck && r.scoreSide > -120) {
              adjusted -= 95;
            }
            return { iccs: r.iccs, scoreSide: adjusted };
          })
          .sort((a, b) => b.scoreSide - a.scoreSide);
      }
    }

    let chosenIccs = ranked[0]?.iccs || res.bestMoveIccs;

    if (ranked.length > 1 && profile.randomnessCp > 0) {
      const best = ranked[0].scoreSide;
      const pool = ranked.filter((r) => best - r.scoreSide <= profile.randomnessCp);
      if (pool.length > 0) {
        chosenIccs = pool[Math.floor(Math.random() * pool.length)].iccs;
      }
    }

    postMessage({
      type: 'playMoveResult',
      requestId: msg.requestId,
      iccs: chosenIccs,
      scoreCp: res.scoreCp,
      depth: res.depth,
      nodes: res.nodes,
      timeMs: res.timeMs,
      fromBook: false,
      engineBackend: res.engineBackend || getEngineBackendKind(),
    });
  } else if (msg.type === 'reviewGame') {
    const fens: string[] = msg.fens || [];
    const results: { plyIndex: number; scoreCp: number; winRateRed: number; bestMoveIccs: string | null }[] = [];

    // Stage 1: Fast full-game baseline scan
    for (let i = 0; i < fens.length; i++) {
      const res = searchPosition(fens[i], { maxDepth: 3, timeLimitMs: 70, multiPv: 1 });
      results.push({
        plyIndex: i,
        scoreCp: res.scoreCp,
        winRateRed: res.winRateRed,
        bestMoveIccs: res.bestMoveIccs,
      });
      postMessage({
        type: 'reviewProgress',
        requestId: msg.requestId,
        completed: i + 1,
        total: fens.length,
      });
    }

    // Stage 2: Deep verification pass on top critical swing positions (|Δcp| >= 130)
    const swingPairs: { idx: number; swing: number }[] = [];
    for (let i = 1; i < results.length; i++) {
      const prevCp = results[i - 1].scoreCp;
      const curCp = results[i].scoreCp;
      if (Math.abs(prevCp) > 24000 && Math.abs(curCp) > 24000) continue;
      const swing = Math.abs(curCp - prevCp);
      if (swing >= 130) {
        swingPairs.push({ idx: i, swing });
      }
    }
    swingPairs.sort((a, b) => b.swing - a.swing);

    const deepTargets = new Set<number>();
    for (const sp of swingPairs.slice(0, 5)) {
      deepTargets.add(sp.idx - 1);
      deepTargets.add(sp.idx);
    }

    const deepList = Array.from(deepTargets).sort((a, b) => a - b);
    if (deepList.length > 0) {
      const grandTotal = fens.length + deepList.length;
      for (let k = 0; k < deepList.length; k++) {
        const plyIdx = deepList[k];
        const deepRes = searchPosition(fens[plyIdx], { maxDepth: 5, timeLimitMs: 180, multiPv: 1 });
        results[plyIdx] = {
          plyIndex: plyIdx,
          scoreCp: deepRes.scoreCp,
          winRateRed: deepRes.winRateRed,
          bestMoveIccs: deepRes.bestMoveIccs,
        };
        postMessage({
          type: 'reviewProgress',
          requestId: msg.requestId,
          completed: fens.length + k + 1,
          total: grandTotal,
        });
      }
    }

    postMessage({
      type: 'reviewResult',
      requestId: msg.requestId,
      results,
    });
  }
}
