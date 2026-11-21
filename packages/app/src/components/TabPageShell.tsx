import React, { useCallback } from 'react';
import { MobileTab } from '@xiangqix/core';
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
    pointsBalance: s.progress.pointsWallet?.balance ?? 0,
  }));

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
        pointsBalance={shell.pointsBalance}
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
