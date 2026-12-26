import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BellRing,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  Compass,
  Mail,
  Pencil,
  RefreshCw,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getChessMbtiArchetype } from '@xiangqix/core/data/chessMbti';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import {
  AccountSessionState,
  ChessStyleProfile,
  EntitlementsResponse,
  MobileTab,
  UserPreferences,
  UserProgress,
} from '@xiangqix/core';
import {
  fetchInboxUnreadCount,
  fetchServerMeta,
} from '@/adapters/backendApi';
import {
  buildLocalArchiveDigest,
  formatSyncRelativeTime,
} from '@xiangqix/core';
import { canUseNativeAppleSignIn, detectPlatformEnvironment } from '@/adapters/platformBridge';
import {
  getConfiguredWeappSubscribeScenes,
  requestWeappSubscribe,
  useHasAcceptedWeappSubscribe,
  useHasConfiguredWeappSubscribeTemplates,
} from '@/adapters/weappSubscribe';
import {
  getEffectiveConsecutiveDays,
  getNextCheckInReward,
  normalizePointsWallet,
} from '@xiangqix/core';
import { analyzeMistakeWeaknessProfile } from '@xiangqix/core';
import { decrementOpenModalCount, incrementOpenModalCount } from '@/store/appStore';
import { setMineSubPaneActive } from '@/store/navUiStore';
import { triggerHapticFeedback } from '@/adapters/soundEffects';
import { syncSheetBodyScrollLock } from './ui/BottomSheetModal';
import { InboxMessagesPane } from './account/InboxMessagesPane';
import { PointsCheckInCard } from './account/PointsCheckInCard';
import { ProfileArchivePane } from './account/ProfileArchivePane';
import { CloudSyncPane } from './account/CloudSyncPane';
import { SecurityHelpPane } from './account/SecurityHelpPane';
import { ChessStyleModal } from './ChessStyleModal';
import { DeleteAccountModal } from './DeleteAccountModal';
import { MembershipSheet } from './MembershipSheet';
import { Button, GroupedCard } from './ui';

const IS_WEAPP = process.env.TARO_ENV === 'weapp';

export type PersonalCenterSection = 'card' | 'wallet' | 'sync';

interface PersonalCenterDrawerProps {
  open: boolean;
  /** 作为「我的」一级页面内联渲染（不显示弹层遮罩与全局模态计数） */
  inline?: boolean;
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
  onBindApple?: () => Promise<void>;
  onSendBindCode?: (email: string) => Promise<number>;
  onUpdatePrefs?: (patch: Partial<UserPreferences>) => void;
  onTriggerSync: () => void;
  onRefreshCloud?: () => void;
  onRedeemCode?: (code: string) => Promise<{ redeemed: boolean; planCode: string; expiresAt?: number | null }>;
  onToggleSyncPrefs: (enabled: boolean) => void;
  onResolveConflict: (strategy: 'merge' | 'cloud-override') => void;
  onRemoveDevice: (deviceId: string) => void;
  onLogout: () => void;
  onDeleteAccount?: (options: { clearLocalData: boolean }) => Promise<void>;
  entitlements?: EntitlementsResponse | null;
  cloudSyncError?: string | null;
  onOpenSettings: () => void;
  onNavigateTab: (tab: MobileTab) => void;
  onOpenChallengeShortcut?: (target: 'daily' | 'mistakes' | 'path' | 'repertoire') => void;
  onOpenStudioShortcut?: (target: 'archive') => void;
  onUpdateStyleProfile?: (next: ChessStyleProfile) => void;
  onCheckIn?: () => { awarded: number; consecutiveDays: number; alreadyCheckedIn: boolean };
}

type ActivePane = 'home' | 'card' | 'messages' | 'sync' | 'security';

const PANE_TITLES: Record<Exclude<ActivePane, 'home'>, string> = {
  card: '棋力档案与资产',
  messages: '站内消息',
  sync: '云同步与设备',
  security: '账号安全与帮助',
};

export const PersonalCenterDrawer: React.FC<PersonalCenterDrawerProps> = ({
  open,
  inline = false,
  isOnline,
  session,
  progress,
  prefs,
  initialSection = 'card',
  suppressEscape = false,
  onClose,
  onOpenLogin,
  onUpdateProfile,
  onBindEmail,
  onBindApple,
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
  onOpenSettings,
  onNavigateTab,
  onOpenChallengeShortcut,
  onOpenStudioShortcut,
  onUpdateStyleProfile,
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
  const [checkInNotice, setCheckInNotice] = useState<string | null>(null);
  const [emailBindEnabled, setEmailBindEnabled] = useState<boolean | null>(null);
  const [appleLoginEnabled, setAppleLoginEnabled] = useState<boolean | null>(null);
  const [redeemUiEnabled, setRedeemUiEnabled] = useState<boolean>(() => process.env.TARO_ENV !== 'weapp');
  const [billingEnabled, setBillingEnabled] = useState(false);
  const [showMembershipSheet, setShowMembershipSheet] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [showStyleModal, setShowStyleModal] = useState(false);
  const [deleteCompletedNotice, setDeleteCompletedNotice] = useState<string | null>(null);
  const [inboxUnreadCount, setInboxUnreadCount] = useState(0);
  const [subscribingWeapp, setSubscribingWeapp] = useState(false);
  const [weappSubscribeNote, setWeappSubscribeNote] = useState<string | null>(null);
  const showWeappSubscribeEntry = useHasConfiguredWeappSubscribeTemplates();
  const hasWeappSubscribed = useHasAcceptedWeappSubscribe();

  const showEmailBind = emailBindEnabled !== false;
  const showAppleBind = canUseNativeAppleSignIn() && appleLoginEnabled !== false;

  const digest = useMemo(() => buildLocalArchiveDigest(progress), [progress]);
  const isCalibrated =
    progress.rankProfile.rankedGames > 0 ||
    Boolean(progress.rankProfile.quickAssessmentCompletedAt);
  const rankInfo = useMemo(() => getRankForElo(progress.rankProfile.elo), [progress.rankProfile.elo]);
  const styleArchetype = useMemo(() => getChessMbtiArchetype(progress.styleProfile), [progress.styleProfile]);
  const hasStyleProfile = Boolean(progress.styleProfile.quizCompleted || progress.styleProfile.gamesSampled >= 3);
  const weakness = useMemo(
    () => analyzeMistakeWeaknessProfile(progress.mistakeBook),
    [progress.mistakeBook]
  );
  const platformEnv = useMemo(() => detectPlatformEnvironment(), []);
  // Strict compliance guard: WeChat Mini Program (`weapp`) and native App shells
  // (iOS App Store 3.1.1 / Google Play / Huawei AppGallery & domestic Android stores)
  // never render external personal QR transfer / H5 cashier UI.
  const canShowH5Billing =
    process.env.TARO_ENV !== 'weapp' &&
    !platformEnv.isMiniProgram &&
    !platformEnv.isNativeApp &&
    billingEnabled;

  const wallet = useMemo(() => normalizePointsWallet(progress.pointsWallet), [progress.pointsWallet]);
  const nextCheckIn = useMemo(() => getNextCheckInReward(wallet), [wallet]);
  const consecutiveDays = useMemo(() => getEffectiveConsecutiveDays(wallet), [wallet]);

  useEffect(() => {
    if (!open) {
      setIsEditingProfile(false);
      setProfileErr(null);
      setSyncNotice(null);
        setCheckInNotice(null);
          setShowDeleteAccount(false);
      setDeleteCompletedNotice(null);
      setWeappSubscribeNote(null);
      return;
    }
    setActivePane(initialSection === 'sync' ? 'sync' : 'home');
    let alive = true;
    if (session.isLoggedIn) {
      setDeleteCompletedNotice(null);
      onRefreshCloud?.();
      void fetchServerMeta().then((m) => {
        if (!alive || !m) return;
        setEmailBindEnabled(m.features.emailBindEnabled ?? true);
        setAppleLoginEnabled(m.features.appleLoginEnabled ?? true);
        setRedeemUiEnabled(Boolean(m.features.redeemUiEnabled));
        setBillingEnabled(Boolean(m.features.billingEnabled));
      });
      void fetchInboxUnreadCount()
        .then((res) => {
          if (alive) setInboxUnreadCount(res.unreadCount);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [open, initialSection, session.isLoggedIn, onRefreshCloud]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // 内联「我的」二级子页单顶栏沉浸同步（与专项训练一致，消除双顶栏并支持 H5/App 侧滑返回）
  useEffect(() => {
    if (!inline) return;
    setMineSubPaneActive(open && activePane !== 'home');
    return () => setMineSubPaneActive(false);
  }, [inline, open, activePane]);

  const poppingMineHistoryRef = useRef(false);
  useEffect(() => {
    if (!inline || !open || IS_WEAPP) return;
    if (typeof window === 'undefined' || typeof window.history?.pushState !== 'function') return;
    if (activePane === 'home') {
      if (!poppingMineHistoryRef.current && window.history.state?.xqMinePane) {
        try {
          window.history.replaceState(null, '');
        } catch {
          // ignore restricted history environments
        }
      }
      poppingMineHistoryRef.current = false;
      return;
    }
    const stateKey = `xq-mine-${activePane}`;
    if (!poppingMineHistoryRef.current && window.history.state?.xqMinePane !== stateKey) {
      try {
        window.history.pushState({ xqMinePane: stateKey }, '');
      } catch {
        // ignore restricted history environments
      }
    }
    poppingMineHistoryRef.current = false;
    const onPopState = () => {
      poppingMineHistoryRef.current = true;
      setActivePane('home');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [inline, open, activePane]);

  useEffect(() => {
    if (!open || inline) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (suppressEscape || showDeleteAccount || showMembershipSheet || showStyleModal) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    incrementOpenModalCount();
    syncSheetBodyScrollLock(1);
    const hasWinEvents = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWinEvents) window.addEventListener('keydown', handleKeyDown);
    return () => {
      decrementOpenModalCount();
      syncSheetBodyScrollLock(-1);
      if (hasWinEvents && typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [open, inline, suppressEscape, showDeleteAccount, showMembershipSheet, showStyleModal]);

  if (!open) return null;

  const profile = session.profile;

  const handleDailyCheckInClick = () => {
    if (!onCheckIn || nextCheckIn.alreadyCheckedIn) return;
    const res = onCheckIn();
    if (!res.alreadyCheckedIn && res.awarded > 0) {
      triggerHapticFeedback('select', prefs?.hapticsEnabled !== false);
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

  const syncScopeItems: { label: string; count: string; detail: string }[] = [
    { label: '收藏棋谱', count: `${digest.savedGamesCount} 局`, detail: '对局与复盘收藏' },
    { label: '错题档案', count: `${digest.mistakeCount} 道`, detail: '实战漏着与复习进度' },
    { label: '段位战绩', count: isCalibrated ? `${digest.elo} 分` : '待定级', detail: '棋力分、历史最高与连胜' },
    { label: '专题练习', count: `${digest.solvedPuzzlesCount} 题`, detail: '杀法、残局与开局进度' },
  ];

  const paneBody = (
    <>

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
                    <Button variant="primary" size="sm" onClick={onOpenLogin} className="shrink-0">
                      登录同步
                    </Button>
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
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-bold font-serif-sc xq-text-primary truncate">
                            {profile.nickname}
                          </span>
                          <span
                            className="text-xs font-semibold px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0"
                            style={{
                              backgroundColor: isCalibrated
                                ? 'var(--xq-gold-soft-bg)'
                                : 'var(--xq-bg-elevated)',
                              color: isCalibrated
                                ? 'var(--xq-accent-gold)'
                                : 'var(--xq-text-muted)',
                            }}
                          >
                            {isCalibrated ? rankInfo.current.name : '待定级'}
                          </span>
                        </div>
                        <div className="text-xs xq-text-muted mt-0.5 truncate font-mono-tabular">
                          {profile.identifierMask} · {session.sync.devices.length} 台设备
                        </div>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={startEditProfile}
                      aria-label="编辑昵称与印章字"
                      className="shrink-0"
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                  </div>

                  {isEditingProfile && (
                    <form onSubmit={handleSaveProfile}>
                      <div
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
                        <Button variant="secondary" onClick={() => setIsEditingProfile(false)}>
                          取消
                        </Button>
                        <Button variant="primary" type="submit">
                          <Check className="w-4 h-4" />
                          <span>保存修改</span>
                        </Button>
                      </div>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* 紧凑棋力数据条：并入身份卡内部，减少卡片堆叠并避免与下方棋力档案重复 */}
            <div
              className="grid grid-cols-3 border-t"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <button
                type="button"
                onClick={() => setActivePane('card')}
                className="px-2 py-2 flex flex-col items-center justify-center gap-0.5 text-center cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <span
                  className="text-sm font-bold font-mono-tabular leading-tight"
                  style={{ color: isCalibrated ? 'var(--xq-accent-gold)' : 'var(--xq-text-primary)' }}
                >
                  {isCalibrated ? digest.elo : '待定级'}
                </span>
                <span className="text-xs xq-text-muted whitespace-nowrap">段位分</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenChallengeShortcut) onOpenChallengeShortcut('path');
                  else onNavigateTab('challenge');
                }}
                className="px-2 py-2 border-l flex flex-col items-center justify-center gap-0.5 text-center cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <span className="text-sm font-bold font-mono-tabular leading-tight xq-text-primary">
                  {digest.solvedPuzzlesCount}
                </span>
                <span className="text-xs xq-text-muted whitespace-nowrap">已练题数</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenChallengeShortcut) onOpenChallengeShortcut('mistakes');
                  else onNavigateTab('challenge');
                }}
                className="px-2 py-2 border-l flex flex-col items-center justify-center gap-0.5 text-center cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                style={{ borderColor: 'var(--xq-border-subtle)' }}
              >
                <span
                  className="text-sm font-bold font-mono-tabular leading-tight"
                  style={{
                    color:
                      digest.dueMistakeCount > 0
                        ? 'var(--xq-accent-crimson)'
                        : 'var(--xq-accent-jade)',
                  }}
                >
                  {digest.dueMistakeCount}
                </span>
                <span className="text-xs xq-text-muted whitespace-nowrap">待复习错题</span>
              </button>
            </div>

            {/* 每日签到与免费额度积分区 */}
            <PointsCheckInCard
              wallet={wallet}
              consecutiveDays={consecutiveDays}
              nextCheckIn={nextCheckIn}
              checkInNotice={checkInNotice}
              isPro={Boolean(
                session.isLoggedIn && entitlements?.planCode && entitlements.planCode !== 'free'
              )}
              onDailyCheckIn={handleDailyCheckInClick}
              onGoDailyTask={(target) => {
                onClose();
                if (target === 'play') {
                  onNavigateTab('play');
                } else if (target === 'mistake') {
                  if (onOpenChallengeShortcut) onOpenChallengeShortcut('mistakes');
                  else onNavigateTab('challenge');
                } else if (onOpenChallengeShortcut) {
                  onOpenChallengeShortcut('path');
                } else {
                  onNavigateTab('challenge');
                }
              }}
            />
          </div>

              {/* 2. iOS 分组导航清单：我的棋艺 */}
              <GroupedCard title="我的棋艺">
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
                        {isCalibrated ? rankInfo.current.name : '查看详情'}
                      </span>
                      <ChevronRight className="w-4 h-4 xq-text-muted" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowStyleModal(true)}
                    className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Compass className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-crimson)' }} />
                      <span className="text-sm font-medium xq-text-primary truncate">棋风画像</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs xq-text-muted whitespace-nowrap">
                        {hasStyleProfile ? `${styleArchetype.title} · ${styleArchetype.code}` : '3 题速测'}
                      </span>
                      <ChevronRight className="w-4 h-4 xq-text-muted" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePane('messages')}
                    className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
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

                  {showWeappSubscribeEntry && (
                    <button
                      type="button"
                      disabled={subscribingWeapp}
                      onClick={() => {
                        if (subscribingWeapp) return;
                        setSubscribingWeapp(true);
                        void requestWeappSubscribe(getConfiguredWeappSubscribeScenes())
                          .then((res) => setWeappSubscribeNote(res.message))
                          .finally(() => setSubscribingWeapp(false));
                      }}
                      className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors disabled:opacity-60"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <BellRing
                          className="w-4 h-4 shrink-0"
                          style={{
                            color: hasWeappSubscribed
                              ? 'var(--xq-accent-jade)'
                              : 'var(--xq-accent-gold)',
                          }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium xq-text-primary truncate">微信服务提醒</div>
                          {weappSubscribeNote && (
                            <div className="text-xs xq-text-muted truncate mt-0.5">
                              {weappSubscribeNote}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {subscribingWeapp ? (
                          <span className="text-xs xq-text-muted whitespace-nowrap">授权中…</span>
                        ) : hasWeappSubscribed ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap leading-tight"
                            style={{
                              background: 'var(--xq-jade-soft-bg)',
                              color: 'var(--xq-accent-jade)',
                              border: '1px solid var(--xq-jade-border)',
                            }}
                          >
                            已开启
                          </span>
                        ) : (
                          <span
                            className="px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap leading-tight"
                            style={{
                              background: 'var(--xq-gold-soft-bg)',
                              color: 'var(--xq-accent-gold)',
                              border: '1px solid var(--xq-gold-border)',
                            }}
                          >
                            去开启
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 xq-text-muted" />
                      </div>
                    </button>
                  )}
              </GroupedCard>

              {/* 3. iOS 分组导航清单：偏好与账号 */}
              <GroupedCard title="偏好与账号">
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Settings className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                      <span className="text-sm font-medium xq-text-primary truncate">外观与偏好设置</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs xq-text-muted whitespace-nowrap">主题 · 棋盘 · 语音</span>
                      <ChevronRight className="w-4 h-4 xq-text-muted" />
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePane('sync')}
                    className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Cloud className="w-4 h-4 shrink-0" style={{ color: syncSummary.color }} />
                      <span className="text-sm font-medium xq-text-primary truncate">云同步与设备</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(() => {
                        if (!session.isLoggedIn) {
                          return <span className="text-xs xq-text-muted whitespace-nowrap">未登录</span>;
                        }
                        if (session.sync.status === 'conflict') {
                          return (
                            <span
                              className="text-xs font-semibold whitespace-nowrap"
                              style={{ color: 'var(--xq-radar-warn)' }}
                            >
                              同步冲突
                            </span>
                          );
                        }
                        if (cloudSyncError) {
                          return (
                            <span
                              className="text-xs font-semibold whitespace-nowrap"
                              style={{ color: 'var(--xq-accent-crimson)' }}
                            >
                              同步异常
                            </span>
                          );
                        }
                        if (!isOnline || session.sync.status === 'offline') {
                          return (
                            <span
                              className="text-xs font-medium whitespace-nowrap"
                              style={{ color: 'var(--xq-accent-amber)' }}
                            >
                              离线待同步
                            </span>
                          );
                        }
                        if (session.sync.status === 'syncing') {
                          return (
                            <span
                              className="text-xs font-medium whitespace-nowrap"
                              style={{ color: 'var(--xq-accent-gold)' }}
                            >
                              同步中…
                            </span>
                          );
                        }
                        return (
                          <span className="text-xs xq-text-muted whitespace-nowrap font-mono-tabular">
                            已同步 · {session.sync.devices.length || 1} 台
                          </span>
                        );
                      })()}
                      <ChevronRight className="w-4 h-4 xq-text-muted" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePane('security')}
                    className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                      <span className="text-sm font-medium xq-text-primary truncate">
                        {IS_WEAPP || platformEnv.isNativeApp || !redeemUiEnabled
                          ? '账号安全与帮助'
                          : '账号安全、兑换与帮助'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs xq-text-muted whitespace-nowrap">邮箱 · 客服</span>
                      <ChevronRight className="w-4 h-4 xq-text-muted" />
                    </div>
                  </button>
              </GroupedCard>
            </div>
          )}

          {/* 板块：站内信消息中心 */}
          {activePane === 'messages' && (
            <InboxMessagesPane
              isLoggedIn={session.isLoggedIn}
              canShowH5Billing={canShowH5Billing}
              unreadCount={inboxUnreadCount}
              onUnreadCountChange={setInboxUnreadCount}
              onOpenLogin={onOpenLogin}
              onOpenMembership={() => setShowMembershipSheet(true)}
              onOpenSync={() => setActivePane('sync')}
            />
          )}

          {/* 板块一：棋力档案与快捷资产 */}
          {activePane === 'card' && (
            <ProfileArchivePane
              progress={progress}
              isCalibrated={isCalibrated}
              rankInfo={rankInfo}
              digest={digest}
              weakness={weakness}
              onClose={onClose}
              onNavigateTab={onNavigateTab}
              onOpenChallengeShortcut={onOpenChallengeShortcut}
              onOpenStudioShortcut={onOpenStudioShortcut}
            />
          )}

          {/* 板块二：多端同步与设备管理 */}
          {activePane === 'sync' && (
            <CloudSyncPane
              session={session}
              progress={progress}
              entitlements={entitlements}
              cloudSyncError={cloudSyncError}
              syncSummary={syncSummary}
              syncScopeItems={syncScopeItems}
              syncNotice={syncNotice}
              onSetSyncNotice={setSyncNotice}
              canShowH5Billing={canShowH5Billing}
              onOpenMembershipSheet={() => setShowMembershipSheet(true)}
              onOpenLogin={onOpenLogin}
              onTriggerSync={onTriggerSync}
              onToggleSyncPrefs={onToggleSyncPrefs}
              onResolveConflict={onResolveConflict}
              onRemoveDevice={onRemoveDevice}
              platformLabel={platformEnv.label}
            />
          )}

          {/* 板块三：账号安全、激活码兑换与桌面端协同 */}
          {activePane === 'security' && (
            <SecurityHelpPane
              session={session}
              showEmailBind={showEmailBind}
              showAppleBind={showAppleBind}
              redeemUiEnabled={redeemUiEnabled}
              onBindEmail={onBindEmail}
              onBindApple={onBindApple}
              onSendBindCode={onSendBindCode}
              onRedeemCode={onRedeemCode}
              onRedeemSuccessNotice={setSyncNotice}
              onLogout={onLogout}
              canDeleteAccount={Boolean(onDeleteAccount)}
              onOpenDeleteAccount={() => setShowDeleteAccount(true)}
            />
          )}

    </>
  );

  const nestedModals = (
    <>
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

      {showStyleModal && (
        <ChessStyleModal
          open={showStyleModal}
          styleProfile={progress.styleProfile}
          rankProfile={progress.rankProfile}
          onUpdateStyleProfile={(next) => onUpdateStyleProfile?.(next)}
          onClose={() => setShowStyleModal(false)}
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

    </>
  );

  if (inline) {
    const isSubPane = activePane !== 'home';
    return (
      <div
        className={`max-w-2xl mx-auto w-full flex flex-col gap-3.5 ${
          isSubPane ? 'py-1 pb-6 px-3 sm:px-0' : 'pb-4'
        }`}
      >
        {isSubPane && (
          <div
            className="flex items-center justify-between gap-2 min-h-[44px]"
            style={{ paddingRight: 'var(--xq-capsule-right-inset, 0px)' }}
          >
            <button
              type="button"
              onClick={() => setActivePane('home')}
              aria-label="返回我的"
              className="min-h-[44px] px-2.5 -ml-2 rounded-xl inline-flex items-center gap-1 text-[13.5px] font-semibold xq-text-secondary hover:text-[var(--xq-text-primary)] hover:bg-[var(--xq-bg-hover)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
              <span>返回</span>
            </button>
            <h2 className="text-[16px] sm:text-[17px] font-bold font-serif-sc xq-text-primary truncate">
              {PANE_TITLES[activePane]}
            </h2>
            <span className="w-12 shrink-0" aria-hidden="true" />
          </div>
        )}
        {paneBody}
        {nestedModals}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="个人中心"
      className={`fixed inset-0 z-[var(--xq-z-drawer,50)] flex items-end lg:items-stretch lg:justify-end animate-backdrop-fade ${process.env.TARO_ENV === 'weapp' ? '' : 'backdrop-blur-[2px]'}`}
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
            <Button
              variant="ghost"
              size="sm"
              onClick={() => (activePane !== 'home' ? setActivePane('home') : onClose())}
              aria-label={activePane !== 'home' ? '返回个人中心' : '关闭个人中心'}
              className="-ml-1.5 shrink-0"
            >
              <ChevronLeft className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
              <span>返回</span>
            </Button>
            <h2 className="text-[15.5px] font-bold font-serif-sc xq-text-primary truncate">
              {activePane !== 'home' ? PANE_TITLES[activePane] : '个人中心'}
            </h2>
            {activePane === 'home' && (
              <span className="text-xs xq-text-muted font-mono-tabular whitespace-nowrap">
                {isCalibrated ? `${rankInfo.current.name} · ${digest.elo}` : '棋力待定级'}
              </span>
            )}
          </div>
          <div className="hidden lg:flex shrink-0">
            <Button variant="secondary" size="sm" onClick={onClose} aria-label="关闭个人中心">
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* 主体滚动区（使用块级流式排布 + min-h-0，防止小屏手机弹性压扁裁切顶部签到区） */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 pt-3.5 pb-[calc(1.25rem+max(env(safe-area-inset-bottom,0px),var(--xq-safe-bottom,0px)))]">
          {paneBody}
        </div>
      </div>

      {nestedModals}
    </div>
  );
};
