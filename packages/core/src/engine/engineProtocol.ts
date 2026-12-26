import type { EngineBackendKind, NnueBackendStatus } from "./nnueBackend";

export interface EngineWorkerInboundMessage {
  type: "analyze" | "playMove" | "reviewGame" | "ping" | "initNnue" | "newGame";
  requestId: number;
  fen?: string;
  maxDepth?: number;
  timeLimitMs?: number;
  multiPv?: number;
  difficulty?: string;
  recentFens?: string[];
  fens?: string[];
  /** initNnue（小程序）：代码包内 wasm 路径与本地权重文件路径 / 分片缓冲区（Base64 兼容微信 Worker JSON 序列化） */
  wasmPath?: string;
  weightsPath?: string;
  weightsChunk?: ArrayBuffer;
  weightsChunkB64?: string;
  weightsOffset?: number;
  weightsTotalBytes?: number;
  /** 强制重新初始化/下载权重 */
  forceRetry?: boolean;
}

export interface EngineWorkerOutboundMessage {
  type: "analyzeResult" | "playMoveResult" | "reviewProgress" | "reviewResult" | "pong" | "nnueStatus";
  status?: NnueBackendStatus;
  requestId: number;
  result?: unknown;
  iccs?: string | null;
  scoreCp?: number;
  depth?: number;
  nodes?: number;
  timeMs?: number;
  fromBook?: boolean;
  engineBackend?: EngineBackendKind;
  completed?: number;
  total?: number;
  results?: unknown[];
}

export interface SearchPositionOptions {
  /** 0 或 >= 6 在 WASM/NNUE 后端下视为「不限深度、纯时间驱动」 */
  maxDepth: number;
  timeLimitMs: number;
  multiPv?: number;
  /** 需要 rankedMoves 候选数（仅用于低/中难度多样性或重复避让） */
  rankedCount?: number;
  /** WASM 引擎原生棋力档位 0..20（20 为满强度） */
  skill?: number;
}

export interface SearchPositionResult {
  fen: string;
  depth: number;
  nodes: number;
  timeMs: number;
  scoreCp: number;
  winRateRed: number;
  bestMoveIccs: string | null;
  threatMoveIccs: string | null;
  pvs: { rank: number; scoreCp: number; winRateRed: number; movesIccs: string[] }[];
  mateIn: number | null;
  rankedMoves?: { iccs: string; scoreSide: number }[];
  engineBackend?: EngineBackendKind;
}
