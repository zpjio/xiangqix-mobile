import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NNUE_NET_MANIFEST,
  NnueWasmBackend,
  sha256Hex,
  xqWasmImports,
  type XqWasmExports,
} from '../src/engine/xiangqiEngineCore';

const wasmPath = path.resolve(__dirname, '../../app/engine-assets/xiangqix_engine.wasm');
const weightsCandidates = [
  process.env.XQNN_PATH,
  path.resolve(__dirname, '../../../../xiangqix/apps/desktop/src-tauri/resources/nets', NNUE_NET_MANIFEST.file),
].filter(Boolean) as string[];
const weightsPath = weightsCandidates.find((p) => fs.existsSync(p));

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

async function newBackend(): Promise<NnueWasmBackend> {
  const wa = (globalThis as unknown as {
    WebAssembly: {
      instantiate(
        bytes: Uint8Array,
        imports: object
      ): Promise<{ instance: { exports: unknown } }>;
    };
  }).WebAssembly;
  const { instance } = await wa.instantiate(fs.readFileSync(wasmPath), xqWasmImports());
  return new NnueWasmBackend(instance.exports as XqWasmExports, 8);
}

describe('sha256Hex', () => {
  it('matches node:crypto for varied lengths', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100003]) {
      const buf = crypto.randomBytes(n);
      expect(sha256Hex(buf)).toBe(crypto.createHash('sha256').update(buf).digest('hex'));
    }
  });
});

describe('xiangqix-engine wasm backend', () => {
  it('searches with HCE before weights are loaded', async () => {
    const b = await newBackend();
    expect(b.nnueActive).toBe(false);
    const r = b.analyze(START, { depth: 4, movetimeMs: 0, multiPv: 2 });
    expect(r.bestmove).toMatch(/^[a-i][0-9][a-i][0-9]$/);
    expect(r.lines.length).toBe(2);
  });

  it('rejects corrupt weights and stays usable', async () => {
    const b = await newBackend();
    expect(() => b.loadWeights(new Uint8Array(1024))).toThrow();
    expect(b.nnueActive).toBe(false);
    expect(b.analyze(START, { depth: 2, movetimeMs: 0, multiPv: 1 }).bestmove).toBeTruthy();
  });

  it('finds mate-in-2 and rejects invalid FEN', async () => {
    const b = await newBackend();
    const r = b.analyze('4k4/4a4/9/4R4/9/9/9/4C4/4A4/4K4 w - - 0 1', { depth: 6, movetimeMs: 0, multiPv: 1 });
    expect(r.lines[0].mateIn).toBe(2);
    expect(() => b.analyze('garbage', { depth: 2, movetimeMs: 0, multiPv: 1 })).toThrow();
  });

  it.skipIf(!weightsPath)('loads pinned xiangqix_v4_0.xqnn (sha256-verified) and searches with NNUE', async () => {
    const bytes = new Uint8Array(fs.readFileSync(weightsPath!));
    expect(bytes.length).toBe(NNUE_NET_MANIFEST.bytes);
    expect(sha256Hex(bytes)).toBe(NNUE_NET_MANIFEST.sha256);
    const b = await newBackend();
    b.loadWeights(bytes);
    expect(b.nnueActive).toBe(true);
    const r = b.analyze(START, { depth: 0, movetimeMs: 300, multiPv: 1 });
    expect(r.nnue).toBe(true);
    expect(r.bestmove).toMatch(/^[a-i][0-9][a-i][0-9]$/);
    expect(r.lines[0].depth).toBeGreaterThanOrEqual(5);
  });
});
