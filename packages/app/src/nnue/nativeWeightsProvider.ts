// 原生壳（Capacitor Android/iOS 与鸿蒙 ArkWeb）主线程：通过原生文件系统缓存权重，绕开 WebView 的 CORS/Cache 限制。
// 不 import @capacitor/*：使用运行时全局 `Capacitor.Plugins` 与 `XiangqiNativeBridge`，避免影响小程序/H5 包体与构建。
import { NNUE_NET_MANIFEST, resolveNnueUrl } from '@xiangqix/core/engine';
import { canUseNativeNetwork, ensureNativeBridge } from '../adapters/platformBridge';

interface FsPlugin {
  stat(o: { path: string; directory: string }): Promise<{ size: number }>;
  readFile(o: { path: string; directory: string }): Promise<{ data: string }>;
  downloadFile(o: { url: string; path: string; directory: string; recursive?: boolean }): Promise<unknown>;
  deleteFile(o: { path: string; directory: string }): Promise<void>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: { Filesystem?: FsPlugin };
}

interface NativeFileBridge {
  loadCachedFileBase64?: (url: string, filename: string, expectedBytes: number) => Promise<string | null>;
  removeCachedFile?: (filename: string) => void;
}

const DIR = 'DATA';
const REL = `xqnn/${NNUE_NET_MANIFEST.file}`;

function cap(): CapacitorGlobal | undefined {
  return (globalThis as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

function nativeFileBridge(): NativeFileBridge | null {
  if (process.env.TARO_ENV === 'weapp') return null;
  ensureNativeBridge();
  const b = (globalThis as unknown as { XiangqiNativeBridge?: NativeFileBridge }).XiangqiNativeBridge;
  return b?.loadCachedFileBase64 ? b : null;
}

export function isCapacitorNative(): boolean {
  if (process.env.TARO_ENV === 'weapp') return false;
  try {
    return Boolean(cap()?.isNativePlatform?.() || nativeFileBridge());
  } catch {
    return false;
  }
}

function fsPlugin(): FsPlugin | null {
  return cap()?.Plugins?.Filesystem ?? null;
}

export async function removeNativeWeights(): Promise<void> {
  if (process.env.TARO_ENV === 'weapp') return;
  try {
    await fsPlugin()?.deleteFile({ path: REL, directory: DIR });
  } catch {
    // ignore
  }
  try {
    nativeFileBridge()?.removeCachedFile?.(NNUE_NET_MANIFEST.file);
  } catch {
    // ignore
  }
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 取得权重字节（缓存命中读本地，否则原生下载）；失败返回 null（保留 TS 引擎） */
export async function loadNativeWeights(): Promise<Uint8Array | null> {
  if (process.env.TARO_ENV === 'weapp') return null;
  if (!canUseNativeNetwork()) return null;
  const url = resolveNnueUrl(process.env.TARO_APP_NNUE_URL);
  const fs = fsPlugin();
  if (fs) {
    try {
      let cached = false;
      try {
        cached = (await fs.stat({ path: REL, directory: DIR })).size === NNUE_NET_MANIFEST.bytes;
      } catch {
        cached = false;
      }
      if (!cached) {
        await fs.downloadFile({ url, path: REL, directory: DIR, recursive: true });
      }
      const { data } = await fs.readFile({ path: REL, directory: DIR });
      return base64ToBytes(data);
    } catch {
      return null;
    }
  }

  const bridge = nativeFileBridge();
  if (bridge?.loadCachedFileBase64) {
    try {
      const data = await bridge.loadCachedFileBase64(
        url,
        NNUE_NET_MANIFEST.file,
        NNUE_NET_MANIFEST.bytes
      );
      if (data) {
        return base64ToBytes(data);
      }
    } catch {
      return null;
    }
  }

  return null;
}
