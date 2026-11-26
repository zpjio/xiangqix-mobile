import { useRef, useSyncExternalStore } from 'react';
import Taro from '@tarojs/taro';
import {
  AccountAuthMethod,
  AccountSessionState,
  applyPushResults,
  AppTheme,
  AuthResponse,
  buildPendingMutations,
  ChessStyleProfile,
  clearSyncLedger,
  detectCurrentDevice,
  DifficultyLevel,
  DuelSharePayload,
  EntitlementsResponse,
  extractDuelFromTextOrUrl,
  grantIdempotentReward,
  loadAccountSession,
  loadPreferences,
  loadProgress,
  loadSyncLedger,
  mergeProgressBackup,
  mergePulledRecords,
  MistakePuzzleItem,
  MobileTab,
  normalizePointsWallet,
  ParsedBackupPackage,
  performDailyCheckIn,
  POINTS_CONFIG,
  PointsActionId,
  ProRepertoireTree,
  QuotaFeatureId,
  RankTier,
  RedeemResponse,
  RepertoireMasteryRecord,
  sanitizeUnlockedPreferences,
  saveAccountSession,
  savePreferences,
  saveProgress,
  saveSyncLedger,
  SavedGameItem,
  spendPointsDirect,
  STANDARD_FEN,
  SyncRecord,
  TrainingHabitState,
  UserPreferences,
  UserProgress,
} from '@xiangqix/core';
import { getLocalDateKey, recordDailyPuzzleSolve } from '@xiangqix/core/data/dailyPuzzles';
import { PUZZLE_CHALLENGES } from '@xiangqix/core/data/puzzles';
import { AI_PROFILE_MAP, applyRankedMatchOutcome, getRankForElo, XIANGQI_RANK_TIERS } from '@xiangqix/core/data/rankSystem';
import { grantHabitXp, normalizeHabitState } from '@xiangqix/core/data/skillPath';
import { initTaroPlatformAdapter } from '@/adapters/taroAdapter';
import {
  bindEmail,
  buildAccountSessionFromAuth,
  clearAuthToken,
  fetchFullSyncedGame,
  fetchRemoteDevices,
  fetchRemoteEntitlements,
  fetchRemoteMe,
  getCachedEntitlements,
  getStoredAccessToken,
  logoutRemoteAccount,
  mapRemoteDeviceToLinkedDevice,
  pullSyncRecords,
  pushSyncMutations,
  redeemMembershipCode,
  revokeRemoteDevice,
  sendEmailOtp,
  updateRemoteProfile,
} from '@/adapters/backendApi';
import type { ExternalLoadPayload } from '@/components/PlayWorkspace';
import type { StudyLoadPayload } from '@/components/OpeningWorkspace';
import type { PersonalCenterSection } from '@/components/PersonalCenterDrawer';
import type { PointsToastPayload } from '@/components/PointsFeedbackToast';
import type { NewcomerTriageChoice } from '@/components/NewcomerTriageModal';

initTaroPlatformAdapter();

export const THEME_CYCLE: AppTheme[] = ['eyecare', 'light', 'dark'];
export const THEME_COLOR_MAP: Record<AppTheme, string> = {
  eyecare: '#E7E0CD',
  light: '#EFF1ED',
  dark: '#141312',
};

const TAB_ROUTES: Record<MobileTab, string> = {
  challenge: '/pages/index/index',
  play: '/packagePlay/pages/index/index',
  opening: '/packageOpening/pages/index/index',
  studio: '/packageStudio/pages/index/index',
};

export interface AppStoreState {
  isOnline: boolean;
  activeTab: MobileTab;
  visitedTabs: Record<MobileTab, boolean>;
  prefs: UserPreferences;
  progress: UserProgress;
  accountSession: AccountSessionState;
  cloudEntitlements: EntitlementsResponse | null;
  cloudSyncError: string | null;
  settingsOpen: boolean;
  accountDrawerOpen: boolean;
  accountInitialSection: PersonalCenterSection;
  loginModalOpen: boolean;
  styleModalOpen: boolean;
  openModalCount: number;
  externalLoad: ExternalLoadPayload | null;
  studyLoad: StudyLoadPayload | null;
  mysteryChallenge: DuelSharePayload | null;
  triageSuppressedForDuel: boolean;
  dayKey: string;
  challengeShortcut: {
    id: number;
    target: 'daily' | 'mistakes' | 'onboarding' | 'path' | 'repertoire';
  } | null;
  studioShortcut: {
    id: number;
    target: 'archive';
  } | null;
  openingQuickJump: {
    id: number;
    repertoireId: string;
    branchIndex: number;
    cursorPly: number;
  } | null;
  pointsToast: PointsToastPayload | null;
}

const initialPrefs = loadPreferences();
const initialProgress = loadProgress();
const initialSession = loadAccountSession();
const initialDuelUrl =
  process.env.TARO_ENV !== 'weapp' && typeof window !== 'undefined' && typeof window.location?.href === 'string'
    ? Boolean(extractDuelFromTextOrUrl(window.location.href))
    : false;

let state: AppStoreState = {
  isOnline:
    process.env.TARO_ENV === 'weapp'
      ? true
      : typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? navigator.onLine
        : true,
  activeTab: 'challenge',
  visitedTabs: {
    challenge: true,
    play: false,
    opening: false,
    studio: false,
  },
  prefs: initialPrefs,
  progress: initialProgress,
  accountSession: initialSession,
  cloudEntitlements: getCachedEntitlements(),
  cloudSyncError: null,
  settingsOpen: false,
  accountDrawerOpen: false,
  accountInitialSection: 'card',
  loginModalOpen: false,
  styleModalOpen: false,
  openModalCount: 0,
  externalLoad: null,
  studyLoad: null,
  mysteryChallenge: null,
  triageSuppressedForDuel: initialDuelUrl,
  dayKey: getLocalDateKey(),
  challengeShortcut: null,
  studioShortcut: null,
  openingQuickJump: null,
  pointsToast: null,
};

const listeners = new Set<() => void>();
let prefsSaveTimer: ReturnType<typeof setTimeout> | null = null;
let progressSaveTimer: ReturnType<typeof setTimeout> | null = null;
let sessionSaveTimer: ReturnType<typeof setTimeout> | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let pointsToastTimer: ReturnType<typeof setTimeout> | null = null;
let lastEarnToast: { at: number; title: string; amount: number } | null = null;
let welcomeToastChecked = false;
let onlineState = state.isOnline;

export function setStoreOnlineState(online: boolean): void {
  if (onlineState === online && state.isOnline === online) return;
  onlineState = online;
  setState({ isOnline: online });
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function setState(updater: Partial<AppStoreState> | ((prev: AppStoreState) => AppStoreState)): void {
  state = typeof updater === 'function' ? updater(state) : { ...state, ...updater };
  emit();
}

export function getAppStoreSnapshot(): AppStoreState {
  return state;
}

export function subscribeAppStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppStore(): AppStoreState {
  return useSyncExternalStore(subscribeAppStore, getAppStoreSnapshot, getAppStoreSnapshot);
}

export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
  const keysA = Object.keys(a as Record<string, unknown>);
  const keysB = Object.keys(b as Record<string, unknown>);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i];
    if (
      !Object.prototype.hasOwnProperty.call(b, k) ||
      !Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
    ) {
      return false;
    }
  }
  return true;
}

export function useAppStoreSelector<T>(
  selector: (s: AppStoreState) => T,
  isEqual: (a: T, b: T) => boolean = shallowEqual
): T {
  const cacheRef = useRef<{ hasValue: boolean; state?: AppStoreState; value?: T }>({ hasValue: false });
  const getSelectedSnapshot = () => {
    if (cacheRef.current.hasValue && cacheRef.current.state === state) {
      return cacheRef.current.value as T;
    }
    const next = selector(state);
    if (cacheRef.current.hasValue && isEqual(cacheRef.current.value as T, next)) {
      cacheRef.current.state = state;
      return cacheRef.current.value as T;
    }
    cacheRef.current = { hasValue: true, state, value: next };
    return next;
  };
  return useSyncExternalStore(subscribeAppStore, getSelectedSnapshot, getSelectedSnapshot);
}

export function syncThemeToWeapp(theme: AppTheme): void {
  if (process.env.TARO_ENV !== 'weapp') return;
  const bg = THEME_COLOR_MAP[theme];
  const front = theme === 'dark' ? '#ffffff' : '#000000';
  try {
    Taro.setBackgroundColor({
      backgroundColor: bg,
      backgroundColorTop: bg,
      backgroundColorBottom: bg,
    }).catch(() => {});
    Taro.setNavigationBarColor({
      frontColor: front,
      backgroundColor: bg,
    }).catch(() => {});
  } catch {
    // ignore before mini-program page stack is ready
  }
}

function syncThemeToDom(theme: AppTheme): void {
  if (process.env.TARO_ENV === 'weapp') {
    syncThemeToWeapp(theme);
    return;
  }
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root?.setAttribute?.('data-theme', theme);
  root?.classList?.toggle?.('dark', theme === 'dark');
  const meta = document.querySelector?.('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_COLOR_MAP[theme]);
  }
}

function scheduleSavePrefs(nextPrefs: UserPreferences): void {
  syncThemeToDom(nextPrefs.theme);
  if (prefsSaveTimer) clearTimeout(prefsSaveTimer);
  prefsSaveTimer = setTimeout(() => savePreferences(nextPrefs), 80);
}

function scheduleSaveProgress(nextProgress: UserProgress): void {
  if (progressSaveTimer) clearTimeout(progressSaveTimer);
  progressSaveTimer = setTimeout(() => saveProgress(nextProgress), 120);

  const prevSession = state.accountSession;
  if (prevSession.isLoggedIn && prevSession.sync.status !== 'conflict') {
    const nextSession: AccountSessionState = !onlineState
      ? {
          ...prevSession,
          sync: {
            ...prevSession.sync,
            status: 'offline',
            pendingChangesCount: prevSession.sync.pendingChangesCount + 1,
          },
        }
      : {
          ...prevSession,
          sync: {
            ...prevSession.sync,
            status: 'synced',
            lastSyncedAt: Date.now(),
            pendingChangesCount: 0,
          },
        };
    setState({ accountSession: nextSession });
    scheduleSaveSession(nextSession);
  }
}

function scheduleSaveSession(nextSession: AccountSessionState): void {
  if (sessionSaveTimer) clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(() => saveAccountSession(nextSession), 100);
}

export function flushStorePersistence(): void {
  savePreferences(state.prefs);
  saveProgress(state.progress);
  saveAccountSession(state.accountSession);
}

export function refreshDayKey(): void {
  const next = getLocalDateKey();
  if (next !== state.dayKey) {
    setState({ dayKey: next });
  }
}

export function checkWelcomeToastOnce(): void {
  if (welcomeToastChecked) return;
  welcomeToastChecked = true;
  const w = normalizePointsWallet(state.progress.pointsWallet);
  const firstTx = w.ledger[0];
  if (w.ledger.length === 1 && firstTx?.action === 'welcome_bonus' && Date.now() - firstTx.createdAt < 6000) {
    pushPointsToast(
      {
        kind: 'earn',
        title: firstTx.title,
        deltaText: `+${firstTx.amount} 积分`,
      },
      firstTx.amount
    );
  }
}

export function pushPointsToast(payload: Omit<PointsToastPayload, 'id'>, earnAmount = 0): void {
  if (pointsToastTimer) clearTimeout(pointsToastTimer);
  const now = Date.now();
  let finalPayload = payload;
  if (payload.kind === 'earn' && earnAmount > 0) {
    if (lastEarnToast && now - lastEarnToast.at <= 500) {
      const combinedAmount = lastEarnToast.amount + earnAmount;
      const combinedTitle = `${lastEarnToast.title} + ${payload.title}`;
      finalPayload = {
        kind: 'earn',
        title: combinedTitle,
        deltaText: `+${combinedAmount} 积分`,
      };
      lastEarnToast = { at: now, title: combinedTitle, amount: combinedAmount };
    } else {
      lastEarnToast = { at: now, title: payload.title, amount: earnAmount };
    }
  } else {
    lastEarnToast = null;
  }

  setState({
    pointsToast: { ...finalPayload, id: now + Math.floor(Math.random() * 100) },
  });
  pointsToastTimer = setTimeout(() => {
    setState({ pointsToast: null });
    lastEarnToast = null;
    pointsToastTimer = null;
  }, 2600);
}

/** Prevent overlapping redirect/reLaunch while a tab page is still mounting (routeDone webviewId races). */
let weappTabNavLock = false;

function navigateWeappIfNeeded(tab: MobileTab): void {
  if (process.env.TARO_ENV !== 'weapp' && Taro.getEnv() !== Taro.ENV_TYPE.WEAPP) return;
  const targetUrl = TAB_ROUTES[tab];
  const pages = Taro.getCurrentPages();
  const curRoute = pages[pages.length - 1]?.route || '';
  const normalizedCur = curRoute.startsWith('/') ? curRoute : `/${curRoute}`;
  if (normalizedCur === targetUrl) return;
  if (weappTabNavLock) return;
  weappTabNavLock = true;
  // reLaunch avoids stale webview routeDone errors common with redirectTo across subpackages.
  Taro.reLaunch({
    url: targetUrl,
    complete: () => {
      setTimeout(() => {
        weappTabNavLock = false;
      }, 400);
    },
  }).catch(() => {
    Taro.redirectTo({
      url: targetUrl,
      complete: () => {
        setTimeout(() => {
          weappTabNavLock = false;
        }, 400);
      },
    }).catch(() => {
      weappTabNavLock = false;
    });
  });
}

export function setActiveTab(tab: MobileTab): void {
  setState((prev) => ({
    ...prev,
    activeTab: tab,
    visitedTabs: prev.visitedTabs[tab] ? prev.visitedTabs : { ...prev.visitedTabs, [tab]: true },
  }));
  navigateWeappIfNeeded(tab);
}

export function awardPoints(params: {
  action: PointsActionId;
  title: string;
  amount: number;
  idempotencyKey: string;
  dailyTaskId?: 'daily_play' | 'daily_puzzle' | 'daily_mistake';
}): boolean {
  const curProgress = state.progress;
  const curWallet = normalizePointsWallet(curProgress.pointsWallet);
  const res = grantIdempotentReward(curWallet, params);
  if (!res.granted) return false;
  const nextProgress: UserProgress = {
    ...curProgress,
    pointsWallet: res.nextWallet,
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  pushPointsToast(
    {
      kind: 'earn',
      title: params.title,
      deltaText: `+${res.amount} 积分`,
    },
    res.amount
  );
  return true;
}

export function handleCheckIn(): { awarded: number; consecutiveDays: number; alreadyCheckedIn: boolean } {
  const curProgress = state.progress;
  const curWallet = normalizePointsWallet(curProgress.pointsWallet);
  const res = performDailyCheckIn(curWallet);
  if (res.alreadyCheckedIn || res.awarded <= 0) {
    return {
      awarded: 0,
      consecutiveDays: res.consecutiveDays,
      alreadyCheckedIn: true,
    };
  }
  const nextProgress: UserProgress = {
    ...curProgress,
    pointsWallet: res.nextWallet,
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  pushPointsToast(
    {
      kind: 'earn',
      title: res.transaction?.title || `每日签到（连续第 ${res.consecutiveDays} 天）`,
      deltaText: `+${res.awarded} 积分`,
    },
    res.awarded
  );
  return {
    awarded: res.awarded,
    consecutiveDays: res.consecutiveDays,
    alreadyCheckedIn: false,
  };
}

export function handleConsumePointsFeature(_params: {
  feature: QuotaFeatureId;
  gameFingerprint?: string;
  isExemptFree?: boolean;
  exemptReason?: string;
  customTitle?: string;
}): boolean {
  return true;
}

export function handleCompletePlayMatch(plyCount: number): void {
  if (plyCount < 10) return;
  const todayKey = getLocalDateKey();
  awardPoints({
    action: 'daily_play',
    title: '每日对弈完赛任务',
    amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play,
    idempotencyKey: `daily_play:${todayKey}`,
    dailyTaskId: 'daily_play',
  });
}

export function handleOpenChallengeShortcut(
  target: 'daily' | 'mistakes' | 'onboarding' | 'path' | 'repertoire'
): void {
  setState({ challengeShortcut: { id: Date.now(), target } });
  setActiveTab('challenge');
}

export function handleConsumeChallengeShortcut(): void {
  setState({ challengeShortcut: null });
}

export function handleOpenStudioShortcut(target: 'archive'): void {
  setState({ studioShortcut: { id: Date.now(), target } });
  setActiveTab('studio');
}

export function handleConsumeStudioShortcut(): void {
  setState({ studioShortcut: null });
}

export function handleJumpToRepertoire(payload: {
  repertoireId: string;
  branchIndex: number;
  cursorPly: number;
}): void {
  setState({ openingQuickJump: { id: Date.now(), ...payload } });
  setActiveTab('challenge');
}

export function handleConsumeOpeningQuickJump(): void {
  setState({ openingQuickJump: null });
}

export function handleUpdatePrefs(patch: Partial<UserPreferences>): void {
  const curWallet = normalizePointsWallet(state.progress.pointsWallet);
  const nextPrefs = sanitizeUnlockedPreferences({ ...state.prefs, ...patch }, curWallet);
  setState({ prefs: nextPrefs });
  scheduleSavePrefs(nextPrefs);
}

export function handleCycleTheme(): void {
  const idx = THEME_CYCLE.indexOf(state.prefs.theme);
  const nextTheme = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
  handleUpdatePrefs({ theme: nextTheme });
}

export function handleRouteToPlay(payload: Omit<ExternalLoadPayload, 'id'>): void {
  setState({ externalLoad: { ...payload, id: Date.now() } });
  setActiveTab('play');
}

export function handleTransferToStudy(payload: Omit<StudyLoadPayload, 'id'>): void {
  setState({ studyLoad: { ...payload, id: Date.now() } });
  setActiveTab('opening');
}

export function handleConsumeStudyLoad(): void {
  setState({ studyLoad: null });
}

export function handleIncomingDuelUrl(urlOrToken: string): void {
  const duel = extractDuelFromTextOrUrl(urlOrToken);
  if (!duel) return;
  setState({ triageSuppressedForDuel: true });
  if (duel.mode === 'mystery') {
    setState({ mysteryChallenge: duel });
    setActiveTab('challenge');
  } else {
    handleTransferToStudy({
      baseFen: duel.fen,
      movesIccs: duel.movesIccs,
      currentPly: duel.currentPly,
      flipped: duel.flipped,
      title: duel.title || (duel.fromDesktopShare ? '桌面端 #share= 棋谱' : '分享棋谱拆解'),
      redName: duel.redName || '红方',
      blackName: duel.blackName || '黑方',
      autoRunReview: duel.movesIccs.length >= 2,
    });
  }
}

export function handleClearMysteryChallenge(): void {
  setState({ mysteryChallenge: null });
}

export function handleSaveGame(payload: {
  title: string;
  source?: 'study' | 'play' | 'studio' | 'import';
  baseFen: string;
  movesIccs: string[];
  redName: string;
  blackName: string;
  pgnText?: string;
}): void {
  const newItem: SavedGameItem = {
    id: `game-${Date.now()}`,
    title: payload.title,
    source: payload.source || 'play',
    createdAt: Date.now(),
    baseFen: payload.baseFen,
    movesIccs: payload.movesIccs,
    redName: payload.redName,
    blackName: payload.blackName,
    pgnText: payload.pgnText,
  };
  const nextProgress: UserProgress = {
    ...state.progress,
    savedGames: [newItem, ...state.progress.savedGames].slice(0, 60),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleDeleteSavedGame(id: string): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    savedGames: state.progress.savedGames.filter((g) => g.id !== id),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleRenameSavedGame(id: string, title: string): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    savedGames: state.progress.savedGames.map((g) => (g.id === id ? { ...g, title } : g)),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleMarkPuzzleSolved(puzzleId: string, steps: number): void {
  const cur = state.progress;
  const existing = cur.solvedPuzzles[puzzleId];
  const bestMoves = existing ? Math.min(existing.bestMoves, steps) : steps;
  const nextProgress: UserProgress = {
    ...cur,
    solvedPuzzles: {
      ...cur.solvedPuzzles,
      [puzzleId]: { bestMoves, solvedAt: Date.now() },
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);

  const puzzle = PUZZLE_CHALLENGES.find((p) => p.id === puzzleId);
  const stars = puzzle?.stars ?? 1;
  const amount =
    stars >= 3
      ? POINTS_CONFIG.MILESTONE_REWARDS.puzzle_star_3
      : stars === 2
      ? POINTS_CONFIG.MILESTONE_REWARDS.puzzle_star_2
      : POINTS_CONFIG.MILESTONE_REWARDS.puzzle_star_1;
  awardPoints({
    action: 'puzzle_first',
    title: `首破古谱「${puzzle?.title || puzzleId}」`,
    amount,
    idempotencyKey: `puzzle_first:${puzzleId}`,
  });
}

export function handleAddMistakes(items: MistakePuzzleItem[]): void {
  if (items.length === 0) return;
  const cur = state.progress;
  const existingIds = new Set(cur.mistakeBook.map((x) => x.id));
  const fresh = items.filter((x) => !existingIds.has(x.id));
  if (fresh.length === 0) return;
  const nextProgress: UserProgress = {
    ...cur,
    mistakeBook: [...fresh, ...cur.mistakeBook].slice(0, 80),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleReviewMistakeOutcome(id: string, success: boolean): void {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const intervals = [dayMs, 3 * dayMs, 7 * dayMs];
  const cur = state.progress;
  const nextProgress: UserProgress = {
    ...cur,
    reviewCompletedCount: success ? (cur.reviewCompletedCount || 0) + 1 : cur.reviewCompletedCount || 0,
    mistakeBook: cur.mistakeBook.map((m) => {
      if (m.id !== id) return m;
      if (success) {
        const nextBox = Math.min(3, (m.reviewBox ?? 0) + 1) as 0 | 1 | 2 | 3;
        const intervalMs = intervals[Math.max(0, nextBox - 1)] ?? 7 * dayMs;
        return {
          ...m,
          solved: true,
          reviewBox: nextBox,
          lastReviewedAt: now,
          nextReviewAt: now + intervalMs,
        };
      }
      return {
        ...m,
        solved: false,
        reviewBox: 0,
        lastReviewedAt: now,
        nextReviewAt: 0,
      };
    }),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);

  if (success) {
    const todayKey = getLocalDateKey();
    awardPoints({
      action: 'daily_mistake',
      title: '每日错题本巩固（练对 1 题）',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_mistake,
      idempotencyKey: `daily_mistake:${todayKey}`,
      dailyTaskId: 'daily_mistake',
    });
  }
}

export function handleRecordStreakResult(score: number): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    lastStreakScore: score,
    puzzleStreakBest: Math.max(state.progress.puzzleStreakBest || 0, score),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleImportBackup(mode: 'merge' | 'overwrite', pkg: ParsedBackupPackage): void {
  if (mode === 'overwrite') {
    setState({ prefs: pkg.prefs, progress: pkg.progress });
    scheduleSavePrefs(pkg.prefs);
    scheduleSaveProgress(pkg.progress);
    return;
  }
  const merged = mergeProgressBackup(state.progress, pkg.progress);
  setState({ progress: merged });
  scheduleSaveProgress(merged);
}

export function handleDeleteMistake(id: string): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    mistakeBook: state.progress.mistakeBook.filter((m) => m.id !== id),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleMasterTactic(tacticId: string, attempts: number): void {
  const cur = state.progress;
  const map = cur.masteredTactics || {};
  const existing = map[tacticId];
  const nextProgress: UserProgress = {
    ...cur,
    masteredTactics: {
      ...map,
      [tacticId]: {
        solvedAt: Date.now(),
        attempts: existing ? Math.min(existing.attempts, attempts) : attempts,
      },
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  awardPoints({
    action: 'tactic_first',
    title: '掌握基本杀法图鉴',
    amount: POINTS_CONFIG.MILESTONE_REWARDS.tactic_first,
    idempotencyKey: `tactic_first:${tacticId}`,
  });
}

export function handleClearEndgame(endgameId: string, steps: number): void {
  const cur = state.progress;
  const map = cur.endgameClears || {};
  const existing = map[endgameId];
  const nextProgress: UserProgress = {
    ...cur,
    endgameClears: {
      ...map,
      [endgameId]: {
        bestSteps: existing ? Math.min(existing.bestSteps, steps) : steps,
        clearedAt: Date.now(),
      },
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  awardPoints({
    action: 'endgame_first',
    title: '首破实用残局定式',
    amount: POINTS_CONFIG.MILESTONE_REWARDS.endgame_first,
    idempotencyKey: `endgame_first:${endgameId}`,
  });
}

export function handleClearBlindfold(drillId: string, attempts: number): void {
  const cur = state.progress;
  const map = cur.blindfoldCleared || {};
  const existing = map[drillId];
  const nextProgress: UserProgress = {
    ...cur,
    blindfoldCleared: {
      ...map,
      [drillId]: {
        clearedAt: Date.now(),
        attempts: existing ? Math.min(existing.attempts, attempts) : attempts,
      },
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  awardPoints({
    action: 'blindfold_first',
    title: '完成盲棋读谱心算',
    amount: POINTS_CONFIG.MILESTONE_REWARDS.blindfold_first,
    idempotencyKey: `blindfold_first:${drillId}`,
  });
}

export function handleUpdateHabitState(updater: (prev: TrainingHabitState) => TrainingHabitState): void {
  const cur = state.progress;
  const prevHabit = normalizeHabitState(cur.habitState, cur);
  const nextHabit = updater(prevHabit);
  const nextProgress: UserProgress = {
    ...cur,
    habitState: nextHabit,
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleSpendPointsForHabit(
  action: 'buy_streak_freeze' | 'buy_heart_refill',
  cost: number,
  title: string
): boolean {
  const cur = state.progress;
  const res = spendPointsDirect(cur.pointsWallet, { action, title, cost });
  if (!res.ok) return false;
  const nextProgress: UserProgress = {
    ...cur,
    pointsWallet: res.nextWallet,
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  pushPointsToast({
    kind: 'spend',
    title,
    deltaText: `-${cost} 积分`,
  });
  return true;
}

export function handleAwardHabitMilestonePoints(
  action: 'micro_lesson_clear' | 'chapter_seal_unlock',
  idempotencySuffix: string,
  title: string
): void {
  const amount = action === 'chapter_seal_unlock' ? 35 : 10;
  awardPoints({
    action,
    title,
    amount,
    idempotencyKey: `${action}:${idempotencySuffix}`,
  });
}

export function handleUpdateRepertoireMastery(repertoireId: string, record: RepertoireMasteryRecord): void {
  const cur = state.progress;
  const prevClearedCount = cur.repertoireMastery?.[repertoireId]?.clearedBranchKeys.length || 0;
  const gainedNewBranch = record.clearedBranchKeys.length > prevClearedCount;
  const existingDrill = cur.openingDrills[repertoireId];
  const nextOpeningDrills =
    record.clearedBranchKeys.length > 0
      ? {
          ...cur.openingDrills,
          [repertoireId]: {
            bestAccuracy: existingDrill
              ? Math.max(existingDrill.bestAccuracy, record.bestAccuracy)
              : record.bestAccuracy,
            completedAt: record.lastDrilledAt || Date.now(),
          },
        }
      : cur.openingDrills;
  const nextHabit = gainedNewBranch
    ? grantHabitXp(normalizeHabitState(cur.habitState, cur), 10, getLocalDateKey()).nextHabit
    : cur.habitState;
  const nextProgress: UserProgress = {
    ...cur,
    habitState: nextHabit,
    openingDrills: nextOpeningDrills,
    repertoireMastery: {
      ...(cur.repertoireMastery || {}),
      [repertoireId]: record,
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  if (record.clearedBranchKeys.length > 0) {
    awardPoints({
      action: 'opening_first',
      title: '通关开局背谱路线',
      amount: POINTS_CONFIG.MILESTONE_REWARDS.opening_first,
      idempotencyKey: `opening_first:rep:${repertoireId}`,
    });
  }
}

export function handleSaveCustomRepertoire(tree: ProRepertoireTree): void {
  const existing = state.progress.customRepertoires || [];
  const filtered = existing.filter((r) => r.id !== tree.id);
  const nextProgress: UserProgress = {
    ...state.progress,
    customRepertoires: [tree, ...filtered].slice(0, 40),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleDeleteCustomRepertoire(id: string): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    customRepertoires: (state.progress.customRepertoires || []).filter((r) => r.id !== id),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleRecordRankedResult(
  outcome: 1 | 0.5 | 0,
  difficulty: DifficultyLevel,
  isPromotionTrial: boolean
): { delta: number; promotedTo: RankTier | null } {
  const res = applyRankedMatchOutcome(state.progress.rankProfile, difficulty, outcome, isPromotionTrial);
  const nextProgress: UserProgress = { ...state.progress, rankProfile: res.nextProfile };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  if (res.promotedTo) {
    awardPoints({
      action: 'rank_promotion',
      title: `段位晋升「${res.promotedTo.name}」`,
      amount: POINTS_CONFIG.MILESTONE_REWARDS.rank_promotion,
      idempotencyKey: `rank_promotion:${res.promotedTo.id}`,
    });
  }
  return { delta: res.delta, promotedTo: res.promotedTo };
}

export function handleRecordDailySolve(dateKey: string, steps: number, parSteps: number): number {
  const res = recordDailyPuzzleSolve(state.progress.dailyChallenge, dateKey, steps, parSteps);
  const nextProgress: UserProgress = { ...state.progress, dailyChallenge: res.nextState };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  awardPoints({
    action: 'daily_puzzle',
    title: '每日一局通关奖励',
    amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_puzzle,
    idempotencyKey: `daily_puzzle:${dateKey}`,
    dailyTaskId: 'daily_puzzle',
  });
  return res.percentile;
}

export function handleCompleteOnboarding(lessonId: string, attempts: number): void {
  const existing = state.progress.onboardingCompleted?.[lessonId];
  const bestAttempts = existing ? Math.min(existing.attempts, attempts) : attempts;
  const nextProgress: UserProgress = {
    ...state.progress,
    onboardingCompleted: {
      ...state.progress.onboardingCompleted,
      [lessonId]: { attempts: bestAttempts, completedAt: Date.now() },
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleUpdateStyleProfile(nextStyle: ChessStyleProfile): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    styleProfile: nextStyle,
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleDismissFirstRunBanner(): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    firstRunBannerDismissed: true,
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleOpenOnboarding(): void {
  handleOpenChallengeShortcut('onboarding');
}

export function handleStartEscortMatch(): void {
  handleRouteToPlay({
    baseFen: STANDARD_FEN,
    movesIccs: [],
    opponentMode: 'ai',
    handicap: 'double-horse',
    difficulty: 'novice',
    humanCamp: 'red',
    escortMode: true,
    enableBlunderGuard: true,
    redName: '我方（红）',
    blackName: '护航陪练 · 初学童子',
  });
}

export function handleStartPromotionTrial(nextTierId?: string): void {
  const elo = state.progress.rankProfile.elo;
  const rankInfo = getRankForElo(elo);
  const nextTier =
    (nextTierId ? XIANGQI_RANK_TIERS.find((t) => t.id === nextTierId) : null) || rankInfo.next;
  if (!nextTier) return;
  const recDiff = nextTier.recommendedDifficulty;
  handleUpdatePrefs({ difficulty: recDiff });
  handleRouteToPlay({
    baseFen: STANDARD_FEN,
    movesIccs: [],
    opponentMode: 'ai',
    handicap: 'none',
    difficulty: recDiff,
    humanCamp: 'red',
    isPromotionTrial: true,
    redName: '我方（红）',
    blackName: `象棋X · ${AI_PROFILE_MAP[recDiff]?.name ?? '中级'}`,
  });
}

export function setStyleModalOpen(open: boolean): void {
  setState({ styleModalOpen: open });
}

export function handleDismissTriage(): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    onboardingTriageCompleted: true,
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleTriageChoice(choice: NewcomerTriageChoice): void {
  if (choice === 'zero-base') {
    const nextProgress: UserProgress = { ...state.progress, onboardingTriageCompleted: true };
    setState({ progress: nextProgress });
    scheduleSaveProgress(nextProgress);
    handleOpenOnboarding();
    return;
  }
  if (choice === 'escort-play') {
    const nextProgress: UserProgress = {
      ...state.progress,
      onboardingTriageCompleted: true,
      firstRunBannerDismissed: true,
    };
    setState({ progress: nextProgress });
    scheduleSaveProgress(nextProgress);
    handleStartEscortMatch();
    return;
  }
  const nextProgress: UserProgress = {
    ...state.progress,
    onboardingTriageCompleted: true,
    firstRunBannerDismissed: true,
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  setActiveTab('play');
}

export function setSettingsOpen(open: boolean): void {
  setState({ settingsOpen: open });
}

export function incrementOpenModalCount(): void {
  setState((prev) => ({ ...prev, openModalCount: prev.openModalCount + 1 }));
}

export function decrementOpenModalCount(): void {
  setState((prev) => ({ ...prev, openModalCount: Math.max(0, prev.openModalCount - 1) }));
}

export function handleOpenAccount(section: PersonalCenterSection = 'card'): void {
  setState({ accountInitialSection: section, accountDrawerOpen: true });
}

export function setAccountDrawerOpen(open: boolean): void {
  setState({ accountDrawerOpen: open });
}

export function setLoginModalOpen(open: boolean): void {
  setState({ loginModalOpen: open });
}

export function handleLoginSuccess(payload: {
  authMethod: AccountAuthMethod;
  rawIdentifier: string;
  auth: AuthResponse;
  nickname?: string;
}): void {
  const prevLedger = loadSyncLedger();
  if (prevLedger.userId && prevLedger.userId !== payload.auth.user.userId) {
    clearSyncLedger();
  }
  const ledger = prevLedger.userId === payload.auth.user.userId
    ? prevLedger
    : { ...loadSyncLedger(), userId: payload.auth.user.userId };
  ledger.userId = payload.auth.user.userId;
  saveSyncLedger(ledger);

  const nextSession = buildAccountSessionFromAuth(
    state.accountSession,
    payload.auth,
    payload.authMethod,
    payload.rawIdentifier
  );

  setState({
    accountSession: nextSession,
    cloudSyncError: null,
    loginModalOpen: false,
    accountInitialSection: 'card',
    accountDrawerOpen: true,
  });
  scheduleSaveSession(nextSession);

  void handleRefreshCloudState();
  handleTriggerSync();
}

export function handleUpdateAccountProfile(patch: { nickname: string; sealChar: string }): void {
  const prev = state.accountSession;
  if (!prev.profile) return;
  const nextSession: AccountSessionState = {
    ...prev,
    profile: {
      ...prev.profile,
      nickname: patch.nickname,
      sealChar: patch.sealChar,
    },
  };
  setState({ accountSession: nextSession });
  scheduleSaveSession(nextSession);

  if (onlineState && getStoredAccessToken()) {
    void updateRemoteProfile({ nickname: patch.nickname }).catch(() => {});
  }
}

export async function handleSendBindCode(email: string): Promise<number> {
  const res = await sendEmailOtp(email, 'bind');
  return res.cooldownSec || 60;
}

export async function handleBindEmail(email: string, code: string): Promise<void> {
  const profile = await bindEmail({ email, code });
  const prev = state.accountSession;
  // 后端若未回传 providers（旧版本网关），按绑定成功补一条，避免 UI 仍显示「未绑定」
  const nextProviders =
    profile.providers && profile.providers.length > 0
      ? profile.providers
      : Array.from(new Set([...(prev.profile?.providers || []), 'email']));
  const nextSession: AccountSessionState = {
    ...prev,
    profile: {
      // profile 可能为空（异常会话），此时用后端返回的信息补齐，避免绑定成功后本地状态丢失
      ...(prev.profile || {
        uid: profile.userId,
        nickname: profile.nickname,
        sealChar: '棋',
        authMethod: 'weapp' as const,
        identifierMask: '',
        createdAt: profile.createdAt || Date.now(),
      }),
      providers: nextProviders,
    },
  };
  setState({ accountSession: nextSession });
  scheduleSaveSession(nextSession);
}

export async function handleRefreshCloudState(): Promise<void> {
  if (!onlineState || !getStoredAccessToken() || !state.accountSession.isLoggedIn) return;
  try {
    const [entRes, devsRes, meRes] = await Promise.allSettled([
      fetchRemoteEntitlements(),
      fetchRemoteDevices(),
      fetchRemoteMe(),
    ]);
    const nextEntitlements = entRes.status === 'fulfilled' ? entRes.value : state.cloudEntitlements;
    let nextSession = state.accountSession;
    if (devsRes.status === 'fulfilled') {
      const mapped = devsRes.value.map(mapRemoteDeviceToLinkedDevice);
      nextSession = {
        ...nextSession,
        sync: {
          ...nextSession.sync,
          devices: mapped.length > 0 ? mapped : nextSession.sync.devices,
        },
      };
    }
    if (meRes.status === 'fulfilled' && nextSession.profile) {
      const nick = meRes.value.nickname || nextSession.profile.nickname;
      // providers 决定「邮箱绑定」卡片的已绑定/去绑定状态，换设备登录后必须从云端回填，
      // 否则旧设备绑过邮箱的用户在新设备上永远看到「去绑定」。
      const remoteProviders = meRes.value.providers;
      nextSession = {
        ...nextSession,
        profile: {
          ...nextSession.profile,
          nickname: nick,
          // 云端返回数组时始终覆盖（含 []），避免本地残留过期的「已绑定」状态。
          ...(Array.isArray(remoteProviders) ? { providers: remoteProviders } : {}),
        },
      };
    }
    setState({
      cloudEntitlements: nextEntitlements,
      accountSession: nextSession,
    });
    scheduleSaveSession(nextSession);
  } catch {
    // Keep offline cache on transient errors
  }
}

async function runRealCloudSync(): Promise<void> {
  if (!state.accountSession.isLoggedIn || !getStoredAccessToken()) return;
  if (!onlineState) {
    const pending = buildPendingMutations({
      ledger: loadSyncLedger(),
      progress: state.progress,
      prefs: state.prefs,
    }).mutations.length;
    const nextSession: AccountSessionState = {
      ...state.accountSession,
      sync: {
        ...state.accountSession.sync,
        status: 'offline',
        pendingChangesCount: pending,
      },
    };
    setState({ accountSession: nextSession });
    scheduleSaveSession(nextSession);
    return;
  }

  try {
    let ledger = loadSyncLedger();
    if (state.accountSession.profile?.uid && ledger.userId !== state.accountSession.profile.uid) {
      ledger = { ...ledger, userId: state.accountSession.profile.uid };
    }
    let curProgress = state.progress;
    let curPrefs = state.prefs;
    let totalConflicts = 0;
    let totalQuotaRejected = 0;
    const syncPrefs = state.accountSession.sync.syncPrefsToCloud;

    // 1. Push dirty mutations in batches
    for (let round = 0; round < 16; round++) {
      const batch = buildPendingMutations({
        ledger,
        progress: curProgress,
        prefs: curPrefs,
      });
      const filteredMutations = syncPrefs
        ? batch.mutations
        : batch.mutations.filter((m) => m.entityType !== 'pref');
      if (filteredMutations.length === 0) break;

      const pushResp = await pushSyncMutations(filteredMutations);
      const pushOut = applyPushResults({
        ledger,
        results: pushResp.results,
        mutations: filteredMutations,
        candidateHashes: batch.candidateHashes,
      });
      ledger = pushOut.nextLedger;
      totalConflicts += pushOut.conflictCount;
      totalQuotaRejected += pushOut.quotaRejectedCount;

      if (pushOut.extraRecordsToMerge.length > 0) {
        const mergedExtra = mergePulledRecords({
          ledger,
          records: pushOut.extraRecordsToMerge as SyncRecord[],
          nextCursor: ledger.cursor,
          progress: curProgress,
          prefs: curPrefs,
          isSummary: false,
        });
        ledger = mergedExtra.nextLedger;
        curProgress = mergedExtra.nextProgress;
        if (syncPrefs && mergedExtra.changedPrefs) {
          curPrefs = mergedExtra.nextPrefs;
        }
      }

      if (pushOut.pushedCount === 0 && pushOut.conflictCount === 0) {
        break;
      }
    }

    // 2. Pull incremental deltas until hasMore == false
    const isWeapp = process.env.TARO_ENV === 'weapp';
    for (let page = 0; page < 64; page++) {
      const pullResp = await pullSyncRecords(ledger.cursor, 200, isWeapp ? 'summary' : 'full');
      const pulled = mergePulledRecords({
        ledger,
        records: pullResp.records,
        nextCursor: pullResp.nextCursor,
        progress: curProgress,
        prefs: curPrefs,
        isSummary: isWeapp,
      });
      ledger = pulled.nextLedger;
      curProgress = pulled.nextProgress;
      if (syncPrefs && pulled.changedPrefs) {
        curPrefs = pulled.nextPrefs;
      }
      if (!pullResp.hasMore) break;
    }

    saveSyncLedger(ledger);
    if (curProgress !== state.progress) {
      scheduleSaveProgress(curProgress);
    }
    if (curPrefs !== state.prefs) {
      scheduleSavePrefs(curPrefs);
      syncThemeToDom(curPrefs.theme);
    }

    const [ent, devs] = await Promise.all([
      fetchRemoteEntitlements().catch(() => state.cloudEntitlements),
      fetchRemoteDevices().catch(() => []),
    ]);

    const remainingDirty = buildPendingMutations({
      ledger,
      progress: curProgress,
      prefs: curPrefs,
    }).mutations.length;

    const nextSession: AccountSessionState = {
      ...state.accountSession,
      sync: {
        ...state.accountSession.sync,
        status: 'synced',
        lastSyncedAt: Date.now(),
        pendingChangesCount: remainingDirty,
        devices: devs.length > 0 ? devs.map(mapRemoteDeviceToLinkedDevice) : state.accountSession.sync.devices,
        conflict: null,
      },
    };

    let noticeErr: string | null = null;
    if (totalQuotaRejected > 0) {
      noticeErr = `有 ${totalQuotaRejected} 局棋谱超出当前同步配额，暂保留在本机`;
    } else if (totalConflicts > 0) {
      noticeErr = `已自动保留 ${totalConflicts} 份并发编辑冲突副本`;
    }

    setState({
      progress: curProgress,
      prefs: curPrefs,
      accountSession: nextSession,
      cloudEntitlements: ent,
      cloudSyncError: noticeErr,
    });
    scheduleSaveSession(nextSession);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '云同步失败，请稍后重试';
    const nextSession: AccountSessionState = {
      ...state.accountSession,
      sync: {
        ...state.accountSession.sync,
        status: onlineState ? 'idle' : 'offline',
      },
    };
    setState({
      accountSession: nextSession,
      cloudSyncError: msg,
    });
    scheduleSaveSession(nextSession);
  }
}

export function handleTriggerSync(): void {
  if (!state.accountSession.isLoggedIn) return;
  setState((prev) => ({
    ...prev,
    cloudSyncError: null,
    accountSession: {
      ...prev.accountSession,
      sync: { ...prev.accountSession.sync, status: 'syncing' },
    },
  }));
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    void runRealCloudSync();
  }, 180);
}

export function handleToggleSyncPrefs(enabled: boolean): void {
  const nextSession: AccountSessionState = {
    ...state.accountSession,
    sync: { ...state.accountSession.sync, syncPrefsToCloud: enabled },
  };
  setState({ accountSession: nextSession });
  scheduleSaveSession(nextSession);
}

export function handleResolveConflict(strategy: 'merge' | 'cloud-override'): void {
  const conflict = state.accountSession.sync.conflict;
  let nextProgress = state.progress;
  if (conflict) {
    const targetElo =
      strategy === 'merge' ? Math.max(nextProgress.rankProfile.elo, conflict.remoteElo) : conflict.remoteElo;
    const delta = targetElo - nextProgress.rankProfile.elo;
    nextProgress = {
      ...nextProgress,
      rankProfile: {
        ...nextProgress.rankProfile,
        elo: targetElo,
        peakElo: Math.max(nextProgress.rankProfile.peakElo, targetElo),
        rankedGames: nextProgress.rankProfile.rankedGames + 1,
        wins: delta > 0 ? nextProgress.rankProfile.wins + 1 : nextProgress.rankProfile.wins,
        lastDelta: delta !== 0 ? delta : nextProgress.rankProfile.lastDelta,
      },
    };
    scheduleSaveProgress(nextProgress);
  }
  const nextSession: AccountSessionState = {
    ...state.accountSession,
    sync: {
      ...state.accountSession.sync,
      status: onlineState ? 'synced' : 'offline',
      lastSyncedAt: onlineState ? Date.now() : state.accountSession.sync.lastSyncedAt,
      pendingChangesCount: 0,
      conflict: null,
    },
  };
  setState({ progress: nextProgress, accountSession: nextSession });
  scheduleSaveSession(nextSession);
}

export function handleRemoveDevice(sessionIdOrDeviceId: string): void {
  if (onlineState && getStoredAccessToken()) {
    void revokeRemoteDevice(sessionIdOrDeviceId)
      .then(() => handleRefreshCloudState())
      .catch((err) => {
        setState({
          cloudSyncError: err instanceof Error ? err.message : '移除设备失败',
        });
      });
  }
  const nextSession: AccountSessionState = {
    ...state.accountSession,
    sync: {
      ...state.accountSession.sync,
      devices: state.accountSession.sync.devices.filter(
        (d) => d.id !== sessionIdOrDeviceId || d.isCurrent
      ),
    },
  };
  setState({ accountSession: nextSession });
  scheduleSaveSession(nextSession);
}

export async function handleRedeemCode(code: string): Promise<RedeemResponse> {
  const res = await redeemMembershipCode(code);
  await handleRefreshCloudState();
  return res;
}

export async function hydrateSavedGameIfNeeded(item: SavedGameItem): Promise<SavedGameItem> {
  if (!item.needsHydration) return item;
  const hydrated = await fetchFullSyncedGame(item.id);
  const nextGames = state.progress.savedGames.map((g) =>
    g.id === item.id ? { ...hydrated, needsHydration: undefined } : g
  );
  const nextProgress: UserProgress = {
    ...state.progress,
    savedGames: nextGames,
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  return { ...hydrated, needsHydration: undefined };
}

export function handleLogout(): void {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  void logoutRemoteAccount(false);
  clearAuthToken();
  clearSyncLedger();
  const nextSession: AccountSessionState = {
    ...state.accountSession,
    isLoggedIn: false,
    profile: null,
    sync: {
      ...state.accountSession.sync,
      status: 'idle',
      lastSyncedAt: null,
      pendingChangesCount: 0,
      conflict: null,
      devices: [detectCurrentDevice()],
    },
  };
  setState({
    accountSession: nextSession,
    cloudEntitlements: null,
    cloudSyncError: null,
  });
  scheduleSaveSession(nextSession);
}

syncThemeToDom(initialPrefs.theme);
