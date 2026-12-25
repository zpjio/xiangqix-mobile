import { mergePointsWallets } from '../../state/pointsLedger';
import { DailyChallengeRecord, RankProfile, UserProgress } from '../../types/xiangqi';

export function mergeRankProfiles(local: RankProfile, remote: RankProfile): RankProfile {
  const localQaAt = typeof local.quickAssessmentCompletedAt === 'number' ? local.quickAssessmentCompletedAt : null;
  const remoteQaAt = typeof remote.quickAssessmentCompletedAt === 'number' ? remote.quickAssessmentCompletedAt : null;
  const remoteNewerCalibration =
    remote.rankedGames === local.rankedGames && (remoteQaAt || 0) > (localQaAt || 0);
  const useRemoteBase = remote.rankedGames > local.rankedGames || remoteNewerCalibration;
  const base = useRemoteBase ? { ...local, ...remote } : { ...remote, ...local };

  let mergedQaAt: number | null = localQaAt;
  let mergedQaLastElo = local.quickAssessmentLastElo;
  if (remoteQaAt !== null && (localQaAt === null || remoteQaAt >= localQaAt)) {
    mergedQaAt = remoteQaAt;
    mergedQaLastElo = remote.quickAssessmentLastElo ?? local.quickAssessmentLastElo;
  } else if (localQaAt !== null) {
    mergedQaAt = localQaAt;
    mergedQaLastElo = local.quickAssessmentLastElo ?? remote.quickAssessmentLastElo;
  }

  const mergedRecentHistory = Array.from(
    new Map(
      [...(local.recentRatedHistory || []), ...(remote.recentRatedHistory || [])].map((item) => [
        item.playedAt,
        item,
      ])
    ).values()
  )
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, 12);

  return {
    ...base,
    peakElo: Math.max(base.peakElo || 0, local.peakElo || 0, remote.peakElo || 0),
    quickAssessmentCompletedAt: mergedQaAt,
    quickAssessmentBestScore: Math.max(
      local.quickAssessmentBestScore || 0,
      remote.quickAssessmentBestScore || 0
    ),
    quickAssessmentLastElo: mergedQaLastElo,
    recentRatedHistory: mergedRecentHistory,
  };
}

function mergeRecordMap<T>(
  local: Record<string, T> | undefined,
  remote: Record<string, T> | undefined,
  pick: (a: T, b: T) => T
): Record<string, T> {
  const out: Record<string, T> = { ...(local || {}) };
  if (!remote || typeof remote !== 'object') return out;
  for (const [k, v] of Object.entries(remote)) {
    if (!v || typeof v !== 'object') continue;
    out[k] = out[k] ? pick(out[k], v) : v;
  }
  return out;
}

/**
 * Lossless merge for all mobile training & milestone progress fields synced via `mobile:progress_v1`.
 * Used both when pulling remote KV records and when reconciling in-flight local completions.
 */
export function mergeMobileTrainingProgress(
  local: UserProgress,
  remote: Partial<UserProgress>
): UserProgress {
  const next: UserProgress = { ...local };

  if (remote.rankProfile && typeof remote.rankProfile === 'object') {
    next.rankProfile = mergeRankProfiles(next.rankProfile, remote.rankProfile);
  }
  if (remote.pointsWallet && typeof remote.pointsWallet === 'object') {
    next.pointsWallet = mergePointsWallets(next.pointsWallet, remote.pointsWallet);
  }
  if (typeof remote.reviewCompletedCount === 'number') {
    next.reviewCompletedCount = Math.max(next.reviewCompletedCount ?? 0, remote.reviewCompletedCount);
  }
  if (remote.onboardingTriageCompleted) {
    next.onboardingTriageCompleted = true;
  }
  if (remote.firstRunBannerDismissed) {
    next.firstRunBannerDismissed = true;
  }
  if (typeof remote.puzzleStreakBest === 'number') {
    next.puzzleStreakBest = Math.max(next.puzzleStreakBest ?? 0, remote.puzzleStreakBest);
  }
  if (typeof remote.lastStreakScore === 'number' && remote.lastStreakScore > (next.lastStreakScore ?? 0)) {
    next.lastStreakScore = remote.lastStreakScore;
  }

  if (remote.masteredTactics) {
    next.masteredTactics = mergeRecordMap(next.masteredTactics, remote.masteredTactics, (a, b) => ({
      solvedAt: Math.max(a.solvedAt || 0, b.solvedAt || 0),
      attempts: Math.min(a.attempts || 1, b.attempts || 1),
    }));
  }
  if (remote.endgameClears) {
    next.endgameClears = mergeRecordMap(next.endgameClears, remote.endgameClears, (a, b) => ({
      clearedAt: Math.max(a.clearedAt || 0, b.clearedAt || 0),
      bestSteps: Math.min(a.bestSteps || 999, b.bestSteps || 999),
    }));
  }
  if (remote.antiTrapClears) {
    next.antiTrapClears = mergeRecordMap(next.antiTrapClears, remote.antiTrapClears, (a, b) => ({
      clearedAt: Math.max(a.clearedAt || 0, b.clearedAt || 0),
      rounds: Math.max(a.rounds || 1, b.rounds || 1),
    }));
  }
  if (remote.blindfoldCleared) {
    next.blindfoldCleared = mergeRecordMap(next.blindfoldCleared, remote.blindfoldCleared, (a, b) => ({
      clearedAt: Math.max(a.clearedAt || 0, b.clearedAt || 0),
      attempts: Math.min(a.attempts || 1, b.attempts || 1),
    }));
  }
  if (remote.onboardingCompleted) {
    next.onboardingCompleted = mergeRecordMap(next.onboardingCompleted, remote.onboardingCompleted, (a, b) => ({
      completedAt: Math.max(a.completedAt || 0, b.completedAt || 0),
      attempts: Math.min(a.attempts || 1, b.attempts || 1),
    }));
  }
  if (remote.solvedPuzzles) {
    next.solvedPuzzles = mergeRecordMap(next.solvedPuzzles, remote.solvedPuzzles, (a, b) => ({
      ...a,
      ...b,
      bestMoves: Math.max(a.bestMoves || 0, b.bestMoves || 0),
      solvedAt: Math.max(a.solvedAt || 0, b.solvedAt || 0),
    }));
  }
  if (remote.openingDrills) {
    next.openingDrills = mergeRecordMap(next.openingDrills, remote.openingDrills, (a, b) => ({
      ...a,
      ...b,
      bestScore: Math.max((a as { bestScore?: number }).bestScore || 0, (b as { bestScore?: number }).bestScore || 0),
    }));
  }
  if (remote.repertoireMastery) {
    next.repertoireMastery = mergeRecordMap(next.repertoireMastery, remote.repertoireMastery, (a, b) => ({
      ...a,
      ...b,
      passedCount: Math.max(
        (a as { passedCount?: number }).passedCount || 0,
        (b as { passedCount?: number }).passedCount || 0
      ),
    }));
  }

  if (remote.dailyChallenge && typeof remote.dailyChallenge === 'object') {
    const locDc = next.dailyChallenge || { solvedDates: {}, currentStreak: 0, bestStreak: 0 };
    const remDc = remote.dailyChallenge;
    const mergedDates: Record<string, DailyChallengeRecord> = {
      ...(locDc.solvedDates || {}),
    };
    if (remDc.solvedDates && typeof remDc.solvedDates === 'object') {
      for (const [dateKey, entry] of Object.entries(remDc.solvedDates)) {
        if (!entry || typeof entry !== 'object') continue;
        const prev = mergedDates[dateKey];
        mergedDates[dateKey] = prev
          ? {
              ...prev,
              ...entry,
              steps: Math.min(prev.steps || 0, entry.steps || 0),
              parSteps: Math.min(prev.parSteps || 0, entry.parSteps || 0),
              solvedAt: Math.max(prev.solvedAt || 0, entry.solvedAt || 0),
              percentile: Math.max(prev.percentile || 0, entry.percentile || 0),
            }
          : entry;
      }
    }
    next.dailyChallenge = {
      solvedDates: mergedDates,
      currentStreak: Math.max(locDc.currentStreak || 0, remDc.currentStreak || 0),
      bestStreak: Math.max(locDc.bestStreak || 0, remDc.bestStreak || 0),
    };
  }

  if (remote.styleProfile && typeof remote.styleProfile === 'object') {
    const locS = next.styleProfile;
    const remS = remote.styleProfile;
    const preferRemote =
      (Boolean(remS.quizCompleted) && !locS?.quizCompleted) ||
      (remS.updatedAt || 0) > (locS?.updatedAt || 0);
    if (preferRemote) {
      next.styleProfile = {
        ...remS,
        quizCompleted: Boolean(locS?.quizCompleted || remS.quizCompleted),
        gamesSampled: Math.max(locS?.gamesSampled || 0, remS.gamesSampled || 0),
      };
    } else if (locS) {
      next.styleProfile = {
        ...locS,
        quizCompleted: Boolean(locS.quizCompleted || remS.quizCompleted),
        gamesSampled: Math.max(locS.gamesSampled || 0, remS.gamesSampled || 0),
      };
    }
  }

  if (Array.isArray(remote.customArchiveFolders) && remote.customArchiveFolders.length > 0) {
    const folderMap = new Map((next.customArchiveFolders || []).map((f) => [f.id, f]));
    for (const f of remote.customArchiveFolders) {
      if (f && typeof f.id === 'string' && !folderMap.has(f.id)) {
        folderMap.set(f.id, f);
      }
    }
    next.customArchiveFolders = Array.from(folderMap.values()).slice(0, 40);
  }

  return next;
}
