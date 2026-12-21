import { UserPreferences, UserProgress } from '../../types/xiangqi';
import { sha256Hex } from '../fingerprint';
import {
  EntityType,
  Mutation,
  MutationResult,
  SyncRecord,
} from '../protocol';
import {
  SyncLedgerEntry,
  SyncLedgerV1,
  generateUuidV4,
  ledgerKey,
  sanitizeSyncEntityId,
} from './ledger';
import {
  APPEARANCE_PREF_ENTITY_ID,
  MOBILE_PROGRESS_KV_ENTITY_ID,
  buildAppearancePrefPayload,
  buildMobileProgressKvPayload,
  mistakePuzzleToPayload,
  savedGameToPayload,
} from './payloads';

export function stableHashPayload(payload: unknown): string {
  return sha256Hex(JSON.stringify(payload ?? null));
}

export interface BuiltPendingBatch {
  mutations: Mutation[];
  candidateHashes: Record<string, string>;
}

export function buildPendingMutations(args: {
  ledger: SyncLedgerV1;
  progress: UserProgress;
  prefs: UserPreferences;
  nowMs?: number;
  maxCount?: number;
}): BuiltPendingBatch {
  const { ledger, progress, prefs, nowMs = Date.now(), maxCount = 200 } = args;
  const mutations: Mutation[] = [];
  const candidateHashes: Record<string, string> = {};
  const seenKeys = new Set<string>();

  const maybeQueueUpsert = (
    entityType: EntityType,
    entityId: string,
    payload: unknown,
    clientUpdatedAt: number
  ) => {
    if (mutations.length >= maxCount) return;
    const key = ledgerKey(entityType, entityId);
    seenKeys.add(key);
    const hash = stableHashPayload(payload);
    const prev = ledger.entries[key];
    if (prev && !prev.deleted && prev.contentHash === hash && !prev.syncError) {
      return;
    }
    candidateHashes[key] = hash;
    mutations.push({
      mutationId: generateUuidV4(),
      entityType,
      entityId,
      baseVersion: prev?.serverVersion ?? 0,
      op: 'upsert',
      clientUpdatedAt,
      payload,
    });
  };

  for (const game of progress.savedGames || []) {
    if (game.needsHydration) continue;
    const eid = sanitizeSyncEntityId(game.id);
    const payload = savedGameToPayload(game);
    maybeQueueUpsert('game', eid, payload, game.createdAt || nowMs);
  }

  for (const card of progress.mistakeBook || []) {
    const eid = sanitizeSyncEntityId(card.id);
    const payload = mistakePuzzleToPayload(card);
    maybeQueueUpsert('mistake_card', eid, payload, card.lastReviewedAt || card.createdAt || nowMs);
  }

  maybeQueueUpsert('pref', APPEARANCE_PREF_ENTITY_ID, buildAppearancePrefPayload(prefs), nowMs);
  maybeQueueUpsert('kv', MOBILE_PROGRESS_KV_ENTITY_ID, buildMobileProgressKvPayload(progress), nowMs);

  // Detect local deletes on previously synced savedGames / mistakeBook items
  for (const entry of Object.values(ledger.entries)) {
    if (mutations.length >= maxCount) break;
    if (entry.deleted || entry.archivedOnMobile) continue;
    if (entry.entityType !== 'game' && entry.entityType !== 'mistake_card') continue;
    const key = ledgerKey(entry.entityType, entry.entityId);
    if (seenKeys.has(key)) continue;

    candidateHashes[key] = 'deleted';
    mutations.push({
      mutationId: generateUuidV4(),
      entityType: entry.entityType,
      entityId: entry.entityId,
      baseVersion: entry.serverVersion,
      op: 'delete',
      clientUpdatedAt: nowMs,
    });
  }

  return { mutations, candidateHashes };
}

export interface PushApplyOutcome {
  nextLedger: SyncLedgerV1;
  extraRecordsToMerge: SyncRecord[];
  pushedCount: number;
  conflictCount: number;
  quotaRejectedCount: number;
}

export function applyPushResults(args: {
  ledger: SyncLedgerV1;
  results: MutationResult[];
  mutations: Mutation[];
  candidateHashes: Record<string, string>;
  nowMs?: number;
}): PushApplyOutcome {
  const { ledger, results, mutations, candidateHashes, nowMs = Date.now() } = args;
  const mutById = new Map(mutations.map((m) => [m.mutationId, m]));
  const nextEntries: Record<string, SyncLedgerEntry> = { ...ledger.entries };
  const extraRecordsToMerge: SyncRecord[] = [];
  let pushedCount = 0;
  let conflictCount = 0;
  let quotaRejectedCount = 0;

  for (const res of results) {
    const mut = mutById.get(res.mutationId);
    const targetEntityId =
      res.status === 'duplicate' && res.existingEntityId ? res.existingEntityId : res.entityId;
    const origKey = ledgerKey(res.entityType, res.entityId);
    const targetKey = ledgerKey(res.entityType, targetEntityId);

    if (res.status === 'rejected') {
      if (res.errorCode === 'quota_exceeded') quotaRejectedCount += 1;
      const prev = nextEntries[origKey];
      nextEntries[origKey] = {
        entityType: res.entityType,
        entityId: res.entityId,
        serverVersion: prev?.serverVersion ?? 0,
        contentHash: prev?.contentHash ?? '',
        updatedAt: nowMs,
        deleted: prev?.deleted,
        syncError: res.errorCode || 'rejected',
      };
      continue;
    }

    if (res.status === 'conflict_copied') {
      conflictCount += 1;
    } else {
      pushedCount += 1;
    }

    if (res.status === 'duplicate' && res.existingEntityId && res.existingEntityId !== res.entityId) {
      delete nextEntries[origKey];
    }

    const version = res.serverVersion ?? res.record?.serverVersion ?? (nextEntries[targetKey]?.serverVersion ?? 0);
    const deleted = res.record?.deleted ?? mut?.op === 'delete';
    const hash = res.record?.payload
      ? stableHashPayload(res.record.payload)
      : candidateHashes[origKey] ?? nextEntries[targetKey]?.contentHash ?? '';

    nextEntries[targetKey] = {
      entityType: res.entityType,
      entityId: targetEntityId,
      serverVersion: version,
      contentHash: deleted ? 'deleted' : hash,
      updatedAt: nowMs,
      deleted,
    };

    if (res.record) extraRecordsToMerge.push(res.record);
    if (res.conflictRecord) extraRecordsToMerge.push(res.conflictRecord);
  }

  return {
    nextLedger: {
      ...ledger,
      entries: nextEntries,
    },
    extraRecordsToMerge,
    pushedCount,
    conflictCount,
    quotaRejectedCount,
  };
}
