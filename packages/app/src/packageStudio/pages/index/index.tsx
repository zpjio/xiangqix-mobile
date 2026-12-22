import { useDidShow, useLoad, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { resolveXiangqiThemeId } from '@xiangqix/core/data/xiangqiThemes';
import { preloadWeappAtlas } from '@/components/board/atlas/loadWeappAtlas';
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
  getAppStoreSnapshot,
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

  useLoad(() => {
    const { prefs } = getAppStoreSnapshot();
    preloadWeappAtlas({
      themeId: resolveXiangqiThemeId(prefs.boardThemeId || prefs.themeId),
      fontScheme: 'kaiti-serif',
      useTraditionalChar: prefs.useTraditionalChar !== false,
      showCoordinates: true,
      scale: 1,
    });
  });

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
