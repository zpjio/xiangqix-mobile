import React, { useMemo } from 'react';
import { Coins, Monitor } from 'lucide-react';
import { getLocalDateKey, getNextCheckInReward, isCheckedInToday, MobileTab, normalizePointsWallet } from '@xiangqix/core';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import {
  handleCheckIn,
  handleOpenAccount,
  handleReturnFromImmersive,
  handleTriggerTopDesktopHandoff,
  setActiveTab,
  setSettingsOpen,
  useAppStoreSelector,
} from '@/store/appStore';
import { GlobalOverlays } from './GlobalOverlays';
import { NavigationShell } from './NavigationShell';
import { WorkspaceErrorBoundary } from './ui';

interface TabPageShellProps {
  pageTab?: MobileTab;
  onPrefetchTab?: (tab: MobileTab) => void;
  children: React.ReactNode;
}

const TAB_LABEL: Record<MobileTab, string> = {
  challenge: '练棋',
  play: '对弈',
  opening: '复盘',
  studio: '摆谱',
};

export const TabPageShell: React.FC<TabPageShellProps> = ({ pageTab, onPrefetchTab, children }) => {
  const shell = useAppStoreSelector((s) => ({
    activeTab: s.activeTab,
    returnTab: s.returnTab,
    challengeImmersive: s.challengeImmersive,
    theme: s.prefs.theme,
    suite: s.prefs.boardThemeId || s.prefs.themeId,
    isOnline: s.isOnline,
    isLoggedIn: s.accountSession.isLoggedIn,
    nickname: s.accountSession.profile?.nickname,
    sealChar: s.accountSession.profile?.sealChar,
    elo: s.progress.rankProfile.elo,
    isCalibrated:
      s.progress.rankProfile.rankedGames > 0 ||
      Boolean(s.progress.rankProfile.quickAssessmentCompletedAt),
    syncStatus: s.accountSession.sync.status,
    pointsWallet: s.progress.pointsWallet,
    dayKey: s.dayKey,
  }));

  const checkInMeta = useMemo(() => {
    const wallet = normalizePointsWallet(shell.pointsWallet);
    const todayKey = shell.dayKey || getLocalDateKey();
    const checkedIn = isCheckedInToday(wallet, todayKey);
    const next = getNextCheckInReward(wallet, todayKey);
    return {
      showDot: !checkedIn,
      rewardAmount: next.rewardAmount,
    };
  }, [shell.pointsWallet, shell.dayKey]);
  const showCheckInDot = checkInMeta.showDot;

  const tab = pageTab ?? shell.activeTab;
  const immersive =
    tab === 'play' ||
    tab === 'opening' ||
    tab === 'studio' ||
    (tab === 'challenge' && shell.challengeImmersive);
  const topActionSlot = useMemo(() => {
    if (tab === 'challenge' && showCheckInDot && !shell.challengeImmersive) {
      return (
        <button
          type="button"
          onClick={() => {
            handleCheckIn();
          }}
          title="每日签到领取积分"
          className="min-h-[34px] px-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.96] transition-transform"
          style={{
            background: 'var(--xq-gold-soft-bg)',
            color: 'var(--xq-accent-gold)',
            border: '1px solid var(--xq-gold-border)',
          }}
        >
          <Coins className="w-3.5 h-3.5 shrink-0" />
          <span>领 +{checkInMeta.rewardAmount}分</span>
        </button>
      );
    }
    if (tab !== 'opening' && tab !== 'studio') return null;
    return (
      <button
        type="button"
        onClick={handleTriggerTopDesktopHandoff}
        title="扫码或复制链接，在电脑端无缝继续拆解"
        className="hidden lg:inline-flex min-h-[38px] px-2.5 rounded-xl xq-btn-secondary text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Monitor className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
        <span>电脑续拆</span>
      </button>
    );
  }, [tab, showCheckInDot, shell.challengeImmersive, checkInMeta.rewardAmount]);

  return (
    <>
      <NavigationShell
        activeTab={tab}
        immersive={immersive}
        hideMobileHeader={tab === 'challenge' && shell.challengeImmersive}
        theme={shell.theme}
        suite={shell.suite}
        isOnline={shell.isOnline}
        isLoggedIn={shell.isLoggedIn}
        nickname={shell.nickname}
        sealChar={shell.sealChar}
        rankShortName={shell.isCalibrated ? getRankForElo(shell.elo).current.shortName : '待定级'}
        syncStatus={shell.syncStatus}
        showCheckInDot={showCheckInDot}
        topContextLabel={TAB_LABEL[tab]}
        topActionSlot={topActionSlot}
        returnTab={immersive && shell.returnTab && shell.returnTab !== tab ? shell.returnTab : null}
        onReturnBack={handleReturnFromImmersive}
        onChangeTab={setActiveTab}
        onPrefetchTab={onPrefetchTab}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAccount={() => handleOpenAccount('card')}
      >
        <WorkspaceErrorBoundary
          scopeLabel={TAB_LABEL[tab]}
          resetKey={tab}
          onReturnHome={tab !== 'challenge' ? () => setActiveTab('challenge') : undefined}
        >
          {children}
        </WorkspaceErrorBoundary>
      </NavigationShell>
      <WorkspaceErrorBoundary mode="overlay" scopeLabel="全局弹层" resetKey={tab}>
        <GlobalOverlays />
      </WorkspaceErrorBoundary>
    </>
  );
};
