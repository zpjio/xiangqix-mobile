import React from 'react';
import { Camera } from 'lucide-react';
import type { MoveRecord } from '@xiangqix/core';
import { setActiveTab } from '@/store/appStore';
import { setStudioReturnTab } from '@/store/navUiStore';

export interface OpeningMoveRibbonProps {
  ribbonRef: React.RefObject<HTMLDivElement>;
  activeRibbonChipRef: React.RefObject<HTMLButtonElement>;
  activePly: number;
  moves: MoveRecord[];
  onSelectPly: (ply: number) => void;
}

const QUALITY_MARKS: Record<string, { ch: string; color: string }> = {
  brilliant: { ch: '妙', color: 'var(--xq-badge-best)' },
  good: { ch: '好', color: 'var(--xq-badge-good)' },
  inaccuracy: { ch: '缓', color: 'var(--xq-badge-inaccuracy)' },
  mistake: { ch: '疑', color: 'var(--xq-badge-mistake)' },
  blunder: { ch: '漏', color: 'var(--xq-badge-blunder)' },
};

/**
 * 单行可横滑着法时间轴（40px 行高 / 34px 芯片热区，轻高亮当前手）。
 */
export const OpeningMoveRibbon: React.FC<OpeningMoveRibbonProps> = ({
  ribbonRef,
  activeRibbonChipRef,
  activePly,
  moves,
  onSelectPly,
}) => (
  <div
    ref={ribbonRef}
    className="xq-board-stage flex items-center gap-1 overflow-x-auto no-scrollbar h-[40px] px-1 rounded-xl border xq-surface"
    style={{ borderColor: 'var(--xq-border-subtle)' }}
    aria-label="着法进度条"
  >
    <button
      ref={activePly === 0 ? activeRibbonChipRef : undefined}
      type="button"
      onClick={() => onSelectPly(0)}
      className={`h-[34px] px-2.5 rounded-lg text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
        activePly === 0
          ? 'xq-ribbon-active font-semibold'
          : 'xq-text-muted hover:bg-[var(--xq-bg-hover)] hover:text-[var(--xq-text-primary)]'
      }`}
    >
      开局
    </button>
    {moves.length === 0 ? (
      <div className="flex-1 min-w-0 flex items-center justify-between gap-2 pl-1.5 pr-0.5">
        <span className="text-xs xq-text-muted truncate">
          在棋盘落子推演，或导入对局复盘
        </span>
        <button
          type="button"
          onClick={() => {
            setStudioReturnTab('opening');
            setActiveTab('studio');
          }}
          className="h-[30px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Camera className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
          <span>拍照 / 导入</span>
        </button>
      </div>
    ) : (
      moves.map((m) => {
        const isCur = m.ply === activePly;
        const isUpcomingMistake =
          activePly === m.ply - 1 && (m.quality === 'mistake' || m.quality === 'blunder');
        const mark = m.quality ? QUALITY_MARKS[m.quality] : null;
        const roundNo = Math.ceil(m.ply / 2);
        return (
          <button
            key={m.id}
            ref={isCur ? activeRibbonChipRef : undefined}
            type="button"
            onClick={() => onSelectPly(m.ply)}
            className={`relative h-[34px] px-2.5 rounded-lg text-xs whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer transition-colors ${
              isCur
                ? 'xq-ribbon-active font-bold'
                : isUpcomingMistake
                ? 'border border-dashed font-semibold xq-text-primary'
                : 'xq-text-secondary hover:bg-[var(--xq-bg-hover)] hover:text-[var(--xq-text-primary)]'
            }`}
            style={
              !isCur && isUpcomingMistake
                ? {
                    borderColor: 'var(--xq-crimson-border)',
                    backgroundColor: 'var(--xq-crimson-soft-bg)',
                  }
                : undefined
            }
          >
            {m.camp === 'red' && (
              <span className="text-xs font-mono-tabular xq-text-muted">{roundNo}.</span>
            )}
            <span className="font-serif-sc">{m.notation}</span>
            {mark && (
              <span className="text-xs font-bold" style={{ color: mark.color }}>
                {mark.ch}
              </span>
            )}
            {Boolean(m.comment) && (
              <span
                aria-label="含手写批注"
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--xq-accent-gold)' }}
              />
            )}
          </button>
        );
      })
    )}
  </div>
);
