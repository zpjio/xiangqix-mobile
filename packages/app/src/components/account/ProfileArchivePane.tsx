import React from 'react';
import {
  ArrowRight,
  Award,
  BookMarked,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import {
  analyzeMistakeWeaknessProfile,
  buildLocalArchiveDigest,
  UserProgress,
} from '@xiangqix/core';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import { Button } from '../ui/Button';
import { GroupedCard } from '../ui/GroupedCard';

export interface ProfileArchivePaneProps {
  progress: UserProgress;
  isCalibrated: boolean;
  rankInfo: ReturnType<typeof getRankForElo>;
  digest: ReturnType<typeof buildLocalArchiveDigest>;
  weakness: ReturnType<typeof analyzeMistakeWeaknessProfile>;
  onClose: () => void;
  onNavigateTab: (tab: 'challenge' | 'play' | 'studio') => void;
  onOpenChallengeShortcut?: (target: 'daily' | 'mistakes' | 'repertoire') => void;
  onOpenStudioShortcut?: (target: 'archive') => void;
}

const PHASE_LABELS: Record<'opening' | 'middlegame' | 'endgame', string> = {
  opening: '开局',
  middlegame: '中局',
  endgame: '残局',
};

export const ProfileArchivePane: React.FC<ProfileArchivePaneProps> = ({
  progress,
  isCalibrated,
  rankInfo,
  digest,
  weakness,
  onClose,
  onNavigateTab,
  onOpenChallengeShortcut,
  onOpenStudioShortcut,
}) => {
  return (
    <div className="flex flex-col gap-3.5">
      {/* 段位与关键指标一体化卡片 */}
      <div
        className="rounded-2xl xq-surface border overflow-hidden"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <div className="p-4 flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-xs xq-text-muted flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-gold)' }} />
                <span>当前棋力段位</span>
              </div>
              <div className="text-xl font-bold font-serif-sc xq-text-primary mt-0.5">
                {isCalibrated ? rankInfo.current.name : '棋力待定级'}
              </div>
            </div>
            <div className="text-right font-mono-tabular">
              <div className="text-xs xq-text-muted">棋力分</div>
              <div
                className="text-2xl font-extrabold leading-tight"
                style={{ color: 'var(--xq-accent-gold)' }}
              >
                {isCalibrated ? digest.elo : '--'}
              </div>
            </div>
          </div>

          {isCalibrated ? (
            <div className="flex flex-col gap-1">
              <div
                className="w-full h-1.5 rounded-full overflow-hidden"
                style={{ backgroundColor: 'var(--xq-bg-hover)' }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${rankInfo.progressPct}%`,
                    backgroundColor: 'var(--xq-accent-gold)',
                  }}
                />
              </div>
              <div className="text-xs xq-text-secondary flex items-center justify-between font-mono-tabular">
                <span>
                  {rankInfo.next
                    ? `距「${rankInfo.next.name}」差 ${rankInfo.pointsToNext} 分`
                    : '已达最高段位'}
                </span>
                <span>峰值 {progress.rankProfile.peakElo}</span>
              </div>
            </div>
          ) : (
            <div className="text-xs xq-text-secondary">
              完成 3 分钟快测或实战定级后解锁初始棋力段位
            </div>
          )}
        </div>

        {/* 单行四列紧凑战绩条（替代厚重 2x2 格） */}
        <div
          className="grid grid-cols-4 border-t font-mono-tabular text-center"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <div className="py-2.5 px-1 border-r" style={{ borderColor: 'var(--xq-border-subtle)' }}>
            <div className="text-xs xq-text-muted">评测局</div>
            <div className="text-[13.5px] font-bold xq-text-primary mt-0.5">{digest.rankedGames}</div>
          </div>
          <div className="py-2.5 px-1 border-r" style={{ borderColor: 'var(--xq-border-subtle)' }}>
            <div className="text-xs xq-text-muted">胜率</div>
            <div className="text-[13.5px] font-bold xq-text-primary mt-0.5">
              {digest.rankedGames > 0 ? `${digest.winRatePct}%` : '--'}
            </div>
          </div>
          <div className="py-2.5 px-1 border-r" style={{ borderColor: 'var(--xq-border-subtle)' }}>
            <div className="text-xs xq-text-muted">连胜</div>
            <div className="text-[13.5px] font-bold xq-text-primary mt-0.5">
              {progress.rankProfile.winStreak}
            </div>
          </div>
          <div className="py-2.5 px-1">
            <div className="text-xs xq-text-muted">待修错题</div>
            <div
              className="text-[13.5px] font-bold mt-0.5"
              style={{
                color:
                  digest.dueMistakeCount > 0
                    ? 'var(--xq-accent-crimson)'
                    : 'var(--xq-accent-jade)',
              }}
            >
              {digest.dueMistakeCount}
            </div>
          </div>
        </div>

        {/* 近期评测棋力走势（至少 2 局正式评测后展示，直观呈现涨棋轨迹） */}
        {(() => {
          const recent = (progress.rankProfile.recentRatedHistory || []).slice(0, 10).reverse();
          if (recent.length < 2) return null;
          const minElo = Math.min(...recent.map((r) => r.eloAfter));
          const maxElo = Math.max(...recent.map((r) => r.eloAfter));
          const span = Math.max(20, maxElo - minElo);
          const netDiff = recent[recent.length - 1].eloAfter - (recent[0].eloAfter - recent[0].delta);
          return (
            <div
              className="px-4 py-3 border-t flex flex-col gap-2"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold xq-text-primary">
                  近期评测走势（近 {recent.length} 局）
                </span>
                <span
                  className="font-mono-tabular font-bold whitespace-nowrap"
                  style={{
                    color:
                      netDiff > 0
                        ? 'var(--xq-accent-jade)'
                        : netDiff < 0
                        ? 'var(--xq-accent-crimson)'
                        : 'var(--xq-text-muted)',
                  }}
                >
                  {netDiff > 0 ? `+${netDiff}` : netDiff} 分
                </span>
              </div>
              <div className="h-14 flex items-end gap-1.5 pt-1">
                {recent.map((snap, idx) => {
                  const normPct = Math.round(((snap.eloAfter - minElo) / span) * 72 + 24);
                  const barColor =
                    snap.outcome === 1
                      ? 'var(--xq-accent-jade)'
                      : snap.outcome === 0
                      ? 'var(--xq-accent-crimson)'
                      : 'var(--xq-accent-gold)';
                  return (
                    <div
                      key={`${snap.playedAt}-${idx}`}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1 min-w-0"
                      title={`第 ${idx + 1} 局：${snap.eloAfter}分 (${snap.delta >= 0 ? `+${snap.delta}` : snap.delta})`}
                    >
                      <div
                        className="w-full max-w-[18px] rounded-t-md"
                        style={{
                          height: `${normPct}%`,
                          backgroundColor: barColor,
                          opacity: idx === recent.length - 1 ? 1 : 0.72,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-xs font-mono-tabular xq-text-muted">
                <span>低 {minElo}</span>
                <span>绿胜 · 金和 · 红负</span>
                <span>高 {maxElo}</span>
              </div>
            </div>
          );
        })()}

        {/* 开·中·残失着分布（同卡细线承接，无嵌套套娃卡片） */}
        <div
          className="px-4 py-3 border-t flex flex-col gap-2.5"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold xq-text-primary">开 · 中 · 残 失着分布</span>
            {weakness && weakness.totalMistakes > 0 ? (
              <span className="text-xs font-mono-tabular xq-text-muted">
                均损 {weakness.avgLossPawns} 兵
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateTab('challenge');
                }}
                className="text-xs font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                style={{ color: 'var(--xq-accent-gold)' }}
              >
                <span>去评测</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {weakness && weakness.totalMistakes > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-xs font-mono-tabular">
                {(['opening', 'middlegame', 'endgame'] as const).map((phase) => {
                  const count = weakness.phaseCounts[phase];
                  const isWeakest = weakness.weakestPhase === phase && count > 0;
                  return (
                    <span key={phase} className="inline-flex items-baseline gap-1">
                      <span className="xq-text-muted">{PHASE_LABELS[phase]}</span>
                      <span
                        className="font-bold"
                        style={{
                          color: isWeakest
                            ? 'var(--xq-accent-crimson)'
                            : 'var(--xq-text-primary)',
                        }}
                      >
                        {count}
                      </span>
                    </span>
                  );
                })}
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onClose();
                  if (onOpenChallengeShortcut) onOpenChallengeShortcut('mistakes');
                  else onNavigateTab('challenge');
                }}
                className="shrink-0"
              >
                <span>去巩固</span>
                <ArrowRight className="w-3 h-3" />
              </Button>
            </div>
          ) : (
            <p className="text-xs xq-text-muted leading-relaxed">
              完成 3 分钟快测或实战评测后，自动统计开中残薄弱项。
            </p>
          )}
        </div>
      </div>

      {/* 我的资产直达列表 */}
      <GroupedCard>
        <button
          type="button"
          onClick={() => {
            onClose();
            if (onOpenChallengeShortcut) onOpenChallengeShortcut('mistakes');
            else onNavigateTab('challenge');
          }}
          className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--xq-bg-hover)] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-crimson)' }} />
            <div className="min-w-0">
              <div className="text-[13.5px] font-medium xq-text-primary">错题档案</div>
              <div className="text-xs xq-text-muted font-mono-tabular">
                累计 {digest.mistakeCount} 道 · 待复习 {digest.dueMistakeCount} 道
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            if (onOpenStudioShortcut) onOpenStudioShortcut('archive');
            else onNavigateTab('studio');
          }}
          className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--xq-bg-hover)] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <BookMarked className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
            <div className="min-w-0">
              <div className="text-[13.5px] font-medium xq-text-primary">棋谱档案库</div>
              <div className="text-xs xq-text-muted font-mono-tabular">
                最近对局与我的收藏 · 已存 {digest.savedGamesCount} 局
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
        </button>
      </GroupedCard>
    </div>
  );
};
