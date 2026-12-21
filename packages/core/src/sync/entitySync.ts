import { getCoreStorage, PlatformStorage } from '../adapter/PlatformAdapter';
import { parseBranchedPgn } from '../pgn/branchPgn';
import { STANDARD_FEN } from '../rules/xiangqiRules';
import { migrateFontScheme, migrateThemeId } from '../state/craftWorkshop';
import { mergePointsWallets, normalizePointsWallet } from '../state/pointsLedger';
import {
  Camp,
  DailyChallengeRecord,
  DifficultyLevel,
  MistakePuzzleItem,
  PointsWalletState,
  SavedGameItem,
  UserPreferences,
  RankProfile,
  UserProgress,
} from '../types/xiangqi';
import { gameFingerprint, MAX_ENTITY_ID_LEN, sha256Hex, validateEntityId } from './fingerprint';
import {
  EntityType,
  GamePayloadV1,
  KvPayloadV1,
  MistakeCardPayloadV1,
  Mutation,
  MutationResult,
  PrefPayloadV1,
  SyncRecord,
} from './protocol';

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
  lastSyncedAt?: number;
  entries: Record<string, SyncLedgerEntry>;
}

export function createEmptySyncLedger(userId?: string): SyncLedgerV1 {
  return {
    version: 1,
    userId,
    cursor: 0,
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

function escapePgnHeaderValue(val: string): string {
  return val.replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ').trim();
}

function buildIccsPgnFromSavedGame(game: SavedGameItem): string {
  const baseFen = (game.baseFen || STANDARD_FEN).trim();
  const lines = [
    `[Event "${escapePgnHeaderValue(game.title || '手机存谱')}"]`,
    `[Red "${escapePgnHeaderValue(game.redName || '红方')}"]`,
    `[Black "${escapePgnHeaderValue(game.blackName || '黑方')}"]`,
    '[Format "ICCS"]',
  ];
  if (baseFen && baseFen !== STANDARD_FEN) {
    lines.push(`[FEN "${escapePgnHeaderValue(baseFen)}"]`);
  }
  lines.push('[Result "*"]');

  const movePairs: string[] = [];
  for (let i = 0; i < game.movesIccs.length; i += 2) {
    const moveNo = Math.floor(i / 2) + 1;
    const redMove = game.movesIccs[i]?.trim().toLowerCase().replace(/-/g, '') || '';
    const blackMove = game.movesIccs[i + 1]?.trim().toLowerCase().replace(/-/g, '') || '';
    if (!redMove) break;
    if (blackMove) {
      movePairs.push(`${moveNo}. ${redMove} ${blackMove}`);
    } else {
      movePairs.push(`${moveNo}. ${redMove}`);
    }
  }
  const movetext = movePairs.length > 0 ? `${movePairs.join(' ')} *` : '*';
  return `${lines.join('\n')}\n\n${movetext}`;
}

export function savedGameToPayload(game: SavedGameItem): GamePayloadV1 {
  const baseFen = (game.baseFen || STANDARD_FEN).trim();
  const normalizedMoves = (game.movesIccs || [])
    .map((m) => m.trim().toLowerCase().replace(/-/g, ''))
    .filter(Boolean);
  const pgn = game.pgnText?.trim() ? game.pgnText.trim() : buildIccsPgnFromSavedGame(game);

  return {
    pgn,
    fingerprint: gameFingerprint(baseFen, normalizedMoves),
    title: game.title || undefined,
    source: game.source || 'study',
    pinned: Boolean(game.starred),
    folderIds: [],
    tags: [],
    createdAt: Number.isFinite(game.createdAt) ? Math.trunc(game.createdAt) : Date.now(),
    ext: {
      redName: game.redName || '红方',
      blackName: game.blackName || '黑方',
      baseFen,
      movesIccs: normalizedMoves,
    },
  };
}

function normalizeSource(raw: string): SavedGameItem['source'] {
  if (raw === 'play' || raw === 'studio' || raw === 'import' || raw === 'study') {
    return raw;
  }
  return 'import';
}

export function payloadToSavedGame(
  entityId: string,
  payload: GamePayloadV1,
  options?: { isSummary?: boolean; fallbackTimestamp?: number }
): SavedGameItem {
  const ext = (payload.ext && typeof payload.ext === 'object' ? payload.ext : {}) as Record<
    string,
    unknown
  >;
  const extHeaders =
    ext.headers && typeof ext.headers === 'object' ? (ext.headers as Record<string, string>) : {};
  const extMoves = Array.isArray(ext.movesIccs)
    ? ext.movesIccs.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
    : null;
  const pgnText = typeof payload.pgn === 'string' ? payload.pgn : '';

  let baseFen = typeof ext.baseFen === 'string' && ext.baseFen.trim() ? ext.baseFen.trim() : STANDARD_FEN;
  let movesIccs: string[] = extMoves ?? [];
  let redName = typeof ext.redName === 'string' ? ext.redName : extHeaders.Red || '红方';
  let blackName = typeof ext.blackName === 'string' ? ext.blackName : extHeaders.Black || '黑方';
  let title = payload.title?.trim() || extHeaders.Event || '';

  const hasExtMoves = Boolean(extMoves && extMoves.length > 0);
  if (!hasExtMoves && pgnText.trim()) {
    try {
      const parsed = parseBranchedPgn(pgnText);
      if (!parsed.error) {
        if (!ext.baseFen && parsed.baseFen) baseFen = parsed.baseFen;
        if (!extMoves) {
          movesIccs = parsed.mainLineIds
            .map((nid) => parsed.nodes[nid]?.iccs)
            .filter((m): m is string => typeof m === 'string' && m.length > 0);
        }
        if (!title && parsed.title) title = parsed.title;
        if (parsed.redName && (!ext.redName || redName === '红方')) redName = parsed.redName;
        if (parsed.blackName && (!ext.blackName || blackName === '黑方')) blackName = parsed.blackName;
      }
    } catch {
      // ignore malformed PGN during sync pull
    }
  }

  if (!title) {
    title = `${redName} vs ${blackName}`;
  }

  const isSummaryMissingMoves = Boolean(options?.isSummary && !pgnText.trim() && !extMoves);
  const trimmedPgn = pgnText.trim();
  const keepPgnText = trimmedPgn.length > 0 && (trimmedPgn.length <= MAX_STORED_PGN_LEN || movesIccs.length === 0);

  return {
    id: entityId,
    title,
    source: normalizeSource(payload.source),
    createdAt:
      Number.isFinite(payload.createdAt) && payload.createdAt > 0
        ? payload.createdAt
        : options?.fallbackTimestamp ?? Date.now(),
    baseFen,
    movesIccs,
    redName,
    blackName,
    starred: payload.pinned ? true : undefined,
    pgnText: keepPgnText ? trimmedPgn : undefined,
    needsHydration: isSummaryMissingMoves ? true : undefined,
  };
}

function inferCampFromFen(fen: string): Camp {
  const parts = fen.trim().split(/\s+/);
  return parts[1]?.toLowerCase() === 'b' ? 'black' : 'red';
}

export function mistakePuzzleToPayload(item: MistakePuzzleItem): MistakeCardPayloadV1 {
  const reviewBox = typeof item.reviewBox === 'number' ? item.reviewBox : item.solved ? 1 : 0;
  return {
    sourceLabel: item.title || '错题复盘',
    fen: item.fen,
    badMoveUci: item.badMoveIccs,
    badMoveNotation: item.badMoveNotation,
    bestMoveUci: item.bestMoveIccs,
    bestMoveNotation: item.bestMoveNotation,
    lossCp: Math.round(item.lossCp || 0),
    comment: item.coachComment,
    createdAt: Number.isFinite(item.createdAt) ? Math.trunc(item.createdAt) : Date.now(),
    review: {
      count: item.solved ? Math.max(1, reviewBox) : 0,
      reviewBox,
      mastered: Boolean(item.solved),
      lastReviewedAt: item.lastReviewedAt,
      nextReviewAt: item.nextReviewAt,
    },
    extra: {
      camp: item.camp,
      ply: item.ply,
      solved: item.solved,
      ...(item.sparringDifficulty ? { sparringDifficulty: item.sparringDifficulty } : {}),
    },
  };
}

export function payloadToMistakePuzzle(
  entityId: string,
  payload: MistakeCardPayloadV1
): MistakePuzzleItem {
  const extra = (payload.extra && typeof payload.extra === 'object' ? payload.extra : {}) as Record<
    string,
    unknown
  >;
  const camp: Camp =
    extra.camp === 'red' || extra.camp === 'black' ? extra.camp : inferCampFromFen(payload.fen);
  const ply = typeof extra.ply === 'number' && Number.isFinite(extra.ply) ? extra.ply : 1;
  const reviewBoxRaw = payload.review?.reviewBox;
  const reviewBox =
    typeof reviewBoxRaw === 'number' && reviewBoxRaw >= 0 && reviewBoxRaw <= 3
      ? (reviewBoxRaw as 0 | 1 | 2 | 3)
      : payload.review?.mastered
      ? 1
      : 0;
  const solved = Boolean(payload.review?.mastered || extra.solved);
  const sparringDifficulty =
    typeof extra.sparringDifficulty === 'string' && /^(am-[1-9]|pro-[1-3])$/.test(extra.sparringDifficulty)
      ? (extra.sparringDifficulty as DifficultyLevel)
      : undefined;

  return {
    id: entityId,
    title: payload.sourceLabel?.trim() || payload.openingTag?.trim() || '错题复盘',
    createdAt: Number.isFinite(payload.createdAt) ? payload.createdAt : Date.now(),
    fen: payload.fen,
    camp,
    ply,
    badMoveIccs: payload.badMoveUci,
    badMoveNotation: payload.badMoveNotation || payload.badMoveUci,
    bestMoveIccs: payload.bestMoveUci,
    bestMoveNotation: payload.bestMoveNotation || payload.bestMoveUci,
    lossCp: typeof payload.lossCp === 'number' ? payload.lossCp : 0,
    coachComment: payload.comment,
    solved,
    reviewBox,
    lastReviewedAt: payload.review?.lastReviewedAt,
    nextReviewAt: payload.review?.nextReviewAt,
    sparringDifficulty,
  };
}

export const APPEARANCE_PREF_ENTITY_ID = 'pref:appearance';
export const MOBILE_PROGRESS_KV_ENTITY_ID = 'kv:mobile_progress_v1';

export function buildAppearancePrefPayload(prefs: UserPreferences): PrefPayloadV1 {
  return {
    key: 'appearance',
    value: {
      theme: prefs.theme,
      themeId: prefs.themeId,
      fontScheme: prefs.fontScheme,
      soundEnabled: prefs.soundEnabled,
      showCoordinates: prefs.showCoordinates,
      inkEffectsEnabled: prefs.inkEffectsEnabled,
      hapticsEnabled: prefs.hapticsEnabled,
    },
  };
}

/**
 * 无损合并两份棋力档案：保留更高排位进度，同时永不让 null 覆盖已完成的 3 分钟快测记录。
 */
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

  return {
    ...base,
    peakElo: Math.max(base.peakElo || 0, local.peakElo || 0, remote.peakElo || 0),
    quickAssessmentCompletedAt: mergedQaAt,
    quickAssessmentBestScore: Math.max(
      local.quickAssessmentBestScore || 0,
      remote.quickAssessmentBestScore || 0
    ),
    quickAssessmentLastElo: mergedQaLastElo,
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

export function buildMobileProgressKvPayload(progress: UserProgress): KvPayloadV1 {
  const wallet = normalizePointsWallet(progress.pointsWallet);
  return {
    namespace: 'mobile',
    key: 'progress_v1',
    value: {
      rankProfile: progress.rankProfile,
      pointsWallet: {
        balance: wallet.balance,
        totalEarned: wallet.totalEarned,
        totalSpent: wallet.totalSpent,
        welcomeClaimed: wallet.welcomeClaimed,
        checkIn: wallet.checkIn,
        claimedMilestones: wallet.claimedMilestones,
        reviewedGameKeys: wallet.reviewedGameKeys,
        ledger: wallet.ledger.slice(0, 30),
      },
      reviewCompletedCount: progress.reviewCompletedCount ?? 0,
      onboardingTriageCompleted: Boolean(progress.onboardingTriageCompleted),
      firstRunBannerDismissed: Boolean(progress.firstRunBannerDismissed),
      puzzleStreakBest: progress.puzzleStreakBest ?? 0,
      lastStreakScore: progress.lastStreakScore ?? 0,
      masteredTactics: progress.masteredTactics || {},
      endgameClears: progress.endgameClears || {},
      antiTrapClears: progress.antiTrapClears || {},
      blindfoldCleared: progress.blindfoldCleared || {},
      onboardingCompleted: progress.onboardingCompleted || {},
      dailyChallenge: progress.dailyChallenge || { solvedDates: {}, currentStreak: 0, bestStreak: 0 },
      solvedPuzzles: progress.solvedPuzzles || {},
      openingDrills: progress.openingDrills || {},
      repertoireMastery: progress.repertoireMastery || {},
      styleProfile: progress.styleProfile,
      customArchiveFolders: (progress.customArchiveFolders || []).slice(0, 40),
    },
  };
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

function stableHashPayload(payload: unknown): string {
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
      if (isLocalEntityDirty(ledger, 'pref', rec.entityId, currentPayload)) {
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
