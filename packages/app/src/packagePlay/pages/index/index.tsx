import { useDidShow, useLoad, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { resolveXiangqiThemeId } from '@xiangqix/core/data/xiangqiThemes';
import { preloadWeappAtlas } from '@/components/board/atlas/loadWeappAtlas';
import {
  buildDefaultWeappSharePayload,
  getActiveWeappSharePayload,
  getActiveWeappTimelineShare,
} from '@/adapters/weappShareContext';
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
  handleStartRatedExam,
  handleTransferToStudy,
  handleUpdatePrefs,
  handleUpdateStyleProfile,
  getAppStoreSnapshot,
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
    syncActiveTabFromRoute('play');
  });

  useShareAppMessage(() => {
    const active = getActiveWeappSharePayload();
    if (active) return active;
    return buildDefaultWeappSharePayload('来下一盘象棋切磋一下？', '/pages/index/index', 'page_default');
  });

  useShareTimeline(() => getActiveWeappTimelineShare('来下一盘象棋切磋一下？'));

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
        onStartNextRatedExam={handleStartRatedExam}
        onUpdatePrefs={handleUpdatePrefs}
        onUpdateStyleProfile={handleUpdateStyleProfile}
        onSaveGame={handleSaveGame}
        onTransferToStudy={handleTransferToStudy}
        onOpenMistakeBook={() => handleOpenChallengeShortcut('mistakes')}
      />
    </TabPageShell>
  );
}
