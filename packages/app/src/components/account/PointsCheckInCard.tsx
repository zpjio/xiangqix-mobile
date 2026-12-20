import React, { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
} from 'lucide-react';
import {
  getFeatureQuotaInfo,
  PointsWalletState,
} from '@xiangqix/core';
import { Button } from '../ui/Button';

export interface PointsCheckInCardProps {
  wallet: PointsWalletState;
  consecutiveDays: number;
  nextCheckIn: {
    alreadyCheckedIn: boolean;
    rewardAmount: number;
  };
  checkInNotice: string | null;
  onDailyCheckIn: () => void;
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
  onDailyCheckIn,
}) => {
  const [ledgerExpanded, setLedgerExpanded] = useState(false);

  const recentLedger = useMemo(() => wallet.ledger.slice(0, 5), [wallet.ledger]);
  const aiHintQuota = useMemo(() => getFeatureQuotaInfo(wallet, 'ai_hint'), [wallet]);
  const reviewQuota = useMemo(() => getFeatureQuotaInfo(wallet, 'game_review'), [wallet]);
  const puzzleQuota = useMemo(() => getFeatureQuotaInfo(wallet, 'puzzle_hint'), [wallet]);

  const quotaPills = [
    { key: 'ai_hint', label: '支招', info: aiHintQuota },
    { key: 'game_review', label: '复盘', info: reviewQuota },
    { key: 'puzzle_hint', label: '残局', info: puzzleQuota },
  ];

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
            <span className="text-xs xq-text-muted whitespace-nowrap">
              累计获得 {wallet.totalEarned}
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

      {/* 轻量可折叠积分明细 */}
      {recentLedger.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setLedgerExpanded((v) => !v)}
            className="w-full py-1 flex items-center justify-between text-xs xq-text-muted hover:text-[var(--xq-text-primary)] transition-colors cursor-pointer"
          >
            <span>近期积分记录（近 {recentLedger.length} 条）</span>
            {ledgerExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
          {ledgerExpanded && (
            <div
              className="mt-1.5 pt-1.5 border-t"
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
      )}
    </div>
  );
};
