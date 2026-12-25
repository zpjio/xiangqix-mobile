import React, { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Sparkles,
} from 'lucide-react';
import {
  getFeatureQuotaInfo,
  getLocalDateKey,
  POINTS_CONFIG,
  PointsWalletState,
} from '@xiangqix/core';
import { Button } from '../ui/Button';

export type DailyTaskTarget = 'play' | 'puzzle' | 'mistake';

export interface PointsCheckInCardProps {
  wallet: PointsWalletState;
  consecutiveDays: number;
  nextCheckIn: {
    alreadyCheckedIn: boolean;
    rewardAmount: number;
  };
  checkInNotice: string | null;
  isPro?: boolean;
  onDailyCheckIn: () => void;
  onGoDailyTask?: (target: DailyTaskTarget) => void;
}

function formatLedgerDate(ts: number): string {
  const dt = new Date(ts);
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${m}-${d} ${hh}:${mm}`;
}

export const PointsCheckInCard: React.FC<PointsCheckInCardProps> = ({
  wallet,
  consecutiveDays,
  nextCheckIn,
  checkInNotice,
  isPro = false,
  onDailyCheckIn,
  onGoDailyTask,
}) => {
  const today = getLocalDateKey();
  const recentLedger = useMemo(() => wallet.ledger.slice(0, 5), [wallet.ledger]);
  const aiHintQuota = useMemo(() => getFeatureQuotaInfo(wallet, 'ai_hint'), [wallet]);
  const reviewQuota = useMemo(() => getFeatureQuotaInfo(wallet, 'game_review'), [wallet]);
  const puzzleQuota = useMemo(() => getFeatureQuotaInfo(wallet, 'puzzle_hint'), [wallet]);

  const quotaPills = [
    { key: 'ai_hint', label: '支招', info: aiHintQuota },
    { key: 'game_review', label: '分析', info: reviewQuota },
    { key: 'puzzle_hint', label: '提示', info: puzzleQuota },
  ];

  const dailyTasks = useMemo(() => {
    const isClaimed = (id: 'daily_play' | 'daily_puzzle' | 'daily_mistake') =>
      Boolean(wallet.dailyTasksClaimed[`${today}:${id}`]) ||
      wallet.ledger.some((tx) => tx.idempotencyKey === `${id}:${today}`);

    return [
      {
        id: 'daily_play' as const,
        target: 'play' as DailyTaskTarget,
        title: '实战对弈（≥10 手）',
        reward: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play,
        actionLabel: '去对弈',
        done: isClaimed('daily_play'),
      },
      {
        id: 'daily_puzzle' as const,
        target: 'puzzle' as DailyTaskTarget,
        title: '完成 1 道专题闯关',
        reward: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_puzzle,
        actionLabel: '去闯关',
        done: isClaimed('daily_puzzle'),
      },
      {
        id: 'daily_mistake' as const,
        target: 'mistake' as DailyTaskTarget,
        title: '巩固复盘 1 道错题',
        reward: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_mistake,
        actionLabel: '去复盘',
        done: isClaimed('daily_mistake'),
      },
    ];
  }, [wallet.dailyTasksClaimed, wallet.ledger, today]);

  const completedTaskCount = dailyTasks.filter((t) => t.done).length;
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'tasks' | 'ledger'>('none');

  if (isPro) {
    return (
      <div
        className="px-3.5 sm:px-4 py-3 border-t flex items-center justify-between gap-2.5"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <div className="flex items-start gap-2 min-w-0">
          <Sparkles
            className="w-4 h-4 shrink-0 mt-0.5"
            style={{ color: 'var(--xq-accent-gold)' }}
          />
          <div className="min-w-0">
            <div className="text-xs font-semibold xq-text-primary leading-snug">
              已同步专业权益
            </div>
            <div className="text-xs xq-text-secondary mt-0.5 leading-snug">
              支招 / 复盘 / 残局提示免积分
            </div>
          </div>
        </div>
        <span
          className="px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border"
          style={{
            color: 'var(--xq-accent-gold)',
            borderColor: 'var(--xq-accent-gold)',
            backgroundColor: 'rgba(212, 161, 72, 0.12)',
          }}
        >
          全免积分
        </span>
      </div>
    );
  }

  return (
    <div
      className="px-3.5 sm:px-4 py-3 border-t flex flex-col gap-2"
      style={{ borderColor: 'var(--xq-border-subtle)' }}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs xq-text-muted min-w-0">
            <Coins className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
            <span className="whitespace-nowrap">棋艺积分</span>
            <span className="opacity-45 shrink-0">·</span>
            <span className="font-mono-tabular truncate">
              {consecutiveDays > 0 ? `已连签 ${consecutiveDays} 天` : '每日签到领积分'}
            </span>
          </div>
          <div className="flex items-baseline gap-2 mt-0.5 font-mono-tabular">
            <span
              className="text-xl font-extrabold leading-tight"
              style={{ color: 'var(--xq-accent-gold)' }}
            >
              {wallet.balance}
            </span>
          </div>
        </div>

        {nextCheckIn.alreadyCheckedIn ? (
          <div
            className="min-h-[40px] px-3 rounded-xl xq-elevated text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            style={{ color: 'var(--xq-accent-jade)' }}
          >
            <CalendarCheck2 className="w-4 h-4 shrink-0" />
            <span>今日已签</span>
          </div>
        ) : (
          <Button
            variant="primary"
            size="sm"
            onClick={onDailyCheckIn}
            className="shrink-0 font-bold"
          >
            <CalendarCheck2 className="w-4 h-4 shrink-0" />
            <span className="font-mono-tabular">签到 +{nextCheckIn.rewardAmount}</span>
          </Button>
        )}
      </div>

      {/* 今日免费额度透明化展示 */}
      <div className="flex flex-wrap items-center gap-1.5">
        {quotaPills.map(({ key, label, info }) => (
          <span
            key={key}
            className="px-2 py-0.5 rounded-lg xq-elevated text-xs font-mono-tabular xq-text-secondary whitespace-nowrap"
          >
            {info.freeRemaining > 0
              ? `${label}免 ${info.freeRemaining}/${info.freeLimit}`
              : `${label} -${info.cost}分`}
          </span>
        ))}
      </div>

      {checkInNotice && (
        <div
          className="text-xs font-medium flex items-center gap-1.5"
          style={{ color: 'var(--xq-accent-jade)' }}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{checkInNotice}</span>
        </div>
      )}

      {/* 单行双切换条：今日赚分任务 / 近期积分记录（合二为一节省首屏垂直高度） */}
      <div className="pt-2 border-t flex flex-col gap-1.5" style={{ borderColor: 'var(--xq-border-subtle)' }}>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setActiveDrawer((cur) => (cur === 'tasks' ? 'none' : 'tasks'))}
            className="min-h-[34px] py-1 flex items-center gap-1.5 text-xs transition-colors cursor-pointer"
            style={{
              color: activeDrawer === 'tasks' ? 'var(--xq-text-primary)' : 'var(--xq-text-muted)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
            <span className="font-mono-tabular font-medium">
              赚分任务 ({completedTaskCount}/{dailyTasks.length})
            </span>
            {activeDrawer === 'tasks' ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          {recentLedger.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveDrawer((cur) => (cur === 'ledger' ? 'none' : 'ledger'))}
              className="min-h-[34px] py-1 flex items-center gap-1 text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
              style={{
                color: activeDrawer === 'ledger' ? 'var(--xq-text-primary)' : 'var(--xq-text-muted)',
              }}
            >
              <span>积分明细</span>
              {activeDrawer === 'ledger' ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          )}
        </div>

        {activeDrawer === 'tasks' && (
          <div
            className="pt-1.5 border-t flex flex-col"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            {dailyTasks.map((task, idx) => (
              <div
                key={task.id}
                className={`py-2 flex items-center justify-between gap-2 text-xs ${idx > 0 ? 'border-t' : ''}`}
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <div className="min-w-0 flex items-center gap-1.5">
                  <span className="xq-text-primary truncate">{task.title}</span>
                  <span
                    className="font-mono-tabular font-semibold shrink-0"
                    style={{ color: 'var(--xq-accent-gold)' }}
                  >
                    +{task.reward}
                  </span>
                </div>
                {task.done ? (
                  <span
                    className="font-medium shrink-0 inline-flex items-center gap-1"
                    style={{ color: 'var(--xq-accent-jade)' }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>已完成</span>
                  </span>
                ) : onGoDailyTask ? (
                  <button
                    type="button"
                    onClick={() => onGoDailyTask(task.target)}
                    className="px-2.5 py-1 rounded-lg xq-btn-secondary text-xs font-medium shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    {task.actionLabel}
                  </button>
                ) : (
                  <span className="xq-text-muted shrink-0">未完成</span>
                )}
              </div>
            ))}
          </div>
        )}

        {activeDrawer === 'ledger' && recentLedger.length > 0 && (
          <div
            className="pt-1.5 border-t"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            {recentLedger.map((tx, idx) => (
              <div
                key={tx.id}
                className={`py-1.5 flex items-center justify-between gap-2 text-xs ${idx > 0 ? 'border-t' : ''}`}
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <div className="min-w-0">
                  <div className="xq-text-primary truncate">{tx.title}</div>
                  <div className="text-xs xq-text-muted font-mono-tabular">
                    {formatLedgerDate(tx.createdAt)}
                  </div>
                </div>
                <span
                  className="font-mono-tabular font-bold shrink-0"
                  style={{
                    color:
                      tx.type === 'earn'
                        ? 'var(--xq-accent-jade)'
                        : 'var(--xq-accent-crimson)',
                  }}
                >
                  {tx.type === 'earn'
                    ? `+${Math.abs(tx.amount)}`
                    : `-${Math.abs(tx.amount)}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
