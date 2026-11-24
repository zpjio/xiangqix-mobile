import Taro from '@tarojs/taro';
import {
  AccountAuthMethod,
  AccountSessionState,
  AuthResponse,
  Camp,
  CloudContentPackGamesResponseDto,
  CloudContentPackListDto,
  CloudDailyPuzzleDto,
  CloudDailyPuzzleResponseDto,
  DEFAULT_PULL_LIMIT,
  detectCurrentDevice,
  DeviceInfo,
  DevicePlatform,
  EntitlementsResponse,
  GamePayloadV1,
  generateUuidV4,
  getCoreStorage,
  LinkedDevice,
  maskIdentifier,
  MetaResponse,
  Mutation,
  OtpSendResponse,
  payloadToSavedGame,
  Platform,
  ProblemDetails,
  PullMode,
  PullResponse,
  PushResponse,
  QrTicketPollResponse,
  QrTicketPreviewResponse,
  RedeemResponse,
  SavedGameItem,
  TokenPair,
  UserProfile,
} from '@xiangqix/core';
import { httpRequestCrossPlatform } from './taroAdapter';

export const DEFAULT_CLOUD_API_BASE = 'https://api.xiangqix.com';

const rawApiBase = (
  process.env.TARO_APP_API_BASE_URL ||
  process.env.TARO_APP_API_BASE ||
  ''
)
  .trim()
  .replace(/\/+$/, '');

const LEGACY_API_BASE = rawApiBase;
const API_BASE_OVERRIDE_KEY = 'xiangqix_cloud_api_base_v1';
const ACCESS_TOKEN_STORAGE_KEY = 'xiangqix_jwt_access_token_v1';
const REFRESH_TOKEN_STORAGE_KEY = 'xiangqix_jwt_refresh_token_v1';
const CLOUD_DEVICE_ID_KEY = 'xiangqix_cloud_device_id_v1';
const CLOUD_SESSION_ID_KEY = 'xiangqix_cloud_session_id_v1';
const CLOUD_ENTITLEMENTS_KEY = 'xiangqix_cloud_entitlements_v1';

const APP_VERSION = '1.0.0';

function isWeappEnv(): boolean {
  return process.env.TARO_ENV === 'weapp' || Taro.getEnv() === Taro.ENV_TYPE.WEAPP;
}

export function getCloudApiBase(): string {
  try {
    const saved = getCoreStorage().getItem(API_BASE_OVERRIDE_KEY)?.trim().replace(/\/+$/, '');
    if (saved && (saved.startsWith('https://') || saved.startsWith('http://'))) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return rawApiBase || DEFAULT_CLOUD_API_BASE;
}

export function setCloudApiBaseOverride(url: string): string {
  const clean = url.trim().replace(/\/+$/, '');
  const s = getCoreStorage();
  if (!clean) {
    s.removeItem(API_BASE_OVERRIDE_KEY);
    return getCloudApiBase();
  }
  if (!clean.startsWith('https://') && !clean.startsWith('http://')) {
    throw new Error('服务器地址必须以 https:// 或 http:// 开头');
  }
  s.setItem(API_BASE_OVERRIDE_KEY, clean);
  return clean;
}

function buildCloudUrl(routePath: string): string {
  return `${getCloudApiBase()}${routePath}`;
}

function buildLegacyUrl(routePath: string): string {
  return LEGACY_API_BASE ? `${LEGACY_API_BASE}${routePath}` : routePath;
}

export interface BackendConnectionInfo {
  mode: 'cloud-production' | 'public-beta-sandbox';
  endpointLabel: string;
  protocolVersion: string;
  hasJwtToken: boolean;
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

export function getStoredRefreshToken(): string | null {
  try {
    return getCoreStorage().getItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveTokenPair(tokens: TokenPair, sessionId?: string): void {
  const s = getCoreStorage();
  s.setItem(ACCESS_TOKEN_STORAGE_KEY, tokens.accessToken);
  s.setItem(REFRESH_TOKEN_STORAGE_KEY, tokens.refreshToken);
  if (sessionId) {
    s.setItem(CLOUD_SESSION_ID_KEY, sessionId);
  }
}

export function clearAuthToken(): void {
  try {
    const s = getCoreStorage();
    s.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    s.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    s.removeItem(CLOUD_SESSION_ID_KEY);
    s.removeItem(CLOUD_ENTITLEMENTS_KEY);
  } catch {
    // ignore
  }
}

export function getCachedEntitlements(): EntitlementsResponse | null {
  try {
    const raw = getCoreStorage().getItem(CLOUD_ENTITLEMENTS_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as EntitlementsResponse;
  } catch {
    return null;
  }
}

function setCachedEntitlements(ent: EntitlementsResponse | null): void {
  try {
    const s = getCoreStorage();
    if (!ent) s.removeItem(CLOUD_ENTITLEMENTS_KEY);
    else s.setItem(CLOUD_ENTITLEMENTS_KEY, JSON.stringify(ent));
  } catch {
    // ignore
  }
}

export function getOrCreateCloudDeviceId(): string {
  try {
    const s = getCoreStorage();
    const existing = s.getItem(CLOUD_DEVICE_ID_KEY);
    if (existing && existing.trim().length > 0) return existing.trim();
    const prefix = isWeappEnv() ? 'wx' : 'h5';
    const created = `${prefix}_${generateUuidV4().replace(/-/g, '').slice(0, 20)}`;
    s.setItem(CLOUD_DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `mob_${Date.now().toString(36)}`;
  }
}

export function getClientPlatform(): Platform {
  return isWeappEnv() ? 'weapp' : 'h5';
}

export function getBackendConnectionInfo(): BackendConnectionInfo {
  const base = getCloudApiBase();
  return {
    mode: 'cloud-production',
    endpointLabel: base.replace(/^https?:\/\//, ''),
    protocolVersion: 'v1',
    hasJwtToken: Boolean(getStoredAccessToken()),
  };
}

function parseProblemMessage(status: number, data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const pd = data as Partial<ProblemDetails> & { message?: string };
    const detail = pd.detail?.trim() || pd.message?.trim() || pd.title?.trim();
    if (detail) {
      return pd.code ? `[${pd.code}] ${detail}` : detail;
    }
  }
  if (typeof data === 'string' && data.trim()) {
    return `${fallback}（HTTP ${status}）：${data.trim().slice(0, 120)}`;
  }
  return `${fallback}（HTTP ${status || '网络异常'}）`;
}

async function tryRefreshTokens(): Promise<string | null> {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;
  try {
    const res = await httpRequestCrossPlatform<TokenPair>({
      url: buildCloudUrl('/v1/auth/refresh'),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: {
        refreshToken,
        deviceId: getOrCreateCloudDeviceId(),
      },
    });
    if (res.ok && res.data?.accessToken && res.data?.refreshToken) {
      saveTokenPair(res.data);
      return res.data.accessToken;
    }
    if (res.status === 401 || res.status === 403) {
      clearAuthToken();
    }
  } catch {
    // network error — keep tokens intact
  }
  return null;
}

async function authorizedJson<R>(options: {
  path: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  data?: Record<string, unknown> | unknown;
  fallbackError: string;
}): Promise<R> {
  let token = getStoredAccessToken();
  if (!token) {
    throw new Error('尚未登录云端账号');
  }

  const exec = (bearer: string) =>
    httpRequestCrossPlatform<R>({
      url: buildCloudUrl(options.path),
      method: options.method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      data: options.data,
    });

  let res = await exec(token);
  if (res.status === 401) {
    const nextToken = await tryRefreshTokens();
    if (!nextToken) {
      throw new Error('登录状态已失效，请重新登录');
    }
    token = nextToken;
    res = await exec(token);
  }

  if (!res.ok) {
    throw new Error(parseProblemMessage(res.status, res.data, options.fallbackError));
  }
  return res.data;
}

export function mapRemoteDeviceToLinkedDevice(dev: DeviceInfo): LinkedDevice {
  const platform: DevicePlatform =
    dev.platform === 'desktop-mac'
      ? 'desktop-mac'
      : dev.platform === 'desktop-win' || dev.platform === 'desktop-linux'
      ? 'desktop-win'
      : dev.platform === 'h5'
      ? 'web'
      : 'mobile';

  return {
    id: dev.sessionId || dev.deviceId,
    name: dev.deviceName,
    platform,
    appLabel: `${dev.platform} · v${dev.appVersion}`,
    lastActiveAt: dev.lastSeenAt || Date.now(),
    isCurrent: Boolean(dev.isCurrent),
    locationHint: dev.isCurrent ? '当前设备' : '云端在线终端',
  };
}

export function buildAccountSessionFromAuth(
  prevSession: AccountSessionState,
  auth: AuthResponse,
  authMethod: AccountAuthMethod,
  rawIdentifier: string,
  devices?: DeviceInfo[]
): AccountSessionState {
  saveTokenPair(auth.tokens, auth.sessionId);
  const current = detectCurrentDevice();
  const mappedDevices =
    devices && devices.length > 0 ? devices.map(mapRemoteDeviceToLinkedDevice) : [current];
  const nick = auth.user.nickname || '象棋X 棋友';
  const sealChar = Array.from(nick.trim())[0]?.toUpperCase() || '棋';

  return {
    isLoggedIn: true,
    profile: {
      uid: auth.user.userId,
      nickname: nick,
      sealChar,
      authMethod,
      identifierMask: maskIdentifier(authMethod, rawIdentifier),
      providers: auth.user.providers,
      createdAt: auth.user.createdAt || Date.now(),
    },
    sync: {
      ...prevSession.sync,
      status: 'synced',
      lastSyncedAt: Date.now(),
      pendingChangesCount: 0,
      devices: mappedDevices,
      conflict: null,
    },
  };
}

export async function fetchServerMeta(): Promise<MetaResponse | null> {
  try {
    const res = await httpRequestCrossPlatform<MetaResponse>({
      url: buildCloudUrl('/v1/meta'),
      method: 'GET',
    });
    return res.ok ? res.data : null;
  } catch {
    return null;
  }
}

export async function sendEmailOtp(email: string): Promise<OtpSendResponse> {
  const cleanEmail = email.trim();
  const res = await httpRequestCrossPlatform<OtpSendResponse>({
    url: buildCloudUrl('/v1/auth/email/send'),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { email: cleanEmail },
  });
  if (!res.ok) {
    throw new Error(parseProblemMessage(res.status, res.data, '发送邮箱验证码失败'));
  }
  return res.data;
}

export async function verifyEmailOtp(params: {
  email: string;
  code: string;
  agreedLegalVersion?: string;
}): Promise<AuthResponse> {
  const dev = detectCurrentDevice();
  const res = await httpRequestCrossPlatform<AuthResponse>({
    url: buildCloudUrl('/v1/auth/email/verify'),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: {
      email: params.email.trim(),
      code: params.code.trim(),
      deviceId: getOrCreateCloudDeviceId(),
      deviceName: dev.name,
      platform: getClientPlatform(),
      appVersion: APP_VERSION,
      agreedLegalVersion: params.agreedLegalVersion,
    },
  });
  if (!res.ok || !res.data?.tokens?.accessToken) {
    throw new Error(parseProblemMessage(res.status, res.data, '邮箱验证码验证失败'));
  }
  saveTokenPair(res.data.tokens, res.data.sessionId);
  return res.data;
}

/**
 * Bind an email identity to the signed-in account. Requires a valid access
 * token; the verification code is sent via `sendEmailOtp`. No new session is
 * returned — the caller stays on its current identity.
 *
 * Uses `authorizedJson` so a near-expiry access token is refreshed once
 * before the bind call fails as「登录失效」.
 */
export async function bindEmail(params: {
  email: string;
  code: string;
}): Promise<UserProfile> {
  return await authorizedJson<UserProfile>({
    path: '/v1/me/email/bind',
    method: 'POST',
    data: {
      email: params.email.trim(),
      code: params.code.trim(),
    },
    fallbackError: '邮箱绑定失败',
  });
}

export async function loginWithWeappCode(params: {
  agreedLegalVersion?: string;
  nickname?: string;
}): Promise<AuthResponse> {
  if (!isWeappEnv()) {
    throw new Error('当前非微信小程序环境，请使用邮箱验证码登录');
  }
  const loginRes = await Taro.login();
  if (!loginRes?.code) {
    throw new Error('未能获取微信登录凭证（wx.login）');
  }
  const dev = detectCurrentDevice();
  const res = await httpRequestCrossPlatform<AuthResponse>({
    url: buildCloudUrl('/v1/auth/weapp/login'),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: {
      code: loginRes.code,
      deviceId: getOrCreateCloudDeviceId(),
      deviceName: dev.name,
      appVersion: APP_VERSION,
      nickname: params.nickname?.trim() || undefined,
      agreedLegalVersion: params.agreedLegalVersion,
    },
  });
  if (!res.ok || !res.data?.tokens?.accessToken) {
    throw new Error(parseProblemMessage(res.status, res.data, '微信授权登录失败'));
  }
  saveTokenPair(res.data.tokens, res.data.sessionId);
  return res.data;
}

export async function logoutRemoteAccount(allDevices = false): Promise<void> {
  const token = getStoredAccessToken();
  const refreshToken = getStoredRefreshToken();
  if (token) {
    try {
      await httpRequestCrossPlatform({
        url: buildCloudUrl('/v1/auth/logout'),
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        data: {
          refreshToken: refreshToken || undefined,
          allDevices,
        },
      });
    } catch {
      // Clear local session regardless of network reachability
    }
  }
  clearAuthToken();
}

export async function fetchRemoteMe(): Promise<UserProfile> {
  return await authorizedJson<UserProfile>({
    path: '/v1/me',
    method: 'GET',
    fallbackError: '获取账号信息失败',
  });
}

export async function updateRemoteProfile(patch: {
  nickname?: string;
  avatarUrl?: string;
}): Promise<UserProfile> {
  return await authorizedJson<UserProfile>({
    path: '/v1/me',
    method: 'PATCH',
    data: patch,
    fallbackError: '更新个人资料失败',
  });
}

export async function fetchRemoteEntitlements(): Promise<EntitlementsResponse> {
  const ent = await authorizedJson<EntitlementsResponse>({
    path: '/v1/me/entitlements',
    method: 'GET',
    fallbackError: '获取云同步配额失败',
  });
  setCachedEntitlements(ent);
  return ent;
}

export async function fetchRemoteDevices(): Promise<DeviceInfo[]> {
  const res = await authorizedJson<{ devices: DeviceInfo[] }>({
    path: '/v1/me/devices',
    method: 'GET',
    fallbackError: '获取登录设备列表失败',
  });
  return Array.isArray(res.devices) ? res.devices : [];
}

export async function revokeRemoteDevice(sessionId: string): Promise<void> {
  await authorizedJson<Record<string, never>>({
    path: `/v1/me/devices/${encodeURIComponent(sessionId)}`,
    method: 'DELETE',
    fallbackError: '移除设备会话失败',
  });
}

export async function redeemMembershipCode(code: string): Promise<RedeemResponse> {
  const res = await authorizedJson<RedeemResponse>({
    path: '/v1/redeem',
    method: 'POST',
    data: { code: code.trim() },
    fallbackError: '兑换会员码失败',
  });
  await fetchRemoteEntitlements().catch(() => null);
  return res;
}

export async function pushSyncMutations(mutations: Mutation[]): Promise<PushResponse> {
  return await authorizedJson<PushResponse>({
    path: '/v1/sync/push',
    method: 'POST',
    data: {
      deviceId: getOrCreateCloudDeviceId(),
      mutations,
    },
    fallbackError: '上传云同步变更失败',
  });
}

export async function pullSyncRecords(
  cursor: number,
  limit = DEFAULT_PULL_LIMIT,
  mode?: PullMode
): Promise<PullResponse> {
  const effectiveMode: PullMode = mode ?? (isWeappEnv() ? 'summary' : 'full');
  return await authorizedJson<PullResponse>({
    path: `/v1/sync/pull?cursor=${encodeURIComponent(String(cursor))}&limit=${encodeURIComponent(
      String(limit)
    )}&mode=${effectiveMode}`,
    method: 'GET',
    fallbackError: '拉取云端增量数据失败',
  });
}

export async function fetchFullSyncedGame(entityId: string): Promise<SavedGameItem> {
  const rec = await authorizedJson<{
    entityType: string;
    entityId: string;
    clientUpdatedAt: number;
    payload?: GamePayloadV1;
  }>({
    path: `/v1/sync/records/game/${encodeURIComponent(entityId)}`,
    method: 'GET',
    fallbackError: '获取完整云端棋谱失败',
  });
  if (!rec.payload) {
    throw new Error('云端棋谱内容为空');
  }
  return payloadToSavedGame(rec.entityId, rec.payload, {
    isSummary: false,
    fallbackTimestamp: rec.clientUpdatedAt,
  });
}

export async function previewQrLoginTicket(ticketId: string): Promise<QrTicketPreviewResponse> {
  const res = await httpRequestCrossPlatform<QrTicketPreviewResponse>({
    url: buildCloudUrl(`/v1/auth/qr/tickets/${encodeURIComponent(ticketId)}/preview`),
    method: 'GET',
  });
  if (!res.ok) {
    throw new Error(parseProblemMessage(res.status, res.data, '二维码票据无效或已过期'));
  }
  return res.data;
}

export async function confirmQrLoginTicket(
  ticketId: string,
  approve: boolean,
  weappCode?: string
): Promise<QrTicketPollResponse> {
  const token = getStoredAccessToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await httpRequestCrossPlatform<QrTicketPollResponse>({
    url: buildCloudUrl(`/v1/auth/qr/tickets/${encodeURIComponent(ticketId)}/confirm`),
    method: 'POST',
    headers,
    data: {
      approve,
      weappCode: weappCode || undefined,
    },
  });
  if (!res.ok) {
    throw new Error(parseProblemMessage(res.status, res.data, '确认扫码登录失败'));
  }
  if (res.data?.auth?.tokens?.accessToken) {
    saveTokenPair(res.data.auth.tokens, res.data.auth.sessionId);
  }
  return res.data;
}

export async function recognizeBoardImageToFen(imageDataUrl: string): Promise<VisionBoardToFenResult> {
  if (!LEGACY_API_BASE) {
    return {
      ok: false,
      message: '未配置识谱服务地址，请使用纯摆局手动摆盘',
    };
  }
  try {
    const res = await httpRequestCrossPlatform<VisionBoardToFenResult>({
      url: buildLegacyUrl('/api/v1/vision/board-to-fen'),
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
  if (!LEGACY_API_BASE) return [];
  try {
    const url = buildLegacyUrl(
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
  if (!LEGACY_API_BASE) return { userRank: null, entries: [] };
  try {
    const res = await httpRequestCrossPlatform<{
      userRank?: number;
      entries?: ArenaLeaderboardEntry[];
    }>({
      url: buildLegacyUrl('/api/v1/arena/leaderboard'),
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

async function optionalAuthGetJson<R>(path: string, fallbackError: string): Promise<R> {
  let token = getStoredAccessToken();
  const exec = (bearer: string | null) =>
    httpRequestCrossPlatform<R>({
      url: buildCloudUrl(path),
      method: 'GET',
      headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
    });

  let res = await exec(token);
  if (res.status === 401 && token) {
    const refreshed = await tryRefreshTokens();
    token = refreshed;
    res = await exec(refreshed);
  }
  if (!res.ok) {
    throw new Error(parseProblemMessage(res.status, res.data, fallbackError));
  }
  return res.data;
}

export async function fetchCloudDailyPuzzle(
  dateKey?: string
): Promise<CloudDailyPuzzleDto | null> {
  try {
    const qs = dateKey ? `?date=${encodeURIComponent(dateKey)}` : '';
    const res = await httpRequestCrossPlatform<CloudDailyPuzzleResponseDto>({
      url: buildCloudUrl(`/v1/content/daily-puzzle${qs}`),
      method: 'GET',
    });
    if (!res.ok || !res.data?.puzzle) {
      return null;
    }
    return res.data.puzzle;
  } catch {
    return null;
  }
}

export async function fetchCloudContentPacks(): Promise<CloudContentPackListDto> {
  return await optionalAuthGetJson<CloudContentPackListDto>(
    '/v1/content/packs',
    '获取云端精选谱包目录失败'
  );
}

export async function fetchCloudContentPackGames(
  packKey: string
): Promise<CloudContentPackGamesResponseDto> {
  return await optionalAuthGetJson<CloudContentPackGamesResponseDto>(
    `/v1/content/packs/${encodeURIComponent(packKey)}/games`,
    '拉取云端谱包对局失败'
  );
}
