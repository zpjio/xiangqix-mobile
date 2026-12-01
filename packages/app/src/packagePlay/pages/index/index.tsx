import { useDidShow, useShareAppMessage } from '@tarojs/taro';
import { PlayWorkspace } from '@/components/PlayWorkspace';
import { TabPageShell } from '@/components/TabPageShell';
import {
  handleAddMistakes,
  handleCompletePlayMatch,
  handleConsumeFeature,
  handleDismissFirstRunBanner,
  handleJumpToRepertoire,
  handleOpenChallengeShortcut,
  handleOpenOnboarding,
  handleRecordRankedResult,
  handleSaveCustomRepertoire,
  handleSaveGame,
  handleStartEscortMatch,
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
    onboardingCompletedCount: Object.keys(s.progress.onboardingCompleted || {}).length,
    firstRunBannerDismissed: s.progress.firstRunBannerDismissed,
    externalLoad: s.externalLoad,
    mistakeBook: s.progress.mistakeBook,
    customRepertoires: s.progress.customRepertoires,
    pointsWallet: s.progress.pointsWallet,
  }));

  useDidShow(() => {
    syncActiveTabFromRoute('play');
  });

  useShareAppMessage(() => ({
    title: '象棋X · 实战对弈与段位定级',
    path: '/pages/index/index',
  }));

  return (
    <TabPageShell pageTab="play">
      <PlayWorkspace
        isActive
        prefs={slice.prefs}
        rankProfile={slice.rankProfile}
        styleProfile={slice.styleProfile}
        onboardingCompletedCount={slice.onboardingCompletedCount}
        firstRunBannerDismissed={slice.firstRunBannerDismissed}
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
        onDismissFirstRunBanner={handleDismissFirstRunBanner}
        onOpenOnboarding={handleOpenOnboarding}
        onStartEscortMatch={handleStartEscortMatch}
        onSaveGame={handleSaveGame}
        onTransferToStudy={handleTransferToStudy}
        onOpenMistakeBook={() => handleOpenChallengeShortcut('mistakes')}
      />
    </TabPageShell>
  );
}
