import { useDidShow, useShareAppMessage } from '@tarojs/taro';
import { StudioWorkspace } from '@/components/StudioWorkspace';
import { TabPageShell } from '@/components/TabPageShell';
import {
  getAppStoreSnapshot,
  handleAddMistakes,
  handleConsumeStudioShortcut,
  handleDeleteSavedGame,
  handleRenameSavedGame,
  handleRouteToPlay,
  handleSaveCustomRepertoire,
  handleSaveGame,
  handleTransferToStudy,
  setActiveTab,
  useAppStoreSelector,
} from '@/store/appStore';

export default function PackageStudioPage() {
  const slice = useAppStoreSelector((s) => ({
    prefs: s.prefs,
    progress: s.progress,
    studioShortcut: s.studioShortcut,
  }));

  useDidShow(() => {
    if (getAppStoreSnapshot().activeTab !== 'studio') {
      setActiveTab('studio');
    }
  });

  useShareAppMessage(() => ({
    title: '象棋X · 摆局工坊与棋谱档案',
    path: '/pages/index/index',
  }));

  return (
    <TabPageShell pageTab="studio">
      <StudioWorkspace
        prefs={slice.prefs}
        progress={slice.progress}
        quickShortcut={slice.studioShortcut}
        onConsumeQuickShortcut={handleConsumeStudioShortcut}
        onAddMistakes={handleAddMistakes}
        onSendToPlay={handleRouteToPlay}
        onTransferToStudy={handleTransferToStudy}
        onSaveToArchive={handleSaveGame}
        onSaveToRepertoire={handleSaveCustomRepertoire}
        onRenameSavedGame={handleRenameSavedGame}
        onDeleteSavedGame={handleDeleteSavedGame}
      />
    </TabPageShell>
  );
}
