import type {
  EngineWorkerInboundMessage,
  EngineWorkerOutboundMessage,
} from '@xiangqix/core/engine';
import type { EngineEvaluation } from '@xiangqix/core';

export interface QueuedAnalyzeJob {
  fen: string;
  maxDepth: number;
  timeLimitMs: number;
  multiPv: number;
  cacheKey: string;
  resolve: (res: EngineEvaluation) => void;
  reject: (err: unknown) => void;
}

export interface EngineTransport {
  postMessage: (msg: EngineWorkerInboundMessage) => void;
}

export interface PendingRequest {
  resolve: (data: unknown) => void;
  reject: (err: unknown) => void;
  onProgress?: (completed: number, total: number) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

// 微信小程序 Worker 偶发首包消息丢失 / Worker 被系统回收，任何请求都不能无限等待；
// pro-3 全力档单步搜索预算为 2.8s，留足低端机 GC/切后台抖动余量（8.5s），避免误判超时永久降级 TS。
export const WORKER_READY_TIMEOUT_MS = 1600;
export const PLAY_MOVE_TIMEOUT_MS = 8500;
export const ANALYZE_TIMEOUT_MS = 5500;
export const REVIEW_TIMEOUT_MS = 32000;
export const INLINE_MOVE_TIME_BUDGET_MS = 220;

/** 兼容不同宿主对 Worker 消息的包装方式，统一取出带 requestId 的载荷 */
export function normalizeInboundMessage(raw: unknown): EngineWorkerOutboundMessage | null {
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

export function makeTimeoutError(label: string): Error {
  const err = new Error(`${label} timed out`);
  err.name = 'TimeoutError';
  return err;
}
