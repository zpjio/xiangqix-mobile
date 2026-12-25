import Taro from '@tarojs/taro';
import {
  detectCurrentDevice,
  DeviceInfo,
  EntitlementsResponse,
  generateUuidV4,
  getCoreStorage,
  Platform,
  ProblemDetails,
  TokenPair,
} from '@xiangqix/core';
import { detectPlatformEnvironment } from '../platformBridge';
import { httpRequestCrossPlatform } from '../taroAdapter';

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
const ACCESS_TOKEN_EXPIRES_AT_KEY = 'xiangqix_jwt_access_expires_at_v1';
const REFRESH_TOKEN_STORAGE_KEY = 'xiangqix_jwt_refresh_token_v1';
const CLOUD_DEVICE_ID_KEY = 'xiangqix_cloud_device_id_v1';
const CLOUD_SESSION_ID_KEY = 'xiangqix_cloud_session_id_v1';
const CLOUD_ENTITLEMENTS_KEY = 'xiangqix_cloud_entitlements_v1';
const PROACTIVE_REFRESH_MARGIN_MS = 60_000;

export const APP_VERSION = '1.0.0';

interface LogoutTokenHandoff {
  originalAccessToken: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  updatedAt: number;
}

const LOGOUT_HANDOFF_TTL_MS = 15_000;
let logoutTokenHandoff: LogoutTokenHandoff | null = null;

export function getLogoutHandoffTokens(
  originalAccessToken?: string | null
): { accessToken: string | null; refreshToken: string | null } | null {
  if (!logoutTokenHandoff) return null;
  if (Date.now() - logoutTokenHandoff.updatedAt > LOGOUT_HANDOFF_TTL_MS) {
    logoutTokenHandoff = null;
    return null;
  }
  if (
    originalAccessToken &&
    logoutTokenHandoff.originalAccessToken &&
    logoutTokenHandoff.originalAccessToken !== originalAccessToken
  ) {
    return null;
  }
  return {
    accessToken: logoutTokenHandoff.accessToken,
    refreshToken: logoutTokenHandoff.refreshToken,
  };
}

export function updateLogoutHandoffTokens(
  originalAccessToken: string | null,
  tokens: { accessToken: string | null; refreshToken: string | null }
): void {
  logoutTokenHandoff = {
    originalAccessToken,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    updatedAt: Date.now(),
  };
}

export function consumeLogoutHandoffTokens(
  originalAccessToken?: string | null
): { accessToken: string | null; refreshToken: string | null } | null {
  const matched = getLogoutHandoffTokens(originalAccessToken);
  if (matched) {
    logoutTokenHandoff = null;
  }
  return matched;
}

export function isWeappEnv(): boolean {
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

export function buildCloudUrl(routePath: string): string {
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

export function getStoredAccessToken(): string | null {
  try {
    return getCoreStorage().getItem(ACCESS_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredRefreshToken(): string | null {
  try {
    return getCoreStorage().getItem(REFRESH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredAccessTokenExpiresAt(): number | null {
  try {
    const raw = getCoreStorage().getItem(ACCESS_TOKEN_EXPIRES_AT_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function isAccessTokenExpiringSoon(marginMs = PROACTIVE_REFRESH_MARGIN_MS): boolean {
  const expiresAt = getStoredAccessTokenExpiresAt();
  if (expiresAt === null) return false;
  return Date.now() + marginMs >= expiresAt;
}

export function saveTokenPair(tokens: TokenPair, sessionId?: string): void {
  logoutTokenHandoff = null;
  try {
    const s = getCoreStorage();
    s.setItem(ACCESS_TOKEN_STORAGE_KEY, tokens.accessToken);
    s.setItem(REFRESH_TOKEN_STORAGE_KEY, tokens.refreshToken);
    if (typeof tokens.expiresInSec === 'number' && tokens.expiresInSec > 0) {
      s.setItem(ACCESS_TOKEN_EXPIRES_AT_KEY, String(Date.now() + tokens.expiresInSec * 1000));
    } else {
      s.removeItem(ACCESS_TOKEN_EXPIRES_AT_KEY);
    }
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
    const prevAccess = s.getItem(ACCESS_TOKEN_STORAGE_KEY);
    const prevRefresh = s.getItem(REFRESH_TOKEN_STORAGE_KEY);
    if (prevAccess || prevRefresh) {
      logoutTokenHandoff = {
        originalAccessToken: prevAccess || null,
        accessToken: prevAccess || null,
        refreshToken: prevRefresh || null,
        updatedAt: Date.now(),
      };
    }
    s.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    s.removeItem(ACCESS_TOKEN_EXPIRES_AT_KEY);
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

export function setCachedEntitlements(ent: EntitlementsResponse | null): void {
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

let cachedCloudDeviceId: string | null = null;

export function getOrCreateCloudDeviceId(): string {
  try {
    const s = getCoreStorage();
    const existing = s.getItem(CLOUD_DEVICE_ID_KEY);
    if (existing && existing.trim().length > 0) {
      cachedCloudDeviceId = existing.trim();
      return cachedCloudDeviceId;
    }
    const platform = getClientPlatform();
    const prefix =
      platform === 'weapp'
        ? 'wx'
        : platform === 'ios'
        ? 'ios'
        : platform === 'android'
        ? 'and'
        : 'h5';
    const created =
      cachedCloudDeviceId ?? `${prefix}_${generateUuidV4().replace(/-/g, '').slice(0, 20)}`;
    cachedCloudDeviceId = created;
    try {
      s.setItem(CLOUD_DEVICE_ID_KEY, created);
    } catch {
      // 存储写入偶发失败时保持当前会话内 deviceId 稳定，后续调用再尝试回写
    }
    return created;
  } catch {
    if (!cachedCloudDeviceId) {
      cachedCloudDeviceId = `mob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    }
    return cachedCloudDeviceId;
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

export function parseProblemError(status: number, data: unknown, fallback: string): ApiProblemError {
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

export function parseProblemMessage(status: number, data: unknown, fallback: string): string {
  return parseProblemError(status, data, fallback).message;
}

type RefreshResult =
  | { token: string }
  | { token: null; reason: 'revoked' | 'network' | 'missing' };

// 并发 refresh 单飞锁：避免多个 401 同时刷新同一 refreshToken 触发服务端 reuse_detected 误杀整条会话链
let refreshInFlight: Promise<RefreshResult> | null = null;

async function tryRefreshTokensDetailed(): Promise<RefreshResult> {
  if (refreshInFlight) return refreshInFlight;
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return { token: null, reason: 'missing' };

  refreshInFlight = (async (): Promise<RefreshResult> => {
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
        return { token: res.data.accessToken };
      }
      if (res.status === 401 || res.status === 403) {
        const err = parseProblemError(res.status, res.data, '登录状态已失效');
        clearAuthToken();
        emitAuthInvalidated(err.code || 'session_revoked');
        return { token: null, reason: 'revoked' };
      }
      return { token: null, reason: 'network' };
    } catch {
      // network error — keep tokens intact
      return { token: null, reason: 'network' };
    }
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export async function tryRefreshTokens(): Promise<string | null> {
  const result = await tryRefreshTokensDetailed();
  return result.token;
}

export async function authorizedJson<R>(options: {
  path: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  data?: Record<string, unknown> | unknown;
  fallbackError: string;
}): Promise<R> {
  let token = getStoredAccessToken();
  if (!token || isAccessTokenExpiringSoon()) {
    const refreshed = await tryRefreshTokensDetailed();
    if (refreshed.token !== null) {
      token = refreshed.token;
    } else if (!token && refreshed.reason === 'network') {
      throw new ApiProblemError('网络连接异常，暂时无法刷新登录状态，请稍后重试', {
        status: 0,
        code: 'network_error',
      });
    } else if (refreshed.reason === 'revoked') {
      token = null;
    }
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
    const next = await tryRefreshTokensDetailed();
    if (next.token === null) {
      if (next.reason === 'network') {
        throw new ApiProblemError('网络波动导致登录态刷新失败，请稍后重试', {
          status: 0,
          code: 'network_error',
        });
      }
      throw new ApiProblemError('登录状态已失效或已在其他设备下线，请重新登录', {
        status: 401,
        code: 'session_revoked',
      });
    }
    token = next.token;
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

export async function optionalAuthGetJson<R>(path: string, fallbackError: string): Promise<R> {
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
