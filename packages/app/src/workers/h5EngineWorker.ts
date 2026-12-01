import { handleEngineWorkerMessage, type EngineWorkerInboundMessage } from '@xiangqix/core/engine';
import { initH5Nnue } from '../nnue/h5NnueLoader';

// 原生壳（Capacitor / 鸿蒙 ArkWeb）下 Worker 以 name='xq-native' 创建：
// 权重由主线程经原生文件系统取得后用 initNnue 消息交付（Worker 内 fetch 受 CORS 限制）。
const hostProvidesWeights = self.name === 'xq-native';
let inFlight = false;

function startNnue(weights?: Uint8Array, forceRetry = false): void {
  if (inFlight && !forceRetry) return;
  inFlight = true;
  void initH5Nnue((status) => {
    self.postMessage({ type: 'nnueStatus', requestId: -2, status });
  }, weights).finally(() => {
    inFlight = false;
  });
}

self.onmessage = (e: MessageEvent<EngineWorkerInboundMessage & { weights?: ArrayBuffer }>) => {
  if (e.data?.type === 'initNnue') {
    if (e.data.weights) {
      startNnue(new Uint8Array(e.data.weights), !!e.data.forceRetry);
    } else if (!hostProvidesWeights) {
      startNnue(undefined, !!e.data.forceRetry);
    } else {
      self.postMessage({
        type: 'nnueStatus',
        requestId: -2,
        status: { state: 'failed', backend: 'ts', reason: 'weights-unavailable', updatedAt: Date.now() },
      });
    }
    return;
  }
  handleEngineWorkerMessage(e.data, (payload) => {
    self.postMessage(payload);
  });
};

// Web：Worker 自行加载；原生壳：等待主线程交付权重。失败/未就绪时保持内置 TS 引擎
if (!hostProvidesWeights) startNnue();
