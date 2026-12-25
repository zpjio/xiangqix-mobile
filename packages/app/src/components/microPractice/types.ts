import { Camp, DifficultyLevel, PointsWalletState, QuotaFeatureId, UserPreferences } from '@xiangqix/core';

export interface MicroPracticeTask {
  id: string;
  sourceKind: 'mistake' | 'anti-trap' | 'tactic' | 'endgame';
  title: string;
  subtitle: string;
  fen: string;
  camp: Camp;
  solutionIccs: string[];
  badMoveIccs?: string;
  badMoveLabel?: string;
  bestMoveLabel?: string;
  lossCp?: number;
  principle: string;
  sparringRounds?: number;
  sparringDifficulty?: DifficultyLevel;
}

export interface MicroPracticeReceipt {
  taskId: string;
  sourceKind: MicroPracticeTask['sourceKind'];
  /** 本题是否真正通关（非错题专项在对练阶段被引擎反杀时为 false，仍上报用于清零连对与错题回炉） */
  passed?: boolean;
  solvedCleanly: boolean;
  attemptsOnKeyMove: number;
  sparringCompletedRounds: number;
  sparringTargetRounds: number;
  finalEvalCp: number;
  wonByCheckmate: boolean;
}

export interface MicroPracticeSessionProgress {
  clearedCount: number;
  totalCount: number;
  combo: number;
  isRetryPass?: boolean;
  requeuedForRetry?: boolean;
}

export interface MicroPracticeRunnerProps {
  task: MicroPracticeTask;
  prefs: UserPreferences;
  pointsWallet?: PointsWalletState;
  onConsumeFeature?: (params: {
    feature: QuotaFeatureId;
    gameFingerprint?: string;
    isExemptFree?: boolean;
    exemptReason?: string;
    customTitle?: string;
  }) => boolean;
  onExit: () => void;
  onComplete: (receipt: MicroPracticeReceipt) => void;
  /** 错题「可选加练」结束后的难度信号回调（正着命中时巩固已即时成立，此处只回报稳守/被反杀） */
  onBonusSparringOutcome?: (taskId: string, survived: boolean, usedDifficulty?: DifficultyLevel) => void;
  onNextTask?: () => void;
  hasNextTask?: boolean;
  nextTaskLabel?: string;
  sessionProgress?: MicroPracticeSessionProgress;
  onSendToAnalysis?: () => void;
}

export type RunnerStage = 'solve' | 'sparring' | 'receipt';

export function formatPawnScore(cp: number, camp: Camp): string {
  const rel = camp === 'red' ? cp : -cp;
  const pawns = rel / 100;
  if (Math.abs(pawns) >= 50) {
    return pawns > 0 ? '胜势确立' : '陷入败势';
  }
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)} 兵`;
}
