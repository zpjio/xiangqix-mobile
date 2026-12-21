import { getCoreStorage, PlatformStorage } from '../../adapter/PlatformAdapter';
import { MAX_ENTITY_ID_LEN, sha256Hex, validateEntityId } from '../fingerprint';
import { EntityType } from '../protocol';

export const SYNC_LEDGER_STORAGE_KEY = 'xiangqix_sync_ledger_v1';
const MAX_STORED_PGN_LEN = 8000;

export interface SyncLedgerEntry {
  entityType: EntityType;
  entityId: string;
  serverVersion: number;
  contentHash: string;
  updatedAt: number;
  deleted?: boolean;
  archivedOnMobile?: boolean;
  syncError?: string;
}

export interface SyncLedgerV1 {
  version: 1;
  userId?: string;
  cursor: number;
  /** 首登/清缓存后的首次全量拉取是否已抵达尾部（pullHasMore === false） */
  bootstrapCompleted?: boolean;
  lastSyncedAt?: number;
  entries: Record<string, SyncLedgerEntry>;
}

export function createEmptySyncLedger(userId?: string): SyncLedgerV1 {
  return {
    version: 1,
    userId,
    cursor: 0,
    bootstrapCompleted: false,
    entries: {},
  };
}

export function ledgerKey(entityType: EntityType, entityId: string): string {
  return `${entityType}:${entityId}`;
}

export function sanitizeSyncEntityId(rawId: string): string {
  const cleaned = rawId.trim().replace(/[^A-Za-z0-9_:.-]/g, '_');
  if (cleaned && validateEntityId(cleaned)) {
    return cleaned;
  }
  const compact = cleaned.slice(0, Math.min(40, MAX_ENTITY_ID_LEN - 18));
  const suffix = sha256Hex(rawId).slice(0, 16);
  return compact ? `${compact}_${suffix}` : `id_${suffix}`;
}

export function generateUuidV4(): string {
  const maybeCrypto =
    typeof globalThis !== 'undefined'
      ? (globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => void } }).crypto
      : undefined;
  const bytes = new Uint8Array(16);
  if (maybeCrypto && typeof maybeCrypto.getRandomValues === 'function') {
    maybeCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function loadSyncLedger(storage?: PlatformStorage): SyncLedgerV1 {
  const s = storage ?? getCoreStorage();
  try {
    const raw = s.getItem(SYNC_LEDGER_STORAGE_KEY);
    if (!raw) return createEmptySyncLedger();
    const parsed = JSON.parse(raw) as SyncLedgerV1;
    if (parsed && parsed.version === 1 && parsed.entries && typeof parsed.entries === 'object') {
      return parsed;
    }
  } catch {
    // ignore corrupt ledger and rebuild cleanly
  }
  return createEmptySyncLedger();
}

export function saveSyncLedger(ledger: SyncLedgerV1, storage?: PlatformStorage): void {
  const s = storage ?? getCoreStorage();
  try {
    s.setItem(SYNC_LEDGER_STORAGE_KEY, JSON.stringify(ledger));
  } catch {
    // 小程序 1MB 单 key / 10MB 总存储兜底：压缩 archivedOnMobile 哈希并清理 30 天前软删除记录后重试，防止游标丢失
    try {
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const compacted: Record<string, SyncLedgerEntry> = {};
      for (const [k, entry] of Object.entries(ledger.entries)) {
        if (entry.deleted && entry.updatedAt < cutoff) continue;
        compacted[k] = entry.archivedOnMobile
          ? { ...entry, contentHash: 'a' }
          : entry;
      }
      s.setItem(SYNC_LEDGER_STORAGE_KEY, JSON.stringify({ ...ledger, entries: compacted }));
    } catch {
      // ignore unrecoverable storage quota error
    }
  }
}

export function clearSyncLedger(storage?: PlatformStorage): void {
  const s = storage ?? getCoreStorage();
  s.removeItem(SYNC_LEDGER_STORAGE_KEY);
}
