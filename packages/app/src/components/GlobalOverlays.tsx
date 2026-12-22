import React, { Suspense, lazy } from 'react';
import { getTaroSystemSafeInsets, showWeappToast } from '@/adapters/taroAdapter';
import {
  getAppStoreSnapshot,
  handleBindEmail,
  handleCheckIn,
  handleDeleteAccount,
  handleLoginSuccess,
  handleLogout,
  handleOpenChallengeShortcut,
  handleOpenStudioShortcut,
  handleRedeemCode,
  handleRefreshCloudState,
  handleRemoveDevice,
  handleResolveConflict,
  handleSendBindCode,
  handleToggleSyncPrefs,
  handleTriggerSync,
  handleUpdateAccountProfile,
  handleUpdatePrefs,
  handleUpdateStyleProfile,
  setAccountDrawerOpen,
  setActiveTab,
  setHandoffPayload,
  setLoginModalOpen,
  setSettingsOpen,
  useAppStoreSelector,
} from '@/store/appStore';
import { PosterPreviewModal } from './ui/PosterPreviewModal';
import { getAppearanceClassName } from '@/styles/appearance';

const PersonalCenterDrawer = lazy(() =>
  import('./PersonalCenterDrawer').then((m) => ({ default: m.PersonalCenterDrawer }))
);
const SettingsModal = lazy(() =>
  import('./SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const LoginModal = lazy(() =>
  import('./LoginModal').then((m) => ({ default: m.LoginModal }))
);
const DesktopHandoffModal = lazy(() =>
  import('./DesktopHandoffModal').then((m) => ({ default: m.DesktopHandoffModal }))
);

const closeSettingsModal = () => setSettingsOpen(false);
const closeAccountDrawer = () => setAccountDrawerOpen(false);
const openLoginModal = () => setLoginModalOpen(true);
const closeLoginModal = () => setLoginModalOpen(false);
const openSettingsModal = () => setSettingsOpen(true);
const closeHandoffModal = () => setHandoffPayload(null);

const handleContextualLoginSuccess = (
  payload: Parameters<typeof handleLoginSuccess>[0]
) => {
  const wasAccountDrawerOpen = getAppStoreSnapshot().accountDrawerOpen;
  handleLoginSuccess(payload);
  if (!wasAccountDrawerOpen) {
    setAccountDrawerOpen(false);
    showWeappToast('登录成功，可继续操作');
  }
};

export const GlobalOverlays: React.FC = React.memo(() => {
  const overlay = useAppStoreSelector((s) => {
    const needAccount = s.accountDrawerOpen;
    const needSettings = s.settingsOpen;
    const needLogin = s.loginModalOpen;
    return {
      theme: s.prefs.theme,
      suite: s.prefs.boardThemeId || s.prefs.themeId,
      isOnline: needAccount ? s.isOnline : true,
      settingsOpen: needSettings,
      accountDrawerOpen: needAccount,
      accountInitialSection: needAccount ? s.accountInitialSection : ('card' as const),
      loginModalOpen: needLogin,
      handoffPayload: s.handoffPayload,
      prefs: needAccount || needSettings ? s.prefs : null,
      progress: needAccount || needLogin ? s.progress : null,
      accountSession: needAccount ? s.accountSession : null,
      cloudEntitlements: needAccount ? s.cloudEntitlements : null,
      cloudSyncError: needAccount ? s.cloudSyncError : null,
    };
  });

  const insets = getTaroSystemSafeInsets();
  const safeStyle = {
    '--xq-capsule-right-inset': `${insets.capsuleRightInsetPx}px`,
    '--xq-status-bar-top': `${insets.statusBarTopPx}px`,
    '--xq-safe-bottom': `${insets.safeBottomPx}px`,
  } as React.CSSProperties;

  return (
    <div
      className={`xq-root xq-overlay-root ${getAppearanceClassName(overlay.theme, overlay.suite)}${insets.isLowEndDevice ? ' xq-perf-low' : ''}`}
      style={safeStyle}
    >
      <Suspense fallback={null}>
        {overlay.accountDrawerOpen && overlay.accountSession && overlay.progress && overlay.prefs && (
          <PersonalCenterDrawer
            open
            isOnline={overlay.isOnline}
            session={overlay.accountSession}
            progress={overlay.progress}
            prefs={overlay.prefs}
            initialSection={overlay.accountInitialSection}
            suppressEscape={overlay.loginModalOpen || overlay.settingsOpen}
            onClose={closeAccountDrawer}
            onOpenLogin={openLoginModal}
            onUpdateProfile={handleUpdateAccountProfile}
            onBindEmail={handleBindEmail}
            onSendBindCode={handleSendBindCode}
            onUpdatePrefs={handleUpdatePrefs}
            onUpdateStyleProfile={handleUpdateStyleProfile}
            onTriggerSync={handleTriggerSync}
            onRefreshCloud={handleRefreshCloudState}
            onRedeemCode={handleRedeemCode}
            onToggleSyncPrefs={handleToggleSyncPrefs}
            onResolveConflict={handleResolveConflict}
            onRemoveDevice={handleRemoveDevice}
            onLogout={handleLogout}
            onDeleteAccount={handleDeleteAccount}
            entitlements={overlay.cloudEntitlements}
            cloudSyncError={overlay.cloudSyncError}
            onOpenSettings={openSettingsModal}
            onNavigateTab={(tab) => {
              setAccountDrawerOpen(false);
              setActiveTab(tab);
            }}
            onOpenChallengeShortcut={(target) => {
              setAccountDrawerOpen(false);
              handleOpenChallengeShortcut(target);
            }}
            onOpenStudioShortcut={(target) => {
              setAccountDrawerOpen(false);
              handleOpenStudioShortcut(target);
            }}
            onCheckIn={handleCheckIn}
          />
        )}

        {overlay.settingsOpen && overlay.prefs && (
          <SettingsModal
            open
            prefs={overlay.prefs}
            onUpdatePrefs={handleUpdatePrefs}
            onClose={closeSettingsModal}
          />
        )}

        {overlay.loginModalOpen && overlay.progress && (
          <LoginModal
            open
            progress={overlay.progress}
            onClose={closeLoginModal}
            onLoginSuccess={handleContextualLoginSuccess}
          />
        )}

        {overlay.handoffPayload != null && (
          <DesktopHandoffModal
            open
            payload={overlay.handoffPayload}
            onClose={closeHandoffModal}
          />
        )}
      </Suspense>

      <PosterPreviewModal />
    </div>
  );
});
