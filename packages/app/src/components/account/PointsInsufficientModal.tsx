import React, { useMemo } from 'react';
import { CalendarCheck2, CheckCircle2, Coins, Gift, Sparkles } from 'lucide-react';
import {
  getLocalDateKey,
  getNextCheckInReward,
  normalizePointsWallet,
  POINTS_CONFIG,
  PointsWalletState,
} from '@xiangqix/core';
import type { PointsInsufficientPrompt } from '@/store/appStore';
import { BottomSheetModal } from '../ui';
import type { DailyTaskTarget } from './PointsCheckInCard';

export interface PointsInsufficientModalProps {
  open: boolean;
  prompt: PointsInsufficientPrompt | null;
  wallet: PointsWalletState | undefined;
  onClose: () => void;
  onCheckIn: () => { awarded: number; consecutiveDays: number; alreadyCheckedIn: boolean };
  onGoDailyTask: (target: DailyTaskTarget) => void;
  onOpenPersonalCenter: () => void;
}

export const PointsInsufficientModal: React.FC<PointsInsufficientModalProps> = ({
  open,
  prompt,
  wallet: rawWallet,
  onClose,
  onCheckIn,
  onGoDailyTask,
  onOpenPersonalCenter,
}) => {
  const today = getLocalDateKey();
  const wallet = useMemo(() => normalizePointsWallet(rawWallet, false, today), [rawWallet, today]);
  const nextCheckIn = useMemo(() => getNextCheckInReward(wallet, today), [wallet, today]);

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

  if (!open || !prompt) return null;

  const shortfall = Math.max(0, prompt.cost - wallet.balance);
  const canContinueAfterCheckIn =
    !nextCheckIn.alreadyCheckedIn &&
    wallet.balance + nextCheckIn.rewardAmount >= prompt.cost &&
    Boolean(prompt.onRetry);

  const handleQuickCheckIn = () => {
    const res = onCheckIn();
    if (!res.alreadyCheckedIn && wallet.balance + res.awarded >= prompt.cost && prompt.onRetry) {
      const retry = prompt.onRetry;
      onClose();
      retry();
    }
  };

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="积分不足 · 快速领取"
      subtitle={`${prompt.featureLabel}需 ${prompt.cost} 积分，当前余额 ${wallet.balance} 积分${shortfall > 0 ? `（还差 ${shortfall} 积分）` : ''}`}
      maxWidthClass="max-w-md"
    >
      <div className="px-4 py-3.5 flex flex-col gap-3">
        {!nextCheckIn.alreadyCheckedIn ? (
          <div
            className="rounded-2xl border p-3.5 flex flex-col gap-2.5"
            style={{
              borderColor: 'color-mix(in srgb, var(--xq-accent-gold) 45%, var(--xq-border-subtle))',
              background: 'color-mix(in srgb, var(--xq-accent-gold) 8%, var(--xq-bg-surface))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarCheck2
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--xq-accent-gold)' }}
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold xq-text-primary">
                    今日签到领 +{nextCheckIn.rewardAmount} 积分
                  </div>
                  <div className="text-xs xq-text-muted">
                    第 {nextCheckIn.nextCycleDay} 天连签奖励 · 满 7 天最高 +{POINTS_CONFIG.CHECKIN_CYCLE_REWARDS[6]} 积分
                  </div>
                </div>
              </div>
              <span
                className="px-2 py-0.5 rounded-full text-xs font-bold font-mono-tabular shrink-0"
                style={{
                  background: 'color-mix(in srgb, var(--xq-accent-gold) 18%, transparent)',
                  color: 'var(--xq-accent-gold)',
                }}
              >
                +{nextCheckIn.rewardAmount}
              </span>
            </div>
            <button
              type="button"
              onClick={handleQuickCheckIn}
              className="w-full min-h-[42px] rounded-xl xq-btn-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                {canContinueAfterCheckIn
                  ? `立即签到领 +${nextCheckIn.rewardAmount} 分并继续`
                  : `立即签到领 +${nextCheckIn.rewardAmount} 积分`}
              </span>
            </button>
          </div>
        ) : (
          <div
            className="rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
            style={{
              borderColor: 'var(--xq-border-subtle)',
              background: 'var(--xq-bg-surface)',
            }}
          >
            <span className="inline-flex items-center gap-1.5 xq-text-secondary">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
              <span>今日已签到</span>
            </span>
            <span className="xq-text-muted">免费额度明日 00:00 自动重置</span>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs xq-text-muted px-0.5">
            <span className="inline-flex items-center gap-1 font-semibold xq-text-secondary">
              <Gift className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
              <span>完成日常任务免费赚分</span>
            </span>
            <span className="font-mono-tabular">
              每日最高 +{POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play + POINTS_CONFIG.DAILY_TASK_REWARDS.daily_puzzle + POINTS_CONFIG.DAILY_TASK_REWARDS.daily_mistake} 分
            </span>
          </div>
          <div
            className="rounded-xl border overflow-hidden"
            style={{
              borderColor: 'var(--xq-border-subtle)',
              background: 'var(--xq-bg-surface)',
            }}
          >
            {dailyTasks.map((task, idx) => (
              <div
                key={task.id}
                className={`px-3 py-2.5 flex items-center justify-between gap-2 ${idx > 0 ? 'border-t' : ''}`}
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium xq-text-primary truncate">{task.title}</div>
                  <div
                    className="text-xs font-mono-tabular mt-0.5"
                    style={{ color: task.done ? 'var(--xq-text-muted)' : 'var(--xq-accent-gold)' }}
                  >
                    {task.done ? '今日已领取' : `完成即得 +${task.reward} 积分`}
                  </div>
                </div>
                {task.done ? (
                  <span
                    className="inline-flex items-center gap-1 text-xs font-medium shrink-0"
                    style={{ color: 'var(--xq-accent-jade)' }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    已完成
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onGoDailyTask(task.target);
                    }}
                    className="min-h-[32px] px-3 rounded-lg xq-btn-secondary text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {task.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPersonalCenter();
            }}
            className="inline-flex items-center gap-1 text-xs xq-text-muted hover:xq-text-primary cursor-pointer py-1.5"
          >
            <Coins className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
            <span>查看积分明细</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] px-3.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer"
          >
            稍后再说
          </button>
        </div>
      </div>
    </BottomSheetModal>
  );
};
