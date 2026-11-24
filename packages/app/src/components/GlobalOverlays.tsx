import React from 'react';
import { getTaroSystemSafeInsets } from '@/adapters/taroAdapter';
import {
  handleCheckIn,
  handleDismissTriage,
  handleImportBackup,
  handleLoginSuccess,
  handleLogout,
  handleBindEmail,
  handleSendBindCode,
  handleOpenAccount,
  handleOpenChallengeShortcut,
  handleOpenStudioShortcut,
  handleRedeemCode,
  handleRefreshCloudState,
  handleRemoveDevice,
  handleResolveConflict,
  handleStartPromotionTrial,
  handleToggleSyncPrefs,
  handleTriageChoice,
  handleTriggerSync,
  handleUpdateAccountProfile,
  handleUpdatePrefs,
  handleUpdateStyleProfile,
  setAccountDrawerOpen,
  setActiveTab,
  setLoginModalOpen,
  setSettingsOpen,
  setStyleModalOpen,
  useAppStoreSelector,
} from '@/store/appStore';
import { ChessStyleModal } from './ChessStyleModal';
import { LoginModal } from './LoginModal';
import { NewcomerTriageModal } from './NewcomerTriageModal';
import { PersonalCenterDrawer } from './PersonalCenterDrawer';
import { PointsFeedbackToast } from './PointsFeedbackToast';
import { SettingsModal } from './SettingsModal';
import { PosterPreviewModal } from './ui/PosterPreviewModal';

export const GlobalOverlays: React.FC = React.memo(() => {
  const overlay = useAppStoreSelector((s) => ({
    theme: s.prefs.theme,
    isOnline: s.isOnline,
    settingsOpen: s.settingsOpen,
    accountDrawerOpen: s.accountDrawerOpen,
    accountInitialSection: s.accountInitialSection,
    loginModalOpen: s.loginModalOpen,
    styleModalOpen: s.styleModalOpen,
    pointsToast: s.pointsToast,
    triageOpen: !s.progress.onboardingTriageCompleted && !s.triageSuppressedForDuel,
    prefs: s.settingsOpen || s.accountDrawerOpen || s.styleModalOpen ? s.prefs : null,
    progress:
      s.settingsOpen || s.accountDrawerOpen || s.loginModalOpen || s.styleModalOpen ? s.progress : null,
    accountSession: s.accountDrawerOpen ? s.accountSession : null,
    cloudEntitlements: s.accountDrawerOpen ? s.cloudEntitlements : null,
    cloudSyncError: s.accountDrawerOpen ? s.cloudSyncError : null,
  }));

  const insets = getTaroSystemSafeInsets();
  const safeStyle = {
    '--xq-capsule-right-inset': `${insets.capsuleRightInsetPx}px`,
    '--xq-status-bar-top': `${insets.statusBarTopPx}px`,
    '--xq-safe-bottom': `${insets.safeBottomPx}px`,
  } as React.CSSProperties;

  return (
    <div
      className={`xq-root xq-overlay-root xq-theme-${overlay.theme} ${overlay.theme === 'dark' ? 'dark' : ''}`}
      style={safeStyle}
    >
      {overlay.settingsOpen && overlay.prefs && overlay.progress && (
        <SettingsModal
          open
          prefs={overlay.prefs}
          progress={overlay.progress}
          onUpdatePrefs={handleUpdatePrefs}
          onImportBackup={handleImportBackup}
          onOpenWorkshop={() => {
            setSettingsOpen(false);
            handleOpenAccount('wallet');
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {overlay.accountDrawerOpen && overlay.accountSession && overlay.progress && overlay.prefs && (
        <PersonalCenterDrawer
          open
          isOnline={overlay.isOnline}
          session={overlay.accountSession}
          progress={overlay.progress}
          prefs={overlay.prefs}
          initialSection={overlay.accountInitialSection}
          suppressEscape={overlay.loginModalOpen || overlay.settingsOpen}
          onClose={() => setAccountDrawerOpen(false)}
          onOpenLogin={() => setLoginModalOpen(true)}
          onUpdateProfile={handleUpdateAccountProfile}
          onBindEmail={handleBindEmail}
          onSendBindCode={handleSendBindCode}
          onUpdatePrefs={handleUpdatePrefs}
          onTriggerSync={handleTriggerSync}
          onToggleSyncPrefs={handleToggleSyncPrefs}
          onResolveConflict={handleResolveConflict}
          onRemoveDevice={handleRemoveDevice}
          onLogout={handleLogout}
          entitlements={overlay.cloudEntitlements}
          cloudSyncError={overlay.cloudSyncError}
          onRefreshCloud={handleRefreshCloudState}
          onRedeemCode={handleRedeemCode}
          onOpenSettings={() => setSettingsOpen(true)}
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
          onOpenChessStyle={() => {
            setAccountDrawerOpen(false);
            setStyleModalOpen(true);
          }}
          onStartPromotionTrial={() => {
            setAccountDrawerOpen(false);
            handleStartPromotionTrial();
          }}
          onCheckIn={handleCheckIn}
        />
      )}

      {overlay.styleModalOpen && overlay.progress && (
        <ChessStyleModal
          open
          styleProfile={overlay.progress.styleProfile}
          rankProfile={overlay.progress.rankProfile}
          onUpdateStyleProfile={handleUpdateStyleProfile}
          onClose={() => setStyleModalOpen(false)}
        />
      )}

      {overlay.loginModalOpen && overlay.progress && (
        <LoginModal
          open
          progress={overlay.progress}
          onClose={() => setLoginModalOpen(false)}
          onLoginSuccess={handleLoginSuccess}
        />
      )}

      {overlay.triageOpen && (
        <NewcomerTriageModal
          open
          onSelect={handleTriageChoice}
          onClose={handleDismissTriage}
        />
      )}

      <PosterPreviewModal />

      {overlay.pointsToast && <PointsFeedbackToast toast={overlay.pointsToast} />}
    </div>
  );
});
