import React from 'react';
import {
  handleBindApple,
  handleBindEmail,
  handleCheckIn,
  handleDeleteAccount,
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
  setActiveTab,
  setLoginModalOpen,
  setSettingsOpen,
  useAppStoreSelector,
} from '@/store/appStore';
import { setMineTabActive, setStudioReturnTab } from '@/store/navUiStore';
import { PersonalCenterDrawer } from './PersonalCenterDrawer';

const noopClose = () => {};
const openLoginModal = () => setLoginModalOpen(true);
const openSettingsModal = () => setSettingsOpen(true);

/**
 * 「我的」一级主 Tab 页面：内联承载个人身份、签到积分、棋力档案、棋风画像、外观偏好设置与云同步。
 */
export const MineWorkspace: React.FC = React.memo(() => {
  const slice = useAppStoreSelector((s) => ({
    isOnline: s.isOnline,
    accountSession: s.accountSession,
    progress: s.progress,
    prefs: s.prefs,
    cloudEntitlements: s.cloudEntitlements,
    cloudSyncError: s.cloudSyncError,
  }));

  return (
    <PersonalCenterDrawer
      inline
      open
      isOnline={slice.isOnline}
      session={slice.accountSession}
      progress={slice.progress}
      prefs={slice.prefs}
      initialSection="card"
      onClose={noopClose}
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
      entitlements={slice.cloudEntitlements}
      cloudSyncError={slice.cloudSyncError}
      onOpenSettings={openSettingsModal}
      onNavigateTab={(tab) => {
        setMineTabActive(false);
        if (tab === 'studio') setStudioReturnTab('mine');
        setActiveTab(tab);
      }}
      onOpenChallengeShortcut={(target) => {
        setMineTabActive(false);
        handleOpenChallengeShortcut(target);
      }}
      onOpenStudioShortcut={(target) => {
        setMineTabActive(false);
        setStudioReturnTab('mine');
        handleOpenStudioShortcut(target);
      }}
      onCheckIn={handleCheckIn}
    />
  );
});
