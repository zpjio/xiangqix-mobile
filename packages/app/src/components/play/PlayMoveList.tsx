import React from 'react';
import type { MoveRecord } from '@xiangqix/core';

export interface PlayMoveListProps {
  moves: Pick<MoveRecord, 'id' | 'ply' | 'notation'>[];
  activePly: number;
  onSelectPly: (ply: number) => void;
  /** desktop 右侧棋谱栏；mobile 上拉抽屉（触控热区略大） */
  variant: 'desktop' | 'mobile';
}

/**
 * 实战着法棋谱列表：桌面右栏与移动端棋谱抽屉共用的回合双列排布。
 */
export const PlayMoveList: React.FC<PlayMoveListProps> = React.memo(({
  moves,
  activePly,
  onSelectPly,
  variant,
}) => {
  const activeClass = 'xq-ribbon-active font-bold';
  const idleClass =
    variant === 'desktop'
      ? 'hover:bg-[var(--xq-bg-hover)] xq-text-primary'
      : 'xq-elevated xq-text-primary';
  const chipClass = variant === 'desktop' ? 'min-h-[36px]' : 'min-h-[40px]';

  return (
    <div className="flex flex-col gap-1">
      {Array.from({ length: Math.ceil(moves.length / 2) }, (_, roundIdx) => {
        const redMove = moves[roundIdx * 2];
        const blackMove = moves[roundIdx * 2 + 1];
        return (
          <div
            key={roundIdx}
            className="grid grid-cols-[36px_1fr_1fr] items-center gap-1.5 text-[13px] py-0.5"
          >
            <span className="font-mono-tabular text-xs xq-text-muted text-right pr-1">
              {roundIdx + 1}.
            </span>
            {redMove && (
              <button
                type="button"
                onClick={() => onSelectPly(redMove.ply)}
                className={`${chipClass} px-2.5 rounded-lg text-left font-serif-sc transition-colors cursor-pointer whitespace-nowrap ${
                  activePly === redMove.ply ? activeClass : idleClass
                }`}
              >
                {redMove.notation}
              </button>
            )}
            {blackMove ? (
              <button
                type="button"
                onClick={() => onSelectPly(blackMove.ply)}
                className={`${chipClass} px-2.5 rounded-lg text-left font-serif-sc transition-colors cursor-pointer whitespace-nowrap ${
                  activePly === blackMove.ply ? activeClass : idleClass
                }`}
              >
                {blackMove.notation}
              </button>
            ) : (
              <span />
            )}
          </div>
        );
      })}
    </div>
  );
});
