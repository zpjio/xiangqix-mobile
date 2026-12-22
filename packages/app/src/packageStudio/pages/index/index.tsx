import { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { getActiveWeappSharePayload, getActiveWeappTimelineShare } from '@/adapters/weappShareContext';
import { StudioWorkspace } from '@/components/StudioWorkspace';
import { TabPageShell } from '@/components/TabPageShell';
import {
  handleAddMistakes,
  handleAssignGameFolder,
  handleConsumeStudioShortcut,
  handleCreateArchiveFolder,
  handleDeleteArchiveFolder,
  handleDeleteSavedGame,
  handleRenameSavedGame,
  handleRouteToPlay,
  handleSaveCustomRepertoire,
  handleSaveGame,
  handleSyncStudioHandoff,
  handleToggleStarSavedGame,
  handleTransferToStudy,
  handleTriggerSync,
  setHandoffPayload,
  setLoginModalOpen,
  syncActiveTabFromRoute,
  useAppStoreSelector,
} from '@/store/appStore';

export default function PackageStudioPage() {
  const slice = useAppStoreSelector((s) => ({
    prefs: s.prefs,
    progress: s.progress,
    accountSession: s.accountSession,
    isOnline: s.isOnline,
    studioShortcut: s.studioShortcut,
  }));

  useDidShow(() => {
    syncActiveTabFromRoute('studio');
  });

  useShareAppMessage(() => {
    const active = getActiveWeappSharePayload();
    if (active) return active;
    return {
      title: '我摆了一道象棋残局，红先几步能绝杀？',
      path: '/pages/index/index',
    };
  });

  useShareTimeline(() => getActiveWeappTimelineShare('我摆了一道象棋残局，红先几步能绝杀？'));

  return (
    <TabPageShell pageTab="studio">
      <StudioWorkspace
        prefs={slice.prefs}
        progress={slice.progress}
        accountSession={slice.accountSession}
        isOnline={slice.isOnline}
        quickShortcut={slice.studioShortcut}
        onConsumeQuickShortcut={handleConsumeStudioShortcut}
        onAddMistakes={handleAddMistakes}
        onSendToPlay={handleRouteToPlay}
        onTransferToStudy={handleTransferToStudy}
        onSaveToArchive={handleSaveGame}
        onSaveToRepertoire={handleSaveCustomRepertoire}
        onToggleStarSavedGame={handleToggleStarSavedGame}
        onRenameSavedGame={handleRenameSavedGame}
        onDeleteSavedGame={handleDeleteSavedGame}
        onCreateFolder={handleCreateArchiveFolder}
        onDeleteFolder={handleDeleteArchiveFolder}
        onAssignGameFolder={handleAssignGameFolder}
        onTriggerSync={handleTriggerSync}
        onOpenLogin={() => setLoginModalOpen(true)}
        onOpenDesktopHandoff={setHandoffPayload}
        onSyncHandoffProvider={handleSyncStudioHandoff}
      />
    </TabPageShell>
  );
}
