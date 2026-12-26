import { getCoreStorage, getPlatformAdapter } from '../adapter/PlatformAdapter';
import { getRankForElo } from '../data/rankSystem';
import { isDueMistake } from './mistakeReview';
import {
  AccountAuthMethod,
  AccountSessionState,
  DevicePlatform,
  LinkedDevice,
  UserProgress,
} from '../types/xiangqi';

const ACCOUNT_SESSION_KEY = 'xiangqix_account_session_v1';

export interface LocalArchiveDigest {
  elo: number;
  rankName: string;
  rankedGames: number;
  wins: number;
  winRatePct: number;
  savedGamesCount: number;
  mistakeCount: number;
  dueMistakeCount: number;
  solvedPuzzlesCount: number;
}

export function detectCurrentDevice(): LinkedDevice {
  const adapter = getPlatformAdapter();
  if (adapter?.platform === 'weapp') {
    return {
      id: 'device-current-weapp',
      name: '微信小程序端',
      platform: 'mobile',
      appLabel: '象棋X复盘助手 · 微信小程序',
      lastActiveAt: Date.now(),
      isCurrent: true,
      locationHint: '本机当前会话',
    };
  }
  const g = globalThis as unknown as {
    navigator?: { userAgent?: string; standalone?: boolean };
    window?: { matchMedia?: (q: string) => { matches?: boolean } };
  };
  const ua = g.navigator?.userAgent || '';
  const isTouch = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua);
  const isWin = /Windows/i.test(ua);
  const isStandalone = Boolean(
    g.window?.matchMedia?.('(display-mode: standalone)').matches ||
      g.navigator?.standalone === true
  );

  let platform: DevicePlatform = 'web';
  let name = '当前浏览器端';

  if (isTouch) {
    platform = 'mobile';
    name = /iPhone|iPad/i.test(ua) ? 'iPhone / iPad 端' : 'Android 移动端';
  } else if (isMac) {
    platform = 'web';
    name = 'Mac 浏览器端';
  } else if (isWin) {
    platform = 'web';
    name = 'Windows 浏览器端';
  }

  return {
    id: 'device-current-web',
    name,
    platform,
    appLabel: isStandalone ? 'PWA 桌面应用' : 'Web 网页版',
    lastActiveAt: Date.now(),
    isCurrent: true,
    locationHint: '本机当前会话',
  };
}

export function createDefaultAccountSession(): AccountSessionState {
  return {
    isLoggedIn: false,
    profile: null,
    sync: {
      status: 'idle',
      lastSyncedAt: null,
      pendingChangesCount: 0,
      syncPrefsToCloud: true,
      devices: [detectCurrentDevice()],
      conflict: null,
    },
  };
}

export function loadAccountSession(): AccountSessionState {
  const fallback = createDefaultAccountSession();
  try {
    const raw = getCoreStorage().getItem(ACCOUNT_SESSION_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AccountSessionState>;
    const currentDevice = detectCurrentDevice();
    const rawDevices = Array.isArray(parsed.sync?.devices) ? parsed.sync.devices : [];
    const nonCurrentDevices = rawDevices.filter((d) => d && d.id !== currentDevice.id && !d.isCurrent);

    return {
      isLoggedIn: Boolean(parsed.isLoggedIn && parsed.profile),
      profile: parsed.profile || null,
      sync: {
        status:
          parsed.sync?.status === 'syncing'
            ? parsed.sync?.lastSyncedAt
              ? 'synced'
              : 'idle'
            : parsed.sync?.status || 'idle',
        lastSyncedAt: typeof parsed.sync?.lastSyncedAt === 'number' ? parsed.sync.lastSyncedAt : null,
        pendingChangesCount: typeof parsed.sync?.pendingChangesCount === 'number' ? parsed.sync.pendingChangesCount : 0,
        syncPrefsToCloud: parsed.sync?.syncPrefsToCloud !== false,
        devices: [currentDevice, ...nonCurrentDevices],
        conflict: parsed.sync?.conflict || null,
      },
    };
  } catch {
    return fallback;
  }
}

export function saveAccountSession(session: AccountSessionState): void {
  try {
    getCoreStorage().setItem(ACCOUNT_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota errors
  }
}

export function maskIdentifier(method: AccountAuthMethod, raw: string): string {
  const clean = raw.trim();
  if (method === 'phone') {
    if (clean.length >= 7) {
      return `${clean.slice(0, 3)}****${clean.slice(-4)}`;
    }
    return clean || '138****8888';
  }
  if (method === 'email') {
    const [local, domain] = clean.split('@');
    if (local && domain) {
      const prefix = local.slice(0, Math.min(3, local.length));
      return `${prefix}***@${domain}`;
    }
    return clean || 'chess***@xiangqix.app';
  }
  if (method === 'weapp') {
    return clean ? `微信棋友(${clean.slice(-4)})` : '微信一键登录';
  }
  if (method === 'apple') {
    if (clean && clean.includes('@')) {
      const [local, domain] = clean.split('@');
      if (local && domain) {
        const prefix = local.slice(0, Math.min(3, local.length));
        return `${prefix}***@${domain}`;
      }
    }
    return 'Apple 账号登录';
  }
  return '桌面端扫码授权';
}

const EMAIL_ADDRESS_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_OTP_CODE_RE = /^\d{4,8}$/;

export function isValidEmailAddress(email: string): boolean {
  return EMAIL_ADDRESS_RE.test(email.trim());
}

export function isValidEmailOtpCode(code: string): boolean {
  return EMAIL_OTP_CODE_RE.test(code.trim());
}

export function mapEmailAuthErrorCode(code?: string, status?: number): string | null {
  const normalized = (code || '').trim().toLowerCase();
  switch (normalized) {
    case 'otp_invalid':
    case 'invalid_otp':
      return '验证码不正确，请核对邮件中的数字';
    case 'otp_expired_or_missing':
    case 'otp_expired':
      return '验证码已过期或不存在，请重新获取';
    case 'rate_limited':
    case 'otp_cooldown':
    case 'too_many_requests':
      return '发送或尝试过于频繁，请稍后再试';
    case 'invalid_email':
      return '请输入有效的邮箱地址';
    case 'email_login_disabled':
      return '当前服务器暂未开放邮箱登录，请稍后再试或切换同步网关';
    case 'email_not_bound':
    case 'user_not_found':
      return '该邮箱尚未关联云端账号，请核对邮箱地址或先在微信小程序绑定该邮箱';
    case 'email_already_bound':
    case 'identity_conflict':
      return '该邮箱已绑定其他账号，请更换邮箱或直接使用该邮箱登录';
    default:
      if (status === 429) {
        return '发送或尝试过于频繁，请稍后再试';
      }
      return null;
  }
}

export function mapAppleAuthErrorCode(code?: string, status?: number): string | null {
  const normalized = (code || '').trim().toLowerCase();
  switch (normalized) {
    case 'apple_login_disabled':
    case 'apple_not_configured':
      return '当前服务器暂未开放 Apple 一键登录，请使用邮箱登录或稍后再试';
    case 'invalid_apple_token':
    case 'apple_nonce_mismatch':
    case 'apple_nonce_required':
    case 'apple_code_exchange_failed':
      return 'Apple 授权校验失败，请重新点击「通过 Apple 登录」重试';
    case 'apple_token_expired':
    case 'apple_token_reused':
      return 'Apple 授权凭证已过期，请重新授权登录';
    case 'apple_upstream_unavailable':
      return 'Apple 认证服务暂时不可用，请稍后重试';
    case 'apple_already_bound':
      return '该 Apple ID 已绑定其他象棋X账号，请直接用 Apple 登录或更换账号';
    case 'account_already_has_apple':
      return '当前账号已绑定其他 Apple ID';
    case 'reg_ip_rate_limited':
    case 'reg_device_rate_limited':
    case 'rate_limited':
    case 'too_many_requests':
      return '当前操作过于频繁，请稍后再试';
    case 'account_disabled':
      return '该账号当前状态异常，请联系客服协助处理';
    default:
      if (status === 429) {
        return '当前操作过于频繁，请稍后再试';
      }
      return null;
  }
}

export function mapDeleteAccountErrorCode(code?: string, status?: number): string | null {
  const normalized = (code || '').trim().toLowerCase();
  if (status === 404 || status === 405) {
    return '当前同步网关暂未启用自助注销接口（DELETE /v1/me），请待服务端升级后再试';
  }
  switch (normalized) {
    case 'session_revoked':
    case 'invalid_token':
    case 'missing_token':
      return '当前登录状态已失效，请重新登录后再执行注销';
    case 'rate_limited':
    case 'too_many_requests':
      return '操作过于频繁，请稍后再试';
    case 'account_disabled':
      return '该账号当前状态异常，请联系客服协助处理';
    case 'active_subscription_blocked':
      return '当前账号存在未取消的订阅，请先取消订阅后再尝试注销';
    default:
      if (status === 401) {
        return '当前登录状态已失效，请重新登录后再执行注销';
      }
      if (status === 429) {
        return '操作过于频繁，请稍后再试';
      }
      return null;
  }
}

export function buildLocalArchiveDigest(progress: UserProgress): LocalArchiveDigest {
  const { elo, rankedGames, wins } = progress.rankProfile;
  const rankName = getRankForElo(elo).current.name;
  const winRatePct = rankedGames > 0 ? Math.round((wins / rankedGames) * 100) : 0;
  const now = Date.now();
  const dueMistakeCount = progress.mistakeBook.filter((m) => isDueMistake(m, now)).length;
  const solvedPuzzlesCount =
    Object.keys(progress.solvedPuzzles || {}).length +
    Object.keys(progress.masteredTactics || {}).length +
    Object.keys(progress.endgameClears || {}).length +
    Object.keys(progress.antiTrapClears || {}).length;

  return {
    elo,
    rankName,
    rankedGames,
    wins,
    winRatePct,
    savedGamesCount: progress.savedGames.length,
    mistakeCount: progress.mistakeBook.length,
    dueMistakeCount,
    solvedPuzzlesCount,
  };
}

export function formatSyncRelativeTime(ts: number | null): string {
  if (!ts) return '尚未同步';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return '刚刚';
  if (diffSec < 60) return `${diffSec} 秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;
  return new Date(ts).toLocaleDateString();
}
