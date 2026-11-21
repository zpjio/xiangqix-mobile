import Taro from '@tarojs/taro';
import {
  AccountAuthMethod,
  AccountSessionState,
  buildLoginSession,
  Camp,
  detectCurrentDevice,
  getCoreStorage,
  LinkedDevice,
  mergeProgressBackup,
  normalizePointsWallet,
  syncPointsWalletWithMockDb,
  UserPreferences,
  UserProgress,
} from '@xiangqix/core';
import { httpRequestCrossPlatform } from './taroAdapter';

const rawApiBase = (process.env.TARO_APP_API_BASE_URL || '').trim().replace(/\/+$/, '');
const DEFAULT_DEV_API =
  process.env.TARO_ENV === 'weapp' ? 'http://127.0.0.1:3100' : 'http://localhost:3100';
const API_BASE_URL = rawApiBase || (process.env.NODE_ENV === 'development' ? DEFAULT_DEV_API : '');
const ACCESS_TOKEN_STORAGE_KEY = 'xiangqix_jwt_access_token_v1';

function buildApiUrl(routePath: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${routePath}` : routePath;
}

export interface BackendConnectionInfo {
  mode: 'cloud-production' | 'public-beta-sandbox';
  endpointLabel: string;
  protocolVersion: string;
  hasJwtToken: boolean;
}

export interface SsoExchangeRequest {
  authMethod: AccountAuthMethod;
  credential: string;
  otpCode?: string;
  nickname?: string;
  clientDevice: LinkedDevice;
}

export interface SsoExchangeResponse {
  uid: string;
  nickname: string;
  sealChar: string;
  identifierMask: string;
  accessToken: string;
  linkedDevices: LinkedDevice[];
  remoteProgress?: Partial<UserProgress>;
}

export interface AccountSyncPayload {
  uid: string;
  clientRevision: number;
  device: LinkedDevice;
  syncPrefsToCloud: boolean;
  prefs?: Partial<UserPreferences>;
  progress: UserProgress;
}

export interface AccountSyncResponse {
  status: 'synced' | 'conflict';
  serverRevision: number;
  syncedAt: number;
  mergedProgress?: UserProgress;
  linkedDevices?: LinkedDevice[];
  conflict?: {
    sourceDeviceName: string;
    remoteElo: number;
    remoteSavedGamesCount: number;
    remoteSolvedPuzzlesCount: number;
    detectedAt: number;
  };
}

export interface ArenaLeaderboardEntry {
  id: string;
  nickname: string;
  sealChar: string;
  steps: number;
  elo: number;
  submittedAt: number;
}

export interface VisionBoardToFenResult {
  ok: boolean;
  fen?: string;
  activeTurn?: Camp;
  wasFlipped?: boolean;
  title?: string;
  summary?: string;
  message?: string;
}

export function getStoredAccessToken(): string | null {
  try {
    return getCoreStorage().getItem(ACCESS_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAccessToken(token: string | null): void {
  try {
    const s = getCoreStorage();
    if (!token) s.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    else s.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore
  }
}

export function clearAuthToken(): void {
  setStoredAccessToken(null);
}

export function getBackendConnectionInfo(): BackendConnectionInfo {
  const isCloud = Boolean(rawApiBase);
  return {
    mode: isCloud ? 'cloud-production' : 'public-beta-sandbox',
    endpointLabel: API_BASE_URL || '同源云书房服务',
    protocolVersion: 'v2.5',
    hasJwtToken: Boolean(getStoredAccessToken()),
  };
}

export async function requestPhoneOtp(phone: string): Promise<{
  ok: boolean;
  sandboxCode?: string;
  cooldownSec: number;
  message: string;
}> {
  if (API_BASE_URL) {
    try {
      const res = await httpRequestCrossPlatform<{
        sandboxCode?: string;
        cooldownSec?: number;
        message?: string;
      }>({
        url: buildApiUrl('/api/v1/auth/send-otp'),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        data: { phone },
      });
      if (res.ok) {
        return {
          ok: true,
          sandboxCode: res.data.sandboxCode,
          cooldownSec: res.data.cooldownSec ?? 60,
          message: res.data.message || '验证码已发送至您的手机，请注意查收',
        };
      }
    } catch {
      // fallback
    }
  }

  return {
    ok: true,
    sandboxCode: '8888',
    cooldownSec: 60,
    message: '免密直通码 8888 已自动填入',
  };
}

export async function loginWithWeappCode(params: {
  prevSession: AccountSessionState;
  nickname?: string;
  isOnline: boolean;
}): Promise<{ nextSession: AccountSessionState; remoteProgress?: UserProgress }> {
  let code = `wx_local_${Date.now().toString(36)}`;
  if (process.env.TARO_ENV === 'weapp' || Taro.getEnv() === Taro.ENV_TYPE.WEAPP) {
    try {
      const res = await Taro.login();
      if (res.code) code = res.code;
    } catch {
      // ignore
    }
  }
  const currentDevice = detectCurrentDevice();

  if (params.isOnline && API_BASE_URL) {
    try {
      const res = await httpRequestCrossPlatform<SsoExchangeResponse>({
        url: buildApiUrl('/api/v1/auth/weapp-login'),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        data: {
          code,
          nickname: params.nickname,
          clientDevice: currentDevice,
        },
      });
      if (res.ok && res.data?.uid) {
        setStoredAccessToken(res.data.accessToken);
        const now = Date.now();
        return {
          nextSession: {
            isLoggedIn: true,
            profile: {
              uid: res.data.uid,
              nickname: res.data.nickname,
              sealChar: res.data.sealChar,
              authMethod: 'weapp',
              identifierMask: res.data.identifierMask,
              createdAt: now,
            },
            sync: {
              ...params.prevSession.sync,
              status: 'synced',
              lastSyncedAt: now,
              pendingChangesCount: 0,
              devices:
                Array.isArray(res.data.linkedDevices) && res.data.linkedDevices.length > 0
                  ? res.data.linkedDevices
                  : [currentDevice],
              conflict: null,
            },
          },
          remoteProgress: res.data.remoteProgress as UserProgress | undefined,
        };
      }
    } catch {
      // fallback to local session
    }
  }

  const nextSession = buildLoginSession(params.prevSession, {
    authMethod: 'weapp',
    rawIdentifier: code,
    nickname: params.nickname || '微信棋友',
    isOnline: params.isOnline,
  });
  setStoredAccessToken(`xqx_local_jwt_${nextSession.profile?.uid || 'weapp'}`);
  return { nextSession };
}

export async function authenticateWithBackend(params: {
  prevSession: AccountSessionState;
  authMethod: AccountAuthMethod;
  rawIdentifier: string;
  credential?: string;
  nickname?: string;
  isOnline: boolean;
}): Promise<{
  nextSession: AccountSessionState;
  remoteProgress?: UserProgress;
}> {
  if (params.authMethod === 'weapp') {
    return loginWithWeappCode({
      prevSession: params.prevSession,
      nickname: params.nickname,
      isOnline: params.isOnline,
    });
  }

  const currentDevice = detectCurrentDevice();

  if (params.isOnline && API_BASE_URL) {
    try {
      const reqBody: SsoExchangeRequest = {
        authMethod: params.authMethod,
        credential: params.credential || params.rawIdentifier,
        nickname: params.nickname,
        clientDevice: currentDevice,
      };
      const res = await httpRequestCrossPlatform<SsoExchangeResponse>({
        url: buildApiUrl('/api/v1/auth/sso-exchange'),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        data: reqBody,
      });

      if (res.ok && res.data?.uid) {
        setStoredAccessToken(res.data.accessToken);
        const now = Date.now();
        const nextSession: AccountSessionState = {
          isLoggedIn: true,
          profile: {
            uid: res.data.uid,
            nickname: res.data.nickname,
            sealChar: res.data.sealChar,
            authMethod: params.authMethod,
            identifierMask: res.data.identifierMask,
            createdAt: now,
          },
          sync: {
            ...params.prevSession.sync,
            status: 'synced',
            lastSyncedAt: now,
            pendingChangesCount: 0,
            devices:
              Array.isArray(res.data.linkedDevices) && res.data.linkedDevices.length > 0
                ? res.data.linkedDevices
                : [currentDevice],
            conflict: null,
          },
        };
        return { nextSession, remoteProgress: res.data.remoteProgress as UserProgress | undefined };
      }
    } catch {
      // Fallback to local session
    }
  }

  const nextSession = buildLoginSession(params.prevSession, {
    authMethod: params.authMethod,
    rawIdentifier: params.rawIdentifier,
    nickname: params.nickname,
    isOnline: params.isOnline,
  });
  setStoredAccessToken(`xqx_local_jwt_${nextSession.profile?.uid || 'guest'}`);
  return { nextSession };
}

export async function syncArchiveWithBackend(params: {
  session: AccountSessionState;
  progress: UserProgress;
  prefs: UserPreferences;
  isOnline: boolean;
}): Promise<{
  nextProgress: UserProgress;
  nextSession: AccountSessionState;
}> {
  const wallet = normalizePointsWallet(params.progress.pointsWallet);
  const currentDevice = detectCurrentDevice();

  if (params.isOnline && API_BASE_URL && params.session.isLoggedIn && params.session.profile) {
    try {
      const token = getStoredAccessToken();
      const payload: AccountSyncPayload = {
        uid: params.session.profile.uid,
        clientRevision: wallet.syncMeta.version,
        device: currentDevice,
        syncPrefsToCloud: params.session.sync.syncPrefsToCloud,
        prefs: params.session.sync.syncPrefsToCloud
          ? {
              difficulty: params.prefs.difficulty,
              radarEnabled: params.prefs.radarEnabled,
              blunderGuardEnabled: params.prefs.blunderGuardEnabled,
              boardMaterial: params.prefs.boardMaterial,
              pieceCraft: params.prefs.pieceCraft,
            }
          : undefined,
        progress: params.progress,
      };

      const sendSync = (bearerToken: string | null) =>
        httpRequestCrossPlatform<AccountSyncResponse>({
          url: buildApiUrl('/api/v1/account/sync'),
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
          },
          data: payload,
        });

      let res = await sendSync(token);
      if (res.status === 401 && params.session.profile) {
        const refreshRes = await httpRequestCrossPlatform<SsoExchangeResponse>({
          url: buildApiUrl('/api/v1/auth/sso-exchange'),
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          data: {
            authMethod: params.session.profile.authMethod,
            credential: params.session.profile.identifierMask,
            uidHint: params.session.profile.uid,
            nickname: params.session.profile.nickname,
            clientDevice: currentDevice,
          },
        });
        if (refreshRes.ok && refreshRes.data?.accessToken) {
          setStoredAccessToken(refreshRes.data.accessToken);
          res = await sendSync(refreshRes.data.accessToken);
        }
      }

      if (res.ok) {
        const data = res.data;
        if (data.status === 'conflict' && data.conflict) {
          return {
            nextProgress: params.progress,
            nextSession: {
              ...params.session,
              sync: {
                ...params.session.sync,
                status: 'conflict',
                conflict: data.conflict,
              },
            },
          };
        }

        const mergedProgress = data.mergedProgress
          ? mergeProgressBackup(params.progress, data.mergedProgress)
          : params.progress;

        return {
          nextProgress: mergedProgress,
          nextSession: {
            ...params.session,
            sync: {
              ...params.session.sync,
              status: 'synced',
              lastSyncedAt: data.syncedAt || Date.now(),
              pendingChangesCount: 0,
              devices: data.linkedDevices || params.session.sync.devices,
              conflict: null,
            },
          },
        };
      }
    } catch {
      // Fallback
    }
  }

  const syncedWallet = await syncPointsWalletWithMockDb(wallet, params.isOnline);
  const nextProgress: UserProgress = {
    ...params.progress,
    pointsWallet: syncedWallet,
  };
  const nextSession: AccountSessionState = {
    ...params.session,
    sync: {
      ...params.session.sync,
      status: params.isOnline ? 'synced' : 'offline',
      lastSyncedAt: params.isOnline ? Date.now() : params.session.sync.lastSyncedAt,
      pendingChangesCount: params.isOnline ? 0 : Math.max(1, params.session.sync.pendingChangesCount),
      conflict: null,
    },
  };

  return { nextProgress, nextSession };
}

export async function recognizeBoardImageToFen(imageDataUrl: string): Promise<VisionBoardToFenResult> {
  if (!API_BASE_URL) {
    return {
      ok: false,
      message: '未配置云端识谱服务地址（TARO_APP_API_BASE_URL），请使用纯摆局手动摆盘',
    };
  }
  try {
    const res = await httpRequestCrossPlatform<VisionBoardToFenResult>({
      url: buildApiUrl('/api/v1/vision/board-to-fen'),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: { imageDataUrl },
    });
    if (!res.ok || !res.data?.ok) {
      return {
        ok: false,
        message: res.data?.message || `识谱请求未通过（状态码 ${res.status}）`,
      };
    }
    return res.data;
  } catch {
    return {
      ok: false,
      message: '当前处于离线环境，无法连接识谱服务，请检查网络或使用纯摆局手动摆盘',
    };
  }
}

export async function fetchArenaLeaderboard(
  puzzleKey: string,
  parSteps = 3
): Promise<ArenaLeaderboardEntry[]> {
  if (!API_BASE_URL) return [];
  try {
    const url = buildApiUrl(
      `/api/v1/arena/leaderboard?puzzleKey=${encodeURIComponent(puzzleKey)}&parSteps=${encodeURIComponent(
        String(parSteps)
      )}`
    );
    const res = await httpRequestCrossPlatform<{ entries?: ArenaLeaderboardEntry[] }>({
      url,
      method: 'GET',
    });
    if (!res.ok) return [];
    return Array.isArray(res.data?.entries) ? res.data.entries : [];
  } catch {
    return [];
  }
}

export async function submitArenaLeaderboardScore(params: {
  puzzleKey: string;
  nickname: string;
  sealChar: string;
  steps: number;
  elo: number;
  parSteps: number;
}): Promise<{ userRank: number | null; entries: ArenaLeaderboardEntry[] }> {
  if (!API_BASE_URL) return { userRank: null, entries: [] };
  try {
    const res = await httpRequestCrossPlatform<{
      userRank?: number;
      entries?: ArenaLeaderboardEntry[];
    }>({
      url: buildApiUrl('/api/v1/arena/leaderboard'),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: params,
    });
    if (!res.ok) return { userRank: null, entries: [] };
    return {
      userRank: typeof res.data?.userRank === 'number' ? res.data.userRank : null,
      entries: Array.isArray(res.data?.entries) ? res.data.entries : [],
    };
  } catch {
    return { userRank: null, entries: [] };
  }
}
