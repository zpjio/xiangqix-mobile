import React from 'react';
import { ArrowRight, BookOpen, CheckCircle2, RotateCcw, Swords, XCircle } from 'lucide-react';
import { formatPawnScore } from './types';
import type { MicroPracticeSessionProgress, MicroPracticeTask } from './types';

export interface MicroPracticeReceiptViewProps {
  task: MicroPracticeTask;
  isMistakeTask: boolean;
  wonByCheckmate: boolean;
  lostByCheckmate: boolean;
  sparringOutcome: 'pending' | 'survived' | 'blown' | 'skipped' | null;
  liveEvalCp: number;
  attempts: number;
  showHintArrow: boolean;
  usedHintInRun: boolean;
  sessionProgress?: MicroPracticeSessionProgress;
  targetRounds: number;
  hasNextTask?: boolean;
  nextTaskLabel?: string;
  startBonusSparring: () => void;
  resetRunner: () => void;
  onNextTask?: () => void;
  onExit: () => void;
  onSendToAnalysis?: () => void;
}

export const MicroPracticeReceiptView: React.FC<MicroPracticeReceiptViewProps> = ({
  task,
  isMistakeTask,
  wonByCheckmate,
  lostByCheckmate,
  sparringOutcome,
  liveEvalCp,
  attempts,
  showHintArrow,
  usedHintInRun,
  sessionProgress,
  targetRounds,
  hasNextTask,
  nextTaskLabel,
  startBonusSparring,
  resetRunner,
  onNextTask,
  onExit,
  onSendToAnalysis,
}) => (
          <div
            className="rounded-xl border xq-elevated p-3.5 flex flex-col gap-2.5"
            style={{
              borderColor:
                lostByCheckmate && !isMistakeTask ? 'var(--xq-accent-crimson)' : 'var(--xq-accent-jade)',
            }}
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div
                  className="text-xs font-semibold inline-flex items-center gap-1"
                  style={{
                    color:
                      lostByCheckmate && !isMistakeTask ? 'var(--xq-accent-crimson)' : 'var(--xq-accent-jade)',
                  }}
                >
                  {lostByCheckmate && !isMistakeTask ? (
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{lostByCheckmate && !isMistakeTask ? '实战未通过' : '巩固回执'}</span>
                </div>
                <div className="text-[15px] font-bold xq-text-primary mt-0.5 leading-snug">
                  {wonByCheckmate
                    ? '绝杀通关 · 棋感已巩固'
                    : lostByCheckmate
                    ? isMistakeTask
                      ? '加练被反杀 · 巩固仍已记录'
                      : '对练被反杀 · 本关暂未通关'
                    : isMistakeTask && sparringOutcome === 'survived'
                    ? '稳守成功 · 优势转化扎实'
                    : isMistakeTask
                    ? '正着命中 · 漏着已巩固'
                    : '成功稳守胜势 · 训练完成'}
                </div>
              </div>
              {onSendToAnalysis && (
                <button
                  type="button"
                  onClick={onSendToAnalysis}
                  title="转入复盘室深度拆解此局面"
                  className="h-8 px-2.5 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                  <span>深拆</span>
                </button>
              )}
            </div>

            <div
              className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs xq-text-secondary font-mono-tabular border-y py-2"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              {typeof task.lossCp === 'number' && task.lossCp > 0 ? (
                <>
                  <span>原着亏 {(task.lossCp / 100).toFixed(1)} 兵</span>
                  <span className="opacity-40">→</span>
                  <span className="font-bold" style={{ color: 'var(--xq-accent-jade)' }}>
                    现局面 {wonByCheckmate ? '一击绝杀' : formatPawnScore(liveEvalCp, task.camp)}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    关键正着：{attempts === 0 && !showHintArrow && !usedHintInRun ? '一次命中' : `尝试 ${attempts + 1} 次`}
                  </span>
                  <span className="opacity-40">·</span>
                  <span
                    className="font-bold"
                    style={{
                      color: lostByCheckmate ? 'var(--xq-accent-crimson)' : 'var(--xq-accent-jade)',
                    }}
                  >
                    终局评估 {wonByCheckmate ? '绝杀' : lostByCheckmate ? '被反杀' : formatPawnScore(liveEvalCp, task.camp)}
                  </span>
                </>
              )}
              {task.sourceKind === 'mistake' && (
                <>
                  <span className="opacity-40">·</span>
                  <span>间隔复习箱已升级</span>
                  {sparringOutcome === 'blown' && (
                    <span style={{ color: 'var(--xq-accent-crimson)' }}>
                      · 加练被反杀，下次复测引擎将加强
                    </span>
                  )}
                  {sparringOutcome === 'skipped' && (
                    <span className="xq-text-muted">· 加练未完成，难度未调整</span>
                  )}
                </>
              )}
            </div>

            {sessionProgress?.requeuedForRetry && !sessionProgress.isRetryPass && (
              <div
                className="text-xs font-medium px-3 py-2 rounded-lg border flex items-center gap-1.5"
                style={{
                  color: 'var(--xq-accent-gold)',
                  borderColor: 'var(--xq-accent-gold)',
                  background: 'var(--xq-bg-surface)',
                }}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>本题已加入本组末尾「错题回炉」，练完其余题后再巩固一次</span>
              </div>
            )}

            {isMistakeTask && sparringOutcome === 'pending' && (
              <button
                type="button"
                onClick={startBonusSparring}
                className="min-h-[44px] w-full rounded-xl xq-btn-secondary text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Swords className="w-4 h-4" style={{ color: 'var(--xq-accent-gold)' }} />
                可选加练 · 与引擎稳守 {targetRounds} 回合
              </button>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={resetRunner}
                className={`min-h-[44px] rounded-xl text-[13px] whitespace-nowrap cursor-pointer ${
                  lostByCheckmate && !isMistakeTask ? 'xq-btn-primary font-bold' : 'xq-btn-secondary font-semibold'
                }`}
              >
                再练一遍
              </button>
              {hasNextTask && onNextTask ? (
                <button
                  type="button"
                  onClick={onNextTask}
                  className={`min-h-[44px] rounded-xl text-[13px] inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${
                    lostByCheckmate && !isMistakeTask ? 'xq-btn-secondary font-semibold' : 'xq-btn-primary font-bold'
                  }`}
                >
                  {nextTaskLabel || '进入下一题'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onExit}
                  className={`min-h-[44px] rounded-xl text-[13px] whitespace-nowrap cursor-pointer ${
                    lostByCheckmate && !isMistakeTask ? 'xq-btn-secondary font-semibold' : 'xq-btn-primary font-bold'
                  }`}
                >
                  返回练棋
                </button>
              )}
            </div>
          </div>
);
