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
  DifficultyLevel,
  EngineEvaluation,
  formatChineseMove,
  getLegalMovesForSquare,
  iccsToCoords,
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
import {
  buildCoachComment,
  classifyGamePhase,
  type WorkerAnalysisRaw,
} from './engine/coach';
import {
  ANALYZE_TIMEOUT_MS,
  INLINE_MOVE_TIME_BUDGET_MS,
  makeTimeoutError,
  normalizeInboundMessage,
  PLAY_MOVE_TIMEOUT_MS,
  REVIEW_TIMEOUT_MS,
  WORKER_READY_TIMEOUT_MS,
  type EngineTransport,
  type PendingRequest,
  type QueuedAnalyzeJob,
} from './engine/transport';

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

  /** 新对局开始时清空引擎置换表并解除潜在限力状态，避免跨局/跨难度残留 */
  newGame(): void {
    if (!this.transport) return;
    try {
      this.transport.postMessage({ type: 'newGame', requestId: -1 });
    } catch {
      // ignore
    }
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
  ): {
    iccs: string | null;
    scoreCp: number;
    fromBook?: boolean;
    depth?: number;
    nodes?: number;
    timeMs?: number;
    engineBackend?: EngineBackendKind;
  } | null {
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
          depth: out.depth,
          nodes: out.nodes,
          timeMs: out.timeMs,
          engineBackend: out.engineBackend,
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
  ): Promise<{
    iccs: string | null;
    scoreCp: number;
    fromBook?: boolean;
    depth?: number;
    nodes?: number;
    timeMs?: number;
    engineBackend?: EngineBackendKind;
  }> {
    const requestId = this.reqCounter++;
    try {
      const msg = (await this.send(
        { type: 'playMove', requestId, fen, difficulty, recentFens },
        PLAY_MOVE_TIMEOUT_MS
      )) as {
        iccs: string | null;
        scoreCp: number;
        fromBook?: boolean;
        depth?: number;
        nodes?: number;
        timeMs?: number;
        engineBackend?: EngineBackendKind;
      };
      return {
        iccs: msg.iccs,
        scoreCp: msg.scoreCp,
        fromBook: !!msg.fromBook,
        depth: msg.depth,
        nodes: msg.nodes,
        timeMs: msg.timeMs,
        engineBackend: msg.engineBackend || this.nnueStatus.backend,
      };
    } catch {
      // Worker 不可用/超时：改用主线程内核限时算一步，保证对局不会卡在「电脑思考中」
      this.useInlineTransport();
      const fallback = this.computeInlineBotMove(fen, difficulty, recentFens);
      if (fallback) return fallback;
      return { iccs: null, scoreCp: 0, engineBackend: this.nnueStatus.backend };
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

export { computePhaseAccuracy, extractMistakeCandidates } from './engine/reviewMetrics';
export const engineClient = new XiangqiEngineClient();
