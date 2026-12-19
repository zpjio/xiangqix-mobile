import React from 'react';

export interface StatusBannerItem {
  id: string;
  /** Lower number = higher priority; only the first active item renders */
  priority: number;
  active: boolean;
  node: React.ReactNode;
}

export interface PlayStatusBannerSlotProps {
  items: StatusBannerItem[];
}

/**
 * Single mutually-exclusive status banner slot below the chessboard.
 * Prevents multiple conditional notices (blunder guard, foul alert, sandbox, guided replay,
 * hint card, endgame summary) from stacking simultaneously and pushing the board offscreen.
 */
export const PlayStatusBannerSlot: React.FC<PlayStatusBannerSlotProps> = ({ items }) => {
  let winner: StatusBannerItem | null = null;
  for (const item of items) {
    if (!item.active || !item.node) continue;
    if (!winner || item.priority < winner.priority) {
      winner = item;
    }
  }
  if (!winner) return null;
  return <>{winner.node}</>;
};
