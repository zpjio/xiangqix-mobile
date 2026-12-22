import { useDidShow, useLoad, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { resolveXiangqiThemeId } from '@xiangqix/core/data/xiangqiThemes';
import { preloadWeappAtlas } from '@/components/board/atlas/loadWeappAtlas';
import { getActiveWeappSharePayload, getActiveWeappTimelineShare } from '@/adapters/weappShareContext';
import { OpeningWorkspace } from '@/components/OpeningWorkspace';
import { TabPageShell } from '@/components/TabPageShell';
import {
  handleAddMistakes,
  handleAssignGameFolder,
  handleConsumeStudyLoad,
  handleCreateArchiveFolder,
  handleDeleteArchiveFolder,
  handleDeleteSavedGame,
  handleJumpToRepertoire,
  handleOpenChallengeShortcut,
  handleRenameSavedGame,
  handleRouteToPlay,
  handleSaveGame,
  handleSyncStudyHandoff,
  handleToggleStarSavedGame,
  handleTriggerSync,
  setHandoffPayload,
  setLoginModalOpen,
  getAppStoreSnapshot,
  syncActiveTabFromRoute,
  useAppStoreSelector,
} from '@/store/appStore';

export default function PackageOpeningPage() {
  const slice = useAppStoreSelector((s) => ({
    prefs: s.prefs,
    progress: s.progress,
    accountSession: s.accountSession,
    isOnline: s.isOnline,
    studyLoad: s.studyLoad,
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
    syncActiveTabFromRoute('opening');
  });

  useShareAppMessage(() => {
    const active = getActiveWeappSharePayload();
    if (active) return active;
    return {
      title: '这盘象棋藏着一步关键转折，来帮我看看怎么走',
      path: '/pages/index/index',
    };
  });

  useShareTimeline(() => getActiveWeappTimelineShare('这盘象棋藏着一步关键转折，来帮我看看怎么走'));

  return (
    <TabPageShell pageTab="opening">
      <OpeningWorkspace
        isActive
        prefs={slice.prefs}
        progress={slice.progress}
        accountSession={slice.accountSession}
        isOnline={slice.isOnline}
        studyLoad={slice.studyLoad}
        onConsumeStudyLoad={handleConsumeStudyLoad}
        onJumpToRepertoire={handleJumpToRepertoire}
        onOpenRepertoireLibrary={() => handleOpenChallengeShortcut('repertoire')}
        onAddMistakes={handleAddMistakes}
        onSaveGame={handleSaveGame}
        onToggleStarSavedGame={handleToggleStarSavedGame}
        onRenameSavedGame={handleRenameSavedGame}
        onDeleteSavedGame={handleDeleteSavedGame}
        onCreateFolder={handleCreateArchiveFolder}
        onDeleteFolder={handleDeleteArchiveFolder}
        onAssignGameFolder={handleAssignGameFolder}
        onTriggerSync={handleTriggerSync}
        onOpenLogin={() => setLoginModalOpen(true)}
        onSendToPlay={handleRouteToPlay}
        onOpenDesktopHandoff={setHandoffPayload}
        onSyncHandoffProvider={handleSyncStudyHandoff}
      />
    </TabPageShell>
  );
}
