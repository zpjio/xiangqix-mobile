import Taro from '@tarojs/taro';
import {
  AccountAuthMethod,
  AccountSessionState,
  AuthResponse,
  DeleteAccountResponse,
  detectCurrentDevice,
  DeviceInfo,
  DevicePlatform,
  EntitlementsResponse,
  LinkedDevice,
  maskIdentifier,
  MetaResponse,
  OtpSendResponse,
  Platform,
  QrTicketPollResponse,
  QrTicketPreviewResponse,
  RedeemResponse,
  TokenPair,
  UserProfile,
} from '@xiangqix/core';
import { ensureNativeBridge } from '../platformBridge';
import { httpRequestCrossPlatform } from '../taroAdapter';
import {
  APP_VERSION,
  authorizedJson,
  buildCloudUrl,
  clearAuthToken,
  consumeLogoutHandoffTokens,
  getClientPlatform,
  getEffectiveDeviceName,
  getOrCreateCloudDeviceId,
  getStoredAccessToken,
  getStoredRefreshToken,
  isWeappEnv,
  parseProblemError,
  parseProblemMessage,
  saveTokenPair,
  setCachedEntitlements,
} from './client';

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

export class AppleSignInCanceledError extends Error {
  constructor() {
    super('已取消 Apple 登录');
    this.name = 'AppleSignInCanceledError';
  }
}

async function requestNativeAppleCredential(): Promise<{
  identityToken: string;
  authorizationCode?: string;
  nonce?: string;
  email: string;
}> {
  if (typeof window === 'undefined') {
    throw new Error('当前环境不支持 Apple 一键登录');
  }
  ensureNativeBridge();
  const fn = window.XiangqiNativeBridge?.signInWithApple;
  if (typeof fn !== 'function') {
    throw new Error('当前版本暂不支持原生 Apple 登录，请升级至最新 iOS App 版本');
  }
  const nativeRes = await fn();
  if (nativeRes.canceled) {
    throw new AppleSignInCanceledError();
  }
  if (!nativeRes.ok || !nativeRes.identityToken) {
    throw new Error(nativeRes.error || '未能获取 Apple 授权凭证，请重试');
  }
  return {
    identityToken: nativeRes.identityToken,
    authorizationCode: nativeRes.authorizationCode || undefined,
    nonce: nativeRes.nonce || undefined,
    email: (nativeRes.email || '').trim(),
  };
}

export async function loginWithApple(params: {
  agreedLegalVersion?: string;
}): Promise<{ auth: AuthResponse; email: string }> {
  const cred = await requestNativeAppleCredential();
  const res = await httpRequestCrossPlatform<AuthResponse>({
    url: buildCloudUrl('/v1/auth/apple/login'),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: {
      identityToken: cred.identityToken,
      authorizationCode: cred.authorizationCode,
      nonce: cred.nonce,
      deviceId: getOrCreateCloudDeviceId(),
      deviceName: getEffectiveDeviceName(),
      platform: getClientPlatform(),
      appVersion: APP_VERSION,
      agreedLegalVersion: params.agreedLegalVersion,
    },
  });
  if (!res.ok || !res.data?.tokens?.accessToken) {
    throw parseProblemError(res.status, res.data, 'Apple 一键登录失败');
  }
  saveTokenPair(res.data.tokens, res.data.sessionId);
  return { auth: res.data, email: cred.email };
}

export async function bindApple(): Promise<UserProfile> {
  const cred = await requestNativeAppleCredential();
  return await authorizedJson<UserProfile>({
    path: '/v1/me/apple/bind',
    method: 'POST',
    data: {
      identityToken: cred.identityToken,
      authorizationCode: cred.authorizationCode,
      nonce: cred.nonce,
    },
    fallbackError: '绑定 Apple ID 失败',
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

/**
 * 微信小程序「仅老用户」静默恢复登录：
 * - 服务端仅匹配已注册账号，新用户返回 404 weapp_account_not_found，绝不自动建号；
 * - 失败/未注册/设备超限均静默返回 null，不弹窗打扰。
 */
export async function silentLoginWithWeappCode(): Promise<AuthResponse | null> {
  if (!isWeappEnv()) return null;
  try {
    const loginRes = await Taro.login();
    if (!loginRes?.code) return null;
    const res = await httpRequestCrossPlatform<AuthResponse>({
      url: buildCloudUrl('/v1/auth/weapp/silent-login'),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: {
        code: loginRes.code,
        deviceId: getOrCreateCloudDeviceId(),
        deviceName: getEffectiveDeviceName(),
        appVersion: APP_VERSION,
      },
    });
    if (!res.ok || !res.data?.tokens?.accessToken) {
      return null;
    }
    saveTokenPair(res.data.tokens, res.data.sessionId);
    return res.data;
  } catch {
    return null;
  }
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

export async function logoutRemoteAccount(
  allDevices = false,
  explicitTokens?: { accessToken?: string | null; refreshToken?: string | null }
): Promise<void> {
  const handoff = explicitTokens ? consumeLogoutHandoffTokens(explicitTokens.accessToken) : null;
  let token = explicitTokens
    ? handoff?.accessToken ?? explicitTokens.accessToken ?? null
    : getStoredAccessToken();
  let refreshToken = explicitTokens
    ? handoff?.refreshToken ?? explicitTokens.refreshToken ?? null
    : getStoredRefreshToken();
  const sendLogout = (bearer: string, rt: string | null) =>
    httpRequestCrossPlatform({
      url: buildCloudUrl('/v1/auth/logout'),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      data: {
        refreshToken: rt || undefined,
        allDevices,
      },
    });

  if (token || refreshToken) {
    try {
      let res = token ? await sendLogout(token, refreshToken) : { ok: false, status: 401 };
      // 若 accessToken 已过期导致 401，利用 refreshToken 换一次新凭证再吊销服务端会话，避免残留僵尸设备
      if (res.status === 401 && refreshToken) {
        const refRes = await httpRequestCrossPlatform<TokenPair>({
          url: buildCloudUrl('/v1/auth/refresh'),
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          data: {
            refreshToken,
            deviceId: getOrCreateCloudDeviceId(),
          },
        });
        if (refRes.ok && refRes.data?.accessToken) {
          token = refRes.data.accessToken;
          refreshToken = refRes.data.refreshToken || refreshToken;
          await sendLogout(token, refreshToken);
        }
      }
    } catch {
      // Clear local session regardless of network reachability
    }
  }
  if (!explicitTokens) {
    clearAuthToken();
  }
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
