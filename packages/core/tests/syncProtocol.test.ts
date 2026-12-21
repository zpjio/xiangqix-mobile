import { describe, expect, it } from 'vitest';
import { createFreshDefaultProgress, DEFAULT_PREFS, DEFAULT_PROGRESS } from '../src/state/storage';
import { normalizePointsWallet, performDailyCheckIn } from '../src/state/pointsLedger';
import {
  applyPushResults,
  buildMobileProgressKvPayload,
  mergeMobileTrainingProgress,
  buildPendingMutations,
  cloudDailyPuzzleToChallenge,
  createEmptySyncLedger,
  gameFingerprint,
  getCachedCloudDailyPuzzle,
  getCachedContentPackVersions,
  mergePulledRecords,
  mistakePuzzleToPayload,
  MOBILE_PROGRESS_KV_ENTITY_ID,
  payloadToMistakePuzzle,
  payloadToSavedGame,
  saveCachedCloudDailyPuzzle,
  savedGameToPayload,
  setCachedContentPackVersion,
  sha256Hex,
  trimSyncedCollectionsForMobile,
  validateEntityId,
} from '../src/sync';
import type { MistakePuzzleItem, SavedGameItem } from '../src/types/xiangqi';
import { STANDARD_FEN } from '../src/rules/xiangqiRules';
import { parseBranchedPgn } from '../src/pgn/branchPgn';

describe('@xiangqix/core sync protocol & entity mapping', () => {
  it('matches Rust xq_sync_proto::game_fingerprint byte-for-byte', () => {
    expect(
      gameFingerprint(
        'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
        ['h2e2', 'h9g7', 'b0c2']
      )
    ).toBe('ffbc892eb36f6d602b7d09fdd30cf371');

    expect(gameFingerprint('', ['H2-E2', ' h9-g7 ', 'B0C2'])).toBe(
      'ffbc892eb36f6d602b7d09fdd30cf371'
    );

    expect(gameFingerprint('', [])).toBe('232873dfdc0441e373d1d919d6fb4227');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('validates entity IDs per xq_sync_proto limits', () => {
    expect(validateEntityId('game_01-abc.def:1')).toBe(true);
    expect(validateEntityId('')).toBe(false);
    expect(validateEntityId('bad/slash')).toBe(false);
    expect(validateEntityId('a'.repeat(80))).toBe(true);
    expect(validateEntityId('a'.repeat(81))).toBe(false);
  });

  it('roundtrips SavedGameItem and MistakePuzzleItem cleanly including desktop payloads', () => {
    const game: SavedGameItem = {
      id: 'game_mobile_1',
      title: '当头炮对屏风马',
      source: 'study',
      createdAt: 1760000001000,
      baseFen: STANDARD_FEN,
      movesIccs: ['h2e2', 'h9g7', 'b0c2'],
      redName: '甲',
      blackName: '乙',
      starred: true,
    };
    const payload = savedGameToPayload(game);
    expect(payload.fingerprint).toBe('ffbc892eb36f6d602b7d09fdd30cf371');
    expect(payload.pinned).toBe(true);
    const restored = payloadToSavedGame('game_mobile_1', payload);
    expect(restored.movesIccs).toEqual(['h2e2', 'h9g7', 'b0c2']);
    expect(restored.title).toBe('当头炮对屏风马');
    expect(restored.redName).toBe('甲');
    expect(restored.starred).toBe(true);

    // Summary-only payload from desktop/cloud flags needsHydration
    const summaryRestored = payloadToSavedGame(
      'desktop_g1',
      {
        pgn: '',
        fingerprint: 'abc123',
        title: '桌面谱库一局',
        source: 'library',
        createdAt: 1760000002000,
      },
      { isSummary: true }
    );
    expect(summaryRestored.needsHydration).toBe(true);
    expect(summaryRestored.title).toBe('桌面谱库一局');

    const mistake: MistakePuzzleItem = {
      id: 'mc_1',
      title: '第12手丢子',
      createdAt: 1760000003000,
      fen: STANDARD_FEN,
      camp: 'red',
      ply: 12,
      badMoveIccs: 'b0c2',
      badMoveNotation: '马八进七',
      bestMoveIccs: 'h2e2',
      bestMoveNotation: '炮二平五',
      lossCp: 280,
      coachComment: '忽略中卒',
      solved: true,
      reviewBox: 2,
    };
    const mPayload = mistakePuzzleToPayload(mistake);
    const mBack = payloadToMistakePuzzle('mc_1', mPayload);
    expect(mBack.badMoveIccs).toBe('b0c2');
    expect(mBack.bestMoveIccs).toBe('h2e2');
    expect(mBack.solved).toBe(true);
    expect(mBack.reviewBox).toBe(2);
  });

  it('tracks dirty mutations, applies push results without echo loop, and merges pulls', () => {
    const g1: SavedGameItem = {
      id: 'g1',
      title: '第一局',
      source: 'play',
      createdAt: 1760000010000,
      baseFen: STANDARD_FEN,
      movesIccs: ['h2e2'],
      redName: '我',
      blackName: 'AI',
    };
    const progress = { ...DEFAULT_PROGRESS, savedGames: [g1] };
    const prefs = { ...DEFAULT_PREFS };
    const ledger0 = createEmptySyncLedger('user_1');

    const batch1 = buildPendingMutations({ ledger: ledger0, progress, prefs, nowMs: 1000 });
    expect(batch1.mutations.map((m) => m.entityType).sort()).toEqual(['game', 'kv', 'pref']);

    const pushOut = applyPushResults({
      ledger: ledger0,
      mutations: batch1.mutations,
      candidateHashes: batch1.candidateHashes,
      results: batch1.mutations.map((m, i) => ({
        mutationId: m.mutationId,
        entityType: m.entityType,
        entityId: m.entityId,
        status: 'applied',
        serverVersion: i + 1,
      })),
      nowMs: 2000,
    });
    expect(pushOut.pushedCount).toBe(3);

    // No local modifications -> next buildPendingMutations emits 0 items (no echo!)
    const batch2 = buildPendingMutations({
      ledger: pushOut.nextLedger,
      progress,
      prefs,
      nowMs: 3000,
    });
    expect(batch2.mutations).toHaveLength(0);

    // Pull a new game from desktop
    const pulled = mergePulledRecords({
      ledger: pushOut.nextLedger,
      nextCursor: 15,
      progress,
      prefs,
      records: [
        {
          entityType: 'game',
          entityId: 'desktop_game_99',
          serverVersion: 15,
          schemaVersion: 1,
          deleted: false,
          clientUpdatedAt: 1760000020000,
          deviceId: 'mac_1',
          payload: {
            pgn: '[Event "五羊杯"]\n[Red "胡荣华"]\n[Black "杨官璘"]\n\n1. h2e2 h9g7 *',
            fingerprint: 'ffbc892eb36f6d602b7d09fdd30cf371',
            title: '五羊杯',
            source: 'library',
            createdAt: 1760000020000,
          },
        },
      ],
    });
    expect(pulled.appliedCount).toBe(1);
    expect(pulled.nextLedger.cursor).toBe(15);
    expect(pulled.nextProgress.savedGames).toHaveLength(2);

    // Next push after pull also has 0 dirty items (no echo back!)
    const batch3 = buildPendingMutations({
      ledger: pulled.nextLedger,
      progress: pulled.nextProgress,
      prefs: pulled.nextPrefs,
      nowMs: 4000,
    });
    expect(batch3.mutations).toHaveLength(0);

    // Deleting g1 locally creates a delete tombstone mutation
    const progressAfterDel = {
      ...pulled.nextProgress,
      savedGames: pulled.nextProgress.savedGames.filter((g) => g.id !== 'g1'),
    };
    const batchDel = buildPendingMutations({
      ledger: pulled.nextLedger,
      progress: progressAfterDel,
      prefs: pulled.nextPrefs,
      nowMs: 5000,
    });
    expect(batchDel.mutations).toHaveLength(1);
    expect(batchDel.mutations[0].op).toBe('delete');
    expect(batchDel.mutations[0].entityId).toBe('g1');
  });

  it('maps and caches cloud daily puzzles and pack versions cleanly', () => {
    const sample = {
      id: 'dp-1',
      puzzleDate: '2026-11-21',
      title: '重车铁门',
      category: 'tactics',
      difficulty: '进阶',
      stars: 2,
      fen: '4k4/3ap4/4a4/9/9/9/2R6/4C4/9/4K4 w - - 0 1',
      sideToMove: 'red',
      solutionIccs: ['c3c9'],
      hint: '中炮镇中，重车沉底绝杀。',
      sourceLabel: '每日精武局',
      version: 1,
      updatedAt: 1760000000000,
    };
    const ch = cloudDailyPuzzleToChallenge(sample);
    expect(ch.id).toBe('cloud-daily-2026-11-21');
    expect(ch.expectedSteps).toBe(1);
    expect(ch.solutionIccs).toEqual(['c3c9']);

    // Save 16 days -> cache prunes cleanly to 14 newest dates
    for (let day = 1; day <= 16; day++) {
      const dk = `2026-11-${String(day).padStart(2, '0')}`;
      saveCachedCloudDailyPuzzle(dk, { ...sample, puzzleDate: dk });
    }
    expect(getCachedCloudDailyPuzzle('2026-11-01')).toBeNull();
    expect(getCachedCloudDailyPuzzle('2026-11-02')).toBeNull();
    expect(getCachedCloudDailyPuzzle('2026-11-16')?.id).toBe('cloud-daily-2026-11-16');

    setCachedContentPackVersion('ancient-classics-vol1', 3);
    expect(getCachedContentPackVersions()['ancient-classics-vol1']).toBe(3);
  });

  it('syncs rankProfile (including quick assessment) and pointsWallet via progress_v1 kv', () => {
    const remoteWallet = performDailyCheckIn(
      normalizePointsWallet(undefined, false, '2026-11-27'),
      '2026-11-27'
    ).nextWallet;
    const remoteProgress = {
      ...DEFAULT_PROGRESS,
      rankProfile: {
        ...DEFAULT_PROGRESS.rankProfile,
        elo: 1450,
        rankedGames: 0,
        quickAssessmentCompletedAt: 1760000050000,
      },
      pointsWallet: remoteWallet,
    };
    const kvPayload = buildMobileProgressKvPayload(remoteProgress);
    expect((kvPayload.value as { rankProfile: { elo: number } }).rankProfile.elo).toBe(1450);

    const localProgress = { ...DEFAULT_PROGRESS };
    const merged = mergePulledRecords({
      ledger: createEmptySyncLedger('user_1'),
      nextCursor: 20,
      progress: localProgress,
      prefs: DEFAULT_PREFS,
      records: [
        {
          entityType: 'kv',
          entityId: MOBILE_PROGRESS_KV_ENTITY_ID,
          serverVersion: 2,
          schemaVersion: 1,
          deleted: false,
          clientUpdatedAt: 1760000050000,
          deviceId: 'other_mobile',
          payload: kvPayload,
        },
      ],
    });
    expect(merged.nextProgress.rankProfile.elo).toBe(1450);
    expect(merged.nextProgress.pointsWallet?.balance).toBe(remoteWallet.balance);
    expect(merged.nextProgress.pointsWallet?.checkIn.lastCheckInDate).toBe('2026-11-27');
  });

  it('never overwrites quickAssessmentCompletedAt with null when remote has more rankedGames', () => {
    const localProgress = {
      ...DEFAULT_PROGRESS,
      rankProfile: {
        ...DEFAULT_PROGRESS.rankProfile,
        elo: 1320,
        rankedGames: 0,
        quickAssessmentCompletedAt: 1760000099000,
        quickAssessmentBestScore: 4,
        quickAssessmentLastElo: 1320,
      },
    };
    const remoteProgress = {
      ...DEFAULT_PROGRESS,
      rankProfile: {
        ...DEFAULT_PROGRESS.rankProfile,
        elo: 1250,
        rankedGames: 3,
        quickAssessmentCompletedAt: null,
        quickAssessmentBestScore: 0,
      },
    };
    const merged = mergePulledRecords({
      ledger: createEmptySyncLedger('user_1'),
      nextCursor: 25,
      progress: localProgress,
      prefs: DEFAULT_PREFS,
      records: [
        {
          entityType: 'kv',
          entityId: MOBILE_PROGRESS_KV_ENTITY_ID,
          serverVersion: 3,
          schemaVersion: 1,
          deleted: false,
          clientUpdatedAt: 1760000099500,
          deviceId: 'other_mobile',
          payload: buildMobileProgressKvPayload(remoteProgress),
        },
      ],
    });
    expect(merged.nextProgress.rankProfile.rankedGames).toBe(3);
    expect(merged.nextProgress.rankProfile.quickAssessmentCompletedAt).toBe(1760000099000);
    expect(merged.nextProgress.rankProfile.quickAssessmentBestScore).toBe(4);
    expect(merged.nextProgress.rankProfile.quickAssessmentLastElo).toBe(1320);
  });

  it('merges remote quickAssessmentCompletedAt even when local has more rankedGames', () => {
    const localProgress = {
      ...DEFAULT_PROGRESS,
      rankProfile: {
        ...DEFAULT_PROGRESS.rankProfile,
        elo: 1400,
        rankedGames: 5,
        quickAssessmentCompletedAt: null,
        quickAssessmentBestScore: 0,
      },
    };
    const remoteProgress = {
      ...DEFAULT_PROGRESS,
      rankProfile: {
        ...DEFAULT_PROGRESS.rankProfile,
        elo: 1300,
        rankedGames: 0,
        quickAssessmentCompletedAt: 1760000088000,
        quickAssessmentBestScore: 5,
        quickAssessmentLastElo: 1300,
      },
    };
    const merged = mergePulledRecords({
      ledger: createEmptySyncLedger('user_1'),
      nextCursor: 26,
      progress: localProgress,
      prefs: DEFAULT_PREFS,
      records: [
        {
          entityType: 'kv',
          entityId: MOBILE_PROGRESS_KV_ENTITY_ID,
          serverVersion: 4,
          schemaVersion: 1,
          deleted: false,
          clientUpdatedAt: 1760000088500,
          deviceId: 'other_mobile',
          payload: buildMobileProgressKvPayload(remoteProgress),
        },
      ],
    });
    expect(merged.nextProgress.rankProfile.rankedGames).toBe(5);
    expect(merged.nextProgress.rankProfile.quickAssessmentCompletedAt).toBe(1760000088000);
    expect(merged.nextProgress.rankProfile.quickAssessmentBestScore).toBe(5);
    expect(merged.nextProgress.rankProfile.quickAssessmentLastElo).toBe(1300);
  });

  it('does not trigger a kv echo loop after check-in push and immediate pull-back', () => {
    const checkedWallet = performDailyCheckIn(
      normalizePointsWallet(undefined, false, '2026-11-27'),
      '2026-11-27'
    ).nextWallet;
    const checkedProgress = { ...DEFAULT_PROGRESS, pointsWallet: checkedWallet };
    const ledger0 = createEmptySyncLedger('user_1');

    const pushBatch = buildPendingMutations({
      ledger: ledger0,
      progress: checkedProgress,
      prefs: DEFAULT_PREFS,
      nowMs: 1000,
    });
    const kvMut = pushBatch.mutations.find((m) => m.entityId === MOBILE_PROGRESS_KV_ENTITY_ID);
    expect(kvMut).toBeDefined();
    expect((kvMut!.payload as { value: { pointsWallet: Record<string, unknown> } }).value.pointsWallet.syncMeta).toBeUndefined();

    const pushOut = applyPushResults({
      ledger: ledger0,
      mutations: pushBatch.mutations,
      candidateHashes: pushBatch.candidateHashes,
      results: pushBatch.mutations.map((m, i) => ({
        mutationId: m.mutationId,
        entityType: m.entityType,
        entityId: m.entityId,
        status: 'applied',
        serverVersion: i + 1,
      })),
      nowMs: 2000,
    });

    const pullBack = mergePulledRecords({
      ledger: pushOut.nextLedger,
      nextCursor: 10,
      progress: checkedProgress,
      prefs: DEFAULT_PREFS,
      records: [
        {
          entityType: 'kv',
          entityId: MOBILE_PROGRESS_KV_ENTITY_ID,
          serverVersion: 1,
          schemaVersion: 1,
          deleted: false,
          clientUpdatedAt: 1000,
          deviceId: 'wx_dev_1',
          payload: kvMut!.payload,
        },
      ],
    });
    expect(pullBack.changedProgress).toBe(false);
    expect(pullBack.nextProgress).toBe(checkedProgress);

    const nextBatch = buildPendingMutations({
      ledger: pullBack.nextLedger,
      progress: pullBack.nextProgress,
      prefs: pullBack.nextPrefs,
      nowMs: 3000,
    });
    expect(nextBatch.mutations).toHaveLength(0);
  });

  it('preserves object identity on empty pull merge', () => {
    const ledger0 = createEmptySyncLedger('user_1');
    const out = mergePulledRecords({
      ledger: ledger0,
      nextCursor: 5,
      progress: DEFAULT_PROGRESS,
      prefs: DEFAULT_PREFS,
      records: [],
    });
    expect(out.changedProgress).toBe(false);
    expect(out.changedPrefs).toBe(false);
    expect(out.nextProgress).toBe(DEFAULT_PROGRESS);
    expect(out.nextPrefs).toBe(DEFAULT_PREFS);
  });

  it('caps pulled games on mobile without ever emitting cloud delete tombstones', () => {
    const makeGameRecord = (id: string, createdAt: number, pinned = false) => ({
      entityType: 'game' as const,
      entityId: id,
      serverVersion: 1,
      schemaVersion: 1,
      deleted: false,
      clientUpdatedAt: createdAt,
      deviceId: 'desktop_1',
      payload: {
        pgn: '',
        fingerprint: `fp_${id}`,
        title: `对局 ${id}`,
        source: 'library',
        pinned,
        createdAt,
        ext: {
          baseFen: STANDARD_FEN,
          movesIccs: ['h2e2', 'h9g7'],
        },
      },
    });

    const ledger0 = createEmptySyncLedger('user_1');
    const pulled = mergePulledRecords({
      ledger: ledger0,
      nextCursor: 10,
      progress: DEFAULT_PROGRESS,
      prefs: DEFAULT_PREFS,
      maxGames: 2,
      records: [
        makeGameRecord('g_old_pinned', 100, true),
        makeGameRecord('g_mid', 200, false),
        makeGameRecord('g_newest', 300, false),
      ],
    });
    expect(pulled.nextProgress.savedGames.map((g) => g.id)).toEqual(['g_old_pinned', 'g_newest']);
    expect(pulled.nextLedger.entries['game:g_mid']?.archivedOnMobile).toBe(true);

    // Syncing settled local state must NOT emit op:'delete' for archived g_mid
    const settled = applyPushResults({
      ledger: pulled.nextLedger,
      mutations: buildPendingMutations({
        ledger: pulled.nextLedger,
        progress: pulled.nextProgress,
        prefs: pulled.nextPrefs,
      }).mutations,
      candidateHashes: buildPendingMutations({
        ledger: pulled.nextLedger,
        progress: pulled.nextProgress,
        prefs: pulled.nextPrefs,
      }).candidateHashes,
      results: buildPendingMutations({
        ledger: pulled.nextLedger,
        progress: pulled.nextProgress,
        prefs: pulled.nextPrefs,
      }).mutations.map((m, i) => ({
        mutationId: m.mutationId,
        entityType: m.entityType,
        entityId: m.entityId,
        status: 'applied' as const,
        serverVersion: i + 2,
      })),
    }).nextLedger;

    const nextBatch = buildPendingMutations({
      ledger: settled,
      progress: pulled.nextProgress,
      prefs: pulled.nextPrefs,
    });
    expect(nextBatch.mutations.some((m) => m.op === 'delete')).toBe(false);
  });

  it('trims bloated local collections cleanly while preserving cloud records', () => {
    const games: SavedGameItem[] = [1, 2, 3].map((n) => ({
      id: `g_${n}`,
      title: `局 ${n}`,
      source: 'study',
      createdAt: n * 1000,
      baseFen: STANDARD_FEN,
      movesIccs: ['h2e2'],
      redName: '红',
      blackName: '黑',
      starred: n === 1,
    }));
    const bloatedProgress = { ...DEFAULT_PROGRESS, savedGames: games };
    const trimmed = trimSyncedCollectionsForMobile({
      progress: bloatedProgress,
      ledger: createEmptySyncLedger('user_1'),
      maxGames: 2,
    });
    expect(trimmed.changed).toBe(true);
    expect(trimmed.trimmedGames).toBe(1);
    expect(trimmed.nextProgress.savedGames.map((g) => g.id)).toEqual(['g_1', 'g_3']);
    expect(trimmed.nextLedger.entries['game:g_2']?.archivedOnMobile).toBe(true);
    const pending = buildPendingMutations({
      ledger: trimmed.nextLedger,
      progress: trimmed.nextProgress,
      prefs: DEFAULT_PREFS,
    });
    expect(pending.mutations.some((m) => m.op === 'delete')).toBe(false);
  });

  it('handles stray closing braces and nested comments in PGN without infinite loops', () => {
    const strayPgn = '[Event "孤立花括号"]\n\n1. h2e2 } h9g7 *';
    const nestedPgn = '[Event "嵌套注释"]\n\n1. h2e2 {外层 {内层} 注释} h9g7 *';

    const parsedStray = parseBranchedPgn(strayPgn);
    expect(parsedStray.error).toBeUndefined();
    expect(parsedStray.mainLineIds).toHaveLength(2);

    const parsedNested = parseBranchedPgn(nestedPgn);
    expect(parsedNested.error).toBeUndefined();
    expect(parsedNested.mainLineIds).toHaveLength(2);

    const gStray = payloadToSavedGame('pgn_stray', {
      pgn: strayPgn,
      fingerprint: 'fp_stray',
      source: 'library',
      createdAt: 1000,
    });
    expect(gStray.movesIccs).toEqual(['h2e2', 'h9g7']);

    const gNested = payloadToSavedGame('pgn_nested', {
      pgn: nestedPgn,
      fingerprint: 'fp_nested',
      source: 'library',
      createdAt: 1000,
    });
    expect(gNested.movesIccs).toEqual(['h2e2', 'h9g7']);
  });

  it('syncs and losslessly merges all special training progress across re-login', () => {
    const deviceA = createFreshDefaultProgress();
    deviceA.masteredTactics = { 'tactic-iron-bolt': { solvedAt: 1000, attempts: 2 } };
    deviceA.endgameClears = { 'end-high-pawn-vs-advisor': { clearedAt: 1100, bestSteps: 7 } };
    deviceA.antiTrapClears = { 'trap-center-cannon-snatch': { clearedAt: 1200, rounds: 1 } };
    deviceA.blindfoldCleared = { 'blind-full-1': { clearedAt: 1300, attempts: 1 } };
    deviceA.onboardingCompleted = { 'lesson-1-rook': { completedAt: 1400, attempts: 1 } };
    deviceA.dailyChallenge = {
      solvedDates: { '2026-12-20': { steps: 12, parSteps: 10, solvedAt: 1500, percentile: 80 } },
      currentStreak: 3,
      bestStreak: 5,
    };
    deviceA.styleProfile = {
      axes: { aggression: 78, tactical: 82, risk: 65, pace: 70 },
      gamesSampled: 12,
      quizCompleted: true,
      updatedAt: 1600,
    };

    const kvPayload = buildMobileProgressKvPayload(deviceA);
    const freshDeviceB = createFreshDefaultProgress();
    const pulled = mergePulledRecords({
      ledger: createEmptySyncLedger('user-training'),
      progress: freshDeviceB,
      prefs: DEFAULT_PREFS,
      records: [
        {
          entityType: 'kv',
          entityId: MOBILE_PROGRESS_KV_ENTITY_ID,
          schemaVersion: 1,
          deviceId: 'device_a',
          serverVersion: 9,
          deleted: false,
          clientUpdatedAt: 1700,
          payload: kvPayload,
        },
      ],
      nextCursor: 9,
      nowMs: 2000,
    });

    expect(pulled.nextProgress.masteredTactics!['tactic-iron-bolt']?.attempts).toBe(2);
    expect(pulled.nextProgress.endgameClears!['end-high-pawn-vs-advisor']?.bestSteps).toBe(7);
    expect(pulled.nextProgress.antiTrapClears!['trap-center-cannon-snatch']?.rounds).toBe(1);
    expect(pulled.nextProgress.blindfoldCleared!['blind-full-1']?.attempts).toBe(1);
    expect(pulled.nextProgress.onboardingCompleted['lesson-1-rook']?.attempts).toBe(1);
    expect(pulled.nextProgress.dailyChallenge.bestStreak).toBe(5);
    expect(pulled.nextProgress.styleProfile.quizCompleted).toBe(true);

    const inFlightLocal = createFreshDefaultProgress();
    inFlightLocal.masteredTactics = {
      'tactic-iron-bolt': { solvedAt: 2100, attempts: 1 },
      'tactic-white-face': { solvedAt: 2200, attempts: 1 },
    };
    const merged = mergeMobileTrainingProgress(pulled.nextProgress, inFlightLocal);
    expect(merged.masteredTactics!['tactic-iron-bolt']?.attempts).toBe(1);
    expect(merged.masteredTactics!['tactic-white-face']?.solvedAt).toBe(2200);
    expect(merged.endgameClears!['end-high-pawn-vs-advisor']?.bestSteps).toBe(7);
  });
});
