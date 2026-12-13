import Taro from '@tarojs/taro';
import { isCapacitorNative, loadNativeWeights, removeNativeWeights } from '../nnue/nativeWeightsProvider';
import {
  ensureWeappWeights,
  removeWeappWeights,
  streamWeappWeightsChunksB64,
  WEAPP_WASM_PATH,
} from '../nnue/weappWeightsProvider';
import {
  applyMoveOnBoard,
  Camp,
  detectTacticalMotifs,
  DifficultyLevel,
  EngineEvaluation,
  formatChineseMove,
  GamePhase,
  getLegalMovesForSquare,
  iccsToCoords,
  MistakePuzzleItem,
  MoveQuality,
  MoveRecord,
  parseFen,
  PvLine,
} from '@xiangqix/core';
import {
  handleEngineWorkerMessage,
  NNUE_NET_MANIFEST,
  type EngineBackendKind,
  type NnueBackendStatus,
  type EngineWorkerInboundMessage,
  type EngineWorkerOutboundMessage,
} from '@xiangqix/core/engine';

interface WorkerAnalysisRaw {
  fen: string;
  depth: number;
  nodes: number;
  timeMs: number;
  scoreCp: number;
  winRateRed: number;
  bestMoveIccs: string | null;
  threatMoveIccs: string | null;
  pvs: { rank: number; scoreCp: number; winRateRed: number; movesIccs: string[] }[];
  mateIn?: number | null;
  engineBackend?: EngineBackendKind;
}

function classifyGamePhase(fen: string, ply: number): GamePhase {
  if (ply <= 16) return 'opening';
  const { pieces } = parseFen(fen);
  const majorAttackers = pieces.filter(
    (p) => p.type === 'rook' || p.type === 'horse' || p.type === 'cannon'
  ).length;
  if (majorAttackers <= 5 || ply >= 56) return 'endgame';
  return 'middlegame';
}

function buildCoachComment(params: {
  prevFen: string;
  playedIccs: string;
  bestMoveIccs?: string | null;
  quality: MoveQuality;
  loss: number;
  beforeSide: number;
  afterSide: number;
  isCheck: boolean;
  hasCaptured: boolean;
  phase: GamePhase;
  bestNot?: string;
  notation: string;
}): string {
  const {
    prevFen,
    playedIccs,
    bestMoveIccs,
    quality,
    loss,
    beforeSide,
    afterSide,
    isCheck,
    hasCaptured,
    phase,
    bestNot,
    notation,
  } = params;
  const phaseZh = phase === 'opening' ? '开局' : phase === 'middlegame' ? '中局' : '残局';
  const bestLabel = bestNot ? `「${bestNot}」` : '引擎首选';

  const playedMotifs = detectTacticalMotifs(prevFen, playedIccs);
  const missedMotifs =
    bestMoveIccs && bestMoveIccs !== playedIccs ? detectTacticalMotifs(prevFen, bestMoveIccs) : [];

  if (quality === 'brilliant') {
    if (playedMotifs.length > 0) {
      return `${phaseZh}妙手「${playedMotifs[0].name}」！走出「${notation}」${playedMotifs[0].summary}。`;
    }
    if (afterSide >= 15000) return `${phaseZh}杀招果断，走出「${notation}」直取胜势！`;
    if (isCheck) return `精妙将击！借照将先手压制对方阵型，步调紧凑。`;
    if (hasCaptured) return `犀利弃换夺势，把握住${phaseZh}核心咽喉要点。`;
    return `${phaseZh}思路精准，走法与深度算路首选完全契合。`;
  }
  if (quality === 'good') {
    if (playedMotifs.length > 0) {
      return `${phaseZh}走出「${playedMotifs[0].name}」好棋，${playedMotifs[0].summary}。`;
    }
    return `${phaseZh}着法稳健有力，有效巩固子力协调与空间先手。`;
  }
  if (quality === 'neutral') {
    return `${phaseZh}平稳过渡，基本维持盘面均衡态势。`;
  }
  if (quality === 'inaccuracy') {
    if (missedMotifs.length > 0) {
      return `略显缓手（约损 ${(Math.max(30, loss) / 100).toFixed(1)} 兵），错过了${bestLabel}的「${missedMotifs[0].name}」先手。`;
    }
    return `略显缓手（约损 ${(Math.max(30, loss) / 100).toFixed(1)} 兵），若改走${bestLabel}可更积极争先。`;
  }
  if (quality === 'mistake') {
    if (missedMotifs.length > 0) {
      return `${phaseZh}失着（损 ${(loss / 100).toFixed(1)} 兵）！此处正着${bestLabel}可施展「${missedMotifs[0].name}」：${missedMotifs[0].summary}。`;
    }
    return `${phaseZh}失着，出让约 ${(loss / 100).toFixed(1)} 兵先手；改走${bestLabel}可保持主动或化解威胁。`;
  }

  if (beforeSide >= 18000 && afterSide < 18000) {
    if (missedMotifs.length > 0) {
      return `错失「${missedMotifs[0].name}」速胜良机！此处走${bestLabel}即可一锤定音。`;
    }
    return `错失速胜/绝杀良机！此处走${bestLabel}即可一锤定音。`;
  }
  if (beforeSide > -300 && afterSide <= -2200) {
    return `严重失算送出绝杀危局，必须改走${bestLabel}力挽狂澜。`;
  }
  if (missedMotifs.length > 0) {
    return `大漏着（损 ${(loss / 100).toFixed(1)} 兵）！漏看${bestLabel}「${missedMotifs[0].name}」手段，导致盘面急转直下。`;
  }
  if (loss >= 700) {
    return `大漏着！此步导致重子受攻或白丢主力（损 ${(loss / 100).toFixed(1)} 兵），正着应走${bestLabel}。`;
  }
  return `关键转折漏着（亏损 ${(loss / 100).toFixed(1)} 兵），推荐${bestLabel}稳住局势。`;
}

interface QueuedAnalyzeJob {
  fen: string;
  maxDepth: number;
  timeLimitMs: number;
  multiPv: number;
  cacheKey: string;
  resolve: (res: EngineEvaluation) => void;
  reject: (err: unknown) => void;
}

interface EngineTransport {
  postMessage: (msg: EngineWorkerInboundMessage) => void;
}

interface PendingRequest {
  resolve: (data: unknown) => void;
  reject: (err: unknown) => void;
  onProgress?: (completed: number, total: number) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

// 微信小程序 Worker 偶发首包消息丢失 / Worker 被系统回收，任何请求都不能无限等待
const WORKER_READY_TIMEOUT_MS = 1600;
const PLAY_MOVE_TIMEOUT_MS = 5200;
const ANALYZE_TIMEOUT_MS = 5500;
const REVIEW_TIMEOUT_MS = 32000;
const INLINE_MOVE_TIME_BUDGET_MS = 220;

/** 兼容不同宿主对 Worker 消息的包装方式，统一取出带 requestId 的载荷 */
function normalizeInboundMessage(raw: unknown): EngineWorkerOutboundMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const outer = raw as Record<string, unknown>;
  if ('requestId' in outer && 'type' in outer) {
    return outer as unknown as EngineWorkerOutboundMessage;
  }
  for (const key of ['message', 'data', 'msg']) {
    const inner = outer[key];
    if (inner && typeof inner === 'object') {
      const obj = inner as Record<string, unknown>;
      if ('requestId' in obj && 'type' in obj) {
        return obj as unknown as EngineWorkerOutboundMessage;
      }
    }
  }
  return null;
}

function makeTimeoutError(label: string): Error {
  const err = new Error(`${label} timed out`);
  err.name = 'TimeoutError';
  return err;
}

class XiangqiEngineClient {
  private transport: EngineTransport | null = null;
  private usingInlineTransport = false;
  private reqCounter = 1;
  private evalCache = new Map<string, EngineEvaluation>();
  private analyzeInFlight = false;
  private latestQueuedAnalyze: QueuedAnalyzeJob | null = null;
  private pending = new Map<number, PendingRequest>();
  private statusListeners = new Set<(status: NnueBackendStatus) => void>();
  private weappWorkerRef: { postMessage: (m: Record<string, unknown>) => void } | null = null;
  private webWorkerRef: Worker | null = null;
  private weappRespawnCount = 0;
  private usingExperimentalWorker = false;

  /** xiangqix-engine(wasm)+NNUE 加载状态；支持 NNUE → WASM-HCE → TS 三层渐进降级 */
  nnueStatus: NnueBackendStatus = {
    state: 'idle',
    backend: 'ts',
    engineRef: NNUE_NET_MANIFEST.engineRef,
    net: NNUE_NET_MANIFEST.file,
  };

  private setNnueStatus(next: NnueBackendStatus): void {
    const prevBackend = this.nnueStatus.backend || 'ts';
    const nextBackend: EngineBackendKind =
      next.backend || (next.state === 'ready' ? 'nnue' : next.state === 'wasm-hce' ? 'wasm-hce' : prevBackend);
    this.nnueStatus = {
      engineRef: NNUE_NET_MANIFEST.engineRef,
      net: NNUE_NET_MANIFEST.file,
      ...this.nnueStatus,
      ...next,
      backend: nextBackend,
      updatedAt: next.updatedAt ?? Date.now(),
    };
    if (prevBackend !== nextBackend) {
      // 引擎内核升级或切换时清空浅层旧缓存，避免新内核继续命中旧 TS 评估
      this.evalCache.clear();
    }
    for (const listener of this.statusListeners) {
      try {
        listener(this.nnueStatus);
      } catch {
        // ignore subscriber errors
      }
    }
  }

  getNnueStatus(): NnueBackendStatus {
    return this.nnueStatus;
  }

  subscribeNnueStatus(listener: (status: NnueBackendStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.nnueStatus);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  /** 应用启动后提前预热 Worker 与 WASM/NNUE 下载，减少首局等待 */
  warmup(): void {
    this.ensureTransport();
  }

  /** 手动重试加载/校验 NNUE 权重 */
  retryNnueLoad(): void {
    if (this.usingInlineTransport) {
      this.usingInlineTransport = false;
      this.transport = null;
      this.ensureTransport();
      return;
    }
    this.ensureTransport();
    if (process.env.TARO_ENV === 'weapp') {
      if (this.weappWorkerRef) {
        void this.startWeappNnue(this.weappWorkerRef, true);
      }
    } else if (this.webWorkerRef) {
      if (isCapacitorNative()) {
        void this.startNativeNnue(this.webWorkerRef);
      } else {
        this.webWorkerRef.postMessage({ type: 'initNnue', requestId: -4, forceRetry: true });
      }
    }
  }

  private handleInboundResponse(msg: EngineWorkerOutboundMessage): void {
    if (!msg || typeof msg.requestId !== 'number') return;
    if (msg.type === 'nnueStatus') {
      if (msg.status) {
        this.setNnueStatus(msg.status);
        if (msg.status.state === 'failed' && msg.status.reason?.startsWith('sha256-mismatch')) {
          removeWeappWeights();
          void removeNativeWeights(); // 权重损坏：删除，下次启动重新下载
        }
      }
      return;
    }
    if (msg.engineBackend && msg.engineBackend !== this.nnueStatus.backend) {
      this.setNnueStatus({
        ...this.nnueStatus,
        backend: msg.engineBackend,
        state:
          msg.engineBackend === 'nnue'
            ? 'ready'
            : msg.engineBackend === 'wasm-hce'
              ? 'wasm-hce'
              : this.nnueStatus.state,
      });
    }
    const entry = this.pending.get(msg.requestId);
    if (!entry) return;
    if (msg.type === 'reviewProgress') {
      entry.onProgress?.(msg.completed || 0, msg.total || 1);
      return;
    }
    this.pending.delete(msg.requestId);
    if (entry.timer !== null) clearTimeout(entry.timer);
    entry.resolve(msg);
  }

  private handleTransportError(err: unknown): void {
    this.analyzeInFlight = false;
    if (this.latestQueuedAnalyze) {
      this.latestQueuedAnalyze.reject(err);
      this.latestQueuedAnalyze = null;
    }
    for (const entry of this.pending.values()) {
      if (entry.timer !== null) clearTimeout(entry.timer);
      entry.reject(err);
    }
    this.pending.clear();
  }

  /** 主线程内联引擎：不依赖任何 Worker，作为最终兜底 */
  private createInlineTransport(): EngineTransport {
    return {
      postMessage: (msg) => {
        // 主线程兜底必须收紧时间预算，避免深层搜索阻塞 UI 造成「卡死」体感
        const bounded: EngineWorkerInboundMessage =
          msg.type === 'playMove' && !msg.timeLimitMs
            ? { ...msg, timeLimitMs: INLINE_MOVE_TIME_BUDGET_MS }
            : msg.type === 'analyze'
            ? { ...msg, timeLimitMs: Math.min(msg.timeLimitMs ?? 360, INLINE_MOVE_TIME_BUDGET_MS) }
            : msg;
        setTimeout(() => {
          try {
            handleEngineWorkerMessage(bounded, (payload) => {
              this.handleInboundResponse(payload);
            });
          } catch (err) {
            this.handleTransportError(err);
          }
        }, 0);
      },
    };
  }

  /** Worker 不可用/超时后永久切换到内联引擎，避免每步都白等一个超时周期 */
  private useInlineTransport(): void {
    if (this.usingInlineTransport) return;
    this.usingInlineTransport = true;
    this.transport = this.createInlineTransport();
  }

  private createWeappWorkerTransport(): EngineTransport | null {
    try {
      const createWithOpts = Taro.createWorker as unknown as (
        path: string,
        opts?: { useExperimentalWorker?: boolean }
      ) => Taro.Worker;
      let wxWorker: Taro.Worker;
      try {
        wxWorker = createWithOpts('workers/xiangqiEngine.js', { useExperimentalWorker: true });
        this.usingExperimentalWorker = true;
      } catch {
        wxWorker = Taro.createWorker('workers/xiangqiEngine.js');
        this.usingExperimentalWorker = false;
      }
      const workerAny = wxWorker as unknown as {
        terminate?: () => void;
        onError?: (cb: (err: unknown) => void) => void;
        onProcessKilled?: (cb: () => void) => void;
      };
      const queue: EngineWorkerInboundMessage[] = [];
      let ready = false;
      let disabled = false;

      const disable = (reason?: string) => {
        if (disabled) return;
        disabled = true;
        clearTimeout(readyWatchdog);
        try {
          workerAny.terminate?.();
        } catch {
          // ignore
        }
        if (this.weappWorkerRef === (wxWorker as unknown)) {
          this.weappWorkerRef = null;
        }
        this.useInlineTransport();
        if (reason) {
          this.setNnueStatus({
            state: 'failed',
            backend: 'ts',
            reason: `${reason}${this.usingExperimentalWorker ? '(exp)' : '(std)'}`,
          });
        }
        const buffered = queue.splice(0);
        const transport = this.ensureTransport();
        for (const m of buffered) transport.postMessage(m);
      };

      const respawnOrDisable = () => {
        if (disabled) return;
        if (this.weappRespawnCount < 2) {
          disabled = true;
          clearTimeout(readyWatchdog);
          this.weappRespawnCount += 1;
          try {
            workerAny.terminate?.();
          } catch {
            // ignore
          }
          if (this.weappWorkerRef === (wxWorker as unknown)) {
            this.weappWorkerRef = null;
          }
          this.transport = null;
          const next = this.createWeappWorkerTransport();
          if (next) {
            this.transport = next;
            const buffered = queue.splice(0);
            for (const m of buffered) next.postMessage(m);
            return;
          }
        }
        disable('worker-process-killed');
      };

      const readyWatchdog = setTimeout(() => disable('worker-ready-timeout'), WORKER_READY_TIMEOUT_MS);

      wxWorker.onMessage((res: unknown) => {
        const msg = normalizeInboundMessage(res);
        if (!msg) return;
        if (msg.type === 'pong') {
          if (ready) return;
          ready = true;
          clearTimeout(readyWatchdog);
          this.weappWorkerRef = wxWorker as unknown as { postMessage: (m: Record<string, unknown>) => void };
          void this.startWeappNnue(this.weappWorkerRef);
          const buffered = queue.splice(0);
          for (const m of buffered) {
            try {
              wxWorker.postMessage(m);
            } catch {
              disable();
              this.transport?.postMessage(m);
            }
          }
          return;
        }
        this.handleInboundResponse(msg);
      });

      if (typeof workerAny.onError === 'function') workerAny.onError(() => disable('worker-error'));
      if (typeof workerAny.onProcessKilled === 'function') workerAny.onProcessKilled(() => respawnOrDisable());

      // 握手探针：确认 Worker 脚本已加载并注册 onMessage，避免首条落子请求被丢弃
      wxWorker.postMessage({ type: 'ping', requestId: -1 });

      return {
        postMessage: (msg) => {
          if (disabled) {
            this.ensureTransport().postMessage(msg);
            return;
          }
          if (!ready) {
            queue.push(msg);
            return;
          }
          try {
            wxWorker.postMessage(msg);
          } catch {
            disable();
            this.ensureTransport().postMessage(msg);
          }
        },
      };
    } catch {
      return null;
    }
  }

  /** Android/iOS 原生壳：原生文件系统取权重后交给 Worker（传输所有权，零拷贝） */
  private async startNativeNnue(webWorker: Worker): Promise<void> {
    this.setNnueStatus({ state: 'loading', backend: this.nnueStatus.backend || 'ts' });
    const weights = await loadNativeWeights();
    if (!weights) {
      this.setNnueStatus({ state: 'failed', reason: 'weights-unavailable' });
      return;
    }
    const init = { type: 'initNnue', requestId: -3, weights: weights.buffer, forceRetry: true };
    webWorker.postMessage(init, [weights.buffer as ArrayBuffer]);
  }

  /** 小程序：先立即实例化包内 WASM 进入 WASM-HCE，再异步下载权重升级 NNUE */
  private async startWeappNnue(
    wxWorker: { postMessage: (m: Record<string, unknown>) => void },
    forceRetry = false
  ): Promise<void> {
    try {
      this.setNnueStatus({ state: 'loading', backend: this.nnueStatus.backend || 'ts', reason: undefined });
      // 阶段 1：立即激活包内 WASM-HCE（0 网络耗时）
      const initWasmOnly: EngineWorkerInboundMessage = {
        type: 'initNnue',
        requestId: -3,
        wasmPath: WEAPP_WASM_PATH,
        forceRetry,
      };
      wxWorker.postMessage(initWasmOnly as unknown as Record<string, unknown>);

      // 阶段 2：异步下载/校验 .xqnn 权重并升级至 NNUE
      const res = await ensureWeappWeights();
      if (!res.path) {
        this.setNnueStatus({
          state: 'failed',
          backend: this.nnueStatus.backend === 'wasm-hce' ? 'wasm-hce' : 'ts',
          url: res.url,
          reason: res.reason || 'weights-unavailable',
        });
        return;
      }
      this.setNnueStatus({ state: 'loading', url: res.url, reason: undefined });
      // 阶段 2：主线程直接以 base64 分片读取并传入 Worker（绕开跨上下文 instanceof ArrayBuffer 与 Worker 无 fs）
      await streamWeappWeightsChunksB64(res.path, async (b64, offset, totalBytes) => {
        const initChunk: EngineWorkerInboundMessage = {
          type: 'initNnue',
          requestId: -4,
          wasmPath: WEAPP_WASM_PATH,
          weightsChunkB64: b64,
          weightsOffset: offset,
          weightsTotalBytes: totalBytes,
          forceRetry,
        };
        wxWorker.postMessage(initChunk as unknown as Record<string, unknown>);
        await new Promise((r) => setTimeout(r, 0));
      });
    } catch (err) {
      this.setNnueStatus({
        state: 'failed',
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private ensureTransport(): EngineTransport {
    if (this.transport) return this.transport;

    // 注意：必须保留 `if (TARO_ENV === 'weapp') ... else if (typeof Worker ...)` 的结构。
    // DefinePlugin 会把 weapp 构建中的 else 分支整段消除，从而不把 H5 的
    // new Worker(new URL(..., import.meta.url)) 纳入模块图；否则会多出一个异步 chunk，
    // 与 Taro 的 common 分包冲突并导致 webpack SplitChunksPlugin 报错。
    if (process.env.TARO_ENV === 'weapp') {
      const created = this.createWeappWorkerTransport();
      if (created && !this.transport) this.transport = created;
    } else if (typeof Worker !== 'undefined') {
      try {
        const native = isCapacitorNative();
        const webWorker = new Worker(new URL('../workers/h5EngineWorker.ts', import.meta.url), {
          type: 'module',
          name: native ? 'xq-native' : 'xq-web',
        });
        this.webWorkerRef = webWorker;
        if (native) void this.startNativeNnue(webWorker);
        webWorker.onmessage = (e: MessageEvent<unknown>) => {
          const msg = normalizeInboundMessage(e.data);
          if (msg && msg.type !== 'pong') this.handleInboundResponse(msg);
        };
        webWorker.onerror = (err) => {
          this.useInlineTransport();
          this.handleTransportError(err);
        };
        this.transport = { postMessage: (msg) => webWorker.postMessage(msg) };
      } catch {
        // 回退到主线程内联引擎
      }
    }

    if (!this.transport) {
      this.useInlineTransport();
    }
    return this.transport as EngineTransport;
  }

  /**
   * 统一发请求：注册 pending + 看门狗超时，保证 Promise 一定会 settle。
   * 超时后自动切换到内联引擎，后续请求不再依赖失联的 Worker。
   */
  private send(
    msg: EngineWorkerInboundMessage,
    timeoutMs: number,
    onProgress?: (completed: number, total: number) => void
  ): Promise<unknown> {
    const requestId = msg.requestId;
    return new Promise<unknown>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const finish = (fn: (v: unknown) => void, value: unknown) => {
        if (settled) return;
        settled = true;
        this.pending.delete(requestId);
        if (timer !== null) clearTimeout(timer);
        fn(value);
      };
      const entry: PendingRequest = {
        resolve: (data) => finish(resolve, data),
        reject: (err) => finish(reject, err),
        onProgress,
        timer: null,
      };
      timer = setTimeout(() => {
        this.useInlineTransport();
        entry.reject(makeTimeoutError(msg.type));
      }, timeoutMs);
      entry.timer = timer;
      this.pending.set(requestId, entry);

      try {
        this.ensureTransport().postMessage(msg);
      } catch (err) {
        this.useInlineTransport();
        entry.reject(err);
      }
    });
  }

  private formatIccsToChinese(fen: string, iccs: string | null): string | null {
    if (!iccs) return null;
    const coords = iccsToCoords(iccs);
    if (!coords) return iccs;
    const { board } = parseFen(fen);
    return formatChineseMove(board, coords.fromRow, coords.fromCol, coords.toRow, coords.toCol);
  }

  private formatPvToChinese(fen: string, movesIccs: string[]): string[] {
    let { board } = parseFen(fen);
    const out: string[] = [];
    for (const iccs of movesIccs) {
      const coords = iccsToCoords(iccs);
      if (!coords) break;
      const p = board[coords.fromRow][coords.fromCol];
      if (!p) break;
      out.push(formatChineseMove(board, coords.fromRow, coords.fromCol, coords.toRow, coords.toCol));
      board = applyMoveOnBoard(board, coords.fromRow, coords.fromCol, coords.toRow, coords.toCol).nextBoard;
    }
    return out;
  }

  private async dispatchAnalyzeJob(job: QueuedAnalyzeJob): Promise<void> {
    const cached = this.evalCache.get(job.cacheKey);
    if (cached) {
      job.resolve({ ...cached, fen: job.fen });
      this.pumpNextAnalyze();
      return;
    }

    this.analyzeInFlight = true;
    const requestId = this.reqCounter++;
    try {
      const data = await this.send(
        {
          type: 'analyze',
          requestId,
          fen: job.fen,
          maxDepth: job.maxDepth,
          timeLimitMs: job.timeLimitMs,
          multiPv: job.multiPv,
        },
        ANALYZE_TIMEOUT_MS
      );
      const raw = (data as { result: WorkerAnalysisRaw }).result;
      const pvs: PvLine[] = raw.pvs.map((pv) => ({
        rank: pv.rank,
        scoreCp: pv.scoreCp,
        winRateRed: pv.winRateRed,
        movesIccs: pv.movesIccs,
        movesNotation: this.formatPvToChinese(job.fen, pv.movesIccs),
      }));

      const evaluation: EngineEvaluation = {
        fen: raw.fen,
        depth: raw.depth,
        nodes: raw.nodes,
        timeMs: raw.timeMs,
        scoreCp: raw.scoreCp,
        winRateRed: raw.winRateRed,
        bestMoveIccs: raw.bestMoveIccs,
        bestMoveNotation: this.formatIccsToChinese(job.fen, raw.bestMoveIccs),
        threatMoveIccs: raw.threatMoveIccs,
        threatMoveNotation: this.formatIccsToChinese(job.fen, raw.threatMoveIccs),
        pvs,
        mateIn: raw.mateIn ?? null,
        engineBackend: raw.engineBackend || this.nnueStatus.backend || 'ts',
      };

      if (this.evalCache.size >= 192) {
        const oldestKey = this.evalCache.keys().next().value;
        if (oldestKey) this.evalCache.delete(oldestKey);
      }
      this.evalCache.set(job.cacheKey, evaluation);
      job.resolve(evaluation);
    } catch (err) {
      job.reject(err);
    } finally {
      this.analyzeInFlight = false;
      this.pumpNextAnalyze();
    }
  }

  private pumpNextAnalyze(): void {
    if (this.analyzeInFlight || !this.latestQueuedAnalyze) return;
    const nextJob = this.latestQueuedAnalyze;
    this.latestQueuedAnalyze = null;
    this.dispatchAnalyzeJob(nextJob);
  }

  async analyze(
    fen: string,
    options: { maxDepth?: number; timeLimitMs?: number; multiPv?: number; tier?: 'realtime' | 'hint' | 'deep' } = {}
  ): Promise<EngineEvaluation> {
    const maxDepth = options.maxDepth ?? 5;
    const multiPv = options.multiPv ?? 3;
    const timeLimitMs = options.timeLimitMs ?? 360;
    const tier = options.tier ?? 'realtime';
    const posKey = fen.split(' ').slice(0, 2).join(' ');
    const backendKey = this.nnueStatus.backend || 'ts';
    const cacheKey = `${posKey}|${maxDepth}|${multiPv}|${tier}|${backendKey}`;
    const cached = this.evalCache.get(cacheKey);
    if (cached) {
      return { ...cached, fen };
    }

    return new Promise<EngineEvaluation>((resolve, reject) => {
      const job: QueuedAnalyzeJob = {
        fen,
        maxDepth,
        timeLimitMs,
        multiPv,
        cacheKey,
        resolve,
        reject,
      };

      if (!this.analyzeInFlight) {
        this.dispatchAnalyzeJob(job);
      } else {
        if (this.latestQueuedAnalyze) {
          const abortErr = new Error('Superseded by newer position');
          abortErr.name = 'AbortError';
          this.latestQueuedAnalyze.reject(abortErr);
        }
        this.latestQueuedAnalyze = job;
      }
    });
  }

  /** 主线程内置引擎直接算一步（限时），仅用于 Worker 失联时兜底 */
  private computeInlineBotMove(
    fen: string,
    difficulty: DifficultyLevel,
    recentFens: string[]
  ): { iccs: string | null; scoreCp: number; fromBook?: boolean } | null {
    try {
      const holder: { value: EngineWorkerOutboundMessage | null } = { value: null };
      handleEngineWorkerMessage(
        {
          type: 'playMove',
          requestId: -1,
          fen,
          difficulty,
          recentFens,
          timeLimitMs: INLINE_MOVE_TIME_BUDGET_MS,
        },
        (payload) => {
          holder.value = payload;
        }
      );
      const out = holder.value;
      if (out && out.type === 'playMoveResult') {
        return {
          iccs: out.iccs ?? null,
          scoreCp: out.scoreCp ?? 0,
          fromBook: !!out.fromBook,
        };
      }
    } catch {
      // 兜底计算本身失败时交由上层再取一个合法着法
    }
    return null;
  }

  async pickBotMove(
    fen: string,
    difficulty: DifficultyLevel,
    recentFens: string[] = []
  ): Promise<{ iccs: string | null; scoreCp: number; fromBook?: boolean }> {
    const requestId = this.reqCounter++;
    try {
      const msg = (await this.send(
        { type: 'playMove', requestId, fen, difficulty, recentFens },
        PLAY_MOVE_TIMEOUT_MS
      )) as { iccs: string | null; scoreCp: number; fromBook?: boolean };
      return { iccs: msg.iccs, scoreCp: msg.scoreCp, fromBook: !!msg.fromBook };
    } catch {
      // Worker 不可用/超时：改用主线程内核限时算一步，保证对局不会卡在「电脑思考中」
      this.useInlineTransport();
      const fallback = this.computeInlineBotMove(fen, difficulty, recentFens);
      if (fallback) return fallback;
      return { iccs: null, scoreCp: 0 };
    }
  }

  async reviewGame(
    baseFen: string,
    moves: MoveRecord[],
    onProgress?: (completed: number, total: number) => void
  ): Promise<MoveRecord[]> {
    const requestId = this.reqCounter++;
    const fens = [baseFen, ...moves.map((m) => m.fenAfter)];

    const msg = (await this.send(
      { type: 'reviewGame', requestId, fens },
      REVIEW_TIMEOUT_MS,
      onProgress
    )) as {
      results: { plyIndex: number; scoreCp: number; winRateRed: number; bestMoveIccs: string | null }[];
    };

    const evals = msg.results;
    return moves.map((m, idx) => {
      const before = evals[idx];
      const after = evals[idx + 1];
      const beforeSide = m.camp === 'red' ? before.scoreCp : -before.scoreCp;
      const afterSide = m.camp === 'red' ? after.scoreCp : -after.scoreCp;
      const loss = beforeSide - afterSide;

      let quality: MoveQuality = 'neutral';
      if (m.iccs === before.bestMoveIccs) {
        quality = loss <= 5 && afterSide > beforeSide - 10 ? 'brilliant' : 'good';
      } else if (loss <= 25) {
        quality = 'good';
      } else if (loss <= 70) {
        quality = 'neutral';
      } else if (loss <= 150) {
        quality = 'inaccuracy';
      } else if (loss <= 320) {
        quality = 'mistake';
      } else {
        quality = 'blunder';
      }

      const prevFen = idx === 0 ? baseFen : moves[idx - 1].fenAfter;
      let validBestIccs: string | null = before.bestMoveIccs;
      if (validBestIccs) {
        const bestCoords = iccsToCoords(validBestIccs);
        const prevParsed = bestCoords ? parseFen(prevFen) : null;
        const bestPiece =
          bestCoords && prevParsed ? prevParsed.board[bestCoords.fromRow]?.[bestCoords.fromCol] : null;
        const isLegalBest =
          !!bestCoords &&
          !!prevParsed &&
          !!bestPiece &&
          bestPiece.camp === prevParsed.turn &&
          getLegalMovesForSquare(prevParsed.board, bestCoords.fromRow, bestCoords.fromCol).some(
            (mv) => mv.toRow === bestCoords.toRow && mv.toCol === bestCoords.toCol
          );
        if (!isLegalBest) {
          validBestIccs = null;
        }
      }
      const bestNot = this.formatIccsToChinese(prevFen, validBestIccs) || undefined;
      const phase = classifyGamePhase(prevFen, m.ply);
      const coachComment = buildCoachComment({
        prevFen,
        playedIccs: m.iccs,
        bestMoveIccs: validBestIccs,
        quality,
        loss,
        beforeSide,
        afterSide,
        isCheck: m.isCheck,
        hasCaptured: !!m.captured,
        phase,
        bestNot,
        notation: m.notation,
      });

      return {
        ...m,
        evalAfter: after.scoreCp,
        winRateRed: after.winRateRed,
        quality,
        deltaCp: -loss,
        bestMoveIccs: validBestIccs || undefined,
        bestMoveNotation: bestNot,
        phase,
        coachComment,
      };
    });
  }
}

export function computePhaseAccuracy(moves: MoveRecord[], camp?: Camp): {
  opening: number | null;
  middlegame: number | null;
  endgame: number | null;
} {
  const reviewed = moves.filter((m) => m.quality !== undefined && (!camp || m.camp === camp));
  const calc = (list: MoveRecord[]) => {
    if (list.length === 0) return null;
    const avgLoss =
      list.reduce((acc, m) => acc + Math.min(350, Math.max(0, -(m.deltaCp ?? 0))), 0) / list.length;
    return Math.max(25, Math.min(99, Math.round(100 - avgLoss * 0.22)));
  };
  return {
    opening: calc(reviewed.filter((m) => (m.phase || (m.ply <= 16 ? 'opening' : 'middlegame')) === 'opening')),
    middlegame: calc(reviewed.filter((m) => (m.phase || 'middlegame') === 'middlegame')),
    endgame: calc(reviewed.filter((m) => m.phase === 'endgame')),
  };
}

export function extractMistakeCandidates(
  baseFen: string,
  moves: MoveRecord[],
  gameTitle: string,
  focusCamp?: Camp
): MistakePuzzleItem[] {
  const items: MistakePuzzleItem[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (focusCamp && m.camp !== focusCamp) continue;
    if (m.quality !== 'mistake' && m.quality !== 'blunder') continue;
    if (!m.bestMoveIccs || m.bestMoveIccs === m.iccs) continue;
    const prevFen = i === 0 ? baseFen : moves[i - 1].fenAfter;
    items.push({
      id: `err-${prevFen.split(' ')[0].slice(0, 18)}-${m.ply}-${m.iccs}`,
      title: `${gameTitle} · 第${m.ply}手`,
      createdAt: Date.now(),
      fen: prevFen,
      camp: m.camp,
      ply: m.ply,
      badMoveIccs: m.iccs,
      badMoveNotation: m.notation,
      bestMoveIccs: m.bestMoveIccs,
      bestMoveNotation: m.bestMoveNotation || m.bestMoveIccs,
      lossCp: Math.max(150, -(m.deltaCp ?? 0)),
      coachComment: m.coachComment,
      solved: false,
    });
  }
  return items;
}

export const engineClient = new XiangqiEngineClient();
