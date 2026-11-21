import { handleEngineWorkerMessage, type EngineWorkerInboundMessage } from '@xiangqix/core/engine';

self.onmessage = (e: MessageEvent<EngineWorkerInboundMessage>) => {
  handleEngineWorkerMessage(e.data, (payload) => {
    self.postMessage(payload);
  });
};
