import React from 'react';
import {
  BarChart3,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MoreHorizontal,
  Sparkles,
} from 'lucide-react';

const IS_WEAPP = process.env.TARO_ENV === 'weapp';

export type OpeningPrimaryKind = 'library' | 'review' | 'report';

export interface OpeningMobileStepBarProps {
  activePly: number;
  movesLength: number;
  isReviewing: boolean;
  hasBestMove?: boolean;
  primaryKind?: OpeningPrimaryKind;
  primaryLabel: string;
  primarySubLabel?: string;
  primaryDisabled: boolean;
  onPrev: () => void;
  onNext: () => void;
  onPrimary: () => void;
  onOpenMore: () => void;
  onHoldStart: (direction: -1 | 1) => void;
  onHoldStop: () => void;
}

/**
 * 移动端 4 键拇指栏（≥46px：上步 · 下步 · 棋谱库/全盘分析/复盘报告 · 更多），支持长按连续步进。
 */
export const OpeningMobileStepBar: React.FC<OpeningMobileStepBarProps> = ({
  activePly,
  movesLength,
  isReviewing,
  primaryKind = 'review',
  primaryLabel,
  primarySubLabel,
  primaryDisabled,
  onPrev,
  onNext,
  onPrimary,
  onOpenMore,
  onHoldStart,
  onHoldStop,
}) => {
  const holdHandlers = (direction: -1 | 1) =>
    IS_WEAPP
      ? {
          onTouchStart: () => onHoldStart(direction),
          onTouchEnd: onHoldStop,
          onTouchCancel: onHoldStop,
        }
      : {
          onPointerDown: () => onHoldStart(direction),
          onPointerUp: onHoldStop,
          onPointerLeave: onHoldStop,
          onPointerCancel: onHoldStop,
        };
  const baseClass =
    'min-h-[46px] rounded-xl flex items-center justify-center gap-1 text-[12.5px] whitespace-nowrap cursor-pointer';

  const PrimaryIcon =
    primaryKind === 'library'
      ? BookMarked
      : primaryKind === 'report'
      ? BarChart3
      : Sparkles;
  const effectiveSubLabel =
    primarySubLabel ?? (primaryKind === 'review' && movesLength >= 2 ? '本局已解锁' : undefined);

  return (
    <div className="lg:hidden xq-board-stage grid grid-cols-4 gap-1.5">
      <button
        type="button"
        disabled={activePly === 0}
        onClick={onPrev}
        {...holdHandlers(-1)}
        className={`${baseClass} transition-[background-color,transform] duration-150 ${
          activePly === 0
            ? 'xq-btn-disabled font-medium'
            : 'xq-btn-secondary font-semibold active:scale-[0.96]'
        }`}
      >
        <ChevronLeft className="w-4 h-4 shrink-0" />
        <span>上步</span>
      </button>
      <button
        type="button"
        disabled={activePly >= movesLength}
        onClick={onNext}
        {...holdHandlers(1)}
        className={`${baseClass} transition-[background-color,transform] duration-150 ${
          activePly >= movesLength
            ? 'xq-btn-disabled font-medium'
            : 'xq-btn-secondary font-semibold active:scale-[0.96]'
        }`}
      >
        <span>下步</span>
        <ChevronRight className="w-4 h-4 shrink-0" />
      </button>
      <button
        type="button"
        disabled={primaryDisabled || isReviewing}
        onClick={onPrimary}
        className={`${baseClass} ${!isReviewing && effectiveSubLabel ? 'flex-col gap-0.5 py-1' : ''} ${
          primaryDisabled && !isReviewing
            ? 'xq-surface xq-text-muted border border-[var(--xq-border-subtle)] font-medium opacity-55 cursor-not-allowed'
            : 'xq-btn-primary font-bold disabled:opacity-50'
        }`}
      >
        {!isReviewing && effectiveSubLabel ? (
          <>
            <span className="inline-flex items-center justify-center gap-1 leading-tight">
              <PrimaryIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{primaryLabel}</span>
            </span>
            <span className="text-xs font-medium opacity-80 leading-none">{effectiveSubLabel}</span>
          </>
        ) : (
          <>
            <PrimaryIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{isReviewing ? '分析中' : primaryLabel}</span>
          </>
        )}
      </button>
      <button
        type="button"
        onClick={onOpenMore}
        className={`${baseClass} xq-btn-secondary font-semibold`}
      >
        <MoreHorizontal className="w-4 h-4 shrink-0" />
        <span>更多</span>
      </button>
    </div>
  );
};

export interface OpeningDesktopStepBarProps {
  activePly: number;
  movesLength: number;
  isReviewing: boolean;
  onStart: () => void;
  onPrev: () => void;
  onNext: () => void;
  onEnd: () => void;
  onRunReview: () => void;
  onOpenMore: () => void;
}

/**
 * 桌面端单排 6 键主操作栏（收拢二级低频动作至「更多」面板，消除双排工具栏压迫感）。
 */
export const OpeningDesktopStepBar: React.FC<OpeningDesktopStepBarProps> = ({
  activePly,
  movesLength,
  isReviewing,
  onStart,
  onPrev,
  onNext,
  onEnd,
  onRunReview,
  onOpenMore,
}) => {
  const baseClass =
    'min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-xs whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:pointer-events-none';
  return (
    <div className="hidden lg:grid xq-board-stage grid-cols-6 gap-1.5">
      <button type="button" disabled={activePly === 0} onClick={onStart} className={`${baseClass} ${activePly === 0 ? 'xq-btn-disabled' : 'xq-btn-secondary'} font-medium`}>
        <ChevronsLeft className="w-4 h-4" />
        <span>开局</span>
      </button>
      <button type="button" disabled={activePly === 0} onClick={onPrev} className={`${baseClass} ${activePly === 0 ? 'xq-btn-disabled' : 'xq-btn-secondary'} font-medium`}>
        <ChevronLeft className="w-4 h-4" />
        <span>上步</span>
      </button>
      <button type="button" disabled={activePly >= movesLength} onClick={onNext} className={`${baseClass} ${activePly >= movesLength ? 'xq-btn-disabled' : 'xq-btn-secondary'} font-medium`}>
        <ChevronRight className="w-4 h-4" />
        <span>下步</span>
      </button>
      <button type="button" disabled={activePly >= movesLength} onClick={onEnd} className={`${baseClass} ${activePly >= movesLength ? 'xq-btn-disabled' : 'xq-btn-secondary'} font-medium`}>
        <ChevronsRight className="w-4 h-4" />
        <span>末尾</span>
      </button>
      <button
        type="button"
        disabled={movesLength < 2 || isReviewing}
        onClick={onRunReview}
        className={`${baseClass} ${
          movesLength < 2 && !isReviewing
            ? 'xq-surface xq-text-muted border border-[var(--xq-border-subtle)] font-medium opacity-55 cursor-not-allowed'
            : 'xq-btn-primary font-semibold disabled:opacity-50'
        }`}
      >
        <Sparkles className="w-4 h-4" />
        <span>{isReviewing ? '分析中' : '全盘分析'}</span>
      </button>
      <button type="button" onClick={onOpenMore} className={`${baseClass} xq-btn-secondary font-medium`}>
        <MoreHorizontal className="w-4 h-4" />
        <span>更多</span>
      </button>
    </div>
  );
};
