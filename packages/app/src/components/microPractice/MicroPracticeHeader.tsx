import React from 'react';
import { ArrowLeft, Flame } from 'lucide-react';
import type { MicroPracticeSessionProgress, MicroPracticeTask, RunnerStage } from './types';

export interface MicroPracticeHeaderProps {
  task: MicroPracticeTask;
  stage: RunnerStage;
  bonusSparring: boolean;
  sparringRound: number;
  targetRounds: number;
  isMistakeTask: boolean;
  sparringOutcome: 'pending' | 'survived' | 'blown' | 'skipped' | null;
  sessionProgress?: MicroPracticeSessionProgress;
  onExit: () => void;
}

export const MicroPracticeHeader: React.FC<MicroPracticeHeaderProps> = ({
  task,
  stage,
  bonusSparring,
  sparringRound,
  targetRounds,
  isMistakeTask,
  sparringOutcome,
  sessionProgress,
  onExit,
}) => {
  const isRedCamp = task.camp === 'red';
  return (
  <>
        <div
          className="flex items-center justify-between gap-2 min-h-[44px]"
          style={{ paddingRight: 'var(--xq-capsule-right-inset, 0px)' }}
        >
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] px-2.5 -ml-1 rounded-xl text-[13px] font-semibold xq-text-secondary hover:text-[var(--xq-text-primary)] hover:bg-[var(--xq-bg-hover)] transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            返回
          </button>

          <div className="min-w-0 text-center flex-1">
            <div className="text-[13.5px] font-bold xq-text-primary truncate">{task.title}</div>
            <div className="text-xs xq-text-muted truncate font-mono-tabular">
              {stage === 'solve'
                ? '找关键正着'
                : stage === 'sparring'
                ? bonusSparring
                  ? `可选加练 · 稳守 ${Math.min(sparringRound + 1, targetRounds)}/${targetRounds}`
                  : `实战稳守 ${Math.min(sparringRound + 1, targetRounds)}/${targetRounds}`
                : isMistakeTask && sparringOutcome === 'pending'
                ? '巩固回执 · 加练可选'
                : '巩固回执'}
            </div>
          </div>

          <span
            className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0"
            style={{
              borderColor: isRedCamp ? 'rgba(181, 46, 37, 0.32)' : 'var(--xq-border-strong)',
              backgroundColor: isRedCamp ? 'rgba(181, 46, 37, 0.08)' : 'var(--xq-bg-surface)',
              color: isRedCamp ? 'var(--xq-eval-red)' : 'var(--xq-text-primary)',
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: isRedCamp ? 'var(--xq-eval-red)' : 'var(--xq-text-primary)' }}
              aria-hidden="true"
            />
            {isRedCamp ? '执红' : '执黑'}
          </span>
        </div>

        {sessionProgress && sessionProgress.totalCount > 0 && (
          <div className="flex items-center gap-2.5 px-0.5">
            <div
              className="flex-1 h-2 rounded-full overflow-hidden"
              style={{ background: 'var(--xq-bg-surface)' }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (Math.min(sessionProgress.clearedCount, sessionProgress.totalCount) /
                        sessionProgress.totalCount) *
                        100
                    )
                  )}%`,
                  background: 'var(--xq-accent-jade)',
                }}
              />
            </div>
            <span className="text-xs font-mono-tabular font-semibold xq-text-muted whitespace-nowrap shrink-0">
              {Math.min(sessionProgress.clearedCount, sessionProgress.totalCount)}/{sessionProgress.totalCount}
            </span>
            {sessionProgress.isRetryPass && (
              <span
                className="text-xs font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0"
                style={{
                  color: 'var(--xq-accent-crimson)',
                  borderColor: 'var(--xq-accent-crimson)',
                  background: 'var(--xq-bg-surface)',
                }}
              >
                错题回炉
              </span>
            )}
            {sessionProgress.combo >= 2 && (
              <span
                className="text-xs font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 whitespace-nowrap shrink-0 font-mono-tabular"
                style={{
                  color: 'var(--xq-accent-gold)',
                  borderColor: 'var(--xq-accent-gold)',
                  background: 'var(--xq-bg-surface)',
                }}
              >
                <Flame className="w-3.5 h-3.5 shrink-0" />
                {sessionProgress.combo >= 5
                  ? `${sessionProgress.combo}连绝杀`
                  : sessionProgress.combo >= 3
                  ? `${sessionProgress.combo}连破`
                  : '二连中'}
              </span>
            )}
          </div>
        )}
  </>
  );
};
