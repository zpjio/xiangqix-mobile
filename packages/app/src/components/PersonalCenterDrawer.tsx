import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookMarked,
  CalendarCheck2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  CloudOff,
  Coins,
  Laptop,
  LogOut,
  Mail,
  Monitor,
  Pencil,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import {
  AccountSessionState,
  EntitlementsResponse,
  InboxMessageDto,
  LinkedDevice,
  MessageCategory,
  MobileTab,
  UserPreferences,
  UserProgress,
} from '@xiangqix/core';
import {
  ApiProblemError,
  deleteInboxMessage,
  fetchInboxMessages,
  fetchInboxUnreadCount,
  fetchServerMeta,
  markInboxMessagesRead,
} from '@/adapters/backendApi';
import {
  buildLocalArchiveDigest,
  formatSyncRelativeTime,
  isValidEmailAddress,
  isValidEmailOtpCode,
  mapEmailAuthErrorCode,
} from '@xiangqix/core';
import { detectPlatformEnvironment } from '@/adapters/platformBridge';
import {
  getEffectiveConsecutiveDays,
  getNextCheckInReward,
  normalizePointsWallet,
} from '@xiangqix/core';
import { analyzeMistakeWeaknessProfile } from '@xiangqix/core';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';
import { decrementOpenModalCount, incrementOpenModalCount } from '@/store/appStore';
import { DeleteAccountModal } from './DeleteAccountModal';
import { MembershipSheet } from './MembershipSheet';
import { ToggleSwitch } from './ui';
import { OFFICIAL_WEBSITE_URL, WeappContactButton } from './WeappContactButton';

const IS_WEAPP = process.env.TARO_ENV === 'weapp';

export type PersonalCenterSection = 'card' | 'wallet' | 'sync';

interface PersonalCenterDrawerProps {
  open: boolean;
  isOnline: boolean;
  session: AccountSessionState;
  progress: UserProgress;
  prefs?: UserPreferences;
  initialSection?: PersonalCenterSection;
  suppressEscape?: boolean;
  onClose: () => void;
  onOpenLogin: () => void;
  onUpdateProfile: (patch: { nickname: string; sealChar: string }) => void;
  onBindEmail?: (email: string, code: string) => Promise<void>;
  onSendBindCode?: (email: string) => Promise<number>;
  onUpdatePrefs?: (patch: Partial<UserPreferences>) => void;
  onTriggerSync: () => void;
  onRefreshCloud?: () => void;
  onRedeemCode?: (code: string) => Promise<{ redeemed: boolean; planCode: string }>;
  onToggleSyncPrefs: (enabled: boolean) => void;
  onResolveConflict: (strategy: 'merge' | 'cloud-override') => void;
  onRemoveDevice: (deviceId: string) => void;
  onLogout: () => void;
  onDeleteAccount?: (options: { clearLocalData: boolean }) => Promise<void>;
  entitlements?: EntitlementsResponse | null;
  cloudSyncError?: string | null;
  onOpenSettings: () => void;
  onNavigateTab: (tab: MobileTab) => void;
  onOpenChallengeShortcut?: (target: 'daily' | 'mistakes' | 'repertoire') => void;
  onOpenStudioShortcut?: (target: 'archive') => void;
  onCheckIn?: () => { awarded: number; consecutiveDays: number; alreadyCheckedIn: boolean };
}

type ActivePane = 'home' | 'card' | 'messages' | 'sync' | 'security';

const PANE_TITLES: Record<Exclude<ActivePane, 'home'>, string> = {
  card: '棋力档案与资产',
  messages: '站内消息',
  sync: '云同步与设备',
  security: '账号安全与帮助',
};

function formatLedgerDate(ts: number): string {
  const dt = new Date(ts);
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${m}-${d} ${hh}:${mm}`;
}

function formatExpiryDate(ts: number): string {
  const dt = new Date(ts);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatBindEmailError(err: unknown, fallback: string): string {
  if (err instanceof ApiProblemError) {
    return mapEmailAuthErrorCode(err.code, err.status) || err.detail || err.message || fallback;
  }
  if (err instanceof Error) {
    return err.message || fallback;
  }
  return fallback;
}

export const PersonalCenterDrawer: React.FC<PersonalCenterDrawerProps> = ({
  open,
  isOnline,
  session,
  progress,
  initialSection = 'card',
  suppressEscape = false,
  onClose,
  onOpenLogin,
  onUpdateProfile,
  onBindEmail,
  onSendBindCode,
  onTriggerSync,
  onRefreshCloud,
  onRedeemCode,
  onToggleSyncPrefs,
  onResolveConflict,
  onRemoveDevice,
  onLogout,
  onDeleteAccount,
  entitlements,
  cloudSyncError,
  onNavigateTab,
  onOpenChallengeShortcut,
  onOpenStudioShortcut,
  onCheckIn,
}) => {
  const [activePane, setActivePane] = useState<ActivePane>(
    initialSection === 'sync' ? 'sync' : 'home'
  );
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [draftNickname, setDraftNickname] = useState('');
  const [draftSeal, setDraftSeal] = useState('');
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmRemoveDeviceId, setConfirmRemoveDeviceId] = useState<string | null>(null);
  const [confirmRemoveAllOthers, setConfirmRemoveAllOthers] = useState(false);
  const [checkInNotice, setCheckInNotice] = useState<string | null>(null);
  const [ledgerExpanded, setLedgerExpanded] = useState(false);
  const [showRedeem, setShowRedeem] = useState(false);
  const [redeemInput, setRedeemInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [showBindEmail, setShowBindEmail] = useState(false);
  const [bindEmailInput, setBindEmailInput] = useState('');
  const [bindCode, setBindCode] = useState('');
  const [bindSending, setBindSending] = useState(false);
  const [bindSubmitting, setBindSubmitting] = useState(false);
  const [bindCooldown, setBindCooldown] = useState(0);
  const [bindError, setBindError] = useState<string | null>(null);
  const [bindSuccess, setBindSuccess] = useState<string | null>(null);
  const [emailBindEnabled, setEmailBindEnabled] = useState<boolean | null>(null);
  const [redeemUiEnabled, setRedeemUiEnabled] = useState<boolean>(() => process.env.TARO_ENV !== 'weapp');
  const [billingEnabled, setBillingEnabled] = useState(false);
  const [showMembershipSheet, setShowMembershipSheet] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deleteCompletedNotice, setDeleteCompletedNotice] = useState<string | null>(null);
  const [showEntitlementDetails, setShowEntitlementDetails] = useState(false);
  const [copiedDesktopUrl, setCopiedDesktopUrl] = useState(false);
  const [inboxMessages, setInboxMessages] = useState<InboxMessageDto[]>([]);
  const [inboxUnreadCount, setInboxUnreadCount] = useState(0);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);

  const emailBound = Boolean(session.profile?.providers?.includes('email'));
  // 已绑定邮箱的掩码地址：邮箱登录时用 identifierMask，微信登录时用服务端回填的 maskedEmail。
  const boundEmailMask =
    session.profile?.authMethod === 'email'
      ? session.profile.identifierMask
      : session.profile?.maskedEmail || null;
  const showEmailBind = emailBindEnabled !== false;

  useEffect(() => {
    if (bindCooldown <= 0) return;
    const timer = setTimeout(() => setBindCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => clearTimeout(timer);
  }, [bindCooldown]);

  const handleSendBindCodeClick = async () => {
    if (!onSendBindCode || bindSending || bindCooldown > 0) return;
    const clean = bindEmailInput.trim();
    if (!isValidEmailAddress(clean)) {
      setBindError('请输入有效的邮箱地址');
      return;
    }
    setBindError(null);
    setBindSuccess(null);
    setBindSending(true);
    try {
      const cooldown = await onSendBindCode(clean);
      setBindCooldown(cooldown || 60);
    } catch (err) {
      setBindError(formatBindEmailError(err, '发送验证码失败'));
    } finally {
      setBindSending(false);
    }
  };

  const handleBindSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onBindEmail) return;
    const clean = bindEmailInput.trim();
    if (!isValidEmailAddress(clean)) {
      setBindError('请输入有效的邮箱地址');
      return;
    }
    if (!isValidEmailOtpCode(bindCode)) {
      setBindError('请输入邮箱收到的验证码');
      return;
    }
    const wasBound = emailBound;
    setBindError(null);
    setBindSuccess(null);
    setBindSubmitting(true);
    try {
      await onBindEmail(clean, bindCode.trim());
      setBindCode('');
      setBindEmailInput('');
      setBindCooldown(0);
      setShowBindEmail(false);
      setBindSuccess(
        wasBound
          ? `已将关联邮箱更换为 ${clean}，旧邮箱不再关联当前账号。`
          : '已绑定，今后换设备或微信变动都能用邮箱验证码找回账号。',
      );
    } catch (err) {
      setBindError(formatBindEmailError(err, '绑定失败'));
    } finally {
      setBindSubmitting(false);
    }
  };

  const digest = useMemo(() => buildLocalArchiveDigest(progress), [progress]);
  const isCalibrated =
    progress.rankProfile.rankedGames > 0 ||
    Boolean(progress.rankProfile.quickAssessmentCompletedAt);
  const rankInfo = useMemo(() => getRankForElo(progress.rankProfile.elo), [progress.rankProfile.elo]);
  const weakness = useMemo(
    () => analyzeMistakeWeaknessProfile(progress.mistakeBook),
    [progress.mistakeBook]
  );
  const platformEnv = useMemo(() => detectPlatformEnvironment(), []);
  // Strict compliance guard: WeChat Mini Program (`weapp`) and iOS native App (App Store 3.1.1)
  // never render external H5 QR payment UI.
  const canShowH5Billing =
    process.env.TARO_ENV !== 'weapp' &&
    !platformEnv.isMiniProgram &&
    !platformEnv.isIosNative &&
    billingEnabled;

  const wallet = useMemo(() => normalizePointsWallet(progress.pointsWallet), [progress.pointsWallet]);
  const nextCheckIn = useMemo(() => getNextCheckInReward(wallet), [wallet]);
  const consecutiveDays = useMemo(() => getEffectiveConsecutiveDays(wallet), [wallet]);
  const recentLedger = useMemo(() => wallet.ledger.slice(0, 5), [wallet.ledger]);

  useEffect(() => {
    if (!open) {
      setIsEditingProfile(false);
      setProfileErr(null);
      setSyncNotice(null);
      setConfirmLogout(false);
      setCheckInNotice(null);
      setLedgerExpanded(false);
      setRedeemError(null);
      setBindError(null);
      setShowDeleteAccount(false);
      setDeleteCompletedNotice(null);
      return;
    }
    setActivePane(initialSection === 'sync' ? 'sync' : 'home');
    if (session.isLoggedIn) {
      setDeleteCompletedNotice(null);
      onRefreshCloud?.();
      void fetchServerMeta().then((m) => {
        if (!m) return;
        setEmailBindEnabled(m.features.emailBindEnabled ?? true);
        setRedeemUiEnabled(Boolean(m.features.redeemUiEnabled));
        setBillingEnabled(Boolean(m.features.billingEnabled));
      });
      void fetchInboxUnreadCount()
        .then((res) => setInboxUnreadCount(res.unreadCount))
        .catch(() => {});
    }
  }, [open, initialSection, session.isLoggedIn, onRefreshCloud]);

  useEffect(() => {
    if (!open || activePane !== 'messages' || !session.isLoggedIn) return;
    let alive = true;
    setInboxLoading(true);
    setInboxError(null);
    void fetchInboxMessages(40)
      .then((res) => {
        if (!alive) return;
        setInboxMessages(res.messages);
        setInboxUnreadCount(res.unreadCount);
      })
      .catch((err) => {
        if (!alive) return;
        setInboxError(err instanceof Error ? err.message : '加载消息失败');
      })
      .finally(() => {
        if (alive) setInboxLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, activePane, session.isLoggedIn]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (suppressEscape || showDeleteAccount || showMembershipSheet) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    incrementOpenModalCount();
    const body = typeof document !== 'undefined' ? document.body : null;
    const prevOverflow = body?.style.overflow;
    if (body) body.style.overflow = 'hidden';
    const hasWinEvents = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWinEvents) window.addEventListener('keydown', handleKeyDown);
    return () => {
      decrementOpenModalCount();
      if (body && prevOverflow !== undefined) body.style.overflow = prevOverflow;
      if (hasWinEvents && typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [open, suppressEscape, showDeleteAccount, showMembershipSheet]);

  if (!open) return null;

  const profile = session.profile;

  const handleDailyCheckInClick = () => {
    if (!onCheckIn || nextCheckIn.alreadyCheckedIn) return;
    const res = onCheckIn();
    if (!res.alreadyCheckedIn && res.awarded > 0) {
      setCheckInNotice(
        res.consecutiveDays > 1
          ? `签到成功，到账 +${res.awarded} 积分（已连签 ${res.consecutiveDays} 天）`
          : `签到成功，到账 +${res.awarded} 积分`
      );
    }
  };

  const startEditProfile = () => {
    if (!profile) return;
    setDraftNickname(profile.nickname);
    setDraftSeal(profile.sealChar);
    setProfileErr(null);
    setIsEditingProfile(true);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNick = draftNickname.trim();
    if (!cleanNick) {
      setProfileErr('棋友昵称不能为空');
      return;
    }
    const sealChars = Array.from(draftSeal.trim());
    const nickChars = Array.from(cleanNick);
    const cleanSeal = (sealChars.slice(0, 2).join('') || nickChars[0] || '棋').toUpperCase();
    onUpdateProfile({ nickname: nickChars.slice(0, 14).join(''), sealChar: cleanSeal });
    setIsEditingProfile(false);
    setProfileErr(null);
  };

  const renderDeviceIcon = (platform: LinkedDevice['platform']) => {
    if (platform === 'mobile') return Smartphone;
    if (platform === 'desktop-mac' || platform === 'desktop-win') return Laptop;
    return Monitor;
  };

  const renderSyncSummary = () => {
    if (!session.isLoggedIn) {
      return {
        icon: CloudOff,
        color: 'var(--xq-text-muted)',
        title: '未登录账号',
        detail: '登录后可自动同步收藏棋谱、错题与段位战绩',
        spinning: false,
      };
    }
    if (session.sync.status === 'syncing') {
      return {
        icon: RefreshCw,
        color: 'var(--xq-accent-gold)',
        title: '正在同步云端记录…',
        detail: '自动合并你的棋谱、错题与段位战绩',
        spinning: true,
      };
    }
    if (session.sync.status === 'conflict' && session.sync.conflict) {
      return {
        icon: AlertTriangle,
        color: 'var(--xq-radar-warn)',
        title: `${session.sync.conflict.sourceDeviceName} 有新记录`,
        detail: '请选择保留双端全部记录，或以另一台设备为准',
        spinning: false,
      };
    }
    if (!isOnline || session.sync.status === 'offline') {
      return {
        icon: CloudOff,
        color: 'var(--xq-accent-amber)',
        title: `网络离线 · ${Math.max(1, session.sync.pendingChangesCount)} 项待同步`,
        detail: '记录已保存在本机，联网后自动同步',
        spinning: false,
      };
    }
    if (session.sync.status === 'synced') {
      return {
        icon: CheckCircle2,
        color: 'var(--xq-accent-jade)',
        title: `已同步 · ${formatSyncRelativeTime(session.sync.lastSyncedAt)}`,
        detail: `已关联 ${session.sync.devices.length} 台设备`,
        spinning: false,
      };
    }
    return {
      icon: Cloud,
      color: 'var(--xq-accent-gold)',
      title: '云端同步已就绪',
      detail: '可随时同步手机与电脑端记录',
      spinning: false,
    };
  };

  const syncSummary = renderSyncSummary();
  const SyncIcon = syncSummary.icon;

  const syncScopeItems: { label: string; count: string; detail: string }[] = [
    { label: '收藏棋谱', count: `${digest.savedGamesCount} 局`, detail: '对局与复盘收藏' },
    { label: '错题档案', count: `${digest.mistakeCount} 道`, detail: '实战漏着与复习进度' },
    { label: '段位战绩', count: isCalibrated ? `${digest.elo} 分` : '待定级', detail: '棋力分、历史最高与连胜' },
    { label: '专题练习', count: `${digest.solvedPuzzlesCount} 题`, detail: '杀法、残局与开局进度' },
  ];

  const phaseLabels: Record<'opening' | 'middlegame' | 'endgame', string> = {
    opening: '开局',
    middlegame: '中局',
    endgame: '残局',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="个人中心"
      className="fixed inset-0 z-50 flex items-end lg:items-stretch lg:justify-end animate-backdrop-fade backdrop-blur-[2px]"
      style={{ backgroundColor: 'var(--xq-bg-backdrop)' }}
      onClick={onClose}
    >
      <div
        className="w-full h-[100dvh] lg:w-[440px] lg:max-w-[92vw] lg:h-full rounded-none lg:border-l shadow-2xl flex flex-col xq-elevated animate-sheet-up lg:animate-drawer-right overflow-hidden"
        style={{ borderColor: 'var(--xq-border-strong)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部栏（左侧统一返回键，避开小程序右上胶囊，消除误触） */}
        <div
          className="px-4 sm:px-5 py-2.5 pt-[max(0.75rem,var(--xq-status-bar-top,0px))] lg:pt-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            borderColor: 'var(--xq-border-subtle)',
            paddingRight: IS_WEAPP
              ? 'max(1rem, calc(0.5rem + var(--xq-capsule-right-inset, 0px)))'
              : undefined,
          }}
        >
          <div className="min-w-0 flex items-center gap-2">
            <button
              type="button"
              onClick={() => (activePane !== 'home' ? setActivePane('home') : onClose())}
              aria-label={activePane !== 'home' ? '返回个人中心' : '关闭个人中心'}
              className="min-h-[44px] min-w-[44px] -ml-1.5 px-2 rounded-xl xq-text-primary hover:bg-[var(--xq-bg-hover)] inline-flex items-center gap-0.5 text-[13px] font-semibold cursor-pointer shrink-0 transition-colors"
            >
              <ChevronLeft className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
              <span>返回</span>
            </button>
            <h2 className="text-[15.5px] font-bold font-serif-sc xq-text-primary truncate">
              {activePane !== 'home' ? PANE_TITLES[activePane] : '个人中心'}
            </h2>
            {activePane === 'home' && (
              <span className="text-xs xq-text-muted font-mono-tabular whitespace-nowrap">
                {isCalibrated ? `${rankInfo.current.name} · ${digest.elo}` : '棋力待定级'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭个人中心"
            className="hidden lg:flex min-w-[44px] min-h-[44px] -mr-1.5 rounded-xl xq-btn-secondary items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 主体滚动区（使用块级流式排布 + min-h-0，防止小屏手机弹性压扁裁切顶部签到区） */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 pt-3.5 pb-[calc(1.25rem+max(env(safe-area-inset-bottom,0px),var(--xq-safe-bottom,0px)))] space-y-3.5">
          {/* 首页总览：身份卡 + iOS 分组导航清单 */}
          {activePane === 'home' && (
            <div className="flex flex-col gap-3.5">
          {/* 1. 顶部身份 + 每日签到集成卡片（单层海拔，细线分隔） */}
          <div
            className="rounded-2xl xq-surface border overflow-hidden"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            {/* 身份行 */}
            <div className="p-3.5 sm:p-4">
              {!session.isLoggedIn || !profile ? (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-11 h-11 rounded-xl border flex items-center justify-center font-serif-sc text-base font-bold shrink-0 xq-text-secondary"
                        style={{
                          borderColor: 'var(--xq-border-strong)',
                          backgroundColor: 'var(--xq-bg-elevated)',
                        }}
                      >
                        客
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold xq-text-primary truncate">游客棋友</div>
                        <div className="text-xs xq-text-muted mt-0.5 truncate">
                          本机积分与收藏已保存 · 登录后跨端同步
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenLogin}
                      className="min-h-[40px] px-3.5 rounded-xl xq-btn-primary text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      登录同步
                    </button>
                  </div>
                  {deleteCompletedNotice && (
                    <div
                      className="rounded-xl px-3 py-2 text-xs flex items-center gap-1.5"
                      style={{
                        backgroundColor: 'rgba(31, 157, 107, 0.12)',
                        color: 'var(--xq-accent-jade)',
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{deleteCompletedNotice}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center font-serif-sc text-lg font-bold shrink-0 select-none"
                        style={{
                          backgroundColor: 'var(--xq-eval-red)',
                          color: 'var(--xq-text-on-accent)',
                        }}
                      >
                        {profile.sealChar}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold font-serif-sc xq-text-primary truncate">
                          {profile.nickname}
                        </div>
                        <div className="text-xs xq-text-muted mt-0.5 truncate font-mono-tabular">
                          {profile.identifierMask} · {session.sync.devices.length} 台设备
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={startEditProfile}
                      aria-label="编辑昵称与印章字"
                      className="min-w-[40px] min-h-[40px] rounded-xl xq-btn-secondary flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  </div>

                  {isEditingProfile && (
                    <form
                      onSubmit={handleSaveProfile}
                      className="pt-3.5 border-t flex flex-col gap-3"
                      style={{ borderColor: 'var(--xq-border-subtle)' }}
                    >
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <label className="font-medium xq-text-secondary">棋手昵称</label>
                          <span className="font-mono-tabular xq-text-muted">{draftNickname.trim().length}/14</span>
                        </div>
                        <input
                          type="text"
                          maxLength={14}
                          value={draftNickname}
                          onChange={(e) => setDraftNickname(e.target.value)}
                          placeholder="输入棋手昵称"
                          aria-label="棋手昵称"
                          className="w-full min-h-[44px] px-3.5 rounded-xl xq-elevated border text-sm xq-text-primary focus:outline-none focus:ring-2 focus:ring-[var(--xq-accent-gold)]"
                          style={{ borderColor: 'var(--xq-border-strong)' }}
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <label className="font-medium xq-text-secondary">方印汉字（1–2 字）</label>
                          <span className="xq-text-muted">实时预览左侧红印</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div
                            className="w-11 h-11 rounded-xl flex items-center justify-center font-serif-sc text-base font-bold shrink-0 select-none"
                            style={{
                              backgroundColor: 'var(--xq-eval-red)',
                              color: 'var(--xq-text-on-accent)',
                            }}
                          >
                            {draftSeal.trim() || profile.sealChar}
                          </div>
                          <input
                            type="text"
                            maxLength={2}
                            value={draftSeal}
                            onChange={(e) => setDraftSeal(e.target.value)}
                            placeholder="印字"
                            aria-label="方印汉字（1到2字）"
                            className="w-20 min-h-[44px] px-2.5 rounded-xl xq-elevated border text-sm text-center font-serif-sc xq-text-primary focus:outline-none focus:ring-2 focus:ring-[var(--xq-accent-gold)] shrink-0"
                            style={{ borderColor: 'var(--xq-border-strong)' }}
                          />
                          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                            {(['帅', '将', '弈', '棋', '隐'] as const).map((ch) => (
                              <button
                                key={ch}
                                type="button"
                                onClick={() => setDraftSeal(ch)}
                                className={`min-w-[40px] min-h-[40px] rounded-lg text-xs font-serif-sc font-bold cursor-pointer shrink-0 transition-colors ${
                                  draftSeal.trim() === ch ? 'xq-option-selected' : 'xq-btn-secondary'
                                }`}
                              >
                                {ch}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {profileErr && (
                        <div className="text-xs" style={{ color: 'var(--xq-accent-crimson)' }}>
                          {profileErr}
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setIsEditingProfile(false)}
                          className="min-h-[44px] px-3.5 rounded-xl xq-btn-secondary text-xs font-medium cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          className="min-h-[44px] px-3.5 rounded-xl xq-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          <span>保存修改</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* 每日签到领积分区 */}
            <div
              className="px-3.5 sm:px-4 py-3 border-t flex flex-col gap-2"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs xq-text-muted min-w-0">
                    <Coins className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                    <span className="whitespace-nowrap">棋艺积分</span>
                    <span className="opacity-45 shrink-0">·</span>
                    <span className="font-mono-tabular truncate">
                      {consecutiveDays > 0 ? `已连签 ${consecutiveDays} 天` : '每日签到领积分'}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5 font-mono-tabular">
                    <span
                      className="text-xl font-extrabold leading-tight"
                      style={{ color: 'var(--xq-accent-gold)' }}
                    >
                      {wallet.balance}
                    </span>
                    <span className="text-xs xq-text-muted whitespace-nowrap">
                      累计获得 {wallet.totalEarned}
                    </span>
                  </div>
                </div>

                {nextCheckIn.alreadyCheckedIn ? (
                  <div
                    className="min-h-[40px] px-3 rounded-xl xq-elevated text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    style={{ color: 'var(--xq-accent-jade)' }}
                  >
                    <CalendarCheck2 className="w-4 h-4 shrink-0" />
                    <span>今日已签</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleDailyCheckInClick}
                    className="min-h-[40px] px-3.5 rounded-xl xq-btn-primary text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CalendarCheck2 className="w-4 h-4 shrink-0" />
                    <span className="font-mono-tabular">签到 +{nextCheckIn.rewardAmount}</span>
                  </button>
                )}
              </div>

              {checkInNotice && (
                <div
                  className="text-xs font-medium flex items-center gap-1.5"
                  style={{ color: 'var(--xq-accent-jade)' }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{checkInNotice}</span>
                </div>
              )}

              {/* 轻量可折叠积分明细 */}
              {recentLedger.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setLedgerExpanded((v) => !v)}
                    className="w-full py-1 flex items-center justify-between text-xs xq-text-muted hover:text-[var(--xq-text-primary)] transition-colors cursor-pointer"
                  >
                    <span>近期积分记录（近 {recentLedger.length} 条）</span>
                    {ledgerExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>
                  {ledgerExpanded && (
                    <div
                      className="mt-1.5 pt-1.5 border-t"
                      style={{ borderColor: 'var(--xq-border-subtle)' }}
                    >
                      {recentLedger.map((tx, idx) => (
                        <div
                          key={tx.id}
                          className={`py-1.5 flex items-center justify-between gap-2 text-xs ${idx > 0 ? 'border-t' : ''}`}
                          style={{ borderColor: 'var(--xq-border-subtle)' }}
                        >
                          <div className="min-w-0">
                            <div className="xq-text-primary truncate">{tx.title}</div>
                            <div className="text-xs xq-text-muted font-mono-tabular">
                              {formatLedgerDate(tx.createdAt)}
                            </div>
                          </div>
                          <span
                            className="font-mono-tabular font-bold shrink-0"
                            style={{
                              color:
                                tx.type === 'earn'
                                  ? 'var(--xq-accent-jade)'
                                  : 'var(--xq-accent-crimson)',
                            }}
                          >
                            {tx.type === 'earn' ? `+${tx.amount}` : `-${tx.amount}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

              {/* 2. iOS 分组导航清单：我的棋艺 */}
              <div className="flex flex-col gap-1.5">
                <div className="px-1 text-xs font-semibold xq-text-secondary">我的棋艺</div>
                <div
                  className="rounded-2xl xq-surface border overflow-hidden"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => setActivePane('card')}
                    className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Award className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                      <span className="text-sm font-medium xq-text-primary truncate">棋力档案与资产</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs xq-text-muted font-mono-tabular whitespace-nowrap">
                        {isCalibrated ? `${rankInfo.current.name} · ${digest.elo}` : '待定级'}
                      </span>
                      <ChevronRight className="w-4 h-4 xq-text-muted" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePane('messages')}
                    className="w-full px-4 py-3 min-h-[52px] border-t flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                    style={{ borderColor: 'var(--xq-border-subtle)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Mail className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-azure)' }} />
                      <span className="text-sm font-medium xq-text-primary truncate">站内消息</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {session.isLoggedIn && inboxUnreadCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[var(--xq-accent-crimson)] text-[var(--xq-text-on-danger)] leading-none">
                          {inboxUnreadCount > 9 ? '9+' : inboxUnreadCount}
                        </span>
                      ) : (
                        <span className="text-xs xq-text-muted">全部已读</span>
                      )}
                      <ChevronRight className="w-4 h-4 xq-text-muted" />
                    </div>
                  </button>
                </div>
              </div>

              {/* 3. iOS 分组导航清单：云端与账号 */}
              <div className="flex flex-col gap-1.5">
                <div className="px-1 text-xs font-semibold xq-text-secondary">云端与账号</div>
                <div
                  className="rounded-2xl xq-surface border overflow-hidden"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => setActivePane('sync')}
                    className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Cloud className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
                      <span className="text-sm font-medium xq-text-primary truncate">云同步与设备</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs xq-text-muted whitespace-nowrap">
                        {session.isLoggedIn ? `${session.sync.devices.length || 1} 台设备` : '未登录'}
                      </span>
                      <ChevronRight className="w-4 h-4 xq-text-muted" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePane('security')}
                    className="w-full px-4 py-3 min-h-[52px] border-t flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                    style={{ borderColor: 'var(--xq-border-subtle)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                      <span className="text-sm font-medium xq-text-primary truncate">账号安全、兑换与帮助</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs xq-text-muted whitespace-nowrap">邮箱 · 客服</span>
                      <ChevronRight className="w-4 h-4 xq-text-muted" />
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 板块：站内信消息中心 */}
          {activePane === 'messages' && (
            <div className="flex flex-col gap-3">
              {!session.isLoggedIn ? (
                <div
                  className="rounded-2xl xq-surface border p-5 text-center space-y-3"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <div className="text-xs xq-text-secondary">
                    登录后即可查看会员动态、版本通知与双端同步消息。
                  </div>
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="px-4 py-2 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
                  >
                    立即登录
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold xq-text-primary">
                      站内消息 {inboxUnreadCount > 0 ? `(${inboxUnreadCount} 未读)` : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      {inboxUnreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setInboxMessages((prev) => prev.map((m) => ({ ...m, read: true })));
                            setInboxUnreadCount(0);
                            void markInboxMessagesRead({ all: true }).catch(() => {});
                          }}
                          className="px-2.5 py-1 rounded-lg xq-btn-secondary text-xs cursor-pointer"
                        >
                          全部已读
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={inboxLoading}
                        onClick={() => {
                          setInboxLoading(true);
                          void fetchInboxMessages(40)
                            .then((res) => {
                              setInboxMessages(res.messages);
                              setInboxUnreadCount(res.unreadCount);
                            })
                            .finally(() => setInboxLoading(false));
                        }}
                        className="p-1.5 rounded-lg xq-btn-secondary cursor-pointer disabled:opacity-50"
                        aria-label="刷新消息"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${inboxLoading ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {inboxError && (
                    <div className="text-xs" style={{ color: 'var(--xq-accent-crimson)' }}>
                      {inboxError}
                    </div>
                  )}

                  {inboxLoading && inboxMessages.length === 0 ? (
                    <div className="py-10 text-center text-xs xq-text-muted">加载消息中…</div>
                  ) : inboxMessages.length === 0 ? (
                    <div
                      className="rounded-2xl xq-surface border py-10 text-center text-xs xq-text-muted"
                      style={{ borderColor: 'var(--xq-border-subtle)' }}
                    >
                      暂无站内信通知
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {inboxMessages.map((msg) => {
                        const catLabel: Record<MessageCategory, string> = {
                          membership: '会员',
                          promo: '优惠',
                          content: '谱库',
                          system: '系统',
                        };
                        const allowUpgradeAction =
                          msg.actionType === 'open_upgrade' && canShowH5Billing;
                        const allowSyncAction = msg.actionType === 'open_sync';
                        const allowUrlAction =
                          msg.actionType === 'open_url' &&
                          Boolean(msg.actionTarget) &&
                          process.env.TARO_ENV !== 'weapp';

                        return (
                          <div
                            key={`${msg.source}:${msg.id}`}
                            onClick={() => {
                              if (!msg.read) {
                                setInboxMessages((prev) =>
                                  prev.map((m) =>
                                    m.id === msg.id && m.source === msg.source
                                      ? { ...m, read: true }
                                      : m
                                  )
                                );
                                setInboxUnreadCount((c) => Math.max(0, c - 1));
                                void markInboxMessagesRead({
                                  items: [{ id: msg.id, source: msg.source }],
                                }).catch(() => {});
                              }
                            }}
                            className="rounded-2xl xq-surface border p-3.5 space-y-1.5"
                            style={{
                              borderColor: msg.read
                                ? 'var(--xq-border-subtle)'
                                : 'var(--xq-accent-gold)',
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {!msg.read && (
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: 'var(--xq-accent-gold)' }}
                                  />
                                )}
                                <span className="px-1.5 py-0.5 rounded text-xs xq-elevated xq-text-secondary shrink-0">
                                  {catLabel[msg.category] || '系统'}
                                </span>
                                <span className="text-xs font-semibold xq-text-primary truncate">
                                  {msg.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-xs xq-text-muted font-mono-tabular">
                                  {formatLedgerDate(msg.createdAt)}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInboxMessages((prev) =>
                                      prev.filter(
                                        (m) => !(m.id === msg.id && m.source === msg.source)
                                      )
                                    );
                                    if (!msg.read) {
                                      setInboxUnreadCount((c) => Math.max(0, c - 1));
                                    }
                                    void deleteInboxMessage(msg.source, msg.id).catch(() => {});
                                  }}
                                  className="p-1 xq-text-muted hover:text-[var(--xq-accent-crimson)] cursor-pointer"
                                  aria-label="删除消息"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="text-xs xq-text-secondary leading-relaxed whitespace-pre-wrap">
                              {msg.body}
                            </div>
                            {(allowUpgradeAction || allowSyncAction || allowUrlAction) && (
                              <div className="pt-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (allowUpgradeAction) {
                                      setShowMembershipSheet(true);
                                    } else if (allowSyncAction) {
                                      setActivePane('sync');
                                    } else if (allowUrlAction && msg.actionTarget && typeof window !== 'undefined') {
                                      window.open(msg.actionTarget, '_blank', 'noopener,noreferrer');
                                    }
                                  }}
                                  className="px-3 py-1 rounded-lg xq-btn-primary text-xs font-medium cursor-pointer"
                                >
                                  {msg.actionLabel || '前往查看'}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* 板块一：棋力档案与快捷资产 */}
          {activePane === 'card' && (
            <div className="flex flex-col gap-3.5">
              {/* 段位与关键指标一体化卡片 */}
              <div
                className="rounded-2xl xq-surface border overflow-hidden"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <div className="p-4 flex flex-col gap-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <div className="text-xs xq-text-muted flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-gold)' }} />
                        <span>当前棋力段位</span>
                      </div>
                      <div className="text-xl font-bold font-serif-sc xq-text-primary mt-0.5">
                        {isCalibrated ? rankInfo.current.name : '棋力待定级'}
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-xs xq-text-muted">棋力分</div>
                      <div
                        className="text-2xl font-extrabold leading-tight"
                        style={{ color: 'var(--xq-accent-gold)' }}
                      >
                        {isCalibrated ? digest.elo : '--'}
                      </div>
                    </div>
                  </div>

                  {isCalibrated ? (
                    <div className="space-y-1">
                      <div
                        className="w-full h-1.5 rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--xq-bg-hover)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${rankInfo.progressPct}%`,
                            backgroundColor: 'var(--xq-accent-gold)',
                          }}
                        />
                      </div>
                      <div className="text-xs xq-text-secondary flex items-center justify-between font-mono-tabular">
                        <span>
                          {rankInfo.next
                            ? `距「${rankInfo.next.name}」差 ${rankInfo.pointsToNext} 分`
                            : '已达最高段位'}
                        </span>
                        <span>峰值 {progress.rankProfile.peakElo}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs xq-text-secondary">
                      完成 3 分钟快测或实战定级后解锁初始棋力段位
                    </div>
                  )}
                </div>

                {/* 单行四列紧凑战绩条（替代厚重 2x2 格） */}
                <div
                  className="grid grid-cols-4 border-t font-mono-tabular text-center"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <div className="py-2.5 px-1 border-r" style={{ borderColor: 'var(--xq-border-subtle)' }}>
                    <div className="text-xs xq-text-muted">评测局</div>
                    <div className="text-[13.5px] font-bold xq-text-primary mt-0.5">{digest.rankedGames}</div>
                  </div>
                  <div className="py-2.5 px-1 border-r" style={{ borderColor: 'var(--xq-border-subtle)' }}>
                    <div className="text-xs xq-text-muted">胜率</div>
                    <div className="text-[13.5px] font-bold xq-text-primary mt-0.5">
                      {digest.rankedGames > 0 ? `${digest.winRatePct}%` : '--'}
                    </div>
                  </div>
                  <div className="py-2.5 px-1 border-r" style={{ borderColor: 'var(--xq-border-subtle)' }}>
                    <div className="text-xs xq-text-muted">连胜</div>
                    <div className="text-[13.5px] font-bold xq-text-primary mt-0.5">
                      {progress.rankProfile.winStreak}
                    </div>
                  </div>
                  <div className="py-2.5 px-1">
                    <div className="text-xs xq-text-muted">待修错题</div>
                    <div
                      className="text-[13.5px] font-bold mt-0.5"
                      style={{
                        color:
                          digest.dueMistakeCount > 0
                            ? 'var(--xq-accent-crimson)'
                            : 'var(--xq-accent-jade)',
                      }}
                    >
                      {digest.dueMistakeCount}
                    </div>
                  </div>
                </div>

                {/* 开·中·残失着分布（同卡细线承接，无嵌套套娃卡片） */}
                <div
                  className="px-4 py-3 border-t flex flex-col gap-2.5"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold xq-text-primary">开 · 中 · 残 失着分布</span>
                    {weakness && weakness.totalMistakes > 0 ? (
                      <span className="text-xs font-mono-tabular xq-text-muted">
                        均损 {weakness.avgLossPawns} 兵
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigateTab('challenge');
                        }}
                        className="text-xs font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                        style={{ color: 'var(--xq-accent-gold)' }}
                      >
                        <span>去评测</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {weakness && weakness.totalMistakes > 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 text-xs font-mono-tabular">
                        {(['opening', 'middlegame', 'endgame'] as const).map((phase) => {
                          const count = weakness.phaseCounts[phase];
                          const isWeakest = weakness.weakestPhase === phase && count > 0;
                          return (
                            <span key={phase} className="inline-flex items-baseline gap-1">
                              <span className="xq-text-muted">{phaseLabels[phase]}</span>
                              <span
                                className="font-bold"
                                style={{
                                  color: isWeakest
                                    ? 'var(--xq-accent-crimson)'
                                    : 'var(--xq-text-primary)',
                                }}
                              >
                                {count}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          if (onOpenChallengeShortcut) onOpenChallengeShortcut('mistakes');
                          else onNavigateTab('challenge');
                        }}
                        className="min-h-[36px] px-3 rounded-lg xq-btn-engine-on text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>去巩固</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs xq-text-muted leading-relaxed">
                      完成 3 分钟快测或实战评测后，自动统计开中残薄弱项。
                    </p>
                  )}
                </div>
              </div>

              {/* 我的资产直达列表 */}
              <div
                className="rounded-2xl xq-surface border overflow-hidden"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenChallengeShortcut) onOpenChallengeShortcut('mistakes');
                    else onNavigateTab('challenge');
                  }}
                  className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--xq-bg-hover)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-crimson)' }} />
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium xq-text-primary">错题档案</div>
                      <div className="text-xs xq-text-muted font-mono-tabular">
                        累计 {digest.mistakeCount} 道 · 待复习 {digest.dueMistakeCount} 道
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenStudioShortcut) onOpenStudioShortcut('archive');
                    else onNavigateTab('studio');
                  }}
                  className="w-full min-h-[54px] px-4 py-3 border-t flex items-center justify-between gap-3 text-left hover:bg-[var(--xq-bg-hover)] transition-colors cursor-pointer"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <BookMarked className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium xq-text-primary">收藏棋谱库</div>
                      <div className="text-xs xq-text-muted font-mono-tabular">
                        已保存 {digest.savedGamesCount} 局个人复盘与残局
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
                </button>
              </div>
            </div>
          )}

          {/* 板块二：多端同步与设备管理 */}
          {activePane === 'sync' && (
            <div className="flex flex-col gap-3.5">
              {/* 同步状态与触发操作 */}
              <div
                className="p-4 rounded-2xl xq-surface border flex flex-col gap-3"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <div className="flex items-start gap-2.5">
                  <SyncIcon
                    className={`w-4 h-4 shrink-0 mt-0.5 ${syncSummary.spinning ? 'animate-spin' : ''}`}
                    style={{ color: syncSummary.color }}
                  />
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold xq-text-primary">{syncSummary.title}</div>
                    <div className="text-xs xq-text-secondary mt-0.5 leading-relaxed">
                      {syncSummary.detail}
                    </div>
                  </div>
                </div>

                {session.isLoggedIn ? (
                  <>
                    {entitlements && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold xq-text-primary whitespace-nowrap">{entitlements.planName}</span>
                            {entitlements.planCode !== 'free' && (
                              <span className="text-xs px-1.5 py-0.5 rounded-full xq-elevated xq-text-secondary whitespace-nowrap">
                                {entitlements.expiresAt ? `${formatExpiryDate(entitlements.expiresAt)} 到期` : '永久有效'}
                              </span>
                            )}
                          </div>
                          <span className="font-mono-tabular xq-text-secondary whitespace-nowrap truncate">
                            云棋谱 {entitlements.usage.syncedGames}/{entitlements.features.maxSyncedGames} · 设备{' '}
                            {entitlements.usage.activeDevices}/{entitlements.features.maxDevices}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full overflow-hidden xq-elevated">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(
                                100,
                                entitlements.features.maxSyncedGames > 0
                                  ? Math.round(
                                      (entitlements.usage.syncedGames / entitlements.features.maxSyncedGames) * 100
                                    )
                                  : 0
                              )}%`,
                              backgroundColor: 'var(--xq-accent-jade)',
                            }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="xq-text-muted">双端账号权益实时互通</span>
                          <button
                            type="button"
                            onClick={() => setShowEntitlementDetails((v) => !v)}
                            className="xq-text-secondary hover:xq-text-primary cursor-pointer underline"
                          >
                            {showEntitlementDetails ? '收起权益明细' : '查看当前权益明细'}
                          </button>
                        </div>
                        {showEntitlementDetails && (
                          <div className="p-2.5 rounded-xl xq-elevated border text-xs xq-text-secondary space-y-1" style={{ borderColor: 'var(--xq-border-subtle)' }}>
                            <div>• 云同步棋谱上限：{entitlements.features.maxSyncedGames} 局（本机无限保存）</div>
                            <div>• 同时登录设备数：{entitlements.features.maxDevices} 台</div>
                            <div>• 整局引擎复盘同步：{entitlements.features.syncReview ? '已开启（桌面→手机）' : '仅本机保留'}</div>
                            <div>• 精选谱库频道：{entitlements.features.cloudBookChannel === 'pro' ? 'Pro 专业频道' : '基础频道'}</div>
                            <div>• 桌面端连线自动走棋：{entitlements.features.linkAutoPlay ? '已解锁' : '未解锁（观棋模式可用）'}</div>
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={session.sync.status === 'syncing'}
                      onClick={() => {
                        setSyncNotice(null);
                        onTriggerSync();
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl xq-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-65"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${session.sync.status === 'syncing' ? 'animate-spin' : ''}`} />
                      <span>{session.sync.status === 'syncing' ? '同步中…' : '立即同步'}</span>
                    </button>

                    {canShowH5Billing && (
                      <button
                        type="button"
                        onClick={() => setShowMembershipSheet(true)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--xq-accent-gold)]/50 bg-[var(--xq-accent-gold)]/10 text-xs font-semibold text-[var(--xq-accent-gold)] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>
                          {entitlements?.planCode && entitlements.planCode !== 'free'
                            ? '续费 / 升级 Pro（双端通用）'
                            : '升级象棋X Pro（限时5折）'}
                        </span>
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="w-full min-h-[44px] rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
                  >
                    登录同步手机与电脑端记录
                  </button>
                )}

                {cloudSyncError && (
                  <div className="text-xs flex items-start gap-1.5" style={{ color: 'var(--xq-accent-crimson)' }}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{cloudSyncError}</span>
                  </div>
                )}

                {syncNotice && (
                  <div className="text-xs flex items-center gap-1.5" style={{ color: 'var(--xq-accent-jade)' }}>
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{syncNotice}</span>
                  </div>
                )}

                {/* 多端并发冲突决策区 */}
                {session.isLoggedIn && session.sync.status === 'conflict' && session.sync.conflict && (
                  <div
                    className="p-3 rounded-xl xq-elevated border flex flex-col gap-2"
                    style={{ borderColor: 'var(--xq-radar-warn)' }}
                  >
                    <div className="text-xs font-semibold xq-text-primary">
                      其他设备有新记录 · {session.sync.conflict.sourceDeviceName}
                    </div>
                    <div className="text-xs xq-text-secondary font-mono-tabular">
                      云端：{session.sync.conflict.remoteElo} 分 · 收藏{' '}
                      {session.sync.conflict.remoteSavedGamesCount} 局 · 破关{' '}
                      {session.sync.conflict.remoteSolvedPuzzlesCount} 题
                    </div>
                    <div className="flex flex-col gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          const remoteElo = session.sync.conflict?.remoteElo ?? progress.rankProfile.elo;
                          onResolveConflict('merge');
                          setSyncNotice(
                            `已合并双端记录，棋力分对齐至 ${Math.max(progress.rankProfile.elo, remoteElo)}`
                          );
                        }}
                        className="w-full min-h-[44px] px-3 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
                      >
                        保留双端全部记录
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const remoteElo = session.sync.conflict?.remoteElo ?? progress.rankProfile.elo;
                          onResolveConflict('cloud-override');
                          setSyncNotice(`已按其他设备对齐，棋力分同步为 ${remoteElo}`);
                        }}
                        className="w-full min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium cursor-pointer"
                      >
                        以另一台设备为准
                      </button>
                    </div>
                  </div>
                )}

                {/* 跨端偏好同步开关 */}
                <div
                  className="pt-3 border-t flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => onToggleSyncPrefs(!session.sync.syncPrefsToCloud)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="text-xs font-medium xq-text-primary">同步对弈偏好</div>
                    <div className="text-xs xq-text-muted mt-0.5">
                      主题与音量按各设备独立保存
                    </div>
                  </button>
                  <ToggleSwitch
                    checked={session.sync.syncPrefsToCloud}
                    onChange={onToggleSyncPrefs}
                    ariaLabel="同步对弈偏好"
                  />
                </div>
              </div>

              {/* 互通数据清单 */}
              <div
                className="rounded-2xl xq-surface border overflow-hidden"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <div
                  className="px-4 py-3 border-b flex items-center justify-between gap-2"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <span className="text-xs font-semibold xq-text-primary">同步内容</span>
                  <span className="text-xs xq-text-muted">自动合并</span>
                </div>
                <div>
                  {syncScopeItems.map((item, idx) => (
                    <div
                      key={item.label}
                      className={`px-4 py-2.5 flex items-center justify-between gap-3 ${idx > 0 ? 'border-t' : ''}`}
                      style={{ borderColor: 'var(--xq-border-subtle)' }}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium xq-text-primary">{item.label}</div>
                        <div className="text-xs xq-text-muted truncate">{item.detail}</div>
                      </div>
                      <span className="text-xs font-semibold font-mono-tabular xq-text-secondary whitespace-nowrap shrink-0">
                        {item.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 已绑定终端列表 */}
              <div
                className="rounded-2xl xq-surface border overflow-hidden"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <div
                  className="px-4 py-3 border-b flex items-center justify-between gap-2"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <span className="text-xs font-semibold xq-text-primary">
                    已绑定终端 ({session.sync.devices.length})
                  </span>
                  {session.isLoggedIn && session.sync.devices.filter((d) => !d.isCurrent).length >= 2 ? (
                    confirmRemoveAllOthers ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveAllOthers(false)}
                          className="px-2 py-0.5 rounded-md xq-btn-secondary text-xs cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const others = session.sync.devices.filter((d) => !d.isCurrent);
                            for (const dev of others) onRemoveDevice(dev.id);
                            setConfirmRemoveAllOthers(false);
                          }}
                          className="px-2 py-0.5 rounded-md text-xs font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--xq-accent-crimson)', color: 'var(--xq-text-on-danger)' }}
                        >
                          确认全下线
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveAllOthers(true)}
                        className="text-xs font-medium cursor-pointer"
                        style={{ color: 'var(--xq-accent-crimson)' }}
                      >
                        下线其他全部
                      </button>
                    )
                  ) : (
                    <span className="text-xs xq-text-muted">{platformEnv.label}</span>
                  )}
                </div>

                <div>
                  {session.sync.devices.map((dev, idx) => {
                    const DevIcon = renderDeviceIcon(dev.platform);
                    const confirmingThis = confirmRemoveDeviceId === dev.id;
                    return (
                      <div
                        key={dev.id}
                        className={`px-4 py-3 flex items-center justify-between gap-3 min-h-[56px] ${idx > 0 ? 'border-t' : ''}`}
                        style={{ borderColor: 'var(--xq-border-subtle)' }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-9 h-9 rounded-xl xq-elevated border flex items-center justify-center shrink-0"
                            style={{ borderColor: 'var(--xq-border-subtle)' }}
                          >
                            <DevIcon className="w-4 h-4 xq-text-secondary" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold xq-text-primary truncate">
                              {dev.name}
                              {dev.isCurrent && (
                                <span className="font-normal ml-1.5" style={{ color: 'var(--xq-accent-jade)' }}>
                                  · 本机
                                </span>
                              )}
                            </div>
                            <div className="text-xs xq-text-muted truncate font-mono-tabular">
                              {dev.appLabel} · {dev.isCurrent ? dev.locationHint : formatSyncRelativeTime(dev.lastActiveAt)}
                            </div>
                          </div>
                        </div>

                        {!dev.isCurrent && session.isLoggedIn && (
                          confirmingThis ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveDeviceId(null)}
                                className="min-h-[44px] px-2 rounded-lg xq-btn-secondary text-xs cursor-pointer"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmRemoveDeviceId(null);
                                  onRemoveDevice(dev.id);
                                }}
                                className="min-h-[44px] px-2 rounded-lg text-xs font-semibold cursor-pointer"
                                style={{ backgroundColor: 'var(--xq-accent-crimson)', color: 'var(--xq-text-on-danger)' }}
                              >
                                确认下线
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveDeviceId(dev.id)}
                              aria-label={`移除终端 ${dev.name}`}
                              className="min-w-[42px] min-h-[44px] -mr-1.5 rounded-xl xq-text-muted hover:text-[var(--xq-accent-crimson)] flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          )}

          {/* 板块三：账号安全、激活码兑换与桌面端协同 */}
          {activePane === 'security' && (
            <div className="flex flex-col gap-3.5">
              {/* 找回邮箱绑定 & 激活码兑换 */}
              {session.isLoggedIn && ((onBindEmail && showEmailBind) || onRedeemCode) && (
                <div
                  className="rounded-2xl xq-surface border overflow-hidden"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  {onBindEmail && showEmailBind && (
                    <div className="px-4 py-3 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowBindEmail((v) => !v);
                          setBindError(null);
                          setBindSuccess(null);
                        }}
                        className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium xq-text-primary">
                            {profile?.authMethod === 'email' ? '登录邮箱' : '找回邮箱'}
                          </div>
                          <div className="text-xs xq-text-muted mt-0.5">
                            {profile?.authMethod === 'email'
                              ? `已关联 ${profile.identifierMask} · 可随时换绑新邮箱`
                              : emailBound
                              ? `${boundEmailMask ? `已绑定 ${boundEmailMask} · ` : '已绑定 · '}换设备或微信变动时可换绑新邮箱`
                              : '可选绑定常用邮箱，换设备或微信变动时找回云端棋谱'}
                          </div>
                        </div>
                        <span
                          className="text-xs whitespace-nowrap shrink-0"
                          style={{ color: emailBound ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)' }}
                        >
                          {showBindEmail ? '收起' : emailBound ? '已绑定 · 换绑' : '去绑定'}
                        </span>
                      </button>

                      {bindSuccess && (
                        <div className="text-xs" style={{ color: 'var(--xq-accent-jade)' }}>
                          {bindSuccess}
                        </div>
                      )}

                      {showBindEmail && (
                        <form onSubmit={(e) => void handleBindSubmit(e)} className="flex flex-col gap-2 pb-1">
                          <div className="flex items-center gap-2">
                            <input
                              type="email"
                              value={bindEmailInput}
                              onChange={(e) => setBindEmailInput(e.target.value)}
                              placeholder={emailBound ? '输入新的找回邮箱' : '输入常用邮箱'}
                              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl xq-elevated border text-sm xq-text-primary focus:outline-none focus:border-[var(--xq-accent-gold)]"
                              style={{ borderColor: 'var(--xq-border-strong)' }}
                            />
                            <button
                              type="button"
                              disabled={!onSendBindCode || bindSending || bindSubmitting || bindCooldown > 0 || !bindEmailInput.trim()}
                              onClick={() => void handleSendBindCodeClick()}
                              className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              {bindCooldown > 0 ? `${bindCooldown}s` : bindSending ? '发送中' : '验证码'}
                            </button>
                          </div>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={8}
                            value={bindCode}
                            onChange={(e) => setBindCode(e.target.value)}
                            placeholder="输入邮箱验证码"
                            className="w-full min-h-[44px] px-3 rounded-xl xq-elevated border text-sm font-mono-tabular xq-text-primary focus:outline-none focus:border-[var(--xq-accent-gold)]"
                            style={{ borderColor: 'var(--xq-border-strong)' }}
                          />
                          {bindError && (
                            <div className="text-xs" style={{ color: 'var(--xq-accent-crimson)' }}>{bindError}</div>
                          )}
                          <button
                            type="submit"
                            disabled={bindSubmitting}
                            className="w-full min-h-[44px] rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            {bindSubmitting ? '提交中...' : emailBound ? '确认换绑' : '确认绑定'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {onRedeemCode && redeemUiEnabled && (
                    <div
                      className={`px-4 py-3 flex flex-col gap-2 ${onBindEmail && showEmailBind ? 'border-t' : ''}`}
                      style={{ borderColor: 'var(--xq-border-subtle)' }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setShowRedeem((v) => !v);
                          setRedeemError(null);
                        }}
                        className="w-full flex items-center justify-between gap-3 text-left cursor-pointer min-h-[44px]"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium xq-text-primary">激活码 / 早鸟码兑换</div>
                          <div className="text-xs xq-text-muted mt-0.5">升级云端额度与设备数</div>
                        </div>
                        <span className="text-xs whitespace-nowrap shrink-0" style={{ color: 'var(--xq-accent-gold)' }}>
                          {showRedeem ? '收起' : '兑换'}
                        </span>
                      </button>
                      {showRedeem && (
                        <div className="flex items-center gap-2 pb-1">
                          <input
                            type="text"
                            value={redeemInput}
                            onChange={(e) => setRedeemInput(e.target.value)}
                            placeholder="输入激活码"
                            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl xq-elevated border text-xs xq-text-primary focus:outline-none focus:border-[var(--xq-accent-gold)]"
                            style={{ borderColor: 'var(--xq-border-strong)' }}
                          />
                          <button
                            type="button"
                            disabled={redeeming || !redeemInput.trim()}
                            onClick={() => {
                              if (!redeemInput.trim() || redeeming) return;
                              setRedeeming(true);
                              setRedeemError(null);
                              void onRedeemCode(redeemInput.trim())
                                .then((res) => {
                                  setRedeemInput('');
                                  setShowRedeem(false);
                                  setSyncNotice(`兑换成功：当前方案 ${res.planCode}`);
                                })
                                .catch((err) => {
                                  setRedeemError(err instanceof Error ? err.message : '兑换失败');
                                })
                                .finally(() => setRedeeming(false));
                            }}
                            className="min-h-[44px] px-3 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                          >
                            {redeeming ? '兑换中…' : '兑换'}
                          </button>
                        </div>
                      )}
                      {redeemError && (
                        <div className="text-xs" style={{ color: 'var(--xq-accent-crimson)' }}>{redeemError}</div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 账号安全：退出登录（收归二级安全页，防止关闭个人中心时误触） */}
              {session.isLoggedIn && (
                <div
                  className="rounded-2xl xq-surface border overflow-hidden"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  {confirmLogout ? (
                    <div className="px-4 py-3 flex flex-col gap-2.5">
                      <span className="text-xs xq-text-secondary">退出后本机棋谱、段位与收藏仍会保留</span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmLogout(false)}
                          className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmLogout(false);
                            onLogout();
                          }}
                          className="min-h-[44px] px-3 rounded-xl text-xs font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--xq-accent-crimson)', color: 'var(--xq-text-on-accent)' }}
                        >
                          确认退出登录
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmLogout(true)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer min-h-[52px]"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium xq-text-primary">退出登录</div>
                        <div className="text-xs xq-text-muted mt-0.5">切换其他账号，本地数据不会丢失</div>
                      </div>
                      <LogOut className="w-4 h-4 shrink-0 xq-text-muted" />
                    </button>
                  )}
                </div>
              )}

              {/* 账号安全：永久注销入口 */}
              {session.isLoggedIn && onDeleteAccount && (
                <div
                  className="rounded-2xl xq-surface border overflow-hidden"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <button
                    type="button"
                    onClick={() => setShowDeleteAccount(true)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer min-h-[52px]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium xq-text-primary">注销云端账号</div>
                      <div className="text-xs xq-text-muted mt-0.5">
                        永久删除云端棋谱、关联身份与所有设备会话
                      </div>
                    </div>
                    <span
                      className="text-xs font-medium whitespace-nowrap shrink-0"
                      style={{ color: 'var(--xq-accent-crimson)' }}
                    >
                      去注销
                    </span>
                  </button>
                </div>
              )}

              {/* 象棋X 电脑桌面端协同 & 官方客服入口（纯功能协同展示） */}
              <div
                className="rounded-2xl border xq-surface p-4 space-y-3"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <div className="flex items-start gap-2.5">
                  <Monitor className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--xq-accent-gold)' }} />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold xq-text-primary">象棋X 电脑桌面版（Win / macOS / Linux）</div>
                    <div className="text-xs xq-text-secondary mt-0.5 leading-relaxed">
                      支持多路专业引擎深算、整局复盘分析与棋盘自动连线；使用同一账号（微信或已绑定邮箱）登录，手机与电脑棋谱实时互通。
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void copyTextCrossPlatform(OFFICIAL_WEBSITE_URL).then((ok) => {
                      if (!ok) return;
                      setCopiedDesktopUrl(true);
                      setTimeout(() => setCopiedDesktopUrl(false), 2200);
                    });
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedDesktopUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-jade)' }} />
                      <span>已复制官网 {OFFICIAL_WEBSITE_URL}，在电脑浏览器打开即可</span>
                    </>
                  ) : (
                    <span>复制桌面端官网地址（xiangqix.com）</span>
                  )}
                </button>

                <WeappContactButton />
              </div>
            </div>
          )}
        </div>

        {/* 仅未登录游客在底部展示登录入口；已登录用户的退出与注销已收归「账号安全」二级页防误触 */}
        {!session.isLoggedIn && (
          <div
            className="px-4 sm:px-5 pt-3 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))] border-t flex items-center justify-between gap-2 shrink-0"
            style={{ borderColor: 'var(--xq-border-subtle)', backgroundColor: 'var(--xq-bg-surface)' }}
          >
            <button
              type="button"
              onClick={onOpenLogin}
              className="w-full min-h-[44px] px-3.5 rounded-xl xq-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>账号登录</span>
            </button>
          </div>
        )}
      </div>

      {canShowH5Billing && (
        <MembershipSheet
          open={showMembershipSheet}
          currentPlanName={entitlements?.planName}
          onClose={() => setShowMembershipSheet(false)}
          onPaidSuccess={() => {
            onRefreshCloud?.();
          }}
        />
      )}

      {onDeleteAccount && (
        <DeleteAccountModal
          open={showDeleteAccount}
          profile={profile}
          entitlements={entitlements}
          onClose={() => setShowDeleteAccount(false)}
          onConfirmDelete={onDeleteAccount}
          onDeleted={(clearedLocalData) => {
            setDeleteCompletedNotice(
              clearedLocalData
                ? '云端账号已永久注销，本机离线数据已一并清空。'
                : '云端账号已永久注销，本机离线棋谱与段位已安全保留。'
            );
            setActivePane('home');
          }}
        />
      )}
    </div>
  );
};
