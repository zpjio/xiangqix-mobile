import React, { useMemo } from 'react';
import { Monitor } from 'lucide-react';
import { isCheckedInToday, MobileTab, normalizePointsWallet } from '@xiangqix/core';
import { getLocalDateKey } from '@xiangqix/core/data/dailyPuzzles';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import {
  handleOpenAccount,
  handleTriggerTopDesktopHandoff,
  setActiveTab,
  setSettingsOpen,
  useAppStoreSelector,
} from '@/store/appStore';
import { GlobalOverlays } from './GlobalOverlays';
import { NavigationShell } from './NavigationShell';

interface TabPageShellProps {
  pageTab?: MobileTab;
  onPrefetchTab?: (tab: MobileTab) => void;
  children: React.ReactNode;
}

const TAB_LABEL: Record<MobileTab, string> = {
  challenge: '棋力评测',
  play: '实战对弈',
  opening: '拆棋复盘',
  studio: '局面编辑',
};

export const TabPageShell: React.FC<TabPageShellProps> = ({ pageTab, onPrefetchTab, children }) => {
  const shell = useAppStoreSelector((s) => ({
    activeTab: s.activeTab,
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

  const showCheckInDot = useMemo(() => {
    const wallet = normalizePointsWallet(shell.pointsWallet);
    const todayKey = shell.dayKey || getLocalDateKey();
    return !isCheckedInToday(wallet, todayKey);
  }, [shell.pointsWallet, shell.dayKey]);

  const tab = pageTab ?? shell.activeTab;
  const immersive = tab === 'play' || tab === 'opening' || tab === 'studio';
  const topActionSlot = useMemo(() => {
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
  }, [tab]);

  return (
    <>
      <NavigationShell
        activeTab={tab}
        immersive={immersive}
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
        onChangeTab={setActiveTab}
        onPrefetchTab={onPrefetchTab}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAccount={() => handleOpenAccount('card')}
      >
        {children}
      </NavigationShell>
      <GlobalOverlays />
    </>
  );
};
