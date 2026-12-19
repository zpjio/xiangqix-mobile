import React from 'react';

export interface OpeningVerticalEvalBarProps {
  /** Red win-rate percentage in [0, 100] */
  winRateRed: number;
  /** Whether the board is flipped (Black at bottom, Red at top) */
  flipped?: boolean;
  /** Whether engine analysis is currently enabled */
  enabled: boolean;
}

/**
 * Lichess-style slim 6px vertical evaluation strip positioned along the board edge.
 * Costs 0px of vertical viewport height on mobile, reclaiming space for the 9x10 board.
 */
export const OpeningVerticalEvalBar: React.FC<OpeningVerticalEvalBarProps> = React.memo(
  ({ winRateRed, flipped = false, enabled }) => {
    if (!enabled) return null;
    const clampedRed = Math.max(4, Math.min(96, Math.round(winRateRed)));
    const topPct = flipped ? clampedRed : 100 - clampedRed;
    const topColor = flipped ? 'var(--xq-eval-red)' : 'var(--xq-eval-black)';
    const bottomColor = flipped ? 'var(--xq-eval-black)' : 'var(--xq-eval-red)';

    return (
      <div
        aria-hidden="true"
        className="w-1.5 self-stretch rounded-full overflow-hidden flex flex-col shrink-0"
        style={{ backgroundColor: bottomColor }}
      >
        <div
          className="w-full transition-all duration-300"
          style={{ height: `${topPct}%`, backgroundColor: topColor }}
        />
      </div>
    );
  }
);
