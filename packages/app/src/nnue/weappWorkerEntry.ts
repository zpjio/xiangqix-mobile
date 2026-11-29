// 微信小程序 Worker 入口：包装核心消息处理，新增 `initNnue`（WXWebAssembly + 本地权重文件）。
// 由 scripts/build-worker.mjs 打成 workers/xiangqiEngine.js。
import {
  handleEngineWorkerMessage as coreHandle,
  installNnueBackend,
  NNUE_NET_MANIFEST,
  NnueWasmBackend,
  sha256Hex,
  xqWasmImports,
  type EngineWorkerInboundMessage,
  type EngineWorkerOutboundMessage,
  type NnueBackendStatus,
  type XqWasmExports,
} from '@xiangqix/core/engine';

declare const WXWebAssembly: {
  instantiate(path: string, imports: object): Promise<{ instance: { exports: unknown } }>;
};
declare const wx: {
  getFileSystemManager(): { readFileSync(path: string): ArrayBuffer };
};

let initStarted = false;

function initNnue(
  msg: EngineWorkerInboundMessage,
  post: (payload: EngineWorkerOutboundMessage) => void
): void {
  const report = (status: NnueBackendStatus) =>
    post({ type: 'nnueStatus', requestId: msg.requestId, status });
  const base = { engineRef: NNUE_NET_MANIFEST.engineRef, net: NNUE_NET_MANIFEST.file };
  if (initStarted) return;
  initStarted = true;
  report({ state: 'loading', ...base });
  try {
    if (typeof WXWebAssembly === 'undefined' || !msg.wasmPath || !msg.weightsPath) {
      throw new Error('WXWebAssembly unavailable');
    }
    const weights = new Uint8Array(wx.getFileSystemManager().readFileSync(msg.weightsPath));
    if (weights.length !== NNUE_NET_MANIFEST.bytes) throw new Error('sha256-mismatch:size');
    if (sha256Hex(weights) !== NNUE_NET_MANIFEST.sha256) throw new Error('sha256-mismatch');
    WXWebAssembly.instantiate(msg.wasmPath, xqWasmImports())
      .then(({ instance }) => {
        const backend = new NnueWasmBackend(instance.exports as XqWasmExports, 16);
        backend.loadWeights(weights);
        installNnueBackend(backend);
        report({ state: backend.nnueActive ? 'ready' : 'failed', ...base });
      })
      .catch((err: unknown) => {
        installNnueBackend(null);
        initStarted = false;
        report({ state: 'failed', reason: String((err as Error)?.message ?? err), ...base });
      });
  } catch (err) {
    installNnueBackend(null);
    initStarted = false;
    report({ state: 'failed', reason: String((err as Error)?.message ?? err), ...base });
  }
}

export function handleEngineWorkerMessage(
  msg: EngineWorkerInboundMessage,
  post: (payload: EngineWorkerOutboundMessage) => void
): void {
  if (msg && msg.type === 'initNnue') {
    initNnue(msg, post);
    return;
  }
  coreHandle(msg, post);
}
