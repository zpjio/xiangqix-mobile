// H5：在 Web Worker 内异步加载 wasm 引擎 + 钉扎的 .xqnn 权重（Cache Storage 缓存 + SHA-256 校验）。
// 加载完成前/失败时，搜索自动使用内置 TS 引擎（渐进增强，业务协议不变）。
import {
  installNnueBackend,
  NNUE_NET_MANIFEST,
  NnueWasmBackend,
  nnueWasmImports,
  sha256Hex,
  resolveNnueUrl,
  type NnueBackendStatus,
  type NnueWasmExports,
} from '@xiangqix/core/engine';

const CACHE_NAME = 'xiangqix-nnue-abi4-v1';
const WASM_URL = '/engine/xiangqix_engine.wasm';

function weightsUrl(): string {
  return resolveNnueUrl(process.env.TARO_APP_NNUE_URL);
}

async function fetchWeights(url: string): Promise<Uint8Array> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(url);
    if (hit) {
      const bytes = new Uint8Array(await hit.arrayBuffer());
      if (bytes.length === NNUE_NET_MANIFEST.bytes && sha256Hex(bytes) === NNUE_NET_MANIFEST.sha256) {
        return bytes;
      }
      await cache.delete(url); // 缓存损坏
    }
  } catch {
    cache = null; // 隐私模式等场景无 Cache Storage
  }
  const resp = await fetch(url, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`weights http ${resp.status}`);
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (bytes.length !== NNUE_NET_MANIFEST.bytes) throw new Error('weights size mismatch');
  if (sha256Hex(bytes) !== NNUE_NET_MANIFEST.sha256) throw new Error('sha256-mismatch');
  try {
    await cache?.put(url, new Response(bytes.slice().buffer, { headers: { 'content-type': 'application/octet-stream' } }));
  } catch {
    // 配额不足：不影响本次使用
  }
  return bytes;
}

/**
 * @param provided 宿主（原生壳主线程）已取得的权重字节；缺省则 Worker 自行下载。
 */
function verifyProvided(bytes: Uint8Array): Uint8Array {
  if (bytes.length !== NNUE_NET_MANIFEST.bytes) throw new Error('sha256-mismatch:size');
  if (sha256Hex(bytes) !== NNUE_NET_MANIFEST.sha256) throw new Error('sha256-mismatch');
  return bytes;
}

let cachedWasmBackend: NnueWasmBackend | null = null;

async function ensureWasmBackend(): Promise<NnueWasmBackend> {
  if (cachedWasmBackend && cachedWasmBackend.isReady) return cachedWasmBackend;
  const wasmResp = await fetch(WASM_URL);
  if (!wasmResp.ok) throw new Error(`wasm http ${wasmResp.status}`);
  const { instance } = await WebAssembly.instantiate(await wasmResp.arrayBuffer(), nnueWasmImports());
  cachedWasmBackend = new NnueWasmBackend(instance.exports as unknown as NnueWasmExports, 16);
  return cachedWasmBackend;
}

export async function initH5Nnue(
  report: (s: NnueBackendStatus) => void,
  provided?: Uint8Array
): Promise<void> {
  const url = weightsUrl();
  const base = { engineRef: NNUE_NET_MANIFEST.engineRef, net: NNUE_NET_MANIFEST.file, url };
  report({ state: 'loading', backend: 'ts', ...base, updatedAt: Date.now() });

  // 阶段 1：先实例化本地 WASM，立即进入 WASM-HCE（0 网络延迟，远强于 TS 引擎）
  let backend: NnueWasmBackend;
  try {
    backend = await ensureWasmBackend();
    installNnueBackend(backend);
    if (backend.nnueActive) {
      report({ state: 'ready', backend: 'nnue', ...base, updatedAt: Date.now() });
      return;
    }
    report({ state: 'wasm-hce', backend: 'wasm-hce', ...base, updatedAt: Date.now() });
  } catch (err) {
    installNnueBackend(null);
    report({
      state: 'failed',
      backend: 'ts',
      reason: err instanceof Error ? err.message : String(err),
      ...base,
      updatedAt: Date.now(),
    });
    return;
  }

  // 阶段 2：异步下载并 SHA-256 校验 NNUE 权重；即使失败仍保留 WASM-HCE 算力
  try {
    const weights = provided ? verifyProvided(provided) : await fetchWeights(url);
    backend.loadWeights(weights);
    installNnueBackend(backend);
    report({
      state: backend.nnueActive ? 'ready' : 'failed',
      backend: backend.nnueActive ? 'nnue' : 'wasm-hce',
      reason: backend.nnueActive ? undefined : 'nnue-load-inactive',
      ...base,
      updatedAt: Date.now(),
    });
  } catch (err) {
    report({
      state: 'failed',
      backend: backend.isReady ? 'wasm-hce' : 'ts',
      reason: err instanceof Error ? err.message : String(err),
      ...base,
      updatedAt: Date.now(),
    });
  }
}
