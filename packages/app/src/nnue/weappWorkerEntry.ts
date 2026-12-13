// 微信小程序 Worker 入口：包装核心消息处理，新增 `initNnue`（WXWebAssembly + 本地权重文件）。
// 由 scripts/build-worker.mjs 打成 workers/xiangqiEngine.js。
import {
  handleEngineWorkerMessage as coreHandle,
  installNnueBackend,
  NNUE_NET_MANIFEST,
  NnueWasmBackend,
  nnueWasmImports,
  sha256Hex,
  type EngineWorkerInboundMessage,
  type EngineWorkerOutboundMessage,
  type NnueBackendStatus,
  type NnueWasmExports,
} from '@xiangqix/core/engine';

declare const WXWebAssembly: {
  instantiate(path: string, imports: object): Promise<{ instance: { exports: unknown } }>;
};

let cachedBackend: NnueWasmBackend | null = null;
let wasmInitPromise: Promise<NnueWasmBackend> | null = null;
let stagingBuffer: Uint8Array | null = null;
let stagingReceived = 0;

// 纯 JS Base64 解码表（微信 Worker 无 atob / Buffer）
const B64_LUT = new Int16Array(128).fill(-1);
{
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < chars.length; i++) B64_LUT[chars.charCodeAt(i)] = i;
}

/** 将 Base64 字符串直接解码写入目标 Uint8Array[offset..]，返回写入字节数 */
function decodeBase64Into(b64: string, dst: Uint8Array, offset: number): number {
  const len = b64.length;
  let out = offset;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < len; i++) {
    const code = b64.charCodeAt(i);
    if (code === 61 /* '=' */) break;
    if (code >= 128) continue;
    const val = B64_LUT[code];
    if (val < 0) continue;
    acc = (acc << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      if (out >= dst.length) throw new Error('weights-chunk-overflow');
      dst[out++] = (acc >>> bits) & 0xff;
    }
  }
  return out - offset;
}

function ensureWeappWasm(wasmPath: string): Promise<NnueWasmBackend> {
  if (cachedBackend && cachedBackend.isReady) return Promise.resolve(cachedBackend);
  if (wasmInitPromise) return wasmInitPromise;
  if (typeof WXWebAssembly === 'undefined') {
    return Promise.reject(new Error('WXWebAssembly unavailable'));
  }
  wasmInitPromise = WXWebAssembly.instantiate(wasmPath, nnueWasmImports())
    .catch((err) => {
      throw new Error(`wasm-instantiate:${String((err as Error)?.message ?? err)}`);
    })
    .then(({ instance }) => {
      try {
        cachedBackend = new NnueWasmBackend(instance.exports as NnueWasmExports, 8);
        installNnueBackend(cachedBackend);
        return cachedBackend;
      } catch (err) {
        throw new Error(`wasm-init:${String((err as Error)?.message ?? err)}`);
      }
    })
    .catch((err) => {
      wasmInitPromise = null;
      throw err;
    });
  return wasmInitPromise;
}

function initNnue(
  msg: EngineWorkerInboundMessage,
  post: (payload: EngineWorkerOutboundMessage) => void
): void {
  const report = (status: NnueBackendStatus) =>
    post({ type: 'nnueStatus', requestId: msg.requestId, status: { ...status, updatedAt: Date.now() } });
  const base = { engineRef: NNUE_NET_MANIFEST.engineRef, net: NNUE_NET_MANIFEST.file };
  if (!msg.wasmPath) {
    report({ state: 'failed', backend: 'ts', reason: 'missing-wasm-path', ...base });
    return;
  }

  // 阶段 2（分片接收）：主线程读取本地权重后按 512KB 分片 Base64（或 ArrayBuffer）传入
  const hasB64Chunk = typeof msg.weightsChunkB64 === 'string' && msg.weightsChunkB64.length > 0;
  const hasBinChunk =
    !hasB64Chunk &&
    msg.weightsChunk != null &&
    (msg.weightsChunk instanceof ArrayBuffer ||
      ArrayBuffer.isView(msg.weightsChunk) ||
      typeof (msg.weightsChunk as { byteLength?: unknown }).byteLength === 'number');

  if (hasB64Chunk || hasBinChunk) {
    try {
      const total = msg.weightsTotalBytes ?? NNUE_NET_MANIFEST.bytes;
      const offset = msg.weightsOffset ?? 0;
      if (total !== NNUE_NET_MANIFEST.bytes) {
        stagingBuffer = null;
        stagingReceived = 0;
        throw new Error('sha256-mismatch:size');
      }
      if (offset === 0 || !stagingBuffer || stagingBuffer.length !== total) {
        stagingBuffer = new Uint8Array(total);
        stagingReceived = 0;
      }

      let written = 0;
      if (hasB64Chunk) {
        written = decodeBase64Into(msg.weightsChunkB64 as string, stagingBuffer, offset);
      } else {
        const chunkBytes = ArrayBuffer.isView(msg.weightsChunk)
          ? new Uint8Array(
              (msg.weightsChunk as ArrayBufferView).buffer,
              (msg.weightsChunk as ArrayBufferView).byteOffset,
              (msg.weightsChunk as ArrayBufferView).byteLength
            )
          : new Uint8Array(msg.weightsChunk as ArrayBuffer);
        if (offset + chunkBytes.byteLength > total) {
          stagingBuffer = null;
          stagingReceived = 0;
          throw new Error('weights-chunk-overflow');
        }
        stagingBuffer.set(chunkBytes, offset);
        written = chunkBytes.byteLength;
      }
      stagingReceived += written;

      // 尚未收齐全部字节，等待后续分片
      if (stagingReceived < total) return;

      const weights = stagingBuffer;
      stagingBuffer = null;
      stagingReceived = 0;

      void ensureWeappWasm(msg.wasmPath)
        .then((backend) => {
          if (sha256Hex(weights) !== NNUE_NET_MANIFEST.sha256) {
            throw new Error('sha256-mismatch');
          }
          backend.loadWeights(weights);
          installNnueBackend(backend);
          report({
            state: backend.nnueActive ? 'ready' : 'failed',
            backend: backend.nnueActive ? 'nnue' : 'wasm-hce',
            reason: backend.nnueActive ? undefined : 'nnue-load-inactive',
            ...base,
          });
        })
        .catch((err: unknown) => {
          const hasHce = Boolean(cachedBackend?.isReady);
          if (!hasHce) installNnueBackend(null);
          report({
            state: 'failed',
            backend: hasHce ? 'wasm-hce' : 'ts',
            reason: String((err as Error)?.message ?? err),
            ...base,
          });
        });
    } catch (err) {
      stagingBuffer = null;
      stagingReceived = 0;
      const hasHce = Boolean(cachedBackend?.isReady);
      report({
        state: 'failed',
        backend: hasHce ? 'wasm-hce' : 'ts',
        reason: String((err as Error)?.message ?? err),
        ...base,
      });
    }
    return;
  }

  // 阶段 1：仅实例化包内 WASM 进入标准引擎（WASM-HCE）
  report({ state: 'loading', backend: cachedBackend?.isReady ? 'wasm-hce' : 'ts', ...base });
  void ensureWeappWasm(msg.wasmPath)
    .then((backend) => {
      if (backend.nnueActive && !msg.forceRetry) {
        report({ state: 'ready', backend: 'nnue', ...base });
        return;
      }
      report({ state: 'wasm-hce', backend: 'wasm-hce', ...base });
    })
    .catch((err: unknown) => {
      const hasHce = Boolean(cachedBackend?.isReady);
      if (!hasHce) installNnueBackend(null);
      report({
        state: 'failed',
        backend: hasHce ? 'wasm-hce' : 'ts',
        reason: String((err as Error)?.message ?? err),
        ...base,
      });
    });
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
