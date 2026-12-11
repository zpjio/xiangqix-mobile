// xiangqix-engine (Rust → wasm32) + .xqnn NNUE 权重的 TypeScript 宿主桥（wasm ABI 4）。
// 本文件保持 DOM-free / 无 WebAssembly 全局依赖：宿主（H5 Worker / 小程序 Worker / Node 测试）
// 负责实例化 wasm 并把 exports 交进来；权重字节由宿主读取（fetch / 文件系统）。
//
// ABI 契约见引擎仓 `docs/wasm-abi.md`：唯一 import 是 `env.xiangqix_now_ms`（实时毫秒时钟，
// 搜索循环每 256 节点轮询一次——静态时钟会让 movetime 永不生效），所有 `*-json` 返回
// `(ptr << 32) | len` 打包值（JS 侧要求 i64↔BigInt 支持）。

import { NNUE_WASM_ABI } from './netManifest';

/** 本宿主实现所针对的 ABI 版本；与产物不一致时立即失败，绝不静默降级。 */
const EXPECTED_ABI = NNUE_WASM_ABI;

export interface NnueWasmExports {
  memory: { buffer: ArrayBufferLike };
  xiangqix_wasm_abi_version(): number;
  xiangqix_wasm_alloc(len: number): number;
  xiangqix_wasm_dealloc(ptr: number, len: number): void;
  xiangqix_wasm_set_clock_ms(nowMs: bigint): void;
  xiangqix_wasm_nnue_state(): number;
  xiangqix_wasm_new_game(): void;
  xiangqix_wasm_last_error_json(): bigint;
  xiangqix_wasm_request_stop(): void;
  xiangqix_wasm_set_hash_mb(mb: number): number;
  xiangqix_wasm_set_limit_strength(enabled: number, elo: number): number;
  xiangqix_wasm_load_nnue_bytes(ptr: number, len: number): number;
  xiangqix_wasm_search_json(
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

function readAscii(mem: Uint8Array, ptr: number, len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) out += String.fromCharCode(mem[ptr + i]);
  return out;
}

export class NnueWasmBackend {
  private ready = false;

  constructor(
    private readonly x: NnueWasmExports,
    hashMb = 16
  ) {
    const abi = x.xiangqix_wasm_abi_version();
    if (abi !== EXPECTED_ABI) {
      throw new Error(`wasm ABI ${abi} != expected ${EXPECTED_ABI}`);
    }
    // i64 ↔ BigInt 是 ABI 4 的硬依赖；老引擎缺失时这里就显式失败，
    // 而不是等到搜索阶段抛出难以定位的 TypeError。
    try {
      this.unpack(x.xiangqix_wasm_last_error_json());
    } catch {
      throw new Error('wasm-i64-unsupported');
    }
    const rc = x.xiangqix_wasm_set_hash_mb(hashMb);
    if (rc !== 0) throw new Error(`set_hash_mb failed (${rc})`);
    this.ready = true;
  }

  private bytes(): Uint8Array {
    // wasm 内存增长会使旧 buffer 失效，每次访问重新取视图
    return new Uint8Array(this.x.memory.buffer);
  }

  private unpack(packed: bigint): unknown {
    const ptr = Number(packed >> 32n);
    const len = Number(packed & 0xffff_ffffn);
    try {
      return JSON.parse(readAscii(this.bytes(), ptr, len));
    } finally {
      this.x.xiangqix_wasm_dealloc(ptr, len);
    }
  }

  /** 最近一次失败（ABI 4 结构化错误） */
  lastError(): { code: number; message: string } {
    return this.unpack(this.x.xiangqix_wasm_last_error_json()) as { code: number; message: string };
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
    let packed: bigint;
    try {
      const mem = this.bytes();
      for (let i = 0; i < len; i++) mem[ptr + i] = fen.charCodeAt(i) & 0x7f;
      packed = this.x.xiangqix_wasm_search_json(
        ptr,
        len,
        Math.max(0, Math.floor(opts.depth)),
        BigInt(Math.max(0, Math.floor(opts.movetimeMs))),
        BigInt(nodesBackstop),
        Math.max(1, Math.min(10, Math.floor(opts.multiPv))),
        Math.max(0, Math.min(20, Math.floor(opts.skill ?? 20)))
      );
    } finally {
      this.x.xiangqix_wasm_dealloc(ptr, len);
    }
    const res = this.unpack(packed) as (NnueSearchResult & { ok: true }) | NnueErrorEnvelope;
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
