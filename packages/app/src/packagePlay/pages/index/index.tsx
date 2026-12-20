import { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { getActiveWeappSharePayload, getActiveWeappTimelineShare } from '@/adapters/weappShareContext';
import { PlayWorkspace } from '@/components/PlayWorkspace';
import { TabPageShell } from '@/components/TabPageShell';
import {
  handleAddMistakes,
  handleCompletePlayMatch,
  handleConsumeFeature,
  handleJumpToRepertoire,
  handleOpenChallengeShortcut,
  handleRecordRankedResult,
  handleSaveCustomRepertoire,
  handleSaveGame,
  handleTransferToStudy,
  handleUpdatePrefs,
  handleUpdateStyleProfile,
  syncActiveTabFromRoute,
  useAppStoreSelector,
} from '@/store/appStore';

export default function PackagePlayPage() {
  const slice = useAppStoreSelector((s) => ({
    prefs: s.prefs,
    rankProfile: s.progress.rankProfile,
    styleProfile: s.progress.styleProfile,
    externalLoad: s.externalLoad,
    mistakeBook: s.progress.mistakeBook,
    customRepertoires: s.progress.customRepertoires,
    pointsWallet: s.progress.pointsWallet,
  }));

  useDidShow(() => {
    syncActiveTabFromRoute('play');
  });

  useShareAppMessage(() => {
    const active = getActiveWeappSharePayload();
    if (active) return active;
    return {
      title: '象棋X · 实战对弈与段位定级',
      path: '/pages/index/index',
    };
  });

  useShareTimeline(() => getActiveWeappTimelineShare('象棋X · 实战对弈与段位定级'));

  return (
    <TabPageShell pageTab="play">
      <PlayWorkspace
        isActive
        prefs={slice.prefs}
        rankProfile={slice.rankProfile}
        styleProfile={slice.styleProfile}
        externalLoad={slice.externalLoad}
        savedMistakeBook={slice.mistakeBook}
        customRepertoires={slice.customRepertoires}
        pointsWallet={slice.pointsWallet}
        onConsumeFeature={handleConsumeFeature}
        onCompletePlayMatch={handleCompletePlayMatch}
        onAddMistakes={handleAddMistakes}
        onJumpToRepertoire={handleJumpToRepertoire}
        onSaveCustomRepertoire={handleSaveCustomRepertoire}
        onRecordRankedResult={handleRecordRankedResult}
        onUpdatePrefs={handleUpdatePrefs}
        onUpdateStyleProfile={handleUpdateStyleProfile}
        onSaveGame={handleSaveGame}
        onTransferToStudy={handleTransferToStudy}
        onOpenMistakeBook={() => handleOpenChallengeShortcut('mistakes')}
      />
    </TabPageShell>
  );
}
