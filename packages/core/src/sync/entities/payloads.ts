export const MAX_STORED_PGN_LEN = 8000;

import { parseBranchedPgn } from '../../pgn/branchPgn';
import { STANDARD_FEN } from '../../rules/xiangqiRules';
import { normalizePointsWallet } from '../../state/pointsLedger';
import { gameFingerprint } from '../fingerprint';
import {
  Camp,
  DifficultyLevel,
  MistakePuzzleItem,
  SavedGameItem,
  UserPreferences,
  UserProgress,
} from '../../types/xiangqi';
import {
  GamePayloadV1,
  KvPayloadV1,
  MistakeCardPayloadV1,
  PrefPayloadV1,
} from '../protocol';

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
