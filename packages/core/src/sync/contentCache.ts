import { getCoreStorage } from '../adapter/PlatformAdapter';
import type { PuzzleChallenge } from '../types/xiangqi';
import type { CloudDailyPuzzleDto } from './protocol';

const CLOUD_DAILY_CACHE_KEY = 'xiangqix_cloud_daily_cache_v1';
const CLOUD_PACK_VERS_KEY = 'xiangqix_cloud_pack_vers_v1';
const MAX_CACHED_DAILY_ENTRIES = 14;

function normalizeCategory(raw: string): PuzzleChallenge['category'] {
  return raw === 'ancient' ? 'ancient' : 'tactics';
}

function normalizeDifficulty(raw: string): PuzzleChallenge['difficulty'] {
  if (raw === '绝杀' || raw === '高难' || raw === '进阶') {
    return raw;
  }
  return raw === '宗师' ? '绝杀' : '进阶';
}

function normalizeStars(raw: number): PuzzleChallenge['stars'] {
  if (raw <= 1) return 1;
  if (raw === 2) return 2;
  return 3;
}

/**
 * Converts a server `CloudDailyPuzzleDto` into a client `PuzzleChallenge`
 * ready for `ChallengeWorkspace` without touching DOM or browser APIs.
 */
export function cloudDailyPuzzleToChallenge(dto: CloudDailyPuzzleDto): PuzzleChallenge {
  const cleanMoves = Array.isArray(dto.solutionIccs)
    ? dto.solutionIccs.map((m) => m.trim().toLowerCase()).filter(Boolean)
    : [];
  const expectedSteps = Math.max(1, Math.ceil(cleanMoves.length / 2));

  return {
    id: `cloud-daily-${dto.puzzleDate}`,
    title: dto.title.trim() || '云端每日一局',
    source: dto.sourceLabel?.trim() || '云端每日一局',
    category: normalizeCategory(dto.category),
    difficulty: normalizeDifficulty(dto.difficulty),
    stars: normalizeStars(dto.stars),
    fen: dto.fen.trim(),
    hintIdea: dto.hint?.trim() || '审局察势，连贯出击。',
    expectedSteps,
    solutionIccs: cleanMoves,
  };
}

function readDailyCacheMap(): Record<string, CloudDailyPuzzleDto> {
  try {
    const raw = getCoreStorage().getItem(CLOUD_DAILY_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, CloudDailyPuzzleDto>)
      : {};
  } catch {
    return {};
  }
}

export function getCachedCloudDailyPuzzle(dateKey: string): PuzzleChallenge | null {
  const map = readDailyCacheMap();
  const dto = map[dateKey];
  if (!dto || typeof dto.fen !== 'string' || !Array.isArray(dto.solutionIccs) || dto.solutionIccs.length === 0) {
    return null;
  }
  return cloudDailyPuzzleToChallenge(dto);
}

export function saveCachedCloudDailyPuzzle(dateKey: string, dto: CloudDailyPuzzleDto): void {
  if (!dateKey.trim() || !dto.fen.trim() || !dto.solutionIccs.length) return;
  try {
    const nextMap = { ...readDailyCacheMap(), [dateKey]: dto };
    const sortedKeys = Object.keys(nextMap).sort((a, b) => b.localeCompare(a));
    const pruned: Record<string, CloudDailyPuzzleDto> = {};
    for (const k of sortedKeys.slice(0, MAX_CACHED_DAILY_ENTRIES)) {
      pruned[k] = nextMap[k];
    }
    getCoreStorage().setItem(CLOUD_DAILY_CACHE_KEY, JSON.stringify(pruned));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedContentPackVersions(): Record<string, number> {
  try {
    const raw = getCoreStorage().getItem(CLOUD_PACK_VERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k] = Math.trunc(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function setCachedContentPackVersion(slug: string, version: number): void {
  const cleanSlug = slug.trim();
  if (!cleanSlug || !Number.isFinite(version) || version < 0) return;
  try {
    const prev = getCachedContentPackVersions();
    prev[cleanSlug] = Math.trunc(version);
    getCoreStorage().setItem(CLOUD_PACK_VERS_KEY, JSON.stringify(prev));
  } catch {
    // ignore storage quota errors
  }
}
