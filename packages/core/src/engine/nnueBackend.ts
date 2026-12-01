// xiangqix-engine (Rust → wasm32) + .xqnn NNUE 权重的 TypeScript 宿主桥。
// 本文件保持 DOM-free / 无 WebAssembly 全局依赖：宿主（H5 Worker / 小程序 Worker / Node 测试）
// 负责实例化 wasm 并把 exports 交进来；权重字节由宿主读取（fetch / 文件系统）。

export interface XqWasmExports {
  memory: { buffer: ArrayBufferLike };
  xq_alloc(len: number): number;
  xq_free(ptr: number, len: number): void;
  xq_init(hashMb: number): number;
  xq_load_nnue(ptr: number, len: number): number;
  xq_unload_nnue(): number;
  xq_nnue_active(): number;
  xq_clear_hash(): void;
  xq_error_ptr(): number;
  xq_error_len(): number;
  xq_result_ptr(): number;
  xq_analyze(
    fenPtr: number,
    fenLen: number,
    depth: number,
    movetimeMs: number,
    multipv: number,
    skill: number
  ): number;
}

/** wasm 模块所需 imports：宿主时钟（Instant 在 wasm32-unknown-unknown 上不可用） */
export function xqWasmImports(): { env: { xq_now_ms: () => number } } {
  return { env: { xq_now_ms: () => Date.now() } };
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
}

export interface NnueSearchResult {
  bestmove: string | null;
  nodes: number;
  nnue: boolean;
  lines: NnueSearchLine[];
}

export interface NnueAnalyzeOptions {
  /** 0 = 不限深度（仅受 movetime 约束） */
  depth: number;
  movetimeMs: number;
  multiPv: number;
  /** 0..20，20 为满强度 */
  skill?: number;
}

function writeAscii(mem: Uint8Array, ptr: number, s: string): void {
  for (let i = 0; i < s.length; i++) mem[ptr + i] = s.charCodeAt(i) & 0x7f;
}

function readUtf8(mem: Uint8Array, ptr: number, len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) out += String.fromCharCode(mem[ptr + i]);
  return out;
}

export class NnueWasmBackend {
  private ready = false;

  constructor(private readonly x: XqWasmExports, hashMb = 16) {
    if (x.xq_init(hashMb) !== 0) throw new Error('xq_init failed');
    this.ready = true;
  }

  private bytes(): Uint8Array {
    // wasm 内存增长会使旧 buffer 失效，每次访问重新取视图
    return new Uint8Array(this.x.memory.buffer);
  }

  /** 载入 .xqnn 权重；失败抛错并保持 HCE 评估 */
  loadWeights(weights: Uint8Array): void {
    const ptr = this.x.xq_alloc(weights.length);
    try {
      this.bytes().set(weights, ptr);
      const rc = this.x.xq_load_nnue(ptr, weights.length);
      if (rc !== 0) {
        const n = this.x.xq_error_len();
        const msg = n > 0 ? readUtf8(this.bytes(), this.x.xq_error_ptr(), n) : `code ${rc}`;
        throw new Error(`xq_load_nnue: ${msg}`);
      }
    } finally {
      this.x.xq_free(ptr, weights.length);
    }
  }

  get isReady(): boolean {
    return this.ready;
  }

  get nnueActive(): boolean {
    return this.ready && this.x.xq_nnue_active() === 1;
  }

  clearHash(): void {
    this.x.xq_clear_hash();
  }

  analyze(fen: string, opts: NnueAnalyzeOptions): NnueSearchResult {
    const len = fen.length;
    const ptr = this.x.xq_alloc(len);
    let n: number;
    try {
      writeAscii(this.bytes(), ptr, fen);
      n = this.x.xq_analyze(
        ptr,
        len,
        Math.max(0, Math.floor(opts.depth)),
        Math.max(0, Math.floor(opts.movetimeMs)),
        Math.max(1, Math.min(10, Math.floor(opts.multiPv))),
        opts.skill ?? 20
      );
    } finally {
      this.x.xq_free(ptr, len);
    }
    if (n <= 0) throw new Error(`xq_analyze failed (${n})`);
    return JSON.parse(readUtf8(this.bytes(), this.x.xq_result_ptr(), n)) as NnueSearchResult;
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
