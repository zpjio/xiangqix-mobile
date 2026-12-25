import React, { useMemo } from 'react';
import { Coins, Monitor } from 'lucide-react';
import { getLocalDateKey, getNextCheckInReward, isCheckedInToday, loadActiveMatchDraft, MobileTab, normalizePointsWallet } from '@xiangqix/core';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import {
  handleCheckIn,
  handleReturnFromImmersive,
  handleTriggerTopDesktopHandoff,
  setActiveTab,
  showPointsToast,
  useAppStoreSelector,
} from '@/store/appStore';
import { setMineTabActive, setStudioReturnTab, useNavUiState } from '@/store/navUiStore';
import { triggerHapticFeedback } from '@/adapters/sound/haptics';
import { GlobalOverlays } from './GlobalOverlays';
import { NavigationShell, ShellNavTab } from './NavigationShell';
import { WorkspaceErrorBoundary } from './ui';

interface TabPageShellProps {
  pageTab?: MobileTab;
  onPrefetchTab?: (tab: MobileTab) => void;
  children: React.ReactNode;
}

const TAB_LABEL: Record<ShellNavTab, string> = {
  challenge: '练棋',
  play: '对弈',
  opening: '复盘',
  studio: '摆盘',
  mine: '我的',
};

export const TabPageShell: React.FC<TabPageShellProps> = ({ pageTab, onPrefetchTab, children }) => {
  const navUi = useNavUiState();
  const shell = useAppStoreSelector((s) => ({
    activeTab: s.activeTab,
    returnTab: s.returnTab,
    challengeImmersive: s.challengeImmersive,
    theme: s.prefs.theme,
    hapticsEnabled: s.prefs.hapticsEnabled,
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

  const baseTab = pageTab ?? shell.activeTab;
  const effectiveTab: ShellNavTab = baseTab === 'challenge' && navUi.mineTabActive ? 'mine' : baseTab;
  const mineSubPaneImmersive = effectiveTab === 'mine' && navUi.mineSubPaneActive;
  const immersive =
    effectiveTab === 'play' ||
    effectiveTab === 'opening' ||
    effectiveTab === 'studio' ||
    (effectiveTab === 'challenge' && shell.challengeImmersive) ||
    mineSubPaneImmersive;

  const effectiveReturnTab: ShellNavTab | null =
    effectiveTab === 'studio' && navUi.studioReturnTab
      ? navUi.studioReturnTab
      : shell.returnTab;

  const handleChangeNavTab = (next: ShellNavTab) => {
    if (next === 'mine') {
      setMineTabActive(true);
      setStudioReturnTab(null);
      setActiveTab('challenge');
      return;
    }
    setMineTabActive(false);
    if (next !== 'studio') {
      setStudioReturnTab(null);
    }
    setActiveTab(next);
  };

  const notifyMidGameDraftIfLeavingPlay = () => {
    if (effectiveTab !== 'play') return;
    const draft = loadActiveMatchDraft();
    if (draft && draft.movesIccs.length >= 2) {
      showPointsToast('对局已自动暂存，随时回来续下');
    }
  };

  const handleShellReturnBack = () => {
    notifyMidGameDraftIfLeavingPlay();
    if (effectiveTab === 'studio' && navUi.studioReturnTab) {
      const target = navUi.studioReturnTab;
      setStudioReturnTab(null);
      handleChangeNavTab(target);
      return;
    }
    handleReturnFromImmersive();
  };

  const topActionSlot = useMemo(() => {
    if (effectiveTab === 'challenge' && showCheckInDot && !shell.challengeImmersive) {
      return (
        <button
          type="button"
          onClick={() => {
            triggerHapticFeedback('select', shell.hapticsEnabled);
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
    if (effectiveTab !== 'opening' && effectiveTab !== 'studio') return null;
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
  }, [effectiveTab, showCheckInDot, shell.challengeImmersive, shell.hapticsEnabled, checkInMeta.rewardAmount]);

  return (
    <>
      <NavigationShell
        activeTab={effectiveTab}
        immersive={immersive}
        hideMobileHeader={(effectiveTab === 'challenge' && shell.challengeImmersive) || mineSubPaneImmersive}
        theme={shell.theme}
        suite={shell.suite}
        isOnline={shell.isOnline}
        isLoggedIn={shell.isLoggedIn}
        nickname={shell.nickname}
        sealChar={shell.sealChar}
        rankShortName={shell.isCalibrated ? getRankForElo(shell.elo).current.shortName : '待定级'}
        syncStatus={shell.syncStatus}
        showCheckInDot={showCheckInDot}
        hapticsEnabled={shell.hapticsEnabled}
        topContextLabel={TAB_LABEL[effectiveTab]}
        topActionSlot={topActionSlot}
        returnTab={effectiveReturnTab}
        onReturnBack={handleShellReturnBack}
        onChangeTab={handleChangeNavTab}
        onPrefetchTab={onPrefetchTab}
        onOpenAccount={() => handleChangeNavTab('mine')}
      >
        <WorkspaceErrorBoundary scopeLabel={TAB_LABEL[effectiveTab]}>
          {children}
        </WorkspaceErrorBoundary>
      </NavigationShell>

      <GlobalOverlays />
    </>
  );
};
