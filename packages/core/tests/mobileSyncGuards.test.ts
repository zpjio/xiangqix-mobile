import { describe, expect, it } from 'vitest';
import { setCoreStorage, type PlatformStorage } from '../src/adapter/PlatformAdapter';
import { STANDARD_FEN } from '../src/rules/xiangqiRules';
import { DEFAULT_PREFS, DEFAULT_PROGRESS, loadProgress, saveProgress } from '../src/state/storage';
import {
  buildPendingMutations,
  createEmptySyncLedger,
  loadSyncLedger,
  mergePulledRecords,
  saveSyncLedger,
  trimSyncedCollectionsForMobile,
} from '../src/sync';
import type { SavedGameItem } from '../src/types/xiangqi';

function makeGame(index: number, opts: { starred?: boolean; createdAt?: number } = {}): SavedGameItem {
  return {
    id: `game-${index}`,
    title: `测试对局 ${index}`,
    source: 'play',
    createdAt: opts.createdAt ?? 1_700_000_000_000 + index * 1000,
    baseFen: STANDARD_FEN,
    movesIccs: ['h2e2', 'h9g7', 'b0c2', 'i9h9', 'a0b0', 'b9c7'],
    redName: '红方',
    blackName: '黑方',
    starred: opts.starred,
  };
}

function createMockStorage(failFirstSet = false): PlatformStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  let failedOnce = false;
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failFirstSet && !failedOnce) {
        failedOnce = true;
        throw new Error('QuotaExceededError');
      }
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}

describe('mobile sync safety, summary hydration & storage quota resilience', () => {
  it('protects starred games on 60-game trim and never emits cloud deletes for evicted games', () => {
    const games: SavedGameItem[] = [];
    for (let i = 1; i <= 62; i++) {
      games.push(makeGame(i, { starred: i === 1 || i === 2 }));
    }
    const ledger = createEmptySyncLedger();
    for (const g of games) {
      ledger.entries[`game:${g.id}`] = {
        entityType: 'game',
        entityId: g.id,
        serverVersion: 1,
        contentHash: 'existing_hash',
        updatedAt: g.createdAt,
      };
    }

    const trimmed = trimSyncedCollectionsForMobile({
      progress: { ...DEFAULT_PROGRESS, savedGames: games },
      ledger,
      maxGames: 60,
    });

    expect(trimmed.changed).toBe(true);
    expect(trimmed.trimmedGames).toBe(2);
    expect(trimmed.nextProgress.savedGames).toHaveLength(60);
    // Starred games 1 and 2 must be preserved; oldest non-starred 3 and 4 are evicted
    const keptIds = new Set(trimmed.nextProgress.savedGames.map((g) => g.id));
    expect(keptIds.has('game-1')).toBe(true);
    expect(keptIds.has('game-2')).toBe(true);
    expect(keptIds.has('game-3')).toBe(false);
    expect(keptIds.has('game-4')).toBe(false);

    // Evicted entries must be compacted & marked archivedOnMobile
    expect(trimmed.nextLedger.entries['game:game-3']?.archivedOnMobile).toBe(true);
    expect(trimmed.nextLedger.entries['game:game-3']?.contentHash).toBe('a');

    // buildPendingMutations must NOT emit delete mutations for archivedOnMobile games
    const pending = buildPendingMutations({
      ledger: trimmed.nextLedger,
      progress: trimmed.nextProgress,
      prefs: DEFAULT_PREFS,
    });
    const deleteIds = pending.mutations
      .filter((m) => m.op === 'delete' && m.entityType === 'game')
      .map((m) => m.entityId);
    expect(deleteIds).not.toContain('game-3');
    expect(deleteIds).not.toContain('game-4');
  });

  it('marks summary-pulled games as needsHydration and clears it upon full single-record hydration', () => {
    const ledger = createEmptySyncLedger();
    const summaryPull = mergePulledRecords({
      ledger,
      records: [
        {
          entityType: 'game',
          entityId: 'cloud-g1',
          serverVersion: 3,
          schemaVersion: 1,
          deviceId: 'test-device',
          clientUpdatedAt: 1_700_000_010_000,
          deleted: false,
          payload: {
            title: '云端名局',
            source: 'desktop',
            createdAt: 1_700_000_010_000,
            redName: '红方',
            blackName: '黑方',
            pgn: '',
          },
        },
      ],
      nextCursor: 10,
      progress: DEFAULT_PROGRESS,
      prefs: DEFAULT_PREFS,
      isSummary: true,
      maxGames: 60,
    });

    const summaryGame = summaryPull.nextProgress.savedGames.find((g) => g.id === 'cloud-g1');
    expect(summaryGame?.needsHydration).toBe(true);
    expect(summaryGame?.movesIccs).toEqual([]);

    const hydratedPull = mergePulledRecords({
      ledger: summaryPull.nextLedger,
      records: [
        {
          entityType: 'game',
          entityId: 'cloud-g1',
          serverVersion: 3,
          schemaVersion: 1,
          deviceId: 'test-device',
          clientUpdatedAt: 1_700_000_010_000,
          deleted: false,
          payload: {
            title: '云端名局',
            source: 'desktop',
            createdAt: 1_700_000_010_000,
            redName: '红方',
            blackName: '黑方',
            pgn: '[FEN "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1"]\n1. h2e2 h9g7',
          },
        },
      ],
      nextCursor: 10,
      progress: summaryPull.nextProgress,
      prefs: DEFAULT_PREFS,
      isSummary: false,
      maxGames: 60,
    });

    const hydratedGame = hydratedPull.nextProgress.savedGames.find((g) => g.id === 'cloud-g1');
    expect(hydratedGame?.needsHydration).toBeUndefined();
    expect(hydratedGame?.movesIccs).toEqual(['h2e2', 'h9g7']);
  });

  it('recovers gracefully from storage quota errors when saving progress and sync ledger', () => {
    const quotaStorage = createMockStorage(true);
    setCoreStorage(quotaStorage);

    const heavyGames = Array.from({ length: 45 }, (_, idx) => ({
      ...makeGame(idx + 1, { starred: idx === 0 }),
      pgnText: 'x'.repeat(2000),
    }));
    saveProgress({ ...DEFAULT_PROGRESS, savedGames: heavyGames });

    const reloaded = loadProgress();
    expect(reloaded.savedGames.length).toBe(30);
    expect(reloaded.savedGames[0]?.starred).toBe(true);
    expect(reloaded.savedGames[0]?.pgnText).toBeUndefined();

    const ledgerStorage = createMockStorage(true);
    const ledger = createEmptySyncLedger();
    ledger.cursor = 420;
    ledger.entries['game:old-archived'] = {
      entityType: 'game',
      entityId: 'old-archived',
      serverVersion: 1,
      contentHash: 'very_long_sha256_placeholder_hash_value',
      updatedAt: Date.now(),
      archivedOnMobile: true,
    };
    saveSyncLedger(ledger, ledgerStorage);

    const reloadedLedger = loadSyncLedger(ledgerStorage);
    expect(reloadedLedger.cursor).toBe(420);
    expect(reloadedLedger.entries['game:old-archived']?.contentHash).toBe('a');
  });
});
