import {
  BlindfoldDrillItem,
  EndgameTheoryItem,
  getCoreStorage,
  parseFen,
  TacticEncyclopediaItem,
  validateSetupPosition,
} from '@xiangqix/core';
import { ANTI_TRAP_SCENARIOS, AntiTrapScenario } from '@xiangqix/core/data/assessmentPack';
import { BLINDFOLD_DRILLS } from '@xiangqix/core/data/blindfoldDrills';
import { ENDGAME_THEORY_LIST } from '@xiangqix/core/data/endgameTheory';
import { TACTIC_ENCYCLOPEDIA } from '@xiangqix/core/data/tacticEncyclopedia';
import {
  CloudTrainingPuzzleDto,
  fetchCloudTrainingPuzzles,
} from './backendApi';

const CLOUD_CATALOG_STORAGE_KEY = 'xiangqix_cloud_training_catalog_v1';
const REFRESH_MIN_INTERVAL_MS = 60_000;

interface StoredCloudCatalog {
  version: number;
  itemsByKey: Record<string, CloudTrainingPuzzleDto>;
  updatedAt: number;
}

const listeners = new Set<() => void>();
let inFlightRefresh: Promise<boolean> | null = null;
let lastRefreshAttemptAt = 0;

function loadStoredCatalog(): StoredCloudCatalog {
  try {
    const raw = getCoreStorage().getItem(CLOUD_CATALOG_STORAGE_KEY);
    if (!raw) return { version: 0, itemsByKey: {}, updatedAt: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredCloudCatalog>;
    if (parsed && typeof parsed.version === 'number' && parsed.itemsByKey && typeof parsed.itemsByKey === 'object') {
      return {
        version: parsed.version,
        itemsByKey: parsed.itemsByKey,
        updatedAt: parsed.updatedAt || 0,
      };
    }
  } catch {
    // ignore corrupt cache
  }
  return { version: 0, itemsByKey: {}, updatedAt: 0 };
}

let memoryCatalog: StoredCloudCatalog = loadStoredCatalog();

function saveStoredCatalog(next: StoredCloudCatalog): void {
  memoryCatalog = next;
  try {
    getCoreStorage().setItem(CLOUD_CATALOG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

function isLegalCloudFen(fen: string): boolean {
  const parsed = parseFen(fen);
  if (parsed.error) return false;
  return validateSetupPosition(parsed.board, parsed.turn).valid;
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function toTacticItem(dto: CloudTrainingPuzzleDto): TacticEncyclopediaItem | null {
  if (!isLegalCloudFen(dto.fen) || dto.solutionIccs.length === 0) return null;
  const meta = dto.meta || {};
  const category = (['rook', 'horse', 'cannon', 'pawn-king'].includes(dto.category)
    ? dto.category
    : 'rook') as TacticEncyclopediaItem['category'];
  return {
    id: dto.itemKey,
    name: dto.title,
    category,
    categoryLabel: dto.categoryLabel || '云端杀法',
    mnemonic: asString(meta.mnemonic, '步步紧逼，一击绝杀。'),
    keyRoles: asString(meta.keyRoles, '子力协同 · 精妙杀法'),
    fen: dto.fen,
    demoIccs: asStringArray(meta.demoIccs).length > 0 ? asStringArray(meta.demoIccs) : dto.solutionIccs,
    demoNotes: asStringArray(meta.demoNotes).length > 0 ? asStringArray(meta.demoNotes) : [asString(meta.drillHint, '找出制胜正着。')],
    drillHint: asString(meta.drillHint, '观察将门退路，找出必胜杀招。'),
    expectedSteps: typeof meta.expectedSteps === 'number' ? meta.expectedSteps : Math.max(1, Math.ceil(dto.solutionIccs.length / 2)),
    solutionIccs: dto.solutionIccs,
  };
}

function toEndgameItem(dto: CloudTrainingPuzzleDto): EndgameTheoryItem | null {
  if (!isLegalCloudFen(dto.fen)) return null;
  const meta = dto.meta || {};
  const openingHintIccs = asString(meta.openingHintIccs) || dto.solutionIccs[0] || '';
  if (!openingHintIccs) return null;
  const category = (['pawn', 'horse-cannon', 'rook'].includes(dto.category)
    ? dto.category
    : 'pawn') as EndgameTheoryItem['category'];
  const goal = (meta.goal === 'draw' ? 'draw' : 'win') as EndgameTheoryItem['goal'];
  return {
    id: dto.itemKey,
    title: dto.title,
    category,
    categoryLabel: dto.categoryLabel || '实用残局',
    goal,
    goalLabel: asString(meta.goalLabel, goal === 'draw' ? '红先和' : '红先胜'),
    maxSteps: typeof meta.maxSteps === 'number' ? meta.maxSteps : 14,
    keyPrinciple: asString(meta.keyPrinciple, '稳步推进、借帅助攻，切忌急躁丢子。'),
    fen: dto.fen,
    openingHintIccs,
  };
}

function toAntiTrapItem(dto: CloudTrainingPuzzleDto): AntiTrapScenario | null {
  if (!isLegalCloudFen(dto.fen)) return null;
  const meta = dto.meta || {};
  const bestMoveIccs = asString(meta.bestMoveIccs) || dto.solutionIccs[0] || '';
  const badMoveIccs = asString(meta.badMoveIccs);
  if (!bestMoveIccs || !badMoveIccs) return null;
  return {
    id: dto.itemKey,
    title: dto.title,
    openingFamily: asString(meta.openingFamily, dto.categoryLabel || '实战防飞刀'),
    trapName: asString(meta.trapName, asString(meta.tag, dto.categoryLabel || '开局避坑')),
    fen: dto.fen,
    camp: meta.camp === 'black' ? 'black' : 'red',
    badMoveIccs,
    badMoveLabel: asString(meta.badMoveLabel, asString(meta.badReason, '此着落入对手陷阱，容易失子失势。')),
    bestMoveIccs,
    bestMoveLabel: asString(meta.bestMoveLabel, asString(meta.bestReason, '正着解围并保持先手。')),
    principle: asString(meta.principle, asString(meta.trapSummary, '识破对手冒进陷阱，稳健反击。')),
    sparringMoves: typeof meta.sparringMoves === 'number' ? meta.sparringMoves : 3,
  };
}

function toBlindfoldItem(dto: CloudTrainingPuzzleDto): BlindfoldDrillItem | null {
  if (!isLegalCloudFen(dto.fen)) return null;
  const meta = dto.meta || {};
  const mode = (meta.mode === 'read-target' ? 'read-target' : 'full-blind') as BlindfoldDrillItem['mode'];
  const difficulty = (['初阶', '进阶', '高阶'].includes(asString(meta.difficulty))
    ? asString(meta.difficulty)
    : '进阶') as BlindfoldDrillItem['difficulty'];
  return {
    id: dto.itemKey,
    title: dto.title,
    mode,
    difficulty,
    description: asString(meta.description, '在隐子棋盘中独立完成计算与落子。'),
    baseFen: dto.fen,
    sequenceIccs: asStringArray(meta.sequenceIccs),
    promptText: asString(meta.promptText, '记住局面后直接走出绝杀正着。'),
    solutionIccs: dto.solutionIccs.length > 0 ? dto.solutionIccs : undefined,
  };
}

function mergeSeedWithCloud<T extends { id: string }>(
  seeds: readonly T[],
  kind: CloudTrainingPuzzleDto['kind'],
  converter: (dto: CloudTrainingPuzzleDto) => T | null
): T[] {
  const cloudEntries = Object.values(memoryCatalog.itemsByKey)
    .filter((d) => d.kind === kind)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.version - b.version);

  if (cloudEntries.length === 0) return [...seeds];

  const byKey = new Map(cloudEntries.map((d) => [d.itemKey, d]));
  const result: T[] = [];
  const seen = new Set<string>();

  for (const seed of seeds) {
    seen.add(seed.id);
    const override = byKey.get(seed.id);
    if (!override) {
      result.push(seed);
      continue;
    }
    if (!override.isActive) {
      continue;
    }
    const converted = converter(override);
    result.push(converted ?? seed);
  }

  for (const dto of cloudEntries) {
    if (seen.has(dto.itemKey) || !dto.isActive) continue;
    const converted = converter(dto);
    if (converted) result.push(converted);
  }

  return result;
}

export function getMergedTacticEncyclopedia(): TacticEncyclopediaItem[] {
  return mergeSeedWithCloud(TACTIC_ENCYCLOPEDIA, 'tactic', toTacticItem);
}

export function getMergedEndgameTheoryList(): EndgameTheoryItem[] {
  return mergeSeedWithCloud(ENDGAME_THEORY_LIST, 'endgame', toEndgameItem);
}

export function getMergedAntiTrapScenarios(): AntiTrapScenario[] {
  return mergeSeedWithCloud(ANTI_TRAP_SCENARIOS, 'anti_trap', toAntiTrapItem);
}

export function getMergedBlindfoldDrills(): BlindfoldDrillItem[] {
  return mergeSeedWithCloud(BLINDFOLD_DRILLS, 'blindfold', toBlindfoldItem);
}

export function subscribeCloudTrainingCatalog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyCatalogListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore subscriber error
    }
  });
}

export async function refreshCloudTrainingCatalog(force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && now - lastRefreshAttemptAt < REFRESH_MIN_INTERVAL_MS) {
    return false;
  }
  if (inFlightRefresh) return inFlightRefresh;
  lastRefreshAttemptAt = now;

  inFlightRefresh = (async () => {
    const resp = await fetchCloudTrainingPuzzles({
      sinceVersion: memoryCatalog.version,
    });
    if (!resp) return false;
    if (resp.items.length === 0 && resp.version <= memoryCatalog.version) {
      return false;
    }
    const nextItems = { ...memoryCatalog.itemsByKey };
    for (const item of resp.items) {
      if (!item || typeof item.itemKey !== 'string') continue;
      nextItems[item.itemKey] = item;
    }
    saveStoredCatalog({
      version: Math.max(memoryCatalog.version, resp.version),
      itemsByKey: nextItems,
      updatedAt: Date.now(),
    });
    notifyCatalogListeners();
    return true;
  })().finally(() => {
    inFlightRefresh = null;
  });

  return inFlightRefresh;
}
