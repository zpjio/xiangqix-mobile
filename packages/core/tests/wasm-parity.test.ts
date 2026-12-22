import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  adjudicateHistoryStrict,
  canonicalZobristKeys,
  formatChineseMove,
  formatWxfStandard,
  getLegalMovesUci,
  iccsToCoords,
  parseChineseMove,
  parseFen,
  STANDARD_FEN,
  validateSetupStrict,
} from '../src';

interface WasmMemoryLike {
  buffer: ArrayBuffer;
}

interface XqWasmExports {
  memory: WasmMemoryLike;
  xq_wasm_abi_version: () => number;
  xq_wasm_alloc: (len: number) => number;
  xq_wasm_dealloc: (ptr: number, len: number) => void;
  xq_wasm_call: (opPtr: number, opLen: number, reqPtr: number, reqLen: number) => bigint;
}

interface WasmGlobalLike {
  instantiate(
    bytes: Uint8Array,
    imports: Record<string, unknown>
  ): Promise<{ instance: { exports: unknown } }>;
}

const WASM_CANDIDATES = [
  path.resolve(__dirname, '../../../../xiangqix/apps/desktop/public/xq_wasm.wasm'),
];

const wasmPath = WASM_CANDIDATES.find((p) => fs.existsSync(p));
let wasmExports: XqWasmExports | null = null;

function callWasm<T extends { ok: boolean }>(op: string, payload: unknown): T {
  if (!wasmExports) throw new Error('xq_wasm not initialized');
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const opBytes = enc.encode(op);
  const reqBytes = enc.encode(JSON.stringify(payload));
  const opPtr = wasmExports.xq_wasm_alloc(opBytes.length);
  const reqPtr = wasmExports.xq_wasm_alloc(reqBytes.length);
  try {
    new Uint8Array(wasmExports.memory.buffer, opPtr, opBytes.length).set(opBytes);
    new Uint8Array(wasmExports.memory.buffer, reqPtr, reqBytes.length).set(reqBytes);
    const packed = wasmExports.xq_wasm_call(opPtr, opBytes.length, reqPtr, reqBytes.length);
    const outPtr = Number((packed >> 32n) & 0xffffffffn);
    const outLen = Number(packed & 0xffffffffn);
    try {
      const jsonStr = dec.decode(new Uint8Array(wasmExports.memory.buffer, outPtr, outLen));
      return JSON.parse(jsonStr) as T;
    } finally {
      wasmExports.xq_wasm_dealloc(outPtr, outLen);
    }
  } finally {
    wasmExports.xq_wasm_dealloc(opPtr, opBytes.length);
    wasmExports.xq_wasm_dealloc(reqPtr, reqBytes.length);
  }
}

// 兄弟仓库 xiangqix 的 xq_wasm.wasm 只在本地工作区存在；CI 仅 checkout 本仓库时跳过，
// 避免 beforeAll 直接抛错把整个测试套件判为失败。
describe.skipIf(!wasmPath)('Rust xq_wasm.wasm Golden Oracle 对拍校验', () => {
  beforeAll(async () => {
    expect(wasmPath).toBeTruthy();
    const bytes = fs.readFileSync(wasmPath!);
    const wasmApi = (globalThis as unknown as { WebAssembly: WasmGlobalLike }).WebAssembly;
    // ABI 4 的 xq_wasm 内嵌 xiangqix-engine wasm ABI 4，搜索循环会轮询宿主时钟，
    // 缺少 env.xiangqix_now_ms 会导致实例化直接失败。
    const { instance } = await wasmApi.instantiate(bytes, {
      env: { xiangqix_now_ms: () => performance.now() },
    });
    wasmExports = instance.exports as unknown as XqWasmExports;
    // 门禁：陈旧产物（ABI 3 及更早）没有该导出或版本不符时立刻失败，
    // 否则对拍会在错误的接口面上“通过”。
    expect(wasmExports.xq_wasm_abi_version()).toBe(4);
  });

  const TEST_FENS = [
    STANDARD_FEN,
    'r1bakab1r/9/1cn2c1n1/p1p1p1p1p/9/2P6/P3P1P1P/1CN1C2N1/9/R1BAKAB1R w - - 0 5',
    '4ka3/R8/9/3R5/9/9/9/9/9/5K3 w - - 0 1',
    '3k5/9/3K5/9/9/9/9/9/9/R8 w - - 0 1',
    '4k4/9/9/9/9/9/9/9/4P4/4K4 b - - 0 1',
    '2b1k4/4a4/4ba3/9/9/9/9/4B4/4A4/4K4 w - - 0 1',
    '4k4/9/4P4/4P4/4P4/9/9/9/9/4K4 w - - 0 1', // 同纵线三兵
    '4k4/9/2R6/2R6/9/9/9/9/9/4K4 w - - 0 1', // 同纵线双车
  ];

  it('legal_moves 与 Rust xq_rules 100% 集合一致', () => {
    for (const fen of TEST_FENS) {
      const wasmRes = callWasm<{ ok: boolean; moves: string[] }>('legal_moves', { fen });
      expect(wasmRes.ok).toBe(true);
      const tsMoves = getLegalMovesUci(fen).sort();
      const rustMoves = [...wasmRes.moves].sort();
      expect(tsMoves).toEqual(rustMoves);
    }
  });

  it('validate_setup 与 Rust xq_rules 100% 一致', () => {
    const setupCases = [
      STANDARD_FEN,
      '4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1', // 将帅照面
      '4k4/9/9/9/9/9/9/9/9/9 w - - 0 1', // 缺帅
      '4k4/9/9/9/9/9/9/9/4R4/4K4 w - - 0 1', // 非行棋方黑将被红车照将
      '4k4/9/9/9/9/9/9/9/4P4/4K4 w - - 0 1', // 底二线兵
      '4k4/9/9/9/9/9/1P7/9/9/4K4 w - - 0 1', // 未过河兵在偶数路
      '4k4/9/9/9/9/9/9/9/4B4/4K4 w - - 0 1', // 错位相
      '4k4/9/9/9/9/9/9/4RRRRR/9/4K4 w - - 0 1', // 超编五车
    ];

    for (const fen of setupCases) {
      const wasmRes = callWasm<{
        ok: boolean;
        valid: boolean;
        hasBothGenerals: boolean;
        generalsFacing: boolean;
        inactiveCampInCheck?: string;
        redCheck: boolean;
        blackCheck: boolean;
      }>('validate_setup', { fen });
      expect(wasmRes.ok).toBe(true);
      const tsRes = validateSetupStrict(fen);
      expect(tsRes.valid).toBe(wasmRes.valid);
      expect(tsRes.hasBothGenerals).toBe(wasmRes.hasBothGenerals);
      expect(tsRes.generalsFacing).toBe(wasmRes.generalsFacing);
      expect(tsRes.inactiveCampInCheck).toBe(wasmRes.inactiveCampInCheck);
      expect(tsRes.redCheck).toBe(wasmRes.redCheck);
      expect(tsRes.blackCheck).toBe(wasmRes.blackCheck);
    }
  });

  it('format_wxf 与 parse_wxf 与 Rust xq_rules 一致', () => {
    const wxfCases: Array<{ fen: string; uci: string }> = [
      { fen: STANDARD_FEN, uci: 'h2e2' },
      { fen: STANDARD_FEN, uci: 'h0g2' },
      { fen: STANDARD_FEN, uci: 'g0e2' },
      { fen: '4k4/9/2R6/2R6/9/9/9/9/9/5K3 w - - 0 1', uci: 'c7c8' }, // 前车进一
      { fen: '4k4/9/2R6/2R6/9/9/9/9/9/5K3 w - - 0 1', uci: 'c6c5' }, // 后车退一
      { fen: '4k4/9/4P4/4P4/4P4/9/9/9/9/4K4 w - - 0 1', uci: 'e7e8' }, // 前兵进一
      { fen: '4k4/9/4P4/4P4/4P4/9/9/9/9/4K4 w - - 0 1', uci: 'e6d6' }, // 中兵平六
    ];

    for (const item of wxfCases) {
      const wasmWxf = callWasm<{ ok: boolean; wxf: string }>('format_wxf', item);
      expect(wasmWxf.ok).toBe(true);

      const { board, turn } = parseFen(item.fen);
      const coords = iccsToCoords(item.uci)!;
      const tsWxfStd = formatWxfStandard(board, coords.fromRow, coords.fromCol, coords.toRow, coords.toCol);
      const tsWxfDisplay = formatChineseMove(board, coords.fromRow, coords.fromCol, coords.toRow, coords.toCol);
      expect(tsWxfStd).toBe(wasmWxf.wxf);

      const wasmParsed = callWasm<{ ok: boolean; uci: string }>('parse_wxf', {
        fen: item.fen,
        token: tsWxfDisplay,
      });
      expect(wasmParsed.ok).toBe(true);
      expect(wasmParsed.uci).toBe(item.uci);

      const tsParsed = parseChineseMove(board, turn, wasmWxf.wxf);
      expect(tsParsed).toEqual(coords);
    }
  });

  it('adjudicate_history（长将违例 & 重复局面）与 Rust xq_rules 一致', () => {
    const cases = [
      {
        startFen: '4ka3/R8/9/3R5/9/9/9/9/9/5K3 w - - 0 1',
        movesUci: ['d6e6', 'e9d9', 'e6d6', 'd9e9', 'd6e6', 'e9d9', 'e6d6', 'd9e9'],
      },
      {
        startFen: '3k5/9/9/9/9/9/9/9/R8/5K3 w - - 0 1',
        movesUci: ['a1b1', 'd9e9', 'b1a1', 'e9d9', 'a1b1', 'd9e9', 'b1a1', 'e9d9'],
      },
    ];

    for (const c of cases) {
      const wasmRes = callWasm<{
        ok: boolean;
        repetitionCount: number;
        isThreefoldRepetition: boolean;
        perpetualCheckViolator?: string;
        naturalHalfmoves: number;
        isDrawBy60Moves: boolean;
        insufficientMaterial: boolean;
      }>('adjudicate_history', c);
      expect(wasmRes.ok).toBe(true);
      const tsRes = adjudicateHistoryStrict(c.startFen, c.movesUci);
      expect(tsRes.repetitionCount).toBe(wasmRes.repetitionCount);
      expect(tsRes.isThreefoldRepetition).toBe(wasmRes.isThreefoldRepetition);
      expect(tsRes.perpetualCheckViolator).toBe(wasmRes.perpetualCheckViolator);
      expect(tsRes.naturalHalfmoves).toBe(wasmRes.naturalHalfmoves);
      expect(tsRes.isDrawBy60Moves).toBe(wasmRes.isDrawBy60Moves);
      expect(tsRes.insufficientMaterial).toBe(wasmRes.insufficientMaterial);
    }
  });

  it('position_keys (64-bit Zobrist exactHex / mirrorHex) 与 Rust xq_rules 逐位一致', () => {
    for (const fen of TEST_FENS) {
      const wasmKeys = callWasm<{
        ok: boolean;
        exactHex: string;
        mirrorHex: string;
        isSymmetric: boolean;
      }>('position_keys', { fen });
      expect(wasmKeys.ok).toBe(true);
      const tsKeys = canonicalZobristKeys(fen);
      expect(tsKeys.exactHex).toBe(wasmKeys.exactHex);
      expect(tsKeys.mirrorHex).toBe(wasmKeys.mirrorHex);
      expect(tsKeys.isSymmetric).toBe(wasmKeys.isSymmetric);
    }
  });
});
