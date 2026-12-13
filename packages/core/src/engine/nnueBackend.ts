// xiangqix-engine (Rust → wasm32) + .xqnn NNUE 权重的 TypeScript 宿主桥（ABI v5 `weapp-mvp-i32` 主线，兼容 ABI v4）。
// 本文件保持 DOM-free / 无 WebAssembly 全局依赖：宿主（H5 Worker / 小程序 Worker / Node 测试）
// 负责实例化 wasm 并把 exports 交进来；权重字节由宿主读取（fetch / 文件系统）。
//
// ABI 契约见引擎仓 `docs/wasm-abi-weapp.json` 与 `docs/wasm-abi.md`：唯一 import 是 `env.xiangqix_now_ms`
// （实时毫秒时钟，搜索循环每 256 节点轮询一次——静态时钟会让 movetime 永不生效）。
// ABI 5 全程使用纯 i32 + 调用方复用输出缓冲区 (`*_into`)，零 i64 / 零 BigInt，兼容微信 WXWebAssembly。

import { NNUE_WASM_ABI } from './netManifest';

/** 当前钉扎的 ABI 版本，供锁与校验参考。 */
export const EXPECTED_NNUE_WASM_ABI = NNUE_WASM_ABI;

export interface NnueWasmExports {
  memory: { buffer: ArrayBufferLike };
  xiangqix_wasm_abi_version(): number;
  xiangqix_wasm_alloc(len: number): number;
  xiangqix_wasm_dealloc(ptr: number, len: number): void;
  xiangqix_wasm_set_clock_ms?(nowMs: number | bigint): void;
  xiangqix_wasm_nnue_state(): number;
  xiangqix_wasm_new_game(): void;
  xiangqix_wasm_request_stop(): void;
  xiangqix_wasm_set_hash_mb(mb: number): number;
  xiangqix_wasm_set_limit_strength(enabled: number, elo: number): number;
  xiangqix_wasm_load_nnue_bytes(ptr: number, len: number): number;
  // ABI 5 (`weapp-mvp-i32`, pure i32 out-buffer)
  xiangqix_wasm_last_error_into?(outPtr: number, outCap: number): number;
  xiangqix_wasm_search_into?(
    fenPtr: number,
    fenLen: number,
    depth: number,
    movetimeMs: number,
    nodes: number,
    multipv: number,
    skill: number,
    outPtr: number,
    outCap: number
  ): number;
  // ABI 4 (`scalar`, packed u64)
  xiangqix_wasm_last_error_json?(): bigint;
  xiangqix_wasm_search_json?(
    fenPtr: number,
    fenLen: number,
    depth: number,
    movetimeMs: bigint,
    nodes: bigint,
    multipv: number,
    skill: number
  ): bigint;
}

/**
 * wasm 模块所需 imports：宿主时钟。搜索期间引擎会反复调用它取当前毫秒，
 * 因此**必须返回递增的真实时间**（`performance.now()` 优先）。
 */
export function nnueWasmImports(
  now?: () => number
): { env: { xiangqix_now_ms: () => number } } {
  // core 保持 DOM-free：不直接引用 performance 类型，仅按需读取宿主全局
  const host = globalThis as { performance?: { now(): number } };
  const clock =
    now ??
    (() => (host.performance ? host.performance.now() : Date.now()));
  return { env: { xiangqix_now_ms: clock } };
}

export interface NnueSearchLine {
  multipv: number;
  depth: number;
  /** 行棋方视角 */
  scoreCp: number;
  mateIn: number | null;
  nodes: number;
  timeMs: number;
  pv: string[];
  /** ABI 4 追加字段（旧调用方可忽略） */
  seldepth?: number;
  nps?: number;
  wdl?: [number, number, number];
}

export interface NnueSearchResult {
  bestmove: string | null;
  nodes: number;
  nnue: boolean;
  lines: NnueSearchLine[];
  /** ABI 4 追加：引擎自报耗时（毫秒） */
  elapsedMs?: number;
}

export interface NnueAnalyzeOptions {
  /** 0 = 不限深度（仅受 movetime/nodes 约束） */
  depth: number;
  movetimeMs: number;
  multiPv: number;
  /** 0..20，20 为满强度 */
  skill?: number;
}

interface NnueErrorEnvelope {
  ok: false;
  code: number;
  message: string;
}

/** 零 DOM 纯 JS UTF-8 解码（带 ASCII 快路径，兼容无 TextDecoder 的小程序 Worker）。 */
function decodeUtf8(mem: Uint8Array, ptr: number, len: number): string {
  let ascii = true;
  for (let i = 0; i < len; i++) {
    if (mem[ptr + i] >= 0x80) {
      ascii = false;
      break;
    }
  }
  if (ascii) {
    let out = '';
    for (let i = 0; i < len; i++) out += String.fromCharCode(mem[ptr + i]);
    return out;
  }
  let out = '';
  let i = 0;
  while (i < len) {
    const b0 = mem[ptr + i];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
      i += 1;
    } else if ((b0 & 0xe0) === 0xc0 && i + 1 < len) {
      const cp = ((b0 & 0x1f) << 6) | (mem[ptr + i + 1] & 0x3f);
      out += String.fromCharCode(cp);
      i += 2;
    } else if ((b0 & 0xf0) === 0xe0 && i + 2 < len) {
      const cp =
        ((b0 & 0x0f) << 12) |
        ((mem[ptr + i + 1] & 0x3f) << 6) |
        (mem[ptr + i + 2] & 0x3f);
      out += String.fromCharCode(cp);
      i += 3;
    } else if ((b0 & 0xf8) === 0xf0 && i + 3 < len) {
      const cp =
        ((b0 & 0x07) << 18) |
        ((mem[ptr + i + 1] & 0x3f) << 12) |
        ((mem[ptr + i + 2] & 0x3f) << 6) |
        (mem[ptr + i + 3] & 0x3f);
      if (cp > 0xffff) {
        const u = cp - 0x10000;
        out += String.fromCharCode(0xd800 + (u >> 10), 0xdc00 + (u & 0x3ff));
      } else {
        out += String.fromCharCode(cp);
      }
      i += 4;
    } else {
      out += '\ufffd';
      i += 1;
    }
  }
  return out;
}

export class NnueWasmBackend {
  private ready = false;
  private readonly abi: 4 | 5;
  private outPtr = 0;
  private outCap = 0;

  constructor(
    private readonly x: NnueWasmExports,
    hashMb = 16
  ) {
    const abi = x.xiangqix_wasm_abi_version();
    if (
      abi === 5 &&
      typeof x.xiangqix_wasm_search_into === 'function' &&
      typeof x.xiangqix_wasm_last_error_into === 'function'
    ) {
      this.abi = 5;
      this.outCap = 65536;
      this.outPtr = x.xiangqix_wasm_alloc(this.outCap);
      const errProbe = this.lastError();
      if (!errProbe || typeof errProbe.code !== 'number') {
        throw new Error('wasm-abi5-probe-failed');
      }
    } else if (
      abi === 4 &&
      typeof x.xiangqix_wasm_search_json === 'function' &&
      typeof x.xiangqix_wasm_last_error_json === 'function'
    ) {
      this.abi = 4;
      // i64 ↔ BigInt 是 ABI 4 的硬依赖；老引擎缺失时这里就显式失败，
      // 而不是等到搜索阶段抛出难以定位的 TypeError。
      try {
        this.unpack(x.xiangqix_wasm_last_error_json());
      } catch {
        throw new Error('wasm-i64-unsupported');
      }
    } else {
      throw new Error(`wasm ABI ${abi} unsupported`);
    }
    const rc = x.xiangqix_wasm_set_hash_mb(hashMb);
    if (rc !== 0) throw new Error(`set_hash_mb failed (${rc})`);
    this.ready = true;
  }

  private bytes(): Uint8Array {
    // wasm 内存增长会使旧 buffer 失效，每次访问重新取视图
    return new Uint8Array(this.x.memory.buffer);
  }

  private callInto(invoke: (outPtr: number, outCap: number) => number): unknown {
    let n = invoke(this.outPtr, this.outCap);
    if (n < 0) {
      const needed = -n;
      this.x.xiangqix_wasm_dealloc(this.outPtr, this.outCap);
      this.outCap = Math.max(needed + 4096, this.outCap * 2);
      this.outPtr = this.x.xiangqix_wasm_alloc(this.outCap);
      n = invoke(this.outPtr, this.outCap);
    }
    if (n < 0) {
      throw new Error(`wasm out buffer error (${n})`);
    }
    return JSON.parse(decodeUtf8(this.bytes(), this.outPtr, n));
  }

  private unpack(packed: bigint): unknown {
    const ptr = Number(packed >> 32n);
    const len = Number(packed & 0xffff_ffffn);
    try {
      return JSON.parse(decodeUtf8(this.bytes(), ptr, len));
    } finally {
      this.x.xiangqix_wasm_dealloc(ptr, len);
    }
  }

  /** 最近一次失败（结构化错误） */
  lastError(): { code: number; message: string } {
    if (this.abi === 5) {
      return this.callInto((op, oc) =>
        this.x.xiangqix_wasm_last_error_into!(op, oc)
      ) as { code: number; message: string };
    }
    return this.unpack(this.x.xiangqix_wasm_last_error_json!()) as {
      code: number;
      message: string;
    };
  }

  /** 载入 .xqnn 权重；失败抛错并保持 HCE 评估 */
  loadWeights(weights: Uint8Array): void {
    const ptr = this.x.xiangqix_wasm_alloc(weights.length);
    try {
      this.bytes().set(weights, ptr);
      const rc = this.x.xiangqix_wasm_load_nnue_bytes(ptr, weights.length);
      if (rc !== 0) {
        const { message } = this.lastError();
        throw new Error(`load_nnue_bytes: ${message || `code ${rc}`}`);
      }
    } finally {
      this.x.xiangqix_wasm_dealloc(ptr, weights.length);
    }
  }

  get isReady(): boolean {
    return this.ready;
  }

  get nnueActive(): boolean {
    return this.ready && this.x.xiangqix_wasm_nnue_state() === 1;
  }

  /** 新对局：清空置换表 */
  clearHash(): void {
    this.x.xiangqix_wasm_new_game();
  }

  setLimitStrength(enabled: boolean, elo: number): void {
    this.x.xiangqix_wasm_set_limit_strength(
      enabled ? 1 : 0,
      Math.max(800, Math.min(2800, Math.round(elo)))
    );
  }

  /** 协作式取消；单线程 worker 内无效（用 movetime 约束） */
  requestStop(): void {
    this.x.xiangqix_wasm_request_stop();
  }

  analyze(fen: string, opts: NnueAnalyzeOptions): NnueSearchResult {
    const len = fen.length;
    const ptr = this.x.xiangqix_wasm_alloc(len);
    // 兜底：movetime 依赖宿主时钟递增。若宿主退化成常量时钟（或老引擎 i64 时钟异常），
    // 纯时间预算会变成无限搜索；用一个远高于真实 NPS 的节点上限把最坏情况钉死。
    const nodesBackstop = opts.movetimeMs > 0 ? Math.floor(opts.movetimeMs) * 2000 : 0;
    const depth = Math.max(0, Math.floor(opts.depth));
    const movetime = Math.max(0, Math.floor(opts.movetimeMs));
    const multipv = Math.max(1, Math.min(10, Math.floor(opts.multiPv)));
    const skill = Math.max(0, Math.min(20, Math.floor(opts.skill ?? 20)));
    let res: (NnueSearchResult & { ok: true }) | NnueErrorEnvelope;
    try {
      const mem = this.bytes();
      for (let i = 0; i < len; i++) mem[ptr + i] = fen.charCodeAt(i) & 0x7f;
      if (this.abi === 5) {
        const movetimeU32 = Math.min(0xffff_ffff, movetime);
        const nodesU32 = Math.min(0xffff_ffff, nodesBackstop);
        res = this.callInto((op, oc) =>
          this.x.xiangqix_wasm_search_into!(
            ptr,
            len,
            depth,
            movetimeU32,
            nodesU32,
            multipv,
            skill,
            op,
            oc
          )
        ) as (NnueSearchResult & { ok: true }) | NnueErrorEnvelope;
      } else {
        const packed = this.x.xiangqix_wasm_search_json!(
          ptr,
          len,
          depth,
          BigInt(movetime),
          BigInt(nodesBackstop),
          multipv,
          skill
        );
        res = this.unpack(packed) as (NnueSearchResult & { ok: true }) | NnueErrorEnvelope;
      }
    } finally {
      this.x.xiangqix_wasm_dealloc(ptr, len);
    }
    if (res.ok === false) throw new Error(`search failed: ${res.message} (code ${res.code})`);
    const { ok: _ok, ...rest } = res as NnueSearchResult & { ok: true };
    return rest as NnueSearchResult;
  }
}

// ---- 全局后端槽位：xiangqiEngineCore.searchPosition 在就绪时委托给它 ----

export type EngineBackendKind = 'nnue' | 'wasm-hce' | 'ts';

export interface NnueBackendStatus {
  state: 'idle' | 'loading' | 'wasm-hce' | 'ready' | 'failed';
  backend?: EngineBackendKind;
  reason?: string;
  engineRef?: string;
  net?: string;
  url?: string;
  updatedAt?: number;
}

let activeBackend: NnueWasmBackend | null = null;

/**
 * 安装 WASM 后端。
 * 支持三层渐进引擎：WASM+NNUE ('nnue') → WASM+HCE ('wasm-hce') → 内置 TS ('ts')。
 * 只要 WASM 实例本身就绪（isReady），即便权重仍在下载或下载失败，也优先使用 WASM+HCE。
 */
export function installNnueBackend(backend: NnueWasmBackend | null): void {
  activeBackend = backend && backend.isReady ? backend : null;
}

export function getNnueBackend(): NnueWasmBackend | null {
  return activeBackend;
}

export function getEngineBackendKind(): EngineBackendKind {
  if (!activeBackend || !activeBackend.isReady) return 'ts';
  return activeBackend.nnueActive ? 'nnue' : 'wasm-hce';
}
