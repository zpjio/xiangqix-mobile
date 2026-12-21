import { migrateFontScheme, migrateThemeId } from '../../state/craftWorkshop';
import {
  MistakePuzzleItem,
  SavedGameItem,
  UserPreferences,
  UserProgress,
} from '../../types/xiangqi';
import {
  EntityType,
  GamePayloadV1,
  KvPayloadV1,
  MistakeCardPayloadV1,
  PrefPayloadV1,
  SyncRecord,
} from '../protocol';
import { stableHashPayload } from './apply';
import {
  SyncLedgerEntry,
  SyncLedgerV1,
  ledgerKey,
  sanitizeSyncEntityId,
} from './ledger';
import { mergeMobileTrainingProgress } from './merge';
import {
  APPEARANCE_PREF_ENTITY_ID,
  MAX_STORED_PGN_LEN,
  MOBILE_PROGRESS_KV_ENTITY_ID,
  buildAppearancePrefPayload,
  buildMobileProgressKvPayload,
  mistakePuzzleToPayload,
  payloadToMistakePuzzle,
  payloadToSavedGame,
  savedGameToPayload,
} from './payloads';

export interface PullMergeOutcome {
  nextLedger: SyncLedgerV1;
  nextProgress: UserProgress;
  nextPrefs: UserPreferences;
  appliedCount: number;
  skippedDirtyCount: number;
  changedProgress: boolean;
  changedPrefs: boolean;
}

function isLocalEntityDirty(
  ledger: SyncLedgerV1,
  entityType: EntityType,
  entityId: string,
  currentPayload: unknown
): boolean {
  const key = ledgerKey(entityType, entityId);
  const entry = ledger.entries[key];
  if (!entry) return Boolean(currentPayload);
  if (entry.deleted) return Boolean(currentPayload);
  if (!currentPayload) return true;
  return stableHashPayload(currentPayload) !== entry.contentHash;
}

function sortAndLimitSavedGames(
  games: SavedGameItem[],
  maxGames?: number
): { kept: SavedGameItem[]; evictedIds: string[]; strippedIds: string[]; changed: boolean } {
  let changed = false;
  const strippedIds: string[] = [];
  const normalized = games.map((g) => {
    if (g.pgnText && g.pgnText.length > MAX_STORED_PGN_LEN && (g.movesIccs?.length ?? 0) > 0) {
      changed = true;
      strippedIds.push(sanitizeSyncEntityId(g.id));
      return { ...g, pgnText: undefined };
    }
    return g;
  });
  if (!maxGames || maxGames <= 0 || normalized.length <= maxGames) {
    return { kept: changed ? normalized : games, evictedIds: [], strippedIds, changed };
  }
  const ranked = [...normalized].sort((a, b) => {
    const starDiff = (b.starred ? 1 : 0) - (a.starred ? 1 : 0);
    if (starDiff !== 0) return starDiff;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
  const kept = ranked.slice(0, maxGames);
  const evictedIds = ranked.slice(maxGames).map((g) => sanitizeSyncEntityId(g.id));
  return { kept, evictedIds, strippedIds, changed: true };
}

function sortAndLimitMistakes(
  mistakes: MistakePuzzleItem[],
  maxMistakes?: number
): { kept: MistakePuzzleItem[]; evictedIds: string[]; changed: boolean } {
  if (!maxMistakes || maxMistakes <= 0 || mistakes.length <= maxMistakes) {
    return { kept: mistakes, evictedIds: [], changed: false };
  }
  const ranked = [...mistakes].sort((a, b) => {
    const solvedDiff = (a.solved ? 1 : 0) - (b.solved ? 1 : 0);
    if (solvedDiff !== 0) return solvedDiff;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
  const kept = ranked.slice(0, maxMistakes);
  const evictedIds = ranked.slice(maxMistakes).map((m) => sanitizeSyncEntityId(m.id));
  return { kept, evictedIds, changed: true };
}

function markEntriesArchivedOnMobile(
  entries: Record<string, SyncLedgerEntry>,
  entityType: 'game' | 'mistake_card',
  entityIds: string[],
  nowMs: number
): void {
  for (const entityId of entityIds) {
    const key = ledgerKey(entityType, entityId);
    const prev = entries[key];
    entries[key] = {
      entityType,
      entityId,
      serverVersion: prev?.serverVersion ?? 1,
      contentHash: 'a',
      updatedAt: prev?.updatedAt ?? nowMs,
      deleted: false,
      archivedOnMobile: true,
    };
  }
}

export function trimSyncedCollectionsForMobile(args: {
  progress: UserProgress;
  ledger: SyncLedgerV1;
  maxGames?: number;
  maxMistakes?: number;
  nowMs?: number;
}): {
  nextProgress: UserProgress;
  nextLedger: SyncLedgerV1;
  trimmedGames: number;
  trimmedMistakes: number;
  changed: boolean;
} {
  const { progress, ledger, maxGames = 60, maxMistakes = 100, nowMs = Date.now() } = args;
  const gameRes = sortAndLimitSavedGames(progress.savedGames || [], maxGames);
  const mistakeRes = sortAndLimitMistakes(progress.mistakeBook || [], maxMistakes);
  if (!gameRes.changed && !mistakeRes.changed) {
    return {
      nextProgress: progress,
      nextLedger: ledger,
      trimmedGames: 0,
      trimmedMistakes: 0,
      changed: false,
    };
  }
  const nextEntries: Record<string, SyncLedgerEntry> = { ...ledger.entries };
  if (gameRes.strippedIds.length > 0) {
    const keptMap = new Map(gameRes.kept.map((g) => [sanitizeSyncEntityId(g.id), g]));
    for (const eid of gameRes.strippedIds) {
      const key = ledgerKey('game', eid);
      const prev = nextEntries[key];
      const keptGame = keptMap.get(eid);
      if (prev && keptGame && !keptGame.needsHydration) {
        nextEntries[key] = { ...prev, contentHash: stableHashPayload(savedGameToPayload(keptGame)) };
      }
    }
  }
  if (gameRes.evictedIds.length > 0) {
    markEntriesArchivedOnMobile(nextEntries, 'game', gameRes.evictedIds, nowMs);
  }
  if (mistakeRes.evictedIds.length > 0) {
    markEntriesArchivedOnMobile(nextEntries, 'mistake_card', mistakeRes.evictedIds, nowMs);
  }
  return {
    nextProgress: {
      ...progress,
      savedGames: gameRes.kept,
      mistakeBook: mistakeRes.kept,
    },
    nextLedger: {
      ...ledger,
      entries: nextEntries,
    },
    trimmedGames: gameRes.evictedIds.length,
    trimmedMistakes: mistakeRes.evictedIds.length,
    changed: true,
  };
}

export function mergePulledRecords(args: {
  ledger: SyncLedgerV1;
  records: SyncRecord[];
  nextCursor: number;
  progress: UserProgress;
  prefs: UserPreferences;
  isSummary?: boolean;
  maxGames?: number;
  maxMistakes?: number;
  nowMs?: number;
}): PullMergeOutcome {
  const {
    ledger,
    records,
    nextCursor,
    progress,
    prefs,
    isSummary = false,
    maxGames,
    maxMistakes,
    nowMs = Date.now(),
  } = args;

  const nextEntries: Record<string, SyncLedgerEntry> = { ...ledger.entries };
  let savedGames = [...(progress.savedGames || [])];
  let mistakeBook = [...(progress.mistakeBook || [])];
  let nextProgress: UserProgress = { ...progress };
  let nextPrefs: UserPreferences = { ...prefs };
  let changedProgress = false;
  let changedPrefs = false;
  let appliedCount = 0;
  let skippedDirtyCount = 0;

  for (const rec of records) {
    const key = ledgerKey(rec.entityType, rec.entityId);

    if (rec.entityType === 'game') {
      const idx = savedGames.findIndex((g) => sanitizeSyncEntityId(g.id) === rec.entityId);
      const existingPayload =
        idx >= 0 && !savedGames[idx].needsHydration ? savedGameToPayload(savedGames[idx]) : undefined;
      if (idx >= 0 && existingPayload && isLocalEntityDirty(ledger, 'game', rec.entityId, existingPayload)) {
        skippedDirtyCount += 1;
        continue;
      }

      if (rec.deleted) {
        if (idx >= 0) {
          savedGames.splice(idx, 1);
          changedProgress = true;
        }
        nextEntries[key] = {
          entityType: 'game',
          entityId: rec.entityId,
          serverVersion: rec.serverVersion,
          contentHash: 'deleted',
          updatedAt: rec.clientUpdatedAt || nowMs,
          deleted: true,
        };
        appliedCount += 1;
        continue;
      }

      if (!rec.payload || typeof rec.payload !== 'object') continue;
      const gp = rec.payload as GamePayloadV1;

      if (maxGames && maxGames > 0 && idx < 0 && savedGames.length >= maxGames && !gp.pinned) {
        let oldestNonStarredAt = Infinity;
        for (const g of savedGames) {
          if (!g.starred && (g.createdAt || 0) < oldestNonStarredAt) {
            oldestNonStarredAt = g.createdAt || 0;
          }
        }
        const incomingCreatedAt =
          Number.isFinite(gp.createdAt) && gp.createdAt > 0
            ? gp.createdAt
            : rec.clientUpdatedAt || 0;
        if (oldestNonStarredAt === Infinity || incomingCreatedAt <= oldestNonStarredAt) {
          nextEntries[key] = {
            entityType: 'game',
            entityId: rec.entityId,
            serverVersion: rec.serverVersion,
            contentHash: 'a',
            updatedAt: rec.clientUpdatedAt || nowMs,
            deleted: false,
            archivedOnMobile: true,
          };
          appliedCount += 1;
          continue;
        }
      }

      const mapped = payloadToSavedGame(rec.entityId, gp, {
        isSummary,
        fallbackTimestamp: rec.clientUpdatedAt || nowMs,
      });

      if (idx >= 0) {
        savedGames[idx] = mapped;
      } else {
        savedGames = [mapped, ...savedGames];
      }
      changedProgress = true;
      appliedCount += 1;

      const canonicalHash = mapped.needsHydration
        ? stableHashPayload(gp)
        : stableHashPayload(savedGameToPayload(mapped));
      nextEntries[key] = {
        entityType: 'game',
        entityId: rec.entityId,
        serverVersion: rec.serverVersion,
        contentHash: canonicalHash,
        updatedAt: rec.clientUpdatedAt || nowMs,
        deleted: false,
      };
      continue;
    }

    if (rec.entityType === 'mistake_card') {
      const idx = mistakeBook.findIndex((m) => sanitizeSyncEntityId(m.id) === rec.entityId);
      const existingPayload = idx >= 0 ? mistakePuzzleToPayload(mistakeBook[idx]) : undefined;
      if (
        idx >= 0 &&
        existingPayload &&
        isLocalEntityDirty(ledger, 'mistake_card', rec.entityId, existingPayload)
      ) {
        skippedDirtyCount += 1;
        continue;
      }

      if (rec.deleted) {
        if (idx >= 0) {
          mistakeBook.splice(idx, 1);
          changedProgress = true;
        }
        nextEntries[key] = {
          entityType: 'mistake_card',
          entityId: rec.entityId,
          serverVersion: rec.serverVersion,
          contentHash: 'deleted',
          updatedAt: rec.clientUpdatedAt || nowMs,
          deleted: true,
        };
        appliedCount += 1;
        continue;
      }

      if (!rec.payload || typeof rec.payload !== 'object') continue;
      const mp = rec.payload as MistakeCardPayloadV1;
      const mapped = payloadToMistakePuzzle(rec.entityId, mp);
      if (idx >= 0) {
        mistakeBook[idx] = mapped;
      } else {
        mistakeBook = [mapped, ...mistakeBook];
      }
      changedProgress = true;
      appliedCount += 1;

      nextEntries[key] = {
        entityType: 'mistake_card',
        entityId: rec.entityId,
        serverVersion: rec.serverVersion,
        contentHash: stableHashPayload(mistakePuzzleToPayload(mapped)),
        updatedAt: rec.clientUpdatedAt || nowMs,
        deleted: false,
      };
      continue;
    }

    if (rec.entityType === 'pref' && rec.entityId === APPEARANCE_PREF_ENTITY_ID && !rec.deleted) {
      const currentPayload = buildAppearancePrefPayload(nextPrefs);
      const isBootstrapPref = !ledger.bootstrapCompleted && !ledger.entries[key];
      if (!isBootstrapPref && isLocalEntityDirty(ledger, 'pref', rec.entityId, currentPayload)) {
        skippedDirtyCount += 1;
        continue;
      }
      const pp = rec.payload as PrefPayloadV1 | undefined;
      if (pp?.value && typeof pp.value === 'object') {
        const val = pp.value as Partial<UserPreferences>;
        nextPrefs = {
          ...nextPrefs,
          theme: val.theme ?? nextPrefs.theme,
          themeId: migrateThemeId(
            (val as { themeId?: unknown }).themeId,
            {
              themeId: (val as { themeId?: unknown }).themeId,
              boardSkin: (val as { boardSkin?: unknown; boardMaterial?: unknown }).boardSkin,
              boardMaterial: (val as { boardMaterial?: unknown }).boardMaterial,
              pieceSkin: (val as { pieceSkin?: unknown; pieceCraft?: unknown }).pieceSkin,
              pieceCraft: (val as { pieceCraft?: unknown }).pieceCraft,
            },
          ),
          fontScheme: migrateFontScheme((val as { fontScheme?: unknown }).fontScheme ?? nextPrefs.fontScheme),
          soundEnabled: typeof val.soundEnabled === 'boolean' ? val.soundEnabled : nextPrefs.soundEnabled,
          showCoordinates:
            typeof val.showCoordinates === 'boolean' ? val.showCoordinates : nextPrefs.showCoordinates,
          inkEffectsEnabled:
            typeof val.inkEffectsEnabled === 'boolean'
              ? val.inkEffectsEnabled
              : nextPrefs.inkEffectsEnabled,
          hapticsEnabled:
            typeof val.hapticsEnabled === 'boolean' ? val.hapticsEnabled : nextPrefs.hapticsEnabled,
        };
        changedPrefs = true;
        appliedCount += 1;
        nextEntries[key] = {
          entityType: 'pref',
          entityId: rec.entityId,
          serverVersion: rec.serverVersion,
          contentHash: stableHashPayload(buildAppearancePrefPayload(nextPrefs)),
          updatedAt: rec.clientUpdatedAt || nowMs,
        };
      }
      continue;
    }

    if (rec.entityType === 'kv' && rec.entityId === MOBILE_PROGRESS_KV_ENTITY_ID && !rec.deleted) {
      const kv = rec.payload as KvPayloadV1 | undefined;
      if (kv?.value && typeof kv.value === 'object') {
        const val = kv.value as Partial<UserProgress>;
        const beforeKvHash = stableHashPayload(buildMobileProgressKvPayload(nextProgress));
        const candidateProgress = mergeMobileTrainingProgress(nextProgress, val);
        const afterKvHash = stableHashPayload(buildMobileProgressKvPayload(candidateProgress));
        if (afterKvHash !== beforeKvHash) {
          nextProgress = candidateProgress;
          changedProgress = true;
        }
        appliedCount += 1;
        nextEntries[key] = {
          entityType: 'kv',
          entityId: rec.entityId,
          serverVersion: rec.serverVersion,
          // Record the server's hash so any merged local delta still pushes cleanly without echo loops.
          contentHash: stableHashPayload(rec.payload),
          updatedAt: rec.clientUpdatedAt || nowMs,
        };
      }
    }
  }

  if (maxGames && savedGames.length > maxGames) {
    const gameTrim = sortAndLimitSavedGames(savedGames, maxGames);
    if (gameTrim.changed) {
      savedGames = gameTrim.kept;
      if (gameTrim.evictedIds.length > 0) {
        markEntriesArchivedOnMobile(nextEntries, 'game', gameTrim.evictedIds, nowMs);
      }
      changedProgress = true;
    }
  }
  if (maxMistakes && mistakeBook.length > maxMistakes) {
    const mistakeTrim = sortAndLimitMistakes(mistakeBook, maxMistakes);
    if (mistakeTrim.changed) {
      mistakeBook = mistakeTrim.kept;
      if (mistakeTrim.evictedIds.length > 0) {
        markEntriesArchivedOnMobile(nextEntries, 'mistake_card', mistakeTrim.evictedIds, nowMs);
      }
      changedProgress = true;
    }
  }

  if (changedProgress) {
    nextProgress = {
      ...nextProgress,
      savedGames,
      mistakeBook,
    };
  } else {
    nextProgress = progress;
  }

  return {
    nextLedger: {
      ...ledger,
      cursor: Math.max(ledger.cursor, nextCursor),
      lastSyncedAt: nowMs,
      entries: nextEntries,
    },
    nextProgress,
    nextPrefs: changedPrefs ? nextPrefs : prefs,
    appliedCount,
    skippedDirtyCount,
    changedProgress,
    changedPrefs,
  };
}
