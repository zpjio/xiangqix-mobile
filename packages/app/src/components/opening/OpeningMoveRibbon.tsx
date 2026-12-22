import React from 'react';
import type { MoveRecord } from '@xiangqix/core';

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
      <span className="text-xs xq-text-muted px-1.5 whitespace-nowrap">
        在棋盘落子推演，或点右上角「棋谱库」载入对局
      </span>
    ) : (
      moves.map((m) => {
        const isCur = m.ply === activePly;
        const mark = m.quality ? QUALITY_MARKS[m.quality] : null;
        const roundNo = Math.ceil(m.ply / 2);
        return (
          <button
            key={m.id}
            ref={isCur ? activeRibbonChipRef : undefined}
            type="button"
            onClick={() => onSelectPly(m.ply)}
            className={`h-[34px] px-2.5 rounded-lg text-xs whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer transition-colors ${
              isCur
                ? 'xq-ribbon-active font-bold'
                : 'xq-text-secondary hover:bg-[var(--xq-bg-hover)] hover:text-[var(--xq-text-primary)]'
            }`}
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
          </button>
        );
      })
    )}
  </div>
);
