import React from 'react';

export interface OpeningVerticalEvalBarProps {
  /** Red win-rate percentage in [0, 100] */
  winRateRed: number;
  /** Whether the board is flipped (Black at bottom, Red at top) */
  flipped?: boolean;
  /** Whether engine analysis is currently enabled */
  enabled: boolean;
  /** Optional human-readable evaluation summary for tooltip & screen readers */
  advantageLabel?: string;
}

/**
 * Lichess-style slim 6px vertical evaluation strip positioned along the board edge.
 * Costs 0px of vertical viewport height on mobile, reclaiming space for the 9x10 board.
 */
export const OpeningVerticalEvalBar: React.FC<OpeningVerticalEvalBarProps> = React.memo(
  ({ winRateRed, flipped = false, enabled, advantageLabel }) => {
    if (!enabled) return null;
    const clampedRed = Math.max(4, Math.min(96, Math.round(winRateRed)));
    const topPct = flipped ? clampedRed : 100 - clampedRed;
    const topColor = flipped ? 'var(--xq-eval-red)' : 'var(--xq-eval-black)';
    const bottomColor = flipped ? 'var(--xq-eval-black)' : 'var(--xq-eval-red)';
    const label = advantageLabel
      ? `局面评估：${advantageLabel}（红方胜率 ${clampedRed}%）`
      : `局面评估：红方胜率 ${clampedRed}%`;

    return (
      <div
        role="img"
        aria-label={label}
        title={label}
        className="relative w-1.5 self-stretch rounded-full overflow-hidden flex flex-col shrink-0"
        style={{ backgroundColor: bottomColor }}
      >
        <div
          className="w-full h-full origin-top transition-transform duration-300 will-change-transform"
          style={{ transform: `scaleY(${topPct / 100})`, backgroundColor: topColor }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-px opacity-60"
          style={{ backgroundColor: 'var(--xq-bg-canvas)' }}
        />
      </div>
    );
  }
);
