import React, { useMemo } from 'react';
import {
  BookMarked,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  GraduationCap,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  type Camp,
  type EngineEvaluation,
  type MoveQuality,
  type MoveRecord,
  synthesizePlainReviewSummary,
} from '@xiangqix/core';
import type { OpeningRetryMistake } from './OpeningAnalysisDock';

const QUALITY_BADGE: Record<MoveQuality, { label: string; color: string }> = {
  brilliant: { label: '妙', color: 'var(--xq-badge-best)' },
  good: { label: '好', color: 'var(--xq-badge-good)' },
  neutral: { label: '', color: 'var(--xq-text-muted)' },
  inaccuracy: { label: '缓', color: 'var(--xq-badge-inaccuracy)' },
  mistake: { label: '疑', color: 'var(--xq-badge-mistake)' },
  blunder: { label: '漏', color: 'var(--xq-badge-blunder)' },
};

export interface OpeningContextualCardProps {
  moves: MoveRecord[];
  activePly: number;
  hasReviewed: boolean;
  isReviewing: boolean;
  reviewProgress: { completed: number; total: number } | null;
  analysisEnabled: boolean;
  isEvaluating: boolean;
  evaluation: EngineEvaluation | null;
  openingName?: string;
  retryMistake: OpeningRetryMistake | null;
  reviewFocusCamp?: Camp;
  savedMistakeIds: Set<string>;
  onExitRetry: () => void;
  onRevealRetryBest: () => void;
  onSelectPly: (ply: number) => void;
  onStartRetryMistake: (move: MoveRecord) => void;
  onTryBestMove: (move: MoveRecord) => void;
  onCollectSingleMistake: (move: MoveRecord) => void;
  onOpenAnalysisSheet: (preferTab?: 'engine' | 'review') => void;
}

function landingPlyForMove(m: MoveRecord): number {
  return m.quality === 'brilliant' ? m.ply : Math.max(0, m.ply - 1);
}

/**
 * 复盘主舞台「单一情境分析槽」（互斥渲染 1 张紧凑卡，告别多条带堆叠与频繁开关抽屉）：
 * 1) 全盘分析进行中 → 进度条
 * 2) 失着即练态 → 交互引导卡
 * 3) 已复盘且停在关键手/失着（准备位或刚走出）→ 内联白话教练卡 + 重走/试演/收错题 + 上下拐点直达
 * 4) 默认常态（仅移动端显示）→ 精简实时评分 + 主变摘要 + 一键跳失着/查看详情
 */
export const OpeningContextualCard: React.FC<OpeningContextualCardProps> = ({
  moves,
  activePly,
  hasReviewed,
  isReviewing,
  reviewProgress,
  analysisEnabled,
  isEvaluating,
  evaluation,
  openingName,
  retryMistake,
  reviewFocusCamp,
  savedMistakeIds,
  onExitRetry,
  onRevealRetryBest,
  onSelectPly,
  onStartRetryMistake,
  onTryBestMove,
  onCollectSingleMistake,
  onOpenAnalysisSheet,
}) => {
  const turningPoints = useMemo(() => {
    if (!hasReviewed) return [] as MoveRecord[];
    const allTp = moves.filter(
      (m) => m.quality === 'blunder' || m.quality === 'mistake' || m.quality === 'brilliant'
    );
    if (!reviewFocusCamp) return allTp;
    const mine = allTp.filter((m) => m.camp === reviewFocusCamp);
    return mine.length > 0 ? mine : allTp;
  }, [hasReviewed, moves, reviewFocusCamp]);

  const mistakeCount = useMemo(
    () => turningPoints.filter((m) => m.quality === 'blunder' || m.quality === 'mistake').length,
    [turningPoints]
  );

  const focused = useMemo(() => {
    if (!hasReviewed) return null;
    const upcoming = moves[activePly];
    if (upcoming && (upcoming.quality === 'blunder' || upcoming.quality === 'mistake')) {
      return { move: upcoming, isPreviewBefore: true };
    }
    const justPlayed = activePly > 0 ? moves[activePly - 1] : undefined;
    if (
      justPlayed &&
      (justPlayed.quality === 'blunder' ||
        justPlayed.quality === 'mistake' ||
        justPlayed.quality === 'brilliant')
    ) {
      return { move: justPlayed, isPreviewBefore: false };
    }
    return null;
  }, [hasReviewed, moves, activePly]);

  const navTargets = useMemo(() => {
    if (turningPoints.length === 0) return null;
    const curIdx = focused
      ? turningPoints.findIndex((tp) => tp.id === focused.move.id)
      : -1;
    if (curIdx >= 0) {
      const prevTp = turningPoints[(curIdx - 1 + turningPoints.length) % turningPoints.length];
      const nextTp = turningPoints[(curIdx + 1) % turningPoints.length];
      return {
        indexLabel: `${curIdx + 1}/${turningPoints.length}`,
        prevPly: landingPlyForMove(prevTp),
        nextPly: landingPlyForMove(nextTp),
        hasMultiple: turningPoints.length > 1,
      };
    }
    const nextTp =
      turningPoints.find((tp) => landingPlyForMove(tp) > activePly) ?? turningPoints[0];
    const prevTp =
      [...turningPoints].reverse().find((tp) => landingPlyForMove(tp) < activePly) ??
      turningPoints[turningPoints.length - 1];
    return {
      indexLabel: `${turningPoints.length} 处`,
      prevPly: landingPlyForMove(prevTp),
      nextPly: landingPlyForMove(nextTp),
      hasMultiple: turningPoints.length > 1,
    };
  }, [turningPoints, focused, activePly]);

  // 1) 全盘分析进行中（移动端内联进度条；桌面端右侧分析舱已展示进度）
  if (isReviewing) {
    const pct =
      reviewProgress && reviewProgress.total > 0
        ? Math.max(6, Math.min(100, Math.round((reviewProgress.completed / reviewProgress.total) * 100)))
        : 15;
    return (
      <div
        className="lg:hidden xq-board-stage px-3 py-2 rounded-xl border xq-elevated flex flex-col gap-1.5"
        style={{ borderColor: 'var(--xq-gold-border)' }}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-1.5 xq-text-primary font-medium truncate">
            <Loader2
              className="w-3.5 h-3.5 animate-spin shrink-0"
              style={{ color: 'var(--xq-accent-gold)' }}
            />
            <span>
              全盘分析中
              {reviewProgress
                ? ` ${Math.min(reviewProgress.completed, reviewProgress.total)}/${reviewProgress.total} 手`
                : '…'}
            </span>
          </span>
          {reviewProgress && reviewProgress.total > 0 && (
            <span
              className="font-mono-tabular font-semibold shrink-0"
              style={{ color: 'var(--xq-accent-gold)' }}
            >
              {pct}%
            </span>
          )}
        </div>
        <div className="h-1 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--xq-bg-hover)' }}>
          <div
            className="h-full rounded-full transition-[width] duration-200"
            style={{ width: `${pct}%`, backgroundColor: 'var(--xq-accent-gold)' }}
          />
        </div>
      </div>
    );
  }

  // 2) 失着即练交互卡（全端展示）
  if (retryMistake) {
    return (
      <div
        className="xq-board-stage px-3 py-2.5 rounded-xl border xq-elevated flex flex-col gap-2"
        style={{
          borderColor:
            retryMistake.status === 'solved' ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold xq-text-primary flex items-center gap-1.5 min-w-0">
            <GraduationCap
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--xq-accent-gold)' }}
            />
            <span className="truncate">失着即练 · 第 {retryMistake.ply} 手</span>
            {retryMistake.playedNotation && (
              <span
                className="px-1.5 py-0.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--xq-crimson-soft-bg)',
                  color: 'var(--xq-badge-blunder)',
                }}
              >
                实着 {retryMistake.playedNotation}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {retryMistake.status !== 'solved' && (
              <button
                type="button"
                onClick={onRevealRetryBest}
                className="min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                看正着
              </button>
            )}
            <button
              type="button"
              onClick={onExitRetry}
              className="min-h-[36px] px-2.5 rounded-lg xq-btn-primary text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {retryMistake.status === 'solved' ? '完成' : '退出'}
            </button>
          </div>
        </div>
        <div
          className="text-xs leading-relaxed break-words"
          style={{
            color:
              retryMistake.status === 'solved'
                ? 'var(--xq-accent-jade)'
                : 'var(--xq-text-secondary)',
          }}
        >
          {retryMistake.feedback}
        </div>
      </div>
    );
  }

  // 3) 已复盘 · 当前停在关键手/失着 → 主舞台内联白话教练卡（零弹窗闭环）
  if (focused) {
    const { move, isPreviewBefore } = focused;
    const diagnosis = synthesizePlainReviewSummary(move);
    const badge = move.quality ? QUALITY_BADGE[move.quality] : null;
    const isMistake = move.quality === 'blunder' || move.quality === 'mistake';
    const isSaved = savedMistakeIds.has(`${move.ply}-${move.iccs}`);
    const accentBorder =
      diagnosis.tone === 'crimson'
        ? 'var(--xq-crimson-border)'
        : diagnosis.tone === 'amber'
        ? 'var(--xq-gold-border)'
        : 'var(--xq-jade-border)';

    return (
      <div
        className="xq-board-stage px-3 py-2.5 rounded-xl border xq-elevated flex flex-col gap-2"
        style={{ borderColor: accentBorder }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-1.5 text-xs flex-wrap">
            {badge && badge.label && (
              <span
                className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-[4px] border text-xs font-serif-sc font-bold leading-none shrink-0"
                style={{ color: badge.color, borderColor: badge.color }}
              >
                {badge.label}
              </span>
            )}
            <span className="font-mono-tabular xq-text-muted shrink-0">
              第{move.ply}手{isPreviewBefore ? '预告' : ''}
            </span>
            <span className="font-serif-sc font-bold xq-text-primary shrink-0">
              {move.notation}
            </span>
            {diagnosis.pawnLossText && (
              <span
                className="font-mono-tabular font-semibold shrink-0"
                style={{ color: badge?.color ?? 'var(--xq-eval-red)' }}
              >
                {diagnosis.pawnLossText}
              </span>
            )}
          </div>

          {navTargets && (
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-xs font-mono-tabular xq-text-muted mr-0.5 whitespace-nowrap">
                {navTargets.indexLabel}
              </span>
              {navTargets.hasMultiple && (
                <>
                  <button
                    type="button"
                    aria-label="上一拐点"
                    onClick={() => onSelectPly(navTargets.prevPly)}
                    className="min-w-[32px] min-h-[32px] rounded-lg xq-btn-secondary inline-flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="下一拐点"
                    onClick={() => onSelectPly(navTargets.nextPly)}
                    className="min-w-[32px] min-h-[32px] rounded-lg xq-btn-secondary inline-flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="text-xs leading-relaxed xq-text-secondary">
          {isMistake && move.bestMoveNotation ? (
            <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
              <span className="xq-text-muted">实战</span>
              <span
                className="font-serif-sc xq-text-secondary line-through"
                style={{ textDecorationColor: 'var(--xq-eval-red)' }}
              >
                {move.notation}
              </span>
              <span className="xq-text-muted" aria-hidden="true">
                →
              </span>
              <span className="font-serif-sc font-semibold" style={{ color: 'var(--xq-accent-jade)' }}>
                正着 {move.bestMoveNotation}
              </span>
            </div>
          ) : null}
          <div className="xq-text-primary">{diagnosis.summary}</div>
        </div>

        {isMistake && move.bestMoveIccs && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onStartRetryMistake(move)}
                className="min-h-[36px] px-2.5 rounded-lg xq-btn-primary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>重走这一步</span>
              </button>
              <button
                type="button"
                onClick={() => onTryBestMove(move)}
                className="min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                style={{ color: 'var(--xq-accent-jade)' }}
              >
                <GitBranch className="w-3.5 h-3.5 shrink-0" />
                <span>试演正着</span>
              </button>
            </div>
            <button
              type="button"
              disabled={isSaved}
              onClick={() => onCollectSingleMistake(move)}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 shrink-0 whitespace-nowrap ${
                isSaved ? 'xq-btn-disabled' : 'xq-btn-secondary cursor-pointer'
              }`}
            >
              <BookMarked
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: isSaved ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)' }}
              />
              <span>{isSaved ? '已收' : '收错题'}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // 4) 常规常态（移动端单行紧凑主变摘要条 + 一键直达拐点/分析抽屉）
  return (
    <div
      className="lg:hidden xq-board-stage min-h-[44px] px-2.5 py-1 rounded-xl border xq-elevated flex items-center justify-between gap-2"
      style={{ borderColor: 'var(--xq-border-subtle)' }}
    >
      <button
        type="button"
        onClick={() => onOpenAnalysisSheet(hasReviewed ? 'review' : 'engine')}
        className="flex-1 min-w-0 min-h-[36px] text-left flex items-center gap-2 cursor-pointer"
      >
        {!analysisEnabled ? (
          <span className="text-xs xq-text-muted truncate">引擎已关闭 · 点击查看分析与复盘</span>
        ) : evaluation?.pvs?.[0] ? (
          <>
            <span
              className="text-xs font-mono-tabular font-bold shrink-0"
              style={{
                color:
                  evaluation.pvs[0].scoreCp >= 0 ? 'var(--xq-eval-red)' : 'var(--xq-text-secondary)',
              }}
            >
              {evaluation.pvs[0].scoreCp >= 0 ? '+' : ''}
              {(evaluation.pvs[0].scoreCp / 100).toFixed(1)}
            </span>
            <span className="text-xs font-serif-sc xq-text-primary truncate">
              {evaluation.pvs[0].movesNotation.slice(0, 5).join(' ')}
            </span>
          </>
        ) : (
          <span className="text-xs xq-text-muted truncate">
            {isEvaluating ? '正在计算…' : openingName || '点击查看分析与复盘'}
          </span>
        )}
      </button>

      {navTargets && mistakeCount > 0 ? (
        <button
          type="button"
          onClick={() => onSelectPly(navTargets.nextPly)}
          className="min-h-[34px] px-2.5 rounded-lg xq-btn-secondary text-xs font-semibold inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer"
          style={{ color: 'var(--xq-accent-crimson)' }}
        >
          <span>跳失着 ({mistakeCount})</span>
          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onOpenAnalysisSheet(hasReviewed ? 'review' : 'engine')}
          className="min-h-[34px] pl-2 pr-1 rounded-lg text-xs font-semibold xq-text-secondary inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>{hasReviewed ? '报告' : '详情'}</span>
          <ChevronRight className="w-3.5 h-3.5 xq-text-muted shrink-0" />
        </button>
      )}
    </div>
  );
};
