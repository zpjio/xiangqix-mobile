import Taro from '@tarojs/taro';
import {
  AccountAuthMethod,
  AccountSessionState,
  AuthResponse,
  BillingChannel,
  BillingOrderDto,
  BillingSkusResponse,
  Camp,
  CloudContentPackListDto,
  DEFAULT_PULL_LIMIT,
  DeleteAccountResponse,
  detectCurrentDevice,
  DeviceInfo,
  DevicePlatform,
  EntitlementsResponse,
  EntityType,
  generateUuidV4,
  getCoreStorage,
  InboxListResponse,
  LinkedDevice,
  MarkPaidResponse,
  maskIdentifier,
  MessageSource,
  MetaResponse,
  Mutation,
  OtpSendResponse,
  Platform,
  ProblemDetails,
  PullMode,
  PullResponse,
  SyncRecord,
  PushResponse,
  QrTicketPollResponse,
  QrTicketPreviewResponse,
  RedeemResponse,
  TokenPair,
  UnreadCountResponse,
  UserProfile,
} from '@xiangqix/core';
import type { ProRepertoireTree } from '@xiangqix/core/data/proRepertoires';
import { detectPlatformEnvironment } from './platformBridge';
import { httpRequestCrossPlatform } from './taroAdapter';

export const DEFAULT_CLOUD_API_BASE = 'https://api.xiangqix.com';

// 未显式配置环境变量时一律走正式域名，避免任何构建退化到临时后端
const rawApiBase = (
  process.env.TARO_APP_API_BASE_URL ||
  process.env.TARO_APP_API_BASE ||
  DEFAULT_CLOUD_API_BASE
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
  if (isWeappEnv() && process.env.NODE_ENV === 'production') {
    return rawApiBase || DEFAULT_CLOUD_API_BASE;
  }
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

export interface VisionBoardToFenResult {
  ok: boolean;
  code?: string;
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
  try {
    const s = getCoreStorage();
    s.setItem(ACCESS_TOKEN_STORAGE_KEY, tokens.accessToken);
    s.setItem(REFRESH_TOKEN_STORAGE_KEY, tokens.refreshToken);
    if (sessionId) {
      s.setItem(CLOUD_SESSION_ID_KEY, sessionId);
    }
  } catch {
    // ignore storage quota errors so auth flow does not crash after token issuance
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

export function getClientPlatform(): Platform {
  if (isWeappEnv()) return 'weapp';
  const env = detectPlatformEnvironment();
  if (env.isIosNative) return 'ios';
  if (env.isAndroidNative) return 'android';
  // 后端 Platform 枚举暂不含 harmonyos，鸿蒙壳上报 h5 并在 deviceName 标注
  return 'h5';
}

export function getOrCreateCloudDeviceId(): string {
  try {
    const s = getCoreStorage();
    const existing = s.getItem(CLOUD_DEVICE_ID_KEY);
    if (existing && existing.trim().length > 0) return existing.trim();
    const platform = getClientPlatform();
    const prefix =
      platform === 'weapp'
        ? 'wx'
        : platform === 'ios'
        ? 'ios'
        : platform === 'android'
        ? 'and'
        : 'h5';
    const created = `${prefix}_${generateUuidV4().replace(/-/g, '').slice(0, 20)}`;
    s.setItem(CLOUD_DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `mob_${Date.now().toString(36)}`;
  }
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

export interface DeviceLimitPayload {
  limit: number;
  currentActive: number;
  devices: DeviceInfo[];
  evictionToken?: string;
}

export class ApiProblemError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly detail?: string;
  readonly deviceLimit?: DeviceLimitPayload;

  constructor(
    message: string,
    opts: { status: number; code?: string; detail?: string; deviceLimit?: DeviceLimitPayload }
  ) {
    super(message);
    this.name = 'ApiProblemError';
    this.status = opts.status;
    this.code = opts.code;
    this.detail = opts.detail;
    this.deviceLimit = opts.deviceLimit;
  }
}

type AuthInvalidatedListener = (reason: string) => void;
const authInvalidatedListeners = new Set<AuthInvalidatedListener>();

export function subscribeAuthInvalidated(listener: AuthInvalidatedListener): () => void {
  authInvalidatedListeners.add(listener);
  return () => {
    authInvalidatedListeners.delete(listener);
  };
}

function emitAuthInvalidated(reason: string): void {
  for (const listener of authInvalidatedListeners) {
    try {
      listener(reason);
    } catch {
      // ignore subscriber errors
    }
  }
}

/** 采集更具辨识度的设备名称（小程序优先取具体机型，原生壳区分 iOS/Android/鸿蒙） */
export function getEffectiveDeviceName(): string {
  const fallback = detectCurrentDevice().name;
  if (!isWeappEnv()) {
    const env = detectPlatformEnvironment();
    if (env.isIosNative) {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      return /iPad/i.test(ua) ? 'iPad · 象棋X App' : 'iPhone · 象棋X App';
    }
    if (env.isAndroidNative) {
      return 'Android · 象棋X App';
    }
    if (env.nativeOs === 'harmonyos') {
      return 'HarmonyOS · 象棋X App';
    }
    return fallback;
  }
  try {
    const info =
      typeof Taro.getDeviceInfo === 'function'
        ? Taro.getDeviceInfo()
        : typeof Taro.getSystemInfoSync === 'function'
          ? Taro.getSystemInfoSync()
          : null;
    const rawModel = (info as { model?: string } | null)?.model?.trim();
    if (rawModel) {
      const cleaned = rawModel.replace(/<.*?>/g, '').trim().slice(0, 28);
      if (cleaned) return `${cleaned} · 微信`;
    }
  } catch {
    // ignore
  }
  return fallback;
}

function parseProblemError(status: number, data: unknown, fallback: string): ApiProblemError {
  if (data && typeof data === 'object') {
    const pd = data as Partial<ProblemDetails> & {
      message?: string;
      limit?: number;
      currentActive?: number;
      devices?: DeviceInfo[];
      evictionToken?: string;
    };
    const detail = pd.detail?.trim() || pd.message?.trim() || pd.title?.trim();
    const message = detail ? (pd.code ? `[${pd.code}] ${detail}` : detail) : `${fallback}（HTTP ${status || '网络异常'}）`;
    const deviceLimit: DeviceLimitPayload | undefined =
      pd.code === 'device_limit'
        ? {
            limit: typeof pd.limit === 'number' ? pd.limit : 3,
            currentActive: typeof pd.currentActive === 'number' ? pd.currentActive : 3,
            devices: Array.isArray(pd.devices) ? pd.devices : [],
            evictionToken: typeof pd.evictionToken === 'string' ? pd.evictionToken : undefined,
          }
        : undefined;
    return new ApiProblemError(message, {
      status,
      code: pd.code,
      detail,
      deviceLimit,
    });
  }
  const msg =
    typeof data === 'string' && data.trim()
      ? `${fallback}（HTTP ${status}）：${data.trim().slice(0, 120)}`
      : `${fallback}（HTTP ${status || '网络异常'}）`;
  return new ApiProblemError(msg, { status });
}

function parseProblemMessage(status: number, data: unknown, fallback: string): string {
  return parseProblemError(status, data, fallback).message;
}

// 并发 refresh 单飞锁：避免多个 401 同时刷新同一 refreshToken 触发服务端 reuse_detected 误杀整条会话链
let refreshInFlight: Promise<string | null> | null = null;

async function tryRefreshTokens(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  refreshInFlight = (async () => {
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
        const err = parseProblemError(res.status, res.data, '登录状态已失效');
        clearAuthToken();
        emitAuthInvalidated(err.code || 'session_revoked');
      }
    } catch {
      // network error — keep tokens intact
    }
    return null;
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

async function authorizedJson<R>(options: {
  path: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  data?: Record<string, unknown> | unknown;
  fallbackError: string;
}): Promise<R> {
  let token = getStoredAccessToken();
  if (!token) {
    token = await tryRefreshTokens();
  }
  if (!token) {
    throw new ApiProblemError('尚未登录云端账号或登录状态已失效，请重新登录', {
      status: 401,
      code: 'missing_token',
    });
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
      throw new ApiProblemError('登录状态已失效或已在其他设备下线，请重新登录', {
        status: 401,
        code: 'session_revoked',
      });
    }
    token = nextToken;
    res = await exec(token);
  }

  if (!res.ok) {
    const problem = parseProblemError(res.status, res.data, options.fallbackError);
    if (res.status === 401 || problem.code === 'session_revoked' || problem.code === 'account_disabled') {
      clearAuthToken();
      emitAuthInvalidated(problem.code || 'session_revoked');
    }
    throw problem;
  }
  return res.data;
}

function formatRemotePlatformLabel(platform: Platform): string {
  switch (platform) {
    case 'weapp':
      return '微信小程序';
    case 'ios':
      return 'iOS App';
    case 'android':
      return 'Android App';
    case 'h5':
      return 'H5 网页端';
    case 'desktop-mac':
      return 'macOS 桌面端';
    case 'desktop-win':
      return 'Windows 桌面端';
    case 'desktop-linux':
      return 'Linux 桌面端';
    default:
      return platform;
  }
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
    appLabel: `${formatRemotePlatformLabel(dev.platform)} · v${dev.appVersion}`,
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
      maskedEmail: auth.user.maskedEmail,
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

export type EmailOtpPurpose = 'login' | 'bind';

export async function sendEmailOtp(
  email: string,
  purpose: EmailOtpPurpose = 'bind'
): Promise<OtpSendResponse> {
  const cleanEmail = email.trim();
  const res = await httpRequestCrossPlatform<OtpSendResponse>({
    url: buildCloudUrl('/v1/auth/email/send'),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { email: cleanEmail, purpose },
  });
  if (!res.ok) {
    throw parseProblemError(res.status, res.data, '发送邮箱验证码失败');
  }
  return res.data;
}

export async function verifyEmailOtp(params: {
  email: string;
  code: string;
  agreedLegalVersion?: string;
}): Promise<AuthResponse> {
  const res = await httpRequestCrossPlatform<AuthResponse>({
    url: buildCloudUrl('/v1/auth/email/verify'),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: {
      email: params.email.trim(),
      code: params.code.trim(),
      deviceId: getOrCreateCloudDeviceId(),
      deviceName: getEffectiveDeviceName(),
      platform: getClientPlatform(),
      appVersion: APP_VERSION,
      agreedLegalVersion: params.agreedLegalVersion,
    },
  });
  if (!res.ok || !res.data?.tokens?.accessToken) {
    throw parseProblemError(res.status, res.data, '邮箱验证码登录失败');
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
    throw new Error('当前非微信小程序环境，请打开「象棋X」小程序完成登录');
  }
  const loginRes = await Taro.login();
  if (!loginRes?.code) {
    throw new Error('未能获取微信登录凭证（wx.login）');
  }
  const res = await httpRequestCrossPlatform<AuthResponse>({
    url: buildCloudUrl('/v1/auth/weapp/login'),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: {
      code: loginRes.code,
      deviceId: getOrCreateCloudDeviceId(),
      deviceName: getEffectiveDeviceName(),
      appVersion: APP_VERSION,
      nickname: params.nickname?.trim() || undefined,
      agreedLegalVersion: params.agreedLegalVersion,
    },
  });
  if (!res.ok || !res.data?.tokens?.accessToken) {
    throw parseProblemError(res.status, res.data, '微信授权登录失败');
  }
  saveTokenPair(res.data.tokens, res.data.sessionId);
  return res.data;
}

/** 设备超限时使用一次性 evictionToken 下线指定旧设备并完成新设备登录 */
export async function evictDevicesAndLogin(params: {
  evictionToken: string;
  evictSessionIds?: string[];
  evictAll?: boolean;
}): Promise<AuthResponse> {
  const res = await httpRequestCrossPlatform<AuthResponse>({
    url: buildCloudUrl('/v1/auth/device-evict-login'),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: {
      evictionToken: params.evictionToken,
      evictSessionIds: params.evictSessionIds || [],
      evictAll: Boolean(params.evictAll),
      deviceId: getOrCreateCloudDeviceId(),
      deviceName: getEffectiveDeviceName(),
      appVersion: APP_VERSION,
    },
  });
  if (!res.ok || !res.data?.tokens?.accessToken) {
    throw parseProblemError(res.status, res.data, '下线旧设备并登录失败');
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

export async function deleteRemoteAccount(): Promise<DeleteAccountResponse> {
  const res = await authorizedJson<DeleteAccountResponse>({
    path: '/v1/me',
    method: 'DELETE',
    fallbackError: '注销云端账号失败',
  });
  clearAuthToken();
  return res && typeof res === 'object' ? res : { deleted: true };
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

export function buildBillingQrImageUrl(channel: BillingChannel): string {
  return buildCloudUrl(`/v1/billing/qrcode/${channel}`);
}

export interface BillingCatalogPlanFeatures {
  maxGames?: number;
  maxDevices?: number;
  snapshotDays?: number;
  syncReview?: boolean;
  cloudBookChannel?: string;
  aiCoachDaily?: number;
  aiOcrDaily?: number;
  linkAutoPlay?: boolean;
  liveBroadcast?: boolean;
}

export interface BillingCatalogPlanDto {
  code: string;
  name?: string;
  features?: BillingCatalogPlanFeatures;
}

export interface BillingCatalogResponse extends BillingSkusResponse {
  plans?: BillingCatalogPlanDto[];
}

export async function fetchBillingSkus(): Promise<BillingSkusResponse> {
  const res = await httpRequestCrossPlatform<BillingSkusResponse>({
    url: buildCloudUrl('/v1/billing/skus'),
    method: 'GET',
  });
  if (!res.ok) {
    throw new Error(parseProblemMessage(res.status, res.data, '获取会员方案失败'));
  }
  return res.data;
}

export async function fetchBillingCatalog(): Promise<BillingCatalogResponse> {
  try {
    const res = await httpRequestCrossPlatform<BillingCatalogResponse>({
      url: buildCloudUrl('/v1/billing/catalog'),
      method: 'GET',
    });
    if (res.ok && res.data && Array.isArray(res.data.skus)) {
      return res.data;
    }
  } catch {
    // 兼容旧版服务端，自动回退 /v1/billing/skus
  }
  const fallback = await fetchBillingSkus();
  return { ...fallback, plans: [] };
}

export async function createBillingOrder(
  skuCode: string,
  channel: BillingChannel,
  returnUrl?: string
): Promise<BillingOrderDto> {
  return await authorizedJson<BillingOrderDto>({
    path: '/v1/billing/orders',
    method: 'POST',
    data: { skuCode, channel, ...(returnUrl ? { returnUrl } : {}) },
    fallbackError: '创建续费订单失败',
  });
}

export async function markBillingOrderPaid(orderId: string): Promise<MarkPaidResponse> {
  return await authorizedJson<MarkPaidResponse>({
    path: `/v1/billing/orders/${encodeURIComponent(orderId)}/mark-paid`,
    method: 'POST',
    fallbackError: '发送核销提醒失败',
  });
}

export async function fetchBillingOrderStatus(orderId: string): Promise<BillingOrderDto> {
  const order = await authorizedJson<BillingOrderDto>({
    path: `/v1/billing/orders/${encodeURIComponent(orderId)}`,
    method: 'GET',
    fallbackError: '查询订单状态失败',
  });
  if (order.status === 'paid') {
    await fetchRemoteEntitlements().catch(() => null);
  }
  return order;
}

function resolveInboxPlatformQuery(): 'weapp' | 'h5' {
  return isWeappEnv() ? 'weapp' : 'h5';
}

export async function fetchInboxMessages(limit = 40): Promise<InboxListResponse> {
  const platform = resolveInboxPlatformQuery();
  return await authorizedJson<InboxListResponse>({
    path: `/v1/messages?platform=${platform}&limit=${limit}`,
    method: 'GET',
    fallbackError: '加载站内信失败',
  });
}

export async function fetchInboxUnreadCount(): Promise<UnreadCountResponse> {
  const platform = resolveInboxPlatformQuery();
  return await authorizedJson<UnreadCountResponse>({
    path: `/v1/messages/unread-count?platform=${platform}`,
    method: 'GET',
    fallbackError: '获取未读消息数失败',
  });
}

export async function markInboxMessagesRead(params: {
  all?: boolean;
  items?: { id: string; source: MessageSource }[];
}): Promise<UnreadCountResponse> {
  const platform = resolveInboxPlatformQuery();
  return await authorizedJson<UnreadCountResponse>({
    path: `/v1/messages/read?platform=${platform}`,
    method: 'POST',
    data: {
      all: Boolean(params.all),
      items: params.items ?? [],
    },
    fallbackError: '标记已读失败',
  });
}

export interface DesktopHandoffApiRequest {
  title: string;
  pgn: string;
  currentPly?: number;
  totalMoves?: number;
  branchCount?: number;
  annotationCount?: number;
}

export async function sendDesktopHandoff(
  payload: DesktopHandoffApiRequest
): Promise<{ ok: boolean; messageId: string }> {
  return await authorizedJson<{ ok: boolean; messageId: string }>({
    path: '/v1/messages/handoff',
    method: 'POST',
    data: payload,
    fallbackError: '发送到桌面端失败，请稍后重试',
  });
}

export async function reportWeappSubscriptions(
  subscriptions: Array<{ templateId: string; scene: string }>
): Promise<boolean> {
  if (subscriptions.length === 0) return false;
  try {
    await authorizedJson<{ ok?: boolean }>({
      path: '/v1/messages/subscribe',
      method: 'POST',
      data: {
        platform: getClientPlatform(),
        subscriptions,
      },
      fallbackError: '上报订阅消息状态失败',
    });
    return true;
  } catch {
    return false;
  }
}

export async function deleteInboxMessage(
  source: MessageSource,
  id: string
): Promise<void> {
  await authorizedJson<void>({
    path: `/v1/messages/${source}/${encodeURIComponent(id)}`,
    method: 'DELETE',
    fallbackError: '删除消息失败',
  });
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

export async function fetchSyncRecord(
  entityType: EntityType,
  entityId: string
): Promise<SyncRecord> {
  return await authorizedJson<SyncRecord>({
    path: `/v1/sync/records/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
    method: 'GET',
    fallbackError: '按需拉取完整棋谱失败',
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
    throw parseProblemError(res.status, res.data, '确认扫码登录失败');
  }
  if (res.data?.auth?.tokens?.accessToken) {
    saveTokenPair(res.data.auth.tokens, res.data.auth.sessionId);
  }
  return res.data;
}

export async function recognizeBoardImageToFen(imageDataUrl: string): Promise<VisionBoardToFenResult> {
  let token = getStoredAccessToken();
  if (!token) {
    token = await tryRefreshTokens();
  }
  if (!token) {
    return {
      ok: false,
      code: 'auth_required',
      message: '请先登录云端账号后使用拍照识谱',
    };
  }

  const exec = (bearer: string) =>
    httpRequestCrossPlatform<VisionBoardToFenResult & { detail?: string }>({
      url: buildCloudUrl('/api/v1/vision/board-to-fen'),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      data: { imageDataUrl },
      timeoutMs: 25000,
    });

  try {
    let res = await exec(token);
    if (res.status === 401) {
      const nextToken = await tryRefreshTokens();
      if (!nextToken) {
        return {
          ok: false,
          code: 'auth_required',
          message: '登录状态已失效，请重新登录后使用拍照识谱',
        };
      }
      res = await exec(nextToken);
    }

    if (res.status === 401) {
      return {
        ok: false,
        code: 'auth_required',
        message: '登录状态已失效，请重新登录后使用拍照识谱',
      };
    }

    if (res.status === 429 || res.data?.code === 'quota_exceeded') {
      return {
        ok: false,
        code: 'quota_exceeded',
        message:
          res.data?.detail ||
          res.data?.message ||
          '今日免费识谱次数已用完，明日自动重置，或可在桌面/网页端升级 Pro 解锁更高额度',
      };
    }

    if (!res.ok || !res.data?.ok) {
      return {
        ok: false,
        code: res.data?.code,
        message: res.data?.detail || res.data?.message || `识谱请求未通过（状态码 ${res.status}）`,
      };
    }
    return res.data;
  } catch {
    return {
      ok: false,
      message: '当前处于离线或网络较慢环境，无法连接识谱服务，请检查网络或使用纯摆局手动摆盘',
    };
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

export async function fetchCloudContentPacks(): Promise<CloudContentPackListDto> {
  return await optionalAuthGetJson<CloudContentPackListDto>(
    '/v1/content/packs',
    '获取云端精选谱包目录失败'
  );
}

export async function fetchCloudLibraryCatalog(
  fallbackTrees: ProRepertoireTree[] = []
): Promise<{
  items: ProRepertoireTree[];
  fromCloud: boolean;
}> {
  try {
    const packs = await fetchCloudContentPacks();
    if (packs.packs?.length) {
      return { items: fallbackTrees, fromCloud: true };
    }
  } catch {
    // Offline or unsigned catalog falls back to the caller-supplied built-in trees.
  }
  return { items: fallbackTrees, fromCloud: false };
}

export interface ShareSnapshotCreateResult {
  code: string;
  scene: string;
  wxacodeDataUrl?: string | null;
}

export function buildShareLandingUrl(code: string): string {
  const clean = code.trim();
  return `${getCloudApiBase()}/s/${encodeURIComponent(clean)}`;
}

export async function createShareSnapshot(
  token: string,
  withWxacode = false
): Promise<ShareSnapshotCreateResult | null> {
  const trimmed = token.trim();
  if (!trimmed) return null;
  try {
    const res = await httpRequestCrossPlatform<ShareSnapshotCreateResult>({
      url: `${getCloudApiBase()}/v1/share/snapshots`,
      method: 'POST',
      data: { token: trimmed, withWxacode },
      timeoutMs: 4500,
    });
    if (res.status >= 200 && res.status < 300 && res.data?.code) {
      return res.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchShareSnapshot(code: string): Promise<string | null> {
  const clean = code.trim();
  if (!clean) return null;
  try {
    const res = await httpRequestCrossPlatform<{ code: string; token: string }>({
      url: `${getCloudApiBase()}/v1/share/snapshots/${encodeURIComponent(clean)}`,
      method: 'GET',
      timeoutMs: 5000,
    });
    if (res.status >= 200 && res.status < 300 && typeof res.data?.token === 'string') {
      return res.data.token;
    }
    return null;
  } catch {
    return null;
  }
}

export type CloudTrainingPuzzleKind = 'tactic' | 'endgame' | 'blindfold' | 'anti_trap' | 'daily';

export interface CloudTrainingPuzzleDto {
  itemKey: string;
  kind: CloudTrainingPuzzleKind;
  title: string;
  category: string;
  categoryLabel: string;
  fen: string;
  solutionIccs: string[];
  meta: Record<string, unknown>;
  accessTier?: 'free' | 'pro';
  packTag?: string;
  minClientVersion?: string;
  sortOrder: number;
  isActive: boolean;
  version: number;
}

export interface CloudTrainingCatalogResponse {
  version: number;
  items: CloudTrainingPuzzleDto[];
}

export async function fetchCloudTrainingPuzzles(params?: {
  kind?: CloudTrainingPuzzleKind;
  sinceVersion?: number;
  clientVersion?: string;
}): Promise<CloudTrainingCatalogResponse | null> {
  const qs: string[] = [];
  if (params?.kind) qs.push(`kind=${encodeURIComponent(params.kind)}`);
  if (typeof params?.sinceVersion === 'number' && params.sinceVersion > 0) {
    qs.push(`sinceVersion=${encodeURIComponent(String(params.sinceVersion))}`);
  }
  if (params?.clientVersion) {
    qs.push(`clientVersion=${encodeURIComponent(params.clientVersion)}`);
  }
  const suffix = qs.length > 0 ? `?${qs.join('&')}` : '';
  try {
    const res = await httpRequestCrossPlatform<CloudTrainingCatalogResponse>({
      url: `${getCloudApiBase()}/v1/content/training-puzzles${suffix}`,
      method: 'GET',
      timeoutMs: 5000,
    });
    if (res.status >= 200 && res.status < 300 && res.data && Array.isArray(res.data.items)) {
      return res.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchCloudDailyPuzzle(dateKey?: string): Promise<Record<string, unknown> | null> {
  const suffix = dateKey ? `?date=${encodeURIComponent(dateKey)}` : '';
  try {
    const res = await httpRequestCrossPlatform<Record<string, unknown>>({
      url: `${getCloudApiBase()}/v1/content/daily-puzzle${suffix}`,
      method: 'GET',
      timeoutMs: 4500,
    });
    if (res.status >= 200 && res.status < 300 && res.data) {
      return res.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchCloudContentPackGames(packKey: string): Promise<Record<string, unknown> | null> {
  const clean = packKey.trim();
  if (!clean) return null;
  try {
    return await optionalAuthGetJson<Record<string, unknown>>(
      `/v1/content/packs/${encodeURIComponent(clean)}/games`,
      '获取云端精选谱包对局失败'
    );
  } catch {
    return null;
  }
}
