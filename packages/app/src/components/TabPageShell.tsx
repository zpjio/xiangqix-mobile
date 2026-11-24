import React, { useCallback, useMemo } from 'react';
import { MobileTab, isCheckedInToday, normalizePointsWallet } from '@xiangqix/core';
import { getLocalDateKey } from '@xiangqix/core/data/dailyPuzzles';
import {
  handleCycleTheme,
  handleOpenAccount,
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

export const TabPageShell: React.FC<TabPageShellProps> = ({ pageTab, onPrefetchTab, children }) => {
  const shell = useAppStoreSelector((s) => ({
    activeTab: s.activeTab,
    theme: s.prefs.theme,
    isOnline: s.isOnline,
    isLoggedIn: s.accountSession.isLoggedIn,
    nickname: s.accountSession.profile?.nickname,
    sealChar: s.accountSession.profile?.sealChar,
    syncStatus: s.accountSession.sync.status,
    pointsWallet: s.progress.pointsWallet,
    dayKey: s.dayKey,
  }));

  const showCheckInDot = useMemo(() => {
    const wallet = normalizePointsWallet(shell.pointsWallet);
    const todayKey = shell.dayKey || getLocalDateKey();
    return !isCheckedInToday(wallet, todayKey);
  }, [shell.pointsWallet, shell.dayKey]);

  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleOpenAccountDrawer = useCallback(() => handleOpenAccount('card'), []);

  return (
    <>
      <NavigationShell
        activeTab={pageTab ?? shell.activeTab}
        theme={shell.theme}
        isOnline={shell.isOnline}
        isLoggedIn={shell.isLoggedIn}
        nickname={shell.nickname}
        sealChar={shell.sealChar}
        syncStatus={shell.syncStatus}
        showCheckInDot={showCheckInDot}
        onChangeTab={setActiveTab}
        onPrefetchTab={onPrefetchTab}
        onCycleTheme={handleCycleTheme}
        onOpenSettings={handleOpenSettings}
        onOpenAccount={handleOpenAccountDrawer}
      >
        {children}
      </NavigationShell>
      <GlobalOverlays />
    </>
  );
};
