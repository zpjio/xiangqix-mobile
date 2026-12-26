import { setActiveWeappShareReferralCode } from '@/adapters/weappShareContext';
import { useRef, useSyncExternalStore } from 'react';
import Taro from '@tarojs/taro';
import {
  AccountAuthMethod,
  AccountSessionState,
  applyPushResults,
  AppTheme,
  AuthResponse,
  buildPendingMutations,
  Camp,
  ChessStyleProfile,
  clearLocalProgress,
  clearSyncLedger,
  createDefaultAccountSession,
  CustomArchiveFolder,
  detectCurrentDevice,
  DifficultyLevel,
  EntitlementsResponse,
  extractDuelFromTextOrUrl,
  getCoreStorage,
  loadAccountSession,
  loadPreferences,
  loadProgress,
  loadSyncLedger,
  isMasteredMistake,
  maskIdentifier,
  mergeMobileTrainingProgress,
  mergePulledRecords,
  mergeRankProfiles,
  MistakePuzzleItem,
  MobileTab,
  ProRepertoireTree,
  RankTier,
  RedeemResponse,
  sanitizeUnlockedPreferences,
  saveAccountSession,
  savePreferences,
  saveProgress,
  saveSyncLedger,
  SavedGameItem,
  STANDARD_FEN,
  SyncRecord,
  trimSyncedCollectionsForMobile,
  UserPreferences,
  XiangqiThemeId,
  UserProgress,
} from '@xiangqix/core';
import { AI_PROFILE_MAP, applyRankedMatchOutcome, getRankForElo } from '@xiangqix/core/data/rankSystem';
import type { QuickAssessmentOutcome } from '@xiangqix/core/data/assessmentPack';
import { canConsumeFeaturePoints, consumeFeaturePoints, getLocalDateKey, grantIdempotentReward, normalizePointsWallet, performDailyCheckIn, POINTS_CONFIG } from '@xiangqix/core';
import { initTaroPlatformAdapter, showWeappToast } from '@/adapters/taroAdapter';
import { getPaletteKey, getPaletteSwatch, resolveMode } from '@/styles/appearance';
import {
  bindApple,
  bindEmail,
  buildAccountSessionFromAuth,
  clearAuthToken,
  deleteRemoteAccount,
  fetchRemoteDevices,
  fetchRemoteEntitlements,
  fetchRemoteMe,
  getCachedEntitlements,
  getStoredAccessToken,
  getStoredRefreshToken,
  logoutRemoteAccount,
  mapRemoteDeviceToLinkedDevice,
  fetchSyncRecord,
  pullSyncRecords,
  pushSyncMutations,
  pushSyncMutationsWithToken,
  redeemMembershipCode,
  revokeRemoteDevice,
  silentLoginWithWeappCode,
  sendEmailOtp,
  subscribeAuthInvalidated,
  updateRemoteProfile,
} from '@/adapters/backendApi';
import type { ExternalLoadPayload } from '@/components/PlayWorkspace';

function flushPendingWeappSubscriptionsIfWeapp(): void {
  if (process.env.TARO_ENV !== 'weapp') return;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { flushPendingWeappSubscriptions } = require('@/adapters/weappSubscribe') as typeof import('@/adapters/weappSubscribe');
  void flushPendingWeappSubscriptions();
}
import type { StudyLoadPayload } from '@/components/OpeningWorkspace';
import type { PersonalCenterSection } from '@/components/PersonalCenterDrawer';
import type { DesktopHandoffPayload } from '@/components/DesktopHandoffModal';

initTaroPlatformAdapter();


const TAB_ROUTES: Record<MobileTab, string> = {
  challenge: '/pages/index/index',
  play: '/packagePlay/pages/index/index',
  opening: '/packageOpening/pages/index/index',
  studio: '/packageStudio/pages/index/index',
};

export interface PointsInsufficientPrompt {
  feature: 'ai_hint' | 'game_review' | 'puzzle_hint';
  featureLabel: string;
  cost: number;
  balance: number;
  onRetry?: () => void;
}

export interface AppStoreState {
  isOnline: boolean;
  activeTab: MobileTab;
  returnTab: MobileTab | null;
  challengeImmersive: boolean;
  visitedTabs: Record<MobileTab, boolean>;
  prefs: UserPreferences;
  progress: UserProgress;
  recentGames: SavedGameItem[];
  accountSession: AccountSessionState;
  cloudEntitlements: EntitlementsResponse | null;
  cloudSyncError: string | null;
  settingsOpen: boolean;
  accountDrawerOpen: boolean;
  accountInitialSection: PersonalCenterSection;
  loginModalOpen: boolean;
  openModalCount: number;
  externalLoad: ExternalLoadPayload | null;
  studyLoad: StudyLoadPayload | null;
  dayKey: string;
  challengeShortcut: {
    id: number;
    target: 'daily' | 'mistakes' | 'onboarding' | 'path' | 'repertoire';
    repertoirePayload?: { repertoireId: string; branchIndex: number; cursorPly: number };
  } | null;
  studioShortcut: {
    id: number;
    target: 'archive';
  } | null;
  handoffPayload: DesktopHandoffPayload | null;
  incomingMbtiCode: string | null;
  incomingAssessmentInvite: { elo: number; rankName: string } | null;
  pointsInsufficientPrompt: PointsInsufficientPrompt | null;
  pointsToast: { id: number; text: string } | null;
}

const MOBILE_MAX_SYNCED_GAMES = 60;
const MOBILE_MAX_SYNCED_MISTAKES = 100;
const RECENT_GAMES_STORAGE_KEY = 'xiangqix_recent_games_v1';
export const MOBILE_RECENT_GAMES_CAP = 30;
export const MIN_RECENT_ARCHIVE_PLIES = 6;

function loadRecentGames(): SavedGameItem[] {
  try {
    const raw = getCoreStorage().getItem(RECENT_GAMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedGameItem[]).slice(0, MOBILE_RECENT_GAMES_CAP) : [];
  } catch {
    return [];
  }
}

function saveRecentGames(items: SavedGameItem[]): void {
  try {
    getCoreStorage().setItem(
      RECENT_GAMES_STORAGE_KEY,
      JSON.stringify(items.slice(0, MOBILE_RECENT_GAMES_CAP))
    );
  } catch {
    try {
      // 存储紧张时降级保留最近 12 局纯着法，不阻塞主流程
      const slim = items.slice(0, 12).map((g) => ({ ...g, pgnText: undefined }));
      getCoreStorage().setItem(RECENT_GAMES_STORAGE_KEY, JSON.stringify(slim));
    } catch {
      // ignore storage quota errors
    }
  }
}

const initialPrefs = loadPreferences();
const rawInitialProgress = loadProgress();
let initialProgress = rawInitialProgress;
if (
  rawInitialProgress.savedGames.length > MOBILE_MAX_SYNCED_GAMES ||
  rawInitialProgress.mistakeBook.length > MOBILE_MAX_SYNCED_MISTAKES
) {
  const trimmed = trimSyncedCollectionsForMobile({
    progress: rawInitialProgress,
    ledger: loadSyncLedger(),
    maxGames: MOBILE_MAX_SYNCED_GAMES,
    maxMistakes: MOBILE_MAX_SYNCED_MISTAKES,
  });
  if (trimmed.changed) {
    initialProgress = trimmed.nextProgress;
    saveProgress(trimmed.nextProgress);
    saveSyncLedger(trimmed.nextLedger);
  }
}
const initialSession = loadAccountSession();

const initialAccountSession: AccountSessionState =
  initialSession.isLoggedIn && !getStoredAccessToken() && !getStoredRefreshToken()
    ? {
        ...initialSession,
        isLoggedIn: false,
        profile: null,
        sync: {
          ...initialSession.sync,
          status: 'idle',
          devices: [],
        },
      }
    : initialSession;

let state: AppStoreState = {
  isOnline:
    process.env.TARO_ENV === 'weapp'
      ? true
      : typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? navigator.onLine
        : true,
  activeTab: 'challenge',
  returnTab: null,
  challengeImmersive: false,
  visitedTabs: {
    challenge: true,
    play: false,
    opening: false,
    studio: false,
  },
  prefs: initialPrefs,
  progress: initialProgress,
  recentGames: loadRecentGames(),
  accountSession: initialAccountSession,
  cloudEntitlements: (() => {
    const cached = getCachedEntitlements();
    setActiveWeappShareReferralCode(cached?.referralCode);
    return cached;
  })(),
  cloudSyncError: null,
  settingsOpen: false,
  accountDrawerOpen: false,
  accountInitialSection: 'card',
  loginModalOpen: false,
  openModalCount: 0,
  externalLoad: null,
  studyLoad: null,
  dayKey: getLocalDateKey(),
  challengeShortcut: null,
  studioShortcut: null,
  handoffPayload: null,
  incomingMbtiCode: null,
  incomingAssessmentInvite: null,
  pointsInsufficientPrompt: null,
  pointsToast: null,
};

const listeners = new Set<() => void>();
let prefsSaveTimer: ReturnType<typeof setTimeout> | null = null;
let progressSaveTimer: ReturnType<typeof setTimeout> | null = null;
let sessionSaveTimer: ReturnType<typeof setTimeout> | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let syncInFlight = false;
let syncRescheduleNeeded = false;
let authEpoch = 0;
let onlineState = state.isOnline;

export function setStoreOnlineState(online: boolean): void {
  const wasOffline = !onlineState;
  if (onlineState === online && state.isOnline === online) return;
  onlineState = online;
  setState({ isOnline: online });
  if (online && wasOffline && state.accountSession.isLoggedIn && getStoredAccessToken()) {
    scheduleAutoCloudSync(800);
    flushPendingWeappSubscriptionsIfWeapp();
  }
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

let lastSyncedWeappPage: unknown = null;
let lastSyncedWeappThemeKey = '';

export function syncThemeToWeapp(theme: AppTheme, suite?: XiangqiThemeId | null): void {
  if (process.env.TARO_ENV !== 'weapp') return;
  const pages = Taro.getCurrentPages();
  const topPage = pages[pages.length - 1];
  if (!topPage) return;
  const mode = resolveMode(theme);
  const bg = getPaletteSwatch(mode, suite).canvas;
  const syncKey = `${topPage.route || ''}:${mode}:${bg}`;
  if (topPage === lastSyncedWeappPage && syncKey === lastSyncedWeappThemeKey) return;
  lastSyncedWeappPage = topPage;
  lastSyncedWeappThemeKey = syncKey;
  const front = mode === 'dark' ? '#ffffff' : '#000000';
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

function syncThemeToDom(prefs: Pick<UserPreferences, 'theme' | 'boardThemeId' | 'themeId'>): void {
  const suite = prefs.boardThemeId || prefs.themeId;
  if (process.env.TARO_ENV === 'weapp') {
    syncThemeToWeapp(prefs.theme, suite);
    return;
  }
  if (typeof document === 'undefined') return;
  const mode = resolveMode(prefs.theme);
  const root = document.documentElement;
  root?.setAttribute?.('data-theme', mode);
  root?.setAttribute?.('data-palette', getPaletteKey(mode, suite));
  root?.classList?.toggle?.('dark', mode === 'dark');
  const meta = document.querySelector?.('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', getPaletteSwatch(mode, suite).canvas);
  }
}

function scheduleSavePrefs(nextPrefs: UserPreferences): void {
  syncThemeToDom(nextPrefs);
  if (prefsSaveTimer) clearTimeout(prefsSaveTimer);
  prefsSaveTimer = setTimeout(() => savePreferences(nextPrefs), 80);
}

function scheduleSaveProgressLocalOnly(nextProgress: UserProgress): void {
  if (progressSaveTimer) clearTimeout(progressSaveTimer);
  progressSaveTimer = setTimeout(() => saveProgress(nextProgress), 120);
}

function scheduleSaveProgress(nextProgress: UserProgress, options?: { immediate?: boolean; syncDelayMs?: number }): void {
  if (options?.immediate) {
    if (progressSaveTimer) {
      clearTimeout(progressSaveTimer);
      progressSaveTimer = null;
    }
    saveProgress(nextProgress);
  } else {
    scheduleSaveProgressLocalOnly(nextProgress);
  }

  const prevSession = state.accountSession;
  if (prevSession.isLoggedIn && prevSession.sync.status !== 'conflict') {
    const nextSession: AccountSessionState = {
      ...prevSession,
      sync: {
        ...prevSession.sync,
        status: !onlineState ? 'offline' : prevSession.sync.status,
        pendingChangesCount: prevSession.sync.pendingChangesCount + 1,
      },
    };
    setState({ accountSession: nextSession });
    scheduleSaveSession(nextSession);
    if (onlineState && getStoredAccessToken()) {
      scheduleAutoCloudSync(options?.syncDelayMs ?? 2500);
    }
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

/** 防止叠跳导致 DevTools routeDone webviewId 竞态（仅 weapp 底栏切页） */
let weappTabNavLock = false;

function getNormalizedWeappRoute(): string {
  const pages = Taro.getCurrentPages();
  const curRoute = pages[pages.length - 1]?.route || '';
  return curRoute.startsWith('/') ? curRoute : `/${curRoute}`;
}

function releaseWeappTabNavLock(): void {
  setTimeout(() => {
    weappTabNavLock = false;
  }, 400);
}

function navigateWeappIfNeeded(tab: MobileTab): void {
  if (process.env.TARO_ENV !== 'weapp' && Taro.getEnv() !== Taro.ENV_TYPE.WEAPP) return;
  const targetUrl = TAB_ROUTES[tab];
  if (getNormalizedWeappRoute() === targetUrl) return;
  if (weappTabNavLock) return;
  weappTabNavLock = true;
  Taro.nextTick(() => {
    Taro.redirectTo({
      url: targetUrl,
      success: releaseWeappTabNavLock,
      fail: () => {
        Taro.reLaunch({
          url: targetUrl,
          complete: releaseWeappTabNavLock,
        });
      },
    });
  });
}

/** 分包页 onShow 时仅同步 tab 状态，禁止再次 reLaunch（否则会 routeDone webviewId 竞态） */
export function syncActiveTabFromRoute(tab: MobileTab): void {
  syncThemeToWeapp(state.prefs.theme, state.prefs.boardThemeId || state.prefs.themeId);
  setState((prev) => ({
    ...prev,
    activeTab: tab,
    // 分包 redirectTo 切页后归零弹层计数，避免前页弹层卸载竞态导致 openModalCount 泄漏锁死原生 Canvas
    openModalCount: 0,
    // 外部重入或分享卡片冷启至不同分包时清空陈旧 returnTab，避免顶栏返回指向错误来源页
    returnTab: prev.activeTab !== tab && prev.returnTab === tab ? null : prev.returnTab,
    visitedTabs: prev.visitedTabs[tab] ? prev.visitedTabs : { ...prev.visitedTabs, [tab]: true },
  }));
}

export function setActiveTab(tab: MobileTab): void {
  if (process.env.TARO_ENV === 'weapp' || Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
    const targetUrl = TAB_ROUTES[tab];
    if (getNormalizedWeappRoute() !== targetUrl) {
      if (state.returnTab) setState({ returnTab: null });
      navigateWeappIfNeeded(tab);
      return;
    }
    if (getAppStoreSnapshot().activeTab === tab) {
      return;
    }
  }
  setState((prev) => ({
    ...prev,
    activeTab: tab,
    returnTab: tab === prev.activeTab ? prev.returnTab : null,
    visitedTabs: prev.visitedTabs[tab] ? prev.visitedTabs : { ...prev.visitedTabs, [tab]: true },
  }));
}

export function setChallengeImmersive(immersive: boolean): void {
  if (state.challengeImmersive === immersive) return;
  setState({ challengeImmersive: immersive });
}

export function handleReturnFromImmersive(): void {
  const target = state.returnTab;
  if (!target) return;
  setState({ returnTab: null });
  setActiveTab(target);
}

export function handleOpenChallengeShortcut(
  target: 'daily' | 'mistakes' | 'onboarding' | 'path' | 'repertoire'
): void {
  const originTab = state.activeTab !== 'challenge' ? state.activeTab : state.returnTab;
  setState({ challengeShortcut: { id: Date.now(), target } });
  setActiveTab('challenge');
  if (originTab && (target === 'mistakes' || target === 'repertoire')) {
    setState({ returnTab: originTab });
  }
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
  const originTab = state.activeTab !== 'challenge' ? state.activeTab : state.returnTab;
  setState({
    challengeShortcut: {
      id: Date.now(),
      target: 'repertoire',
      repertoirePayload: payload,
    },
  });
  setActiveTab('challenge');
  if (originTab) setState({ returnTab: originTab });
}

export function isCloudProAccount(
  session = state.accountSession,
  entitlements = state.cloudEntitlements
): boolean {
  return Boolean(
    session.isLoggedIn && entitlements?.planCode && entitlements.planCode !== 'free'
  );
}

export function handleCanConsumeFeature(params: {
  feature: 'ai_hint' | 'game_review' | 'puzzle_hint';
  gameFingerprint?: string;
  isExemptFree?: boolean;
}) {
  return canConsumeFeaturePoints(
    state.progress.pointsWallet,
    {
      feature: params.feature,
      gameFingerprint: params.gameFingerprint,
      isExemptFree: Boolean(params.isExemptFree || isCloudProAccount()),
    },
    state.dayKey || getLocalDateKey()
  );
}

export function handleConsumeFeatureDetailed(params: {
  feature: 'ai_hint' | 'game_review' | 'puzzle_hint';
  gameFingerprint?: string;
  isExemptFree?: boolean;
  exemptReason?: string;
  customTitle?: string;
}) {
  const res = consumeFeaturePoints(
    state.progress.pointsWallet,
    {
      feature: params.feature,
      gameFingerprint: params.gameFingerprint,
      isExemptFree: Boolean(params.isExemptFree || isCloudProAccount()),
      customTitle: params.customTitle,
    },
    state.dayKey || getLocalDateKey()
  );
  if (res.allowed && res.nextWallet !== state.progress.pointsWallet) {
    const nextProgress: UserProgress = {
      ...state.progress,
      pointsWallet: res.nextWallet,
    };
    setState({ progress: nextProgress });
    scheduleSaveProgress(nextProgress);
  }
  return res;
}

export function handleConsumeFeature(params: {
  feature: 'ai_hint' | 'game_review' | 'puzzle_hint';
  gameFingerprint?: string;
  isExemptFree?: boolean;
  exemptReason?: string;
  customTitle?: string;
}): boolean {
  return handleConsumeFeatureDetailed(params).allowed;
}

export function handleCompletePlayMatch(plyCount: number): void {
  if (plyCount < 10) return;
  awardProgressPoints({
    action: 'daily_play',
    title: '每日对弈完赛任务',
    amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play,
    idempotencyKey: `daily_play:${state.dayKey || getLocalDateKey()}`,
    dailyTaskId: 'daily_play',
  });
}

export function handleCheckIn(): { awarded: number; consecutiveDays: number; alreadyCheckedIn: boolean } {
  const result = performDailyCheckIn(normalizePointsWallet(state.progress.pointsWallet), state.dayKey || getLocalDateKey());
  if (!result.alreadyCheckedIn) {
    const nextProgress: UserProgress = { ...state.progress, pointsWallet: result.nextWallet };
    setState({ progress: nextProgress });
    scheduleSaveProgress(nextProgress);
    showPointsToast(
      result.consecutiveDays > 1
        ? `签到成功 · 积分 +${result.awarded}（已连签 ${result.consecutiveDays} 天）`
        : `签到成功 · 积分 +${result.awarded}`
    );
  }
  return {
    awarded: result.awarded,
    consecutiveDays: result.consecutiveDays,
    alreadyCheckedIn: result.alreadyCheckedIn,
  };
}

export function handleUpdatePrefs(patch: Partial<UserPreferences>): void {
  const nextPrefs = sanitizeUnlockedPreferences({ ...state.prefs, ...patch });
  setState({ prefs: nextPrefs });
  scheduleSavePrefs(nextPrefs);
}

export function handleRouteToPlay(payload: Omit<ExternalLoadPayload, 'id'>): void {
  const originTab = state.activeTab !== 'play' ? state.activeTab : state.returnTab;
  setState({ externalLoad: { ...payload, id: Date.now() } });
  setActiveTab('play');
  if (originTab) setState({ returnTab: originTab });
}

export function handleTransferToStudy(payload: Omit<StudyLoadPayload, 'id'>): void {
  const originTab = state.activeTab !== 'opening' ? state.activeTab : state.returnTab;
  setState({ studyLoad: { ...payload, id: Date.now() } });
  setActiveTab('opening');
  if (originTab) setState({ returnTab: originTab });
}

export function handleChallengeSendToAnalysis(payload: {
  baseFen: string;
  movesIccs: string[];
  title?: string;
}): void {
  handleTransferToStudy({
    ...payload,
    title: payload.title || '专项特训拆解',
    autoRunReview: false,
  });
}

export function handleGoToPlayTab(): void {
  setActiveTab('play');
}

export function handleConsumeStudyLoad(): void {
  setState({ studyLoad: null });
}

export function openIncomingMbtiModal(code: string): void {
  const normalized = code.trim().toUpperCase();
  if (!/^[AD][TS][RC][FM]$/.test(normalized)) return;
  setState({ incomingMbtiCode: normalized });
}

export function clearIncomingMbtiModal(): void {
  setState({ incomingMbtiCode: null });
}

export function openIncomingAssessmentInvite(elo: number, rankName?: string): void {
  if (!Number.isFinite(elo)) return;
  const clampedElo = Math.max(800, Math.min(2600, Math.round(elo)));
  const resolvedRank = (rankName || '').trim() || getRankForElo(clampedElo).current.name;
  setState({ incomingAssessmentInvite: { elo: clampedElo, rankName: resolvedRank } });
}

export function clearIncomingAssessmentInvite(): void {
  if (!state.incomingAssessmentInvite) return;
  setState({ incomingAssessmentInvite: null });
}

export function handleIncomingDuelUrl(urlOrToken: string): void {
  const mbtiMatch = urlOrToken.trim().match(/^XQX1_MBTI_([A-Za-z]{4})$/i);
  if (mbtiMatch) {
    openIncomingMbtiModal(mbtiMatch[1]);
    return;
  }
  const duel = extractDuelFromTextOrUrl(urlOrToken);
  if (!duel) return;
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

function findDuplicateSavedGameIndex(
  games: SavedGameItem[],
  candidate: {
    cloudCatalogId?: string;
    baseFen: string;
    movesIccs: string[];
    pgnText?: string;
  }
): number {
  if (candidate.cloudCatalogId) {
    const byCatalog = games.findIndex(
      (g) => g.cloudCatalogId && g.cloudCatalogId === candidate.cloudCatalogId
    );
    if (byCatalog >= 0) return byCatalog;
  }
  const baseFenNorm = candidate.baseFen.trim();
  const movesKey = candidate.movesIccs.join(',');
  const pgnNorm = (candidate.pgnText || '').trim();
  return games.findIndex((g) => {
    if (g.baseFen.trim() !== baseFenNorm) return false;
    if (g.movesIccs.join(',') !== movesKey) return false;
    const existingPgn = (g.pgnText || '').trim();
    if (pgnNorm && existingPgn && pgnNorm !== existingPgn) return false;
    return true;
  });
}

export function findSavedGameMatch(
  games: SavedGameItem[],
  candidate: {
    cloudCatalogId?: string;
    baseFen: string;
    movesIccs: string[];
    pgnText?: string;
  }
): SavedGameItem | null {
  const idx = findDuplicateSavedGameIndex(games, candidate);
  return idx >= 0 ? games[idx] : null;
}

export function handleSaveGame(payload: {
  title: string;
  source?: SavedGameItem['source'];
  baseFen: string;
  movesIccs: string[];
  redName: string;
  blackName: string;
  pgnText?: string;
  starred?: boolean;
  cloudCatalogId?: string;
  category?: SavedGameItem['category'];
  event?: string;
  result?: SavedGameItem['result'];
  folderId?: string;
}): void {
  const existingIdx = findDuplicateSavedGameIndex(state.progress.savedGames, payload);
  const now = Date.now();
  let newItem: SavedGameItem;
  let candidateGames: SavedGameItem[];
  if (existingIdx >= 0) {
    const existing = state.progress.savedGames[existingIdx];
    newItem = {
      ...existing,
      title: payload.title || existing.title,
      source: payload.source || existing.source,
      baseFen: payload.baseFen,
      movesIccs: payload.movesIccs,
      redName: payload.redName || existing.redName,
      blackName: payload.blackName || existing.blackName,
      pgnText: payload.pgnText ?? existing.pgnText,
      starred: payload.starred !== undefined ? Boolean(payload.starred || existing.starred) : existing.starred,
      cloudCatalogId: payload.cloudCatalogId ?? existing.cloudCatalogId,
      category: payload.category ?? existing.category,
      event: payload.event ?? existing.event,
      result: payload.result ?? existing.result,
      folderId: payload.folderId ?? existing.folderId,
    };
    candidateGames = [
      newItem,
      ...state.progress.savedGames.filter((_, idx) => idx !== existingIdx),
    ];
  } else {
    newItem = {
      id: `game-${now}`,
      title: payload.title,
      source: payload.source || 'play',
      createdAt: now,
      baseFen: payload.baseFen,
      movesIccs: payload.movesIccs,
      redName: payload.redName,
      blackName: payload.blackName,
      pgnText: payload.pgnText,
      ...(payload.starred !== undefined ? { starred: payload.starred } : {}),
      ...(payload.cloudCatalogId ? { cloudCatalogId: payload.cloudCatalogId } : {}),
      ...(payload.category ? { category: payload.category } : {}),
      ...(payload.event ? { event: payload.event } : {}),
      ...(payload.result ? { result: payload.result } : {}),
      ...(payload.folderId ? { folderId: payload.folderId } : {}),
    };
    candidateGames = [newItem, ...state.progress.savedGames];
  }
  let nextProgress: UserProgress = {
    ...state.progress,
    savedGames: candidateGames,
  };
  if (candidateGames.length > MOBILE_MAX_SYNCED_GAMES) {
    // 复用移动端裁剪保护：星标棋谱优先保留，被挤出的条目在账本标记 archivedOnMobile，防止下次同步误删云端棋谱
    const trimmed = trimSyncedCollectionsForMobile({
      progress: nextProgress,
      ledger: loadSyncLedger(),
      maxGames: MOBILE_MAX_SYNCED_GAMES,
      maxMistakes: MOBILE_MAX_SYNCED_MISTAKES,
    });
    nextProgress = trimmed.nextProgress;
    if (trimmed.changed) {
      saveSyncLedger(trimmed.nextLedger);
    }
  }
  const saveSig = `${newItem.baseFen}|${newItem.movesIccs.join(',')}`;
  const dedupedRecent = state.recentGames.filter(
    (g) => `${g.baseFen}|${g.movesIccs.join(',')}` !== saveSig
  );
  const recentChanged = dedupedRecent.length !== state.recentGames.length;
  setState({
    progress: nextProgress,
    ...(recentChanged ? { recentGames: dedupedRecent } : {}),
  });
  if (recentChanged) {
    saveRecentGames(dedupedRecent);
  }
  scheduleSaveProgress(nextProgress);
}

export function handleRecordRecentGame(payload: {
  title: string;
  baseFen: string;
  movesIccs: string[];
  redName: string;
  blackName: string;
  result?: SavedGameItem['result'];
  event?: string;
}): void {
  if (!payload.movesIccs || payload.movesIccs.length < MIN_RECENT_ARCHIVE_PLIES) return;
  const sig = `${payload.baseFen}|${payload.movesIccs.join(',')}`;
  const deduped = state.recentGames.filter(
    (g) => `${g.baseFen}|${g.movesIccs.join(',')}` !== sig
  );
  const newItem: SavedGameItem = {
    id: `recent-${Date.now()}`,
    title: payload.title,
    source: 'play',
    createdAt: Date.now(),
    baseFen: payload.baseFen,
    movesIccs: payload.movesIccs,
    redName: payload.redName,
    blackName: payload.blackName,
    result: payload.result,
    event: payload.event || '最近对局',
  };
  const nextRecent = [newItem, ...deduped].slice(0, MOBILE_RECENT_GAMES_CAP);
  setState({ recentGames: nextRecent });
  saveRecentGames(nextRecent);
}

export function handlePromoteRecentGame(
  recentId: string,
  opts?: { starred?: boolean; folderId?: string; title?: string }
): SavedGameItem | null {
  const target = state.recentGames.find((g) => g.id === recentId);
  if (!target) return null;
  const existingIdx = findDuplicateSavedGameIndex(state.progress.savedGames, target);
  const now = Date.now();
  let promoted: SavedGameItem;
  let candidateGames: SavedGameItem[];
  if (existingIdx >= 0) {
    const existing = state.progress.savedGames[existingIdx];
    promoted = {
      ...existing,
      title: opts?.title?.trim() || existing.title || target.title,
      starred: opts?.starred ? true : Boolean(existing.starred || target.starred),
      folderId: opts?.folderId || existing.folderId || target.folderId,
      category: existing.category || 'saved',
    };
    candidateGames = [
      promoted,
      ...state.progress.savedGames.filter((_, idx) => idx !== existingIdx),
    ];
  } else {
    promoted = {
      ...target,
      id: `game-${now}`,
      title: opts?.title?.trim() || target.title,
      starred: opts?.starred ? true : target.starred,
      folderId: opts?.folderId || target.folderId,
      category: 'saved',
    };
    candidateGames = [promoted, ...state.progress.savedGames];
  }
  let nextProgress: UserProgress = {
    ...state.progress,
    savedGames: candidateGames,
  };
  if (candidateGames.length > MOBILE_MAX_SYNCED_GAMES) {
    const trimmed = trimSyncedCollectionsForMobile({
      progress: nextProgress,
      ledger: loadSyncLedger(),
      maxGames: MOBILE_MAX_SYNCED_GAMES,
      maxMistakes: MOBILE_MAX_SYNCED_MISTAKES,
    });
    nextProgress = trimmed.nextProgress;
    if (trimmed.changed) {
      saveSyncLedger(trimmed.nextLedger);
    }
  }
  const nextRecent = state.recentGames.filter((g) => g.id !== recentId);
  setState({ progress: nextProgress, recentGames: nextRecent });
  saveRecentGames(nextRecent);
  scheduleSaveProgress(nextProgress);
  return promoted;
}

export async function hydrateSavedGame(gameId: string): Promise<SavedGameItem | null> {
  const existing = state.progress.savedGames.find((g) => g.id === gameId);
  if (!existing) return null;
  if (!existing.needsHydration) return existing;
  if (!state.accountSession.isLoggedIn || !getStoredAccessToken() || !onlineState) {
    return null;
  }
  const epoch = authEpoch;
  const rec = await fetchSyncRecord('game', gameId);
  if (epoch !== authEpoch) return null;
  const ledger = loadSyncLedger();
  const merged = mergePulledRecords({
    ledger,
    records: [rec],
    nextCursor: ledger.cursor,
    progress: state.progress,
    prefs: state.prefs,
    isSummary: false,
    maxGames: MOBILE_MAX_SYNCED_GAMES,
    maxMistakes: MOBILE_MAX_SYNCED_MISTAKES,
  });
  saveSyncLedger(merged.nextLedger);
  if (merged.changedProgress) {
    setState({ progress: merged.nextProgress });
    scheduleSaveProgressLocalOnly(merged.nextProgress);
  }
  const hydrated = merged.nextProgress.savedGames.find((g) => g.id === gameId) ?? null;
  return hydrated;
}

export function handleDeleteRecentGame(recentId: string): void {
  const nextRecent = state.recentGames.filter((g) => g.id !== recentId);
  setState({ recentGames: nextRecent });
  saveRecentGames(nextRecent);
}

export function handleDeleteSavedGame(id: string): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    savedGames: state.progress.savedGames.filter((g) => g.id !== id),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress, { immediate: true, syncDelayMs: 300 });
}

export function handleRenameSavedGame(id: string, title: string): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    savedGames: state.progress.savedGames.map((g) => (g.id === id ? { ...g, title } : g)),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleMasterTactic(tacticId: string, attempts: number): void {
  const map = state.progress.masteredTactics || {};
  const existing = map[tacticId];
  const nextProgress: UserProgress = {
    ...state.progress,
    masteredTactics: {
      ...map,
      [tacticId]: {
        solvedAt: Date.now(),
        attempts: existing ? Math.min(existing.attempts, attempts) : attempts,
      },
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress, { immediate: true, syncDelayMs: 500 });
  awardProgressPoints({
    action: 'tactic_first',
    title: '首通基本杀法',
    amount: POINTS_CONFIG.MILESTONE_REWARDS.tactic_first,
    idempotencyKey: `tactic_first:${tacticId}`,
  });
  awardDailyPuzzleTask();
}

export function handleClearEndgame(endgameId: string, steps: number): void {
  const map = state.progress.endgameClears || {};
  const existing = map[endgameId];
  const nextProgress: UserProgress = {
    ...state.progress,
    endgameClears: {
      ...map,
      [endgameId]: {
        bestSteps: existing ? Math.min(existing.bestSteps, steps) : steps,
        clearedAt: Date.now(),
      },
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress, { immediate: true, syncDelayMs: 500 });
  awardProgressPoints({
    action: 'endgame_first',
    title: '首破实用残局定式',
    amount: POINTS_CONFIG.MILESTONE_REWARDS.endgame_first,
    idempotencyKey: `endgame_first:${endgameId}`,
  });
  awardDailyPuzzleTask();
}

export function handleClearBlindfold(drillId: string, attempts: number): void {
  const map = state.progress.blindfoldCleared || {};
  const existing = map[drillId];
  const nextProgress: UserProgress = {
    ...state.progress,
    blindfoldCleared: {
      ...map,
      [drillId]: {
        clearedAt: Date.now(),
        attempts: existing ? Math.min(existing.attempts, attempts) : attempts,
      },
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress, { immediate: true, syncDelayMs: 500 });
  awardProgressPoints({
    action: 'blindfold_first',
    title: '完成盲棋读谱心算',
    amount: POINTS_CONFIG.MILESTONE_REWARDS.blindfold_first,
    idempotencyKey: `blindfold_first:${drillId}`,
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
        // 满 3 轮巩固后自动进入「已掌握」长期归档，不再重复弹出为待巩固
        const intervalMs =
          nextBox >= 3 ? 3650 * dayMs : intervals[Math.max(0, nextBox - 1)] ?? 3 * dayMs;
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
    awardProgressPoints({
      action: 'daily_mistake',
      title: '每日错题复盘',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_mistake,
      idempotencyKey: `daily_mistake:${state.dayKey || getLocalDateKey()}`,
      dailyTaskId: 'daily_mistake',
    });
  }
}

export function handleDeleteMistake(id: string): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    mistakeBook: state.progress.mistakeBook.filter((m) => m.id !== id),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

/** 一键清理已掌握错题（满 3 轮巩固 = 已归档），不可恢复 */
export function handleClearMasteredMistakes(): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    mistakeBook: state.progress.mistakeBook.filter((m) => !isMasteredMistake(m)),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

const MISTAKE_SPARRING_LADDER: DifficultyLevel[] = [
  'am-1',
  'am-2',
  'am-3',
  'am-4',
  'am-5',
  'am-6',
  'am-7',
  'am-8',
  'am-9',
  'pro-1',
  'pro-2',
  'pro-3',
];

/**
 * 错题微实战「可选加练」结果。
 * 走出正着时巩固已即时成立（handleReviewMistakeOutcome），此处只负责难度信号：
 * 加练被反杀 → 难度覆盖逐级上调（下次复测引擎更强）；
 * 稳守成功 → 清除覆盖，回落到棋力基线难度。
 */
export function handleMistakeSparringOutcome(
  id: string,
  survived: boolean,
  usedDifficulty?: DifficultyLevel
): void {
  if (!id) return;
  const cur = state.progress;
  const nextProgress: UserProgress = {
    ...cur,
    mistakeBook: cur.mistakeBook.map((m) => {
      if (m.id !== id) return m;
      if (survived) {
        if (m.sparringDifficulty == null) return m;
        const { sparringDifficulty: _cleared, ...rest } = m;
        return rest as MistakePuzzleItem;
      }
      const base = usedDifficulty ?? m.sparringDifficulty;
      if (!base) return m;
      const idx = MISTAKE_SPARRING_LADDER.indexOf(base);
      if (idx < 0 || idx >= MISTAKE_SPARRING_LADDER.length - 1) return m;
      return { ...m, sparringDifficulty: MISTAKE_SPARRING_LADDER[idx + 1] };
    }),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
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

let pointsToastTimer: ReturnType<typeof setTimeout> | null = null;

export function showPointsToast(text: string): void {
  if (!text) return;
  showWeappToast(text, 2400);
  const id = Date.now();
  setState({ pointsToast: { id, text } });
  if (pointsToastTimer) clearTimeout(pointsToastTimer);
  pointsToastTimer = setTimeout(() => {
    if (state.pointsToast?.id === id) {
      setState({ pointsToast: null });
    }
    pointsToastTimer = null;
  }, 2600);
}

export function openPointsInsufficientPrompt(prompt: PointsInsufficientPrompt): void {
  setState({ pointsInsufficientPrompt: prompt });
}

export function closePointsInsufficientPrompt(): void {
  if (!state.pointsInsufficientPrompt) return;
  setState({ pointsInsufficientPrompt: null });
}

function awardProgressPoints(params: {
  action: Parameters<typeof grantIdempotentReward>[1]['action'];
  title: string;
  amount: number;
  idempotencyKey: string;
  dailyTaskId?: 'daily_play' | 'daily_puzzle' | 'daily_mistake';
}): void {
  const today = state.dayKey || getLocalDateKey();
  const granted = grantIdempotentReward(normalizePointsWallet(state.progress.pointsWallet, false, today), params);
  if (!granted.granted) return;
  const nextProgress: UserProgress = { ...state.progress, pointsWallet: granted.nextWallet };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
  showPointsToast(`${params.title} · 积分 +${granted.amount}`);
}

function awardDailyPuzzleTask(): void {
  const today = state.dayKey || getLocalDateKey();
  awardProgressPoints({
    action: 'daily_puzzle',
    title: '每日专题闯关任务',
    amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_puzzle,
    idempotencyKey: `daily_puzzle:${today}`,
    dailyTaskId: 'daily_puzzle',
  });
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
    awardProgressPoints({
      action: 'rank_promotion',
      title: `段位晋升「${res.promotedTo.name}」`,
      amount: POINTS_CONFIG.MILESTONE_REWARDS.rank_promotion,
      idempotencyKey: `rank_promotion:${res.promotedTo.id}`,
    });
  }
  return { delta: res.delta, promotedTo: res.promotedTo };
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
  scheduleSaveProgress(nextProgress, { immediate: true, syncDelayMs: 500 });
}

export function handleUpdateStyleProfile(nextStyle: ChessStyleProfile): void {
  const nextProgress: UserProgress = { ...state.progress, styleProfile: nextStyle };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress, { immediate: true, syncDelayMs: 500 });
}

export function handleClearAntiTrap(scenarioId: string, rounds: number): void {
  const map = state.progress.antiTrapClears || {};
  const nextProgress: UserProgress = {
    ...state.progress,
    antiTrapClears: {
      ...map,
      [scenarioId]: { clearedAt: Date.now(), rounds: Math.max(1, rounds) },
    },
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress, { immediate: true, syncDelayMs: 500 });
  awardProgressPoints({
    action: 'opening_first',
    title: '首破防飞刀陷阱专题',
    amount: POINTS_CONFIG.MILESTONE_REWARDS.opening_first,
    idempotencyKey: `anti_trap_first:${scenarioId}`,
  });
  awardDailyPuzzleTask();
}

export function handleApplyQuickAssessment(
  outcome: QuickAssessmentOutcome,
  missedMistakes: MistakePuzzleItem[]
): void {
  const prevRank = state.progress.rankProfile;
  const hasCompletedBefore = Boolean(prevRank.quickAssessmentCompletedAt);
  const hasRankedGames = prevRank.rankedGames > 0;
  let nextElo = prevRank.elo;
  let nextDelta = prevRank.lastDelta;
  if (!hasRankedGames) {
    nextElo = outcome.calibratedElo;
    nextDelta = nextElo - prevRank.elo;
  } else if (!hasCompletedBefore && outcome.calibratedElo > prevRank.elo) {
    nextElo = outcome.calibratedElo;
    nextDelta = nextElo - prevRank.elo;
  }
  const existingIds = new Set(state.progress.mistakeBook.map((item) => item.id));
  const freshMistakes = missedMistakes.filter((item) => !existingIds.has(item.id));
  const nextProgress: UserProgress = {
    ...state.progress,
    rankProfile: {
      ...prevRank,
      elo: nextElo,
      peakElo: Math.max(prevRank.peakElo, nextElo),
      lastDelta: nextDelta,
      quickAssessmentCompletedAt: Date.now(),
      quickAssessmentBestScore: Math.max(prevRank.quickAssessmentBestScore || 0, outcome.correctCount),
      quickAssessmentLastElo: outcome.calibratedElo,
    },
    mistakeBook: [...freshMistakes, ...state.progress.mistakeBook].slice(0, 80),
    onboardingTriageCompleted: true,
  };
  setState({ progress: nextProgress });
  // 3 分钟快测定级结果立即同步落盘并尽快触发云同步，避免测完即退出/切后台丢失定级
  scheduleSaveProgress(nextProgress, { immediate: true, syncDelayMs: 300 });
}

let lastRatedExamCamp: Camp | null = null;

export function handleStartRatedExam(): void {
  const { rankProfile } = state.progress;
  const { promotionReadyTierId } = rankProfile;
  const rankInfo = getRankForElo(rankProfile.elo);
  const tier = rankInfo.current;
  const isPromotionTrial = Boolean(promotionReadyTierId && rankInfo.next?.id === promotionReadyTierId);
  // 晋级守关赛真正派出目标段位考官把关，常规评测匹配当前段位考官
  const recDiff =
    isPromotionTrial && rankInfo.next
      ? rankInfo.next.recommendedDifficulty
      : tier.recommendedDifficulty;
  const examiner = AI_PROFILE_MAP[recDiff];
  const humanCamp: Camp =
    lastRatedExamCamp === null
      ? Math.random() < 0.5
        ? 'red'
        : 'black'
      : lastRatedExamCamp === 'red'
      ? 'black'
      : 'red';
  lastRatedExamCamp = humanCamp;
  const examinerName = isPromotionTrial
    ? `晋级守关 · ${rankInfo.next?.name ?? '冲段'}`
    : `${tier.name}考官 · ${examiner?.elo ?? 1400}`;
  handleUpdatePrefs({ difficulty: recDiff });
  handleRouteToPlay({
    baseFen: STANDARD_FEN,
    movesIccs: [],
    opponentMode: 'ai',
    handicap: 'none',
    difficulty: recDiff,
    humanCamp,
    isPromotionTrial,
    isRatedExam: true,
    redName: humanCamp === 'red' ? '我方（红）' : examinerName,
    blackName: humanCamp === 'black' ? '我方（黑）' : examinerName,
  });
}

export function handleStartEscortMatch(): void {
  handleRouteToPlay({
    baseFen: STANDARD_FEN,
    movesIccs: [],
    opponentMode: 'ai',
    handicap: 'double-horse',
    difficulty: 'am-1',
    humanCamp: 'red',
    escortMode: true,
    enableBlunderGuard: true,
    redName: '我方（红）',
    blackName: '电脑 · 业余1级',
  });
}

export function handleToggleStarSavedGame(id: string): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    savedGames: state.progress.savedGames.map((game) =>
      game.id === id ? { ...game, starred: !game.starred } : game
    ),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleCreateArchiveFolder(name: string): void {
  const folder: CustomArchiveFolder = { id: `folder-${Date.now()}`, name, createdAt: Date.now() };
  const nextProgress: UserProgress = {
    ...state.progress,
    customArchiveFolders: [folder, ...(state.progress.customArchiveFolders || [])].slice(0, 40),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleDeleteArchiveFolder(folderId: string): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    customArchiveFolders: (state.progress.customArchiveFolders || []).filter((folder) => folder.id !== folderId),
    savedGames: state.progress.savedGames.map((game) =>
      game.folderId === folderId ? { ...game, folderId: undefined } : game
    ),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function handleAssignGameFolder(gameId: string, folderId: string | null | undefined): void {
  const nextProgress: UserProgress = {
    ...state.progress,
    savedGames: state.progress.savedGames.map((game) =>
      game.id === gameId ? { ...game, folderId: folderId || undefined } : game
    ),
  };
  setState({ progress: nextProgress });
  scheduleSaveProgress(nextProgress);
}

export function setHandoffPayload(payload: DesktopHandoffPayload | null): void {
  setState({ handoffPayload: payload });
}

let studyHandoffGetter: (() => DesktopHandoffPayload) | null = null;
let studioHandoffGetter: (() => DesktopHandoffPayload) | null = null;

export function handleSyncStudyHandoff(getter: () => DesktopHandoffPayload): void {
  studyHandoffGetter = getter;
}

export function handleSyncStudioHandoff(getter: () => DesktopHandoffPayload): void {
  studioHandoffGetter = getter;
}

export function handleTriggerTopDesktopHandoff(): void {
  if (state.activeTab === 'opening' && studyHandoffGetter) {
    setHandoffPayload(studyHandoffGetter());
    return;
  }
  if (state.activeTab === 'studio' && studioHandoffGetter) {
    setHandoffPayload(studioHandoffGetter());
    return;
  }
  setHandoffPayload({
    title: '象棋X 当前棋局',
    baseFen: STANDARD_FEN,
    currentFen: STANDARD_FEN,
    movesIccs: [],
    currentPly: 0,
    flipped: false,
    redName: '红方',
    blackName: '黑方',
    branchCount: 1,
    annotationCount: 0,
    pgnText: '',
  });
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

const WEAPP_SILENT_LOGIN_OPTOUT_KEY = 'xiangqix_weapp_silent_optout_v1';
let silentWeappRestoreAttempted = false;

function setWeappSilentLoginOptOut(optOut: boolean): void {
  try {
    const s = getCoreStorage();
    if (optOut) {
      s.setItem(WEAPP_SILENT_LOGIN_OPTOUT_KEY, '1');
    } else {
      s.removeItem(WEAPP_SILENT_LOGIN_OPTOUT_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

function isWeappSilentLoginOptedOut(): boolean {
  try {
    return getCoreStorage().getItem(WEAPP_SILENT_LOGIN_OPTOUT_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * 微信小程序冷启动静默恢复已注册老用户登录态（清缓存/删小程序重进/换机后自动找回段位与棋谱）。
 * 显式点击「退出登录」后会写入 opt-out 标记避免立刻重新登回；手动登录成功后自动清除。
 */
export async function attemptSilentWeappLogin(): Promise<boolean> {
  if (process.env.TARO_ENV !== 'weapp') return false;
  if (silentWeappRestoreAttempted) return false;
  if (state.accountSession.isLoggedIn || getStoredAccessToken()) return false;
  if (!onlineState || isWeappSilentLoginOptedOut()) return false;
  silentWeappRestoreAttempted = true;

  const epochAtStart = authEpoch;
  const auth = await silentLoginWithWeappCode();
  if (!auth || epochAtStart !== authEpoch || state.accountSession.isLoggedIn) {
    return false;
  }

  authEpoch += 1;
  const prevLedger = loadSyncLedger();
  if (prevLedger.userId && prevLedger.userId !== auth.user.userId) {
    clearSyncLedger();
  }
  const ledger =
    prevLedger.userId === auth.user.userId
      ? prevLedger
      : { ...loadSyncLedger(), userId: auth.user.userId };
  ledger.userId = auth.user.userId;
  saveSyncLedger(ledger);

  const nextSession = buildAccountSessionFromAuth(
    state.accountSession,
    auth,
    'weapp',
    auth.user.nickname || '微信棋友'
  );
  setState({
    accountSession: nextSession,
    cloudSyncError: null,
  });
  scheduleSaveSession(nextSession);

  void handleRefreshCloudState();
  flushPendingWeappSubscriptionsIfWeapp();
  void flushPendingReferralCode();
  handleTriggerSync();
  return true;
}

export function handleLoginSuccess(payload: {
  authMethod: AccountAuthMethod;
  rawIdentifier: string;
  auth: AuthResponse;
  nickname?: string;
}): void {
  authEpoch += 1;
  setWeappSilentLoginOptOut(false);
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
  flushPendingWeappSubscriptionsIfWeapp();
  void flushPendingReferralCode();
  handleTriggerSync();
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
      ...(prev.profile || {
        uid: profile.userId,
        nickname: profile.nickname,
        sealChar: '棋',
        authMethod: 'weapp' as const,
        identifierMask: '',
        createdAt: profile.createdAt || Date.now(),
      }),
      ...(prev.profile?.authMethod === 'email'
        ? { identifierMask: maskIdentifier('email', email) }
        : {}),
      providers: nextProviders,
      // 绑定/换绑成功后，用服务端返回的权威掩码邮箱回填，供「找回邮箱」卡片直接展示。
      maskedEmail: profile.maskedEmail || maskIdentifier('email', email),
    },
  };
  setState({ accountSession: nextSession });
  scheduleSaveSession(nextSession);
}

export async function handleBindApple(): Promise<void> {
  const profile = await bindApple();
  const prev = state.accountSession;
  const nextProviders =
    profile.providers && profile.providers.length > 0
      ? profile.providers
      : Array.from(new Set([...(prev.profile?.providers || []), 'apple']));
  const nextSession: AccountSessionState = {
    ...prev,
    profile: {
      ...(prev.profile || {
        uid: profile.userId,
        nickname: profile.nickname,
        sealChar: '棋',
        authMethod: 'apple' as const,
        identifierMask: 'Apple 账号登录',
        createdAt: profile.createdAt || Date.now(),
      }),
      providers: nextProviders,
      ...(profile.maskedEmail !== undefined ? { maskedEmail: profile.maskedEmail } : {}),
    },
  };
  setState({ accountSession: nextSession });
  scheduleSaveSession(nextSession);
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

export async function handleRefreshCloudState(): Promise<void> {
  if (!onlineState || !getStoredAccessToken() || !state.accountSession.isLoggedIn) return;
  const reqEpoch = authEpoch;
  try {
    const [entRes, devsRes, meRes] = await Promise.allSettled([
      fetchRemoteEntitlements(),
      fetchRemoteDevices(),
      fetchRemoteMe(),
    ]);
    if (reqEpoch !== authEpoch || !state.accountSession.isLoggedIn) return;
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
      // maskedEmail 让「已绑定」状态也能直接显示具体邮箱号（而非仅「已绑定」）。
      const remoteMaskedEmail = meRes.value.maskedEmail;
      nextSession = {
        ...nextSession,
        profile: {
          ...nextSession.profile,
          nickname: nick,
          // 云端返回数组时始终覆盖（含 []），避免本地残留过期的「已绑定」状态。
          ...(Array.isArray(remoteProviders) ? { providers: remoteProviders } : {}),
          // 云端明确返回（含 null，表示未绑定）时覆盖，避免残留旧邮箱号。
          ...(remoteMaskedEmail !== undefined
            ? { maskedEmail: remoteMaskedEmail }
            : {}),
        },
      };
    }
    setActiveWeappShareReferralCode(nextEntitlements?.referralCode);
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
  if (syncInFlight) {
    syncRescheduleNeeded = true;
    return;
  }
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

  syncInFlight = true;
  const syncEpoch = authEpoch;
  try {
    let ledger = loadSyncLedger();
    if (state.accountSession.profile?.uid && ledger.userId !== state.accountSession.profile.uid) {
      ledger = { ...ledger, userId: state.accountSession.profile.uid };
    }
    let curProgress = state.progress;
    let curPrefs = state.prefs;
    let pulledProgressChanged = false;
    let pulledPrefsChanged = false;
    let totalConflicts = 0;
    let totalQuotaRejected = 0;
    const syncPrefs = state.accountSession.sync.syncPrefsToCloud;

    const isWeapp = process.env.TARO_ENV === 'weapp';
    const pullMode = isWeapp ? 'summary' : 'full';
    const pullPageSize = isWeapp ? 50 : 50;
    const pageYieldMs = isWeapp ? 50 : 30;
    let pullHasMore = false;

    const runPushPhase = async (): Promise<boolean> => {
      let lastBatchSig = '';
      for (let round = 0; round < 4; round++) {
        const batch = buildPendingMutations({
          ledger,
          progress: curProgress,
          prefs: curPrefs,
        });
        const filteredMutations = syncPrefs
          ? batch.mutations
          : batch.mutations.filter((m) => m.entityType !== 'pref');
        if (filteredMutations.length === 0) break;

        const batchSig = filteredMutations
          .map((m) => `${m.entityType}:${m.entityId}:${batch.candidateHashes[`${m.entityType}:${m.entityId}`] ?? ''}`)
          .join('|');
        if (batchSig === lastBatchSig) break;
        lastBatchSig = batchSig;

        const pushResp = await pushSyncMutations(filteredMutations);
        if (syncEpoch !== authEpoch) return false;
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
            maxGames: MOBILE_MAX_SYNCED_GAMES,
            maxMistakes: MOBILE_MAX_SYNCED_MISTAKES,
          });
          ledger = mergedExtra.nextLedger;
          if (mergedExtra.changedProgress) {
            curProgress = mergedExtra.nextProgress;
            pulledProgressChanged = true;
          }
          if (syncPrefs && mergedExtra.changedPrefs) {
            curPrefs = mergedExtra.nextPrefs;
            pulledPrefsChanged = true;
          }
        }

        if (pushOut.pushedCount === 0 && pushOut.conflictCount === 0) {
          break;
        }
      }
      return true;
    };

    const runPullPhase = async (): Promise<boolean> => {
      // 小程序启用服务端 summary 摘要拉取，大幅降低首登流量与 PGN 解析开销；点开单局时由 hydrateSavedGame 按需水合
      for (let page = 0; page < 6; page++) {
        const prevCursor = ledger.cursor;
        const pullResp = await pullSyncRecords(prevCursor, pullPageSize, pullMode);
        if (syncEpoch !== authEpoch) return false;
        const pulled = mergePulledRecords({
          ledger,
          records: pullResp.records,
          nextCursor: pullResp.nextCursor,
          progress: curProgress,
          prefs: curPrefs,
          isSummary: isWeapp,
          maxGames: MOBILE_MAX_SYNCED_GAMES,
          maxMistakes: MOBILE_MAX_SYNCED_MISTAKES,
        });
        ledger = pulled.nextLedger;
        if (pulled.changedProgress) {
          curProgress = pulled.nextProgress;
          pulledProgressChanged = true;
        }
        if (syncPrefs && pulled.changedPrefs) {
          curPrefs = pulled.nextPrefs;
          pulledPrefsChanged = true;
        }
        pullHasMore = Boolean(pullResp.hasMore && pullResp.nextCursor > prevCursor);
        if (!pullHasMore) break;
        await new Promise<void>((resolve) => setTimeout(resolve, pageYieldMs));
      }
      return true;
    };

    // 始终先 Pull 抵达云端尾部（!pullHasMore）再 Push：
    // 1) 修复清缓存/新设备首登且云端记录 >120 条时，第 1 轮拉取推进 cursor>0 后，第 2 轮误判为非首登而抢先 Push 默认空档案覆盖云端定级（kv:mobile_progress_v1）；
    // 2) 多端并发训练/快测时，先拉取并无损合并云端进度，再推送合并后的超集，避免 LWW 反向覆盖。
    if (!(await runPullPhase())) return;
    if (pullHasMore) {
      syncRescheduleNeeded = true;
    } else {
      ledger = { ...ledger, bootstrapCompleted: true };
      if (!(await runPushPhase())) return;
    }

    // 若同步在途期间本地完成了快测/杀法/残局/防飞刀/盲棋/新手课/棋风测评，写回前与最新 state.progress 二次无损合并
    if (pulledProgressChanged) {
      const liveProgress = state.progress;
      const reconciled = mergeMobileTrainingProgress(curProgress, liveProgress);
      const liveMistakeIds = new Set(reconciled.mistakeBook.map((m) => m.id));
      const newLocalMistakes = liveProgress.mistakeBook.filter((m) => !liveMistakeIds.has(m.id));
      curProgress = {
        ...reconciled,
        rankProfile: mergeRankProfiles(liveProgress.rankProfile, curProgress.rankProfile),
        ...(newLocalMistakes.length > 0
          ? { mistakeBook: [...newLocalMistakes, ...reconciled.mistakeBook].slice(0, 80) }
          : {}),
      };
    }

    saveSyncLedger(ledger);
    if (pulledProgressChanged) {
      scheduleSaveProgressLocalOnly(curProgress);
    }
    if (pulledPrefsChanged) {
      scheduleSavePrefs(curPrefs);
      syncThemeToDom(curPrefs);
    }

    const [ent, devs] = pullHasMore
      ? ([state.cloudEntitlements, []] as const)
      : await Promise.all([
          fetchRemoteEntitlements().catch(() => state.cloudEntitlements),
          fetchRemoteDevices().catch(() => []),
        ]);
    if (syncEpoch !== authEpoch) return;

    const finalProgress = pulledProgressChanged ? curProgress : state.progress;
    const finalPrefs = pulledPrefsChanged ? curPrefs : state.prefs;
    const needsDirtyRecheck =
      pulledProgressChanged || pulledPrefsChanged || totalQuotaRejected > 0 || totalConflicts > 0;
    const remainingDirty = needsDirtyRecheck
      ? buildPendingMutations({
          ledger,
          progress: finalProgress,
          prefs: finalPrefs,
        }).mutations.length
      : 0;

    const nextSession: AccountSessionState = {
      ...state.accountSession,
      sync: {
        ...state.accountSession.sync,
        status: pullHasMore ? 'syncing' : 'synced',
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
      ...(pulledProgressChanged ? { progress: curProgress } : {}),
      ...(pulledPrefsChanged ? { prefs: curPrefs } : {}),
      accountSession: nextSession,
      cloudEntitlements: ent,
      cloudSyncError: noticeErr,
    });
    scheduleSaveSession(nextSession);
  } catch (err) {
    if (syncEpoch !== authEpoch) return;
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
  } finally {
    syncInFlight = false;
    if (syncRescheduleNeeded) {
      syncRescheduleNeeded = false;
      if (syncEpoch === authEpoch && state.accountSession.isLoggedIn) {
        scheduleAutoCloudSync(600);
      }
    }
  }
}

export function scheduleAutoCloudSync(delayMs = 2500): void {
  if (!state.accountSession.isLoggedIn || !onlineState || !getStoredAccessToken()) return;
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    autoSyncTimer = null;
    void runRealCloudSync();
  }, delayMs);
}

export function handleTriggerSync(): void {
  if (!state.accountSession.isLoggedIn) return;
  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
    autoSyncTimer = null;
  }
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

// 全局监听云端会话失效（如被其他设备顶号下线 / 会话被撤销），彻底消除“僵尸伪登录态”
subscribeAuthInvalidated((reason) => {
  authEpoch += 1;
  if (!state.accountSession.isLoggedIn) return;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
    autoSyncTimer = null;
  }
  syncRescheduleNeeded = false;
  const nextSession: AccountSessionState = {
    ...state.accountSession,
    isLoggedIn: false,
    profile: null,
    sync: {
      ...state.accountSession.sync,
      status: 'idle',
      devices: [],
    },
  };
  const notice =
    reason === 'account_disabled'
      ? '账号状态异常，已退出云端登录（本地棋谱仍安全保留）'
      : '当前设备登录状态已失效或已在其他设备下线，请重新登录（本地棋谱已安全保留）';
  setState({
    accountSession: nextSession,
    cloudEntitlements: null,
    cloudSyncError: notice,
  });
  saveAccountSession(nextSession);
});

export function handleRemoveDevice(sessionIdOrDeviceId: string): void {
  const prevSession = state.accountSession;
  const nextSession: AccountSessionState = {
    ...prevSession,
    sync: {
      ...prevSession.sync,
      devices: prevSession.sync.devices.filter(
        (d) => d.id !== sessionIdOrDeviceId || d.isCurrent
      ),
    },
  };
  setState({ accountSession: nextSession, cloudSyncError: null });
  scheduleSaveSession(nextSession);

  if (onlineState && getStoredAccessToken()) {
    void revokeRemoteDevice(sessionIdOrDeviceId)
      .then(() => handleRefreshCloudState())
      .catch((err) => {
        // 移除失败时回滚本地列表，避免误以为已踢出
        setState({
          accountSession: prevSession,
          cloudSyncError: err instanceof Error ? err.message : '移除设备失败，请重试',
        });
        scheduleSaveSession(prevSession);
      });
  }
}

const PENDING_REFERRAL_STORAGE_KEY = 'xiangqix:pending_referral_code:v1';
const REFERRAL_CODE_PATTERN = /^[A-Za-z0-9_-]{4,32}$/;

/**
 * 捕获落地链接或微信小程序 URL Link 带来的邀请码（?ref=REF-XXXX）。
 * 若当前已登录则立即静默尝试绑定；未登录时暂存，待登录成功后自动兑换并清理。
 */
export function capturePendingReferralCode(raw?: string | null): void {
  const clean = (raw || '').trim();
  if (!clean || !REFERRAL_CODE_PATTERN.test(clean)) return;
  try {
    getCoreStorage().setItem(PENDING_REFERRAL_STORAGE_KEY, clean);
  } catch {
    // ignore storage failures
  }
  if (state.accountSession.isLoggedIn) {
    void flushPendingReferralCode();
  }
}

export async function flushPendingReferralCode(): Promise<void> {
  if (!state.accountSession.isLoggedIn) return;
  let code: string | null = null;
  try {
    code = getCoreStorage().getItem(PENDING_REFERRAL_STORAGE_KEY);
    if (code) {
      getCoreStorage().removeItem(PENDING_REFERRAL_STORAGE_KEY);
    }
  } catch {
    return;
  }
  const clean = (code || '').trim();
  if (!clean || !REFERRAL_CODE_PATTERN.test(clean)) return;
  try {
    await redeemMembershipCode(clean);
    await handleRefreshCloudState();
  } catch {
    // 静默忽略已绑定、自邀或过期等常见错误，不打扰棋盘体验
  }
}

export async function handleRedeemCode(code: string): Promise<RedeemResponse> {
  const res = await redeemMembershipCode(code);
  await handleRefreshCloudState();
  return res;
}

export function handleLogout(): void {
  authEpoch += 1;
  setActiveWeappShareReferralCode(null);
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
    autoSyncTimer = null;
  }
  if (progressSaveTimer) {
    clearTimeout(progressSaveTimer);
    progressSaveTimer = null;
  }
  if (prefsSaveTimer) {
    clearTimeout(prefsSaveTimer);
    prefsSaveTimer = null;
  }
  if (sessionSaveTimer) {
    clearTimeout(sessionSaveTimer);
    sessionSaveTimer = null;
  }
  // 退出前先把本地最新进度与偏好同步落盘，防止刚完成的快测定级在异步队列中丢失
  saveProgress(state.progress);
  savePreferences(state.prefs);

  syncRescheduleNeeded = false;
  const snapshotAccessToken = getStoredAccessToken();
  const snapshotRefreshToken = getStoredRefreshToken();
  const hadPendingSync =
    onlineState &&
    state.accountSession.isLoggedIn &&
    state.accountSession.sync.pendingChangesCount > 0 &&
    Boolean(snapshotAccessToken);
  const logoutLedger = loadSyncLedger();
  const allowLogoutKvPush =
    logoutLedger.bootstrapCompleted !== false ||
    Boolean(state.progress.rankProfile.quickAssessmentCompletedAt) ||
    state.progress.rankProfile.rankedGames > 0;
  const pendingMutations = hadPendingSync
    ? buildPendingMutations({
        ledger: logoutLedger,
        progress: state.progress,
        prefs: state.prefs,
      }).mutations.filter((m) => {
        if (!state.accountSession.sync.syncPrefsToCloud && m.entityType === 'pref') return false;
        if (!allowLogoutKvPush && (m.entityType === 'kv' || m.entityType === 'pref')) return false;
        return true;
      })
    : [];

  // 先清理本地凭据与账本保证 UI 立即退出，并标记主动登出避免下次启动立刻静默登回
  setWeappSilentLoginOptOut(true);
  clearAuthToken();
  clearSyncLedger();
  void (async () => {
    if (pendingMutations.length > 0 && snapshotAccessToken) {
      try {
        await pushSyncMutationsWithToken(pendingMutations, snapshotAccessToken);
      } catch {
        // 补推失败不阻塞登出吊销
      }
    }
    await logoutRemoteAccount(false, {
      accessToken: snapshotAccessToken,
      refreshToken: snapshotRefreshToken,
    });
  })();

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
  saveAccountSession(nextSession);
}

export async function handleDeleteAccount(options?: {
  clearLocalData?: boolean;
}): Promise<void> {
  if (!state.accountSession.isLoggedIn || (!getStoredAccessToken() && !getStoredRefreshToken())) {
    throw new Error('当前未登录云端账号');
  }

  authEpoch += 1;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
    autoSyncTimer = null;
  }
  syncRescheduleNeeded = false;

  await deleteRemoteAccount();
  authEpoch += 1;

  if (progressSaveTimer) {
    clearTimeout(progressSaveTimer);
    progressSaveTimer = null;
  }
  if (sessionSaveTimer) {
    clearTimeout(sessionSaveTimer);
    sessionSaveTimer = null;
  }

  clearAuthToken();
  clearSyncLedger();

  const nextSession = createDefaultAccountSession();
  saveAccountSession(nextSession);
  const nextProgress = options?.clearLocalData ? clearLocalProgress() : undefined;
  if (options?.clearLocalData) {
    try {
      getCoreStorage().removeItem(RECENT_GAMES_STORAGE_KEY);
    } catch {
      // ignore storage cleanup errors
    }
  }

  setState({
    ...(nextProgress ? { progress: nextProgress, recentGames: [] } : {}),
    accountSession: nextSession,
    cloudEntitlements: null,
    cloudSyncError: null,
  });
}

syncThemeToDom(initialPrefs);
