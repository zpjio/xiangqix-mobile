import { useCallback } from 'react';
import { useDidShow, useShareAppMessage } from '@tarojs/taro';
import { OpeningWorkspace } from '@/components/OpeningWorkspace';
import { TabPageShell } from '@/components/TabPageShell';
import {
  getAppStoreSnapshot,
  handleAddMistakes,
  handleConsumeStudyLoad,
  handleJumpToRepertoire,
  handleOpenChallengeShortcut,
  handleRouteToPlay,
  handleSaveGame,
  setActiveTab,
  useAppStoreSelector,
} from '@/store/appStore';

export default function PackageOpeningPage() {
  const slice = useAppStoreSelector((s) => ({
    prefs: s.prefs,
    progress: s.progress,
    studyLoad: s.studyLoad,
  }));

  useDidShow(() => {
    if (getAppStoreSnapshot().activeTab !== 'opening') {
      setActiveTab('opening');
    }
  });

  useShareAppMessage(() => ({
    title: '象棋X · 拆棋复盘与全盘诊断',
    path: '/pages/index/index',
  }));

  const handleOpenLibrary = useCallback(() => handleOpenChallengeShortcut('repertoire'), []);

  return (
    <TabPageShell pageTab="opening">
      <OpeningWorkspace
        prefs={slice.prefs}
        progress={slice.progress}
        studyLoad={slice.studyLoad}
        onConsumeStudyLoad={handleConsumeStudyLoad}
        onJumpToRepertoire={handleJumpToRepertoire}
        onOpenRepertoireLibrary={handleOpenLibrary}
        onAddMistakes={handleAddMistakes}
        onSaveGame={handleSaveGame}
        onSendToPlay={handleRouteToPlay}
      />
    </TabPageShell>
  );
}
