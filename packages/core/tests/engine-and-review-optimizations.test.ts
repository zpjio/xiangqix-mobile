import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getEngineBackendKind,
  installNnueBackend,
  NnueWasmBackend,
  nnueWasmImports,
  resolveDifficultySearchProfile,
  searchPosition,
  type NnueWasmExports,
} from '../src/engine/xiangqiEngineCore';
import { explainBestMove, pickReviewLandingPly } from '../src/radar';
import type { EngineEvaluation, MoveRecord } from '../src/types/xiangqi';

const wasmPath = path.resolve(__dirname, '../../app/engine-assets/xiangqix_engine.wasm');
const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

describe('Engine strength & 3-tier fallback', () => {
  it('maps 12 difficulty levels with monotonic skill and single-PV for am-6..pro-3', () => {
    const levels = ['am-1', 'am-2', 'am-3', 'am-4', 'am-5', 'am-6', 'am-7', 'am-8', 'am-9', 'pro-1', 'pro-2', 'pro-3'];
    const profiles = levels.map((l) => resolveDifficultySearchProfile(l));
    for (let i = 1; i < profiles.length; i++) {
      expect(profiles[i].skill).toBeGreaterThanOrEqual(profiles[i - 1].skill);
      expect(profiles[i].timeLimitMs).toBeGreaterThanOrEqual(profiles[i - 1].timeLimitMs);
    }
    expect(resolveDifficultySearchProfile('am-6').rankedCount).toBe(1);
    expect(resolveDifficultySearchProfile('am-6').randomnessCp).toBe(0);
    expect(resolveDifficultySearchProfile('pro-2').skill).toBeLessThan(20);
    expect(resolveDifficultySearchProfile('pro-3').rankedCount).toBe(1);
    expect(resolveDifficultySearchProfile('pro-3').skill).toBe(20);
    expect(resolveDifficultySearchProfile('pro-3').wasmDepth).toBe(0);
    expect(resolveDifficultySearchProfile('pro-3').bookProb).toBe(0);
    expect(resolveDifficultySearchProfile('pro-3').randomnessCp).toBe(0);
    expect(resolveDifficultySearchProfile('pro-3').timeLimitMs).toBeGreaterThanOrEqual(2500);
  });

  it('TS engine does not let fail-low blunders tie the best move in rankedMoves', () => {
    installNnueBackend(null);
    // 红方有明显吃黑车先手，绝不能把送车着法排成与最佳着同分
    const fen = '4k4/9/9/4r4/9/9/9/4R4/9/4K4 w - - 0 1';
    const res = searchPosition(fen, { maxDepth: 3, timeLimitMs: 300, multiPv: 1, rankedCount: 1 });
    expect(res.engineBackend).toBe('ts');
    expect(res.bestMoveIccs).toBe('e2e6');
    expect(res.rankedMoves?.length).toBe(1);
    expect(res.rankedMoves?.[0].iccs).toBe('e2e6');
  });

  it('activates WASM-HCE tier even before NNUE weights are loaded', async () => {
    const wa = (globalThis as unknown as {
      WebAssembly: {
        instantiate(bytes: Uint8Array, imports: object): Promise<{ instance: { exports: unknown } }>;
      };
    }).WebAssembly;
    const { instance } = await wa.instantiate(fs.readFileSync(wasmPath), nnueWasmImports());
    const backend = new NnueWasmBackend(instance.exports as NnueWasmExports, 8);
    expect(backend.isReady).toBe(true);
    expect(backend.nnueActive).toBe(false);

    installNnueBackend(backend);
    try {
      expect(getEngineBackendKind()).toBe('wasm-hce');
      const res = searchPosition(START, { maxDepth: 4, timeLimitMs: 250, multiPv: 1 });
      expect(res.engineBackend).toBe('wasm-hce');
      expect(res.bestMoveIccs).toMatch(/^[a-i][0-9][a-i][0-9]$/);
    } finally {
      installNnueBackend(null);
    }
  });
});

describe('explainBestMove', () => {
  it('explains forced checkmate clearly', () => {
    const fen = '4k4/4a4/9/4R4/9/9/9/4C4/4A4/4K4 w - - 0 1';
    const evalMock: EngineEvaluation = {
      fen,
      depth: 8,
      nodes: 12000,
      timeMs: 80,
      scoreCp: 29000,
      winRateRed: 100,
      bestMoveIccs: 'e6e8',
      bestMoveNotation: '车五进二',
      threatMoveIccs: null,
      threatMoveNotation: null,
      mateIn: 2,
      pvs: [
        {
          rank: 1,
          scoreCp: 29000,
          winRateRed: 100,
          movesIccs: ['e6e8'],
          movesNotation: ['车五进二'],
        },
      ],
    };
    const exp = explainBestMove({ fen, evaluation: evalMock });
    expect(exp).not.toBeNull();
    expect(exp?.kind).toBe('mate');
    expect(exp?.tags).toContain('强制绝杀');
    expect(exp?.headline).toContain('2 步强制绝杀');
  });

  it('explains material gain along PV and unique move gap', () => {
    const fen = '4k4/9/9/4r4/9/9/9/4R4/9/4K4 w - - 0 1';
    const evalMock: EngineEvaluation = {
      fen,
      depth: 6,
      nodes: 8000,
      timeMs: 50,
      scoreCp: 950,
      winRateRed: 95,
      bestMoveIccs: 'e2e6',
      bestMoveNotation: '车五进四',
      threatMoveIccs: null,
      threatMoveNotation: null,
      mateIn: null,
      pvs: [
        {
          rank: 1,
          scoreCp: 950,
          winRateRed: 95,
          movesIccs: ['e2e6'],
          movesNotation: ['车五进四'],
        },
        {
          rank: 2,
          scoreCp: 0,
          winRateRed: 50,
          movesIccs: 'e2d2'.split(' '),
          movesNotation: ['车五平六', '车5退1'],
        },
      ],
    };
    const exp = explainBestMove({ fen, evaluation: evalMock });
    expect(exp).not.toBeNull();
    expect(exp?.tags.some((t) => t.includes('车'))).toBe(true);
    expect(exp?.detail).toContain('车五平六');
  });

  it('does not duplicate PV inside detail for positional moves', () => {
    const fen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
    const evalMock: EngineEvaluation = {
      fen,
      depth: 8,
      nodes: 15000,
      timeMs: 60,
      scoreCp: 25,
      winRateRed: 52,
      bestMoveIccs: 'h2e2',
      bestMoveNotation: '炮二平五',
      threatMoveIccs: null,
      threatMoveNotation: null,
      mateIn: null,
      pvs: [
        {
          rank: 1,
          scoreCp: 25,
          winRateRed: 52,
          movesIccs: ['h2e2', 'h9g7', 'h0g2'],
          movesNotation: ['炮二平五', '马8进7', '马二进三'],
        },
      ],
    };
    const exp = explainBestMove({ fen, evaluation: evalMock });
    expect(exp).not.toBeNull();
    expect(exp?.kind).toBe('positional');
    expect(exp?.detail).toBeUndefined();
    expect(exp?.pvNotation).toEqual(['炮二平五', '马8进7', '马二进三']);
    expect(exp?.headline).not.toMatch(/^「炮二平五」/);
  });
});

describe('pickReviewLandingPly', () => {
  const mkMove = (ply: number, camp: 'red' | 'black', quality: MoveRecord['quality'], deltaCp = 0): MoveRecord => ({
    id: `m-${ply}`,
    ply,
    camp,
    fromRow: 7,
    fromCol: 7,
    toRow: 7,
    toCol: 4,
    iccs: 'h2e2',
    notation: '炮二平五',
    captured: null,
    isCheck: false,
    fenAfter: START,
    quality,
    deltaCp,
  });

  it('lands before the human camp first blunder rather than opponent blunder', () => {
    const moves: MoveRecord[] = [
      mkMove(1, 'red', 'good', 0),
      mkMove(2, 'black', 'blunder', -500),
      mkMove(3, 'red', 'mistake', -200),
      mkMove(4, 'black', 'good', 0),
      mkMove(5, 'red', 'blunder', -450),
    ];
    const decision = pickReviewLandingPly(moves, 'red', 'first-mistake');
    expect(decision.reason).toBe('first-blunder');
    expect(decision.ply).toBe(4); // ply 5 - 1
    expect(decision.targetMove?.ply).toBe(5);
  });

  it('falls back to opening ply 0 on a clean quiet game', () => {
    const moves: MoveRecord[] = [
      mkMove(1, 'red', 'good', -5),
      mkMove(2, 'black', 'good', -10),
    ];
    const decision = pickReviewLandingPly(moves, 'red', 'first-mistake');
    expect(decision.reason).toBe('clean-game');
    expect(decision.ply).toBe(0);
  });
});
