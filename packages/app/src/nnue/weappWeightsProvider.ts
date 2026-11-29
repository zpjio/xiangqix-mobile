// 小程序主线程：确保钉扎权重已落盘到 USER_DATA_PATH（允许移动网络下载；sha256 在 Worker 内校验）。
import Taro from '@tarojs/taro';
import { NNUE_NET_MANIFEST } from '@xiangqix/core/engine';

const DIR = 'xqnn';

export const WEAPP_WASM_PATH = 'workers/xiangqix_engine.wasm.br';

function weightsUrl(): string {
  return process.env.TARO_APP_NNUE_URL || NNUE_NET_MANIFEST.url;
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

/** 返回可供 Worker 读取的本地权重路径；无缓存且下载失败时返回 null（不限制网络类型） */
export async function ensureWeappWeights(): Promise<string | null> {
  const fsm = Taro.getFileSystemManager();
  const target = localPath();
  if (existsWithSize(target)) return target;

  try {
    const res = await Taro.downloadFile({ url: weightsUrl() });
    if (res.statusCode !== 200 || !res.tempFilePath) return null;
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
    return existsWithSize(target) ? target : null;
  } catch {
    return null;
  }
}
