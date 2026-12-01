import { Camp, MoveRecord } from '../types/xiangqi';

export type ReviewLandingStrategy = 'first-mistake' | 'opening' | 'keep';

export interface ReviewLandingDecision {
  /** 建议停靠的步数索引（通常为目标关键手的落子前局面 ply - 1） */
  ply: number;
  reason: 'first-blunder' | 'first-mistake' | 'turning-point' | 'clean-game' | 'opening' | 'keep';
  targetMove?: MoveRecord;
}

/**
 * 复盘分析智能停靠点决策：
 * - 优先定位到玩家阵营（humanCamp）首个严重漏着 (blunder) 的落子前局面 (ply - 1)；
 * - 若无漏着则定位到玩家首个失着 (mistake) 的落子前局面；
 * - 若玩家零失着，定位到全盘最大转折点 / 精彩妙着前一手；
 * - 若整盘平稳无大波动，回到开局 (ply = 0) 方便回放。
 */
export function pickReviewLandingPly(
  moves: MoveRecord[],
  humanCamp?: Camp,
  strategy: ReviewLandingStrategy = 'first-mistake'
): ReviewLandingDecision {
  if (moves.length === 0 || strategy === 'opening') {
    return { ply: 0, reason: 'opening' };
  }
  if (strategy === 'keep') {
    return { ply: moves.length, reason: 'keep' };
  }

  const scoped = humanCamp ? moves.filter((m) => m.camp === humanCamp) : moves;

  const firstBlunder = scoped.find((m) => m.quality === 'blunder');
  if (firstBlunder) {
    return {
      ply: Math.max(0, firstBlunder.ply - 1),
      reason: 'first-blunder',
      targetMove: firstBlunder,
    };
  }

  const firstMistake = scoped.find((m) => m.quality === 'mistake');
  if (firstMistake) {
    return {
      ply: Math.max(0, firstMistake.ply - 1),
      reason: 'first-mistake',
      targetMove: firstMistake,
    };
  }

  // 玩家零失着：寻找全盘最大转折或精彩妙着
  const firstBrilliant = scoped.find((m) => m.quality === 'brilliant');
  if (firstBrilliant) {
    return {
      ply: Math.max(0, firstBrilliant.ply - 1),
      reason: 'turning-point',
      targetMove: firstBrilliant,
    };
  }

  let biggestSwing: MoveRecord | undefined;
  let biggestAbs = 119;
  for (const m of moves) {
    const abs = Math.abs(m.deltaCp ?? 0);
    if (abs > biggestAbs) {
      biggestAbs = abs;
      biggestSwing = m;
    }
  }
  if (biggestSwing) {
    return {
      ply: Math.max(0, biggestSwing.ply - 1),
      reason: 'turning-point',
      targetMove: biggestSwing,
    };
  }

  return { ply: 0, reason: 'clean-game' };
}
