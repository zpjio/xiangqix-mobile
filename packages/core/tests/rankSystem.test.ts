import { describe, expect, it } from 'vitest';
import {
  applyRankedMatchOutcome,
  DEFAULT_RANK_PROFILE,
  MAX_RECENT_RATED_HISTORY,
  previewRatedEloDeltas,
  PROVISIONAL_RATED_GAMES,
} from '../src/data/rankSystem';
import { mergeRankProfiles } from '../src/sync/entities/merge';

describe('rankSystem provisional acceleration, promotion trials & history', () => {
  it('applies higher provisional K-factor during first 5 rated games and win-streak bonus', () => {
    const firstWin = applyRankedMatchOutcome(DEFAULT_RANK_PROFILE, 'am-3', 1, false);
    expect(firstWin.delta).toBeGreaterThanOrEqual(25);
    expect(firstWin.nextProfile.winStreak).toBe(1);
    expect(firstWin.nextProfile.recentRatedHistory?.length).toBe(1);
    expect(firstWin.nextProfile.recentRatedHistory?.[0].eloAfter).toBe(firstWin.nextProfile.elo);

    const secondWin = applyRankedMatchOutcome(firstWin.nextProfile, 'am-3', 1, false);
    // 2nd consecutive win includes +4 streak bonus
    expect(secondWin.nextProfile.winStreak).toBe(2);
    expect(secondWin.delta).toBeGreaterThanOrEqual(26);
    expect(secondWin.nextProfile.recentRatedHistory?.length).toBe(2);
  });

  it('matches previewRatedEloDeltas exactly with applyRankedMatchOutcome', () => {
    const profile = { ...DEFAULT_RANK_PROFILE, elo: 1120, rankedGames: 2, winStreak: 1 };
    const preview = previewRatedEloDeltas(profile, 'am-3', false);
    expect(preview.isProvisional).toBe(true);
    expect(preview.winDelta).toBe(applyRankedMatchOutcome(profile, 'am-3', 1, false).delta);
    expect(preview.drawDelta).toBe(applyRankedMatchOutcome(profile, 'am-3', 0.5, false).delta);
    expect(preview.lossDelta).toBe(applyRankedMatchOutcome(profile, 'am-3', 0, false).delta);
  });

  it('handles promotion trial win, draw preservation, and gentle loss retreat', () => {
    const trialProfile = {
      ...DEFAULT_RANK_PROFILE,
      elo: 1149,
      rankedGames: PROVISIONAL_RATED_GAMES + 2,
      promotionReadyTierId: 'am-4',
    };

    const drawRes = applyRankedMatchOutcome(trialProfile, 'am-4', 0.5, true);
    expect(drawRes.promotedTo).toBeNull();
    expect(drawRes.nextProfile.promotionReadyTierId).toBe('am-4');
    expect(drawRes.nextProfile.elo).toBe(1149);

    const lossRes = applyRankedMatchOutcome(trialProfile, 'am-4', 0, true);
    expect(lossRes.promotedTo).toBeNull();
    expect(lossRes.nextProfile.promotionReadyTierId).toBeNull();
    expect(lossRes.nextProfile.elo).toBeLessThanOrEqual(1140);

    const winRes = applyRankedMatchOutcome(trialProfile, 'am-4', 1, true);
    expect(winRes.promotedTo?.id).toBe('am-4');
    expect(winRes.nextProfile.elo).toBeGreaterThanOrEqual(1166);
    expect(winRes.nextProfile.promotionReadyTierId).toBeNull();
    expect(winRes.nextProfile.recentRatedHistory?.[0].promotedToName).toBe('业余4级');
  });

  it('caps recentRatedHistory at MAX_RECENT_RATED_HISTORY and deduplicates in mergeRankProfiles', () => {
    let cur = { ...DEFAULT_RANK_PROFILE };
    for (let i = 0; i < MAX_RECENT_RATED_HISTORY + 5; i++) {
      cur = applyRankedMatchOutcome(cur, 'am-3', i % 2 === 0 ? 1 : 0, false).nextProfile;
    }
    expect(cur.recentRatedHistory?.length).toBe(MAX_RECENT_RATED_HISTORY);

    const merged = mergeRankProfiles(
      {
        ...DEFAULT_RANK_PROFILE,
        recentRatedHistory: [
          { eloAfter: 1030, delta: 30, outcome: 1, opponentDifficulty: 'am-3', playedAt: 1000 },
        ],
      },
      {
        ...DEFAULT_RANK_PROFILE,
        rankedGames: 2,
        recentRatedHistory: [
          { eloAfter: 1030, delta: 30, outcome: 1, opponentDifficulty: 'am-3', playedAt: 1000 },
          { eloAfter: 1060, delta: 30, outcome: 1, opponentDifficulty: 'am-3', playedAt: 2000 },
        ],
      }
    );
    expect(merged.recentRatedHistory?.map((x) => x.playedAt)).toEqual([2000, 1000]);
  });
});
