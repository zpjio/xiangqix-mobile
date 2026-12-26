import React, { Suspense, lazy } from 'react';
import { Coins } from 'lucide-react';
import { getTaroSystemSafeInsets, showWeappToast } from '@/adapters/taroAdapter';
import {
  clearIncomingMbtiModal,
  closePointsInsufficientPrompt,
  getAppStoreSnapshot,
  handleBindApple,
  handleBindEmail,
  handleCheckIn,
  handleOpenAccount,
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
import { PointsInsufficientModal } from './account/PointsInsufficientModal';
import { getAppearanceClassName } from '@/styles/appearance';
import { hasNativePrivacyConsent, shouldRequireNativePrivacyConsent } from '@/adapters/platformBridge';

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
const ChessStyleModal = lazy(() =>
  import('./ChessStyleModal').then((m) => ({ default: m.ChessStyleModal }))
);
const NativePrivacyConsentModal = lazy(() =>
  import('./NativePrivacyConsentModal').then((m) => ({ default: m.NativePrivacyConsentModal }))
);

const closeSettingsModal = () => setSettingsOpen(false);
const closeAccountDrawer = () => setAccountDrawerOpen(false);
const openLoginModal = () => setLoginModalOpen(true);
const closeLoginModal = () => setLoginModalOpen(false);
const openSettingsModal = () => setSettingsOpen(true);
const closeHandoffModal = () => setHandoffPayload(null);

const handleNativePrivacyAgreed = () => {
  if (process.env.TARO_ENV === 'weapp') return;
  void import('@/adapters/engineClient')
    .then(({ engineClient }) => {
      engineClient.retryNnueLoad();
    })
    .catch(() => {});
  void import('@/adapters/cloudTrainingCatalog')
    .then(({ refreshCloudTrainingCatalog, refreshCloudArchiveGames }) => {
      void refreshCloudTrainingCatalog(true);
      void refreshCloudArchiveGames(true);
    })
    .catch(() => {});
};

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
    const needPointsPrompt = s.pointsInsufficientPrompt != null;
    const needMbti = s.incomingMbtiCode != null;
    return {
      theme: s.prefs.theme,
      suite: s.prefs.boardThemeId || s.prefs.themeId,
      isOnline: needAccount ? s.isOnline : true,
      settingsOpen: needSettings,
      accountDrawerOpen: needAccount,
      accountInitialSection: needAccount ? s.accountInitialSection : ('card' as const),
      loginModalOpen: needLogin,
      handoffPayload: s.handoffPayload,
      incomingMbtiCode: s.incomingMbtiCode,
      pointsInsufficientPrompt: s.pointsInsufficientPrompt,
      pointsToast: s.pointsToast,
      prefs: needAccount || needSettings ? s.prefs : null,
      progress: needAccount || needLogin || needPointsPrompt || needMbti ? s.progress : null,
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
            onBindApple={handleBindApple}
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

        {overlay.incomingMbtiCode && overlay.progress && (
          <ChessStyleModal
            open
            inviterCode={overlay.incomingMbtiCode}
            styleProfile={overlay.progress.styleProfile}
            rankProfile={overlay.progress.rankProfile}
            onUpdateStyleProfile={handleUpdateStyleProfile}
            onClose={clearIncomingMbtiModal}
          />
        )}

        {process.env.TARO_ENV !== 'weapp' && shouldRequireNativePrivacyConsent() && !hasNativePrivacyConsent() && (
          <NativePrivacyConsentModal onAgreed={handleNativePrivacyAgreed} />
        )}
      </Suspense>

      {overlay.pointsInsufficientPrompt != null && (
        <PointsInsufficientModal
          open
          prompt={overlay.pointsInsufficientPrompt}
          wallet={overlay.progress?.pointsWallet}
          onClose={closePointsInsufficientPrompt}
          onCheckIn={handleCheckIn}
          onGoDailyTask={(target) => {
            if (target === 'play') {
              setActiveTab('play');
            } else if (target === 'puzzle') {
              handleOpenChallengeShortcut('path');
            } else {
              handleOpenChallengeShortcut('mistakes');
            }
          }}
          onOpenPersonalCenter={() => handleOpenAccount('card')}
        />
      )}

      {process.env.TARO_ENV !== 'weapp' && overlay.pointsToast && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-[120] pointer-events-none px-3.5 py-2 rounded-full border shadow-lg inline-flex items-center gap-1.5 text-xs font-semibold xq-elevated whitespace-nowrap"
          style={{
            top: 'calc(var(--xq-status-bar-top, 0px) + 56px)',
            borderColor: 'color-mix(in srgb, var(--xq-accent-gold) 55%, var(--xq-border-subtle))',
            color: 'var(--xq-text-primary)',
          }}
          role="status"
          aria-live="polite"
        >
          <Coins className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
          <span>{overlay.pointsToast.text}</span>
        </div>
      )}

      <PosterPreviewModal />
    </div>
  );
});
