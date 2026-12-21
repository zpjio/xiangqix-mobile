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

/** 精细化 12 级棋力配置：WASM 启用原生 skill_level(0..20) + 时间驱动深搜，高段位单 PV 发挥全算力 */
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
      return { skill: 7, wasmDepth: 0, tsDepth: 3, timeLimitMs: 320, bookProb: 0.7, bookMaxPly: 6, randomnessCp: 55, rankedCount: 3 };
    case 'am-4':
    case 'amateur':
      return { skill: 9, wasmDepth: 0, tsDepth: 4, timeLimitMs: 420, bookProb: 0.78, bookMaxPly: 8, randomnessCp: 35, rankedCount: 3 };
    case 'am-5':
    case 'club':
      return { skill: 11, wasmDepth: 0, tsDepth: 4, timeLimitMs: 520, bookProb: 0.85, bookMaxPly: 10, randomnessCp: 20, rankedCount: 2 };
    case 'am-6':
    case 'advanced':
      return { skill: 13, wasmDepth: 0, tsDepth: 5, timeLimitMs: 650, bookProb: 1, bookMaxPly: 99, randomnessCp: 10, rankedCount: 1 };
    case 'am-7':
      return { skill: 15, wasmDepth: 0, tsDepth: 5, timeLimitMs: 800, bookProb: 1, bookMaxPly: 99, randomnessCp: 8, rankedCount: 1 };
    case 'am-8':
    case 'provincial':
      return { skill: 17, wasmDepth: 0, tsDepth: 5, timeLimitMs: 950, bookProb: 1, bookMaxPly: 99, randomnessCp: 5, rankedCount: 1 };
    case 'am-9':
      return { skill: 18, wasmDepth: 0, tsDepth: 6, timeLimitMs: 1100, bookProb: 1, bookMaxPly: 99, randomnessCp: 0, rankedCount: 1 };
    case 'pro-1':
      return { skill: 19, wasmDepth: 0, tsDepth: 6, timeLimitMs: 1300, bookProb: 1, bookMaxPly: 99, randomnessCp: 0, rankedCount: 1 };
    case 'pro-2':
      return { skill: 20, wasmDepth: 0, tsDepth: 6, timeLimitMs: 1600, bookProb: 1, bookMaxPly: 99, randomnessCp: 0, rankedCount: 1 };
    case 'pro-3':
    default:
      return { skill: 20, wasmDepth: 0, tsDepth: 6, timeLimitMs: 2000, bookProb: 1, bookMaxPly: 99, randomnessCp: 0, rankedCount: 1 };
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

    const usingWasm = getNnueBackend() !== null;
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
