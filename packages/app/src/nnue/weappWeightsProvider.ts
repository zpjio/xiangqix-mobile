// 小程序主线程：确保钉扎权重已落盘到 USER_DATA_PATH（允许移动网络下载；sha256 在 Worker 内校验）。
import Taro from '@tarojs/taro';
import { NNUE_NET_MANIFEST, resolveNnueUrl } from '@xiangqix/core/engine';

const DIR = 'xqnn';

export const WEAPP_WASM_PATH = 'engine/xiangqix_engine.wasm.br';

export function getWeappWeightsUrl(): string {
  return resolveNnueUrl(process.env.TARO_APP_NNUE_URL);
}

function localPath(): string {
  return `${Taro.env.USER_DATA_PATH}/${DIR}/${NNUE_NET_MANIFEST.file}`;
}

export function removeWeappWeights(): void {
  try {
    Taro.getFileSystemManager().unlinkSync(localPath());
  } catch {
    // ignore
  }
}

function existsWithSize(path: string): boolean {
  try {
    const st = Taro.getFileSystemManager().statSync(path, false) as unknown as { size: number };
    return st.size === NNUE_NET_MANIFEST.bytes;
  } catch {
    return false;
  }
}

/** 576 KB = 196608 * 3，严格为 3 字节整倍数，保证 Base64 分片无中间填充对齐问题 */
export const WEAPP_WEIGHTS_CHUNK_BYTES = 576 * 1024;

/** 主线程按 Base64 分片异步读取本地权重（完全绕开跨上下文 instanceof ArrayBuffer 与 Worker 无 fs 的限制） */
export async function streamWeappWeightsChunksB64(
  filePath: string,
  onChunk: (chunkB64: string, offset: number, totalBytes: number) => void | Promise<void>
): Promise<void> {
  const fsm = Taro.getFileSystemManager();
  const totalBytes = NNUE_NET_MANIFEST.bytes;

  const readBase64Slice = (position: number, length: number): Promise<string> =>
    new Promise((resolve, reject) => {
      fsm.readFile({
        filePath,
        encoding: 'base64',
        position,
        length,
        success: (res) => {
          if (typeof res.data === 'string' && res.data.length > 0) {
            resolve(res.data);
          } else {
            reject(new Error(`weights-read-unexpected:${typeof res.data}`));
          }
        },
        fail: (err) => reject(new Error(err?.errMsg || 'weights-read-failed')),
      });
    });

  let offset = 0;
  let fullBase64Fallback: string | null = null;
  const fullChunkB64Chars = (WEAPP_WEIGHTS_CHUNK_BYTES / 3) * 4;

  while (offset < totalBytes) {
    const byteLen = Math.min(WEAPP_WEIGHTS_CHUNK_BYTES, totalBytes - offset);
    const expectedB64Chars = Math.ceil(byteLen / 3) * 4;
    let chunkB64: string;

    if (fullBase64Fallback !== null) {
      const charStart = (offset / 3) * 4;
      chunkB64 = fullBase64Fallback.slice(charStart, charStart + fullChunkB64Chars);
    } else {
      const data = await readBase64Slice(offset, byteLen);
      // 若模拟器/旧基础库忽略 position/length 返回整份 Base64，则自动切为本地按 4 字符边界切片
      if (offset === 0 && data.length > expectedB64Chars + 16) {
        fullBase64Fallback = data;
        chunkB64 = fullBase64Fallback.slice(0, fullChunkB64Chars);
      } else {
        chunkB64 = data;
      }
    }

    if (!chunkB64) throw new Error('weights-read-eof');
    await onChunk(chunkB64, offset, totalBytes);
    offset += byteLen;
  }
}

export interface WeappWeightsResult {
  path: string | null;
  url: string;
  reason?: string;
}

/** 返回可供 Worker 读取的本地权重路径及失败诊断信息（不限制网络类型） */
export async function ensureWeappWeights(): Promise<WeappWeightsResult> {
  const url = getWeappWeightsUrl();
  const fsm = Taro.getFileSystemManager();
  const target = localPath();
  if (existsWithSize(target)) return { path: target, url };

  try {
    const res = await Taro.downloadFile({ url });
    if (res.statusCode !== 200 || !res.tempFilePath) {
      return { path: null, url, reason: `download-http-${res.statusCode || 'unknown'}` };
    }
    try {
      fsm.mkdirSync(`${Taro.env.USER_DATA_PATH}/${DIR}`, true);
    } catch {
      // 目录已存在
    }
    fsm.copyFileSync(res.tempFilePath, target);
    try {
      fsm.unlinkSync(res.tempFilePath);
    } catch {
      // ignore
    }
    return existsWithSize(target)
      ? { path: target, url }
      : { path: null, url, reason: 'weights-size-mismatch' };
  } catch (err) {
    const msg =
      (err as { errMsg?: string })?.errMsg ||
      (err instanceof Error ? err.message : String(err));
    return { path: null, url, reason: msg || 'download-failed' };
  }
}
