import React from 'react';

/** Named priority tiers for mutually-exclusive status banners in PlayWorkspace (lower wins). */
export const PLAY_BANNER_PRIORITY = {
  BLUNDER_GUARD: 10,
  FOUL_ALERT: 20,
  SANDBOX: 30,
  GUIDED_REPLAY: 40,
  HINT_CARD: 50,
  ENDGAME_SUMMARY: 60,
} as const;

export interface StatusBannerItem {
  id: string;
  /** Lower number = higher priority; only the first active item renders */
  priority: number;
  active: boolean;
  node: React.ReactNode;
}

export interface PlayStatusBannerSlotProps {
  items: StatusBannerItem[];
  className?: string;
}

/**
 * Single mutually-exclusive status banner slot below the chessboard.
 * Prevents multiple conditional notices (blunder guard, foul alert, sandbox, guided replay,
 * hint card, endgame summary) from stacking simultaneously and pushing the board offscreen.
 */
export const PlayStatusBannerSlot: React.FC<PlayStatusBannerSlotProps> = ({ items, className }) => {
  let winner: StatusBannerItem | null = null;
  for (const item of items) {
    if (!item.active || !item.node) continue;
    if (!winner || item.priority < winner.priority) {
      winner = item;
    }
  }
  if (!winner) return null;
  return (
    <div aria-live="polite" data-active-banner={winner.id} className={className}>
      {winner.node}
    </div>
  );
};
