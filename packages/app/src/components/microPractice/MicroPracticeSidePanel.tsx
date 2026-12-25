import React from 'react';
import type { MicroPracticeTask, RunnerStage } from './types';

export interface MicroPracticeSidePanelProps {
  task: MicroPracticeTask;
  stage: RunnerStage;
  isMistakeTask: boolean;
  targetRounds: number;
  showHintArrow: boolean;
}

export const MicroPracticeSidePanel: React.FC<MicroPracticeSidePanelProps> = ({
  task,
  stage,
  isMistakeTask,
  targetRounds,
  showHintArrow,
}) => (
      <aside
        className="hidden lg:flex flex-col gap-3 rounded-2xl border xq-elevated p-4"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold xq-text-muted">{task.subtitle}</div>
            <h3 className="text-[16px] font-bold xq-text-primary mt-0.5">{task.title}</h3>
          </div>
          <span
            className="text-xs font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0"
            style={{
              borderColor: task.camp === 'red' ? 'rgba(181, 46, 37, 0.32)' : 'var(--xq-border-strong)',
              color: task.camp === 'red' ? 'var(--xq-eval-red)' : 'var(--xq-text-primary)',
              backgroundColor: task.camp === 'red' ? 'rgba(181, 46, 37, 0.08)' : 'var(--xq-bg-surface)',
            }}
          >
            {task.camp === 'red' ? '执红' : '执黑'}
          </span>
        </div>

        <div
          className="flex flex-col gap-2 text-[12.5px] xq-text-secondary border-t pt-3"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <div className="font-semibold xq-text-primary">训练步骤</div>
          <div className={stage === 'solve' ? 'xq-text-primary font-semibold' : 'opacity-65'}>
            1. 破招找正着（红/绿箭头对比，无扣血惩罚）
          </div>
          <div className={stage === 'sparring' ? 'xq-text-primary font-semibold' : 'opacity-65'}>
            2. {isMistakeTask ? '（可选加练）连战引擎' : '连战引擎'} {targetRounds} 回合，把优势走稳
          </div>
          <div className={stage === 'receipt' ? 'font-semibold' : 'opacity-65'} style={stage === 'receipt' ? { color: 'var(--xq-accent-jade)' } : undefined}>
            3.{' '}
            {isMistakeTask
              ? '正着命中即巩固，加练生成转化回执'
              : '生成分值扭转回执并更新间隔复习'}
          </div>
        </div>

        {(task.badMoveLabel || task.bestMoveLabel) && (
          <div
            className="border-t pt-3 flex flex-col gap-1.5 text-[12px]"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            {task.badMoveLabel && (
              <div style={{ color: 'var(--xq-accent-crimson)' }}>原着/陷阱：{task.badMoveLabel}</div>
            )}
            {showHintArrow && task.bestMoveLabel && (
              <div style={{ color: 'var(--xq-accent-jade)' }}>正着参考：{task.bestMoveLabel}</div>
            )}
          </div>
        )}

        <div
          className="border-t pt-3 text-[12.5px] leading-relaxed xq-text-secondary"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <div className="text-xs font-semibold xq-text-muted mb-1">核心棋理</div>
          {task.principle}
        </div>
      </aside>
);
