import React, { lazy, Suspense, useCallback, useEffect } from 'react';
import { MobileTab } from '@xiangqix/core';
import {
  handleAddMistakes,
  handleAwardHabitMilestonePoints,
  handleClearBlindfold,
  handleClearEndgame,
  handleClearMysteryChallenge,
  handleCompleteOnboarding,
  handleCompletePlayMatch,
  handleConsumeChallengeShortcut,
  handleConsumeOpeningQuickJump,
  handleConsumePointsFeature,
  handleConsumeStudioShortcut,
  handleConsumeStudyLoad,
  handleDeleteCustomRepertoire,
  handleDeleteMistake,
  handleDeleteSavedGame,
  handleDismissFirstRunBanner,
  handleIncomingDuelUrl,
  handleJumpToRepertoire,
  handleMarkPuzzleSolved,
  handleMasterTactic,
  handleOpenChallengeShortcut,
  handleOpenOnboarding,
  handleRecordDailySolve,
  handleRecordRankedResult,
  handleRecordStreakResult,
  handleRenameSavedGame,
  handleReviewMistakeOutcome,
  handleRouteToPlay,
  handleSaveCustomRepertoire,
  handleSaveGame,
  handleSpendPointsForHabit,
  handleStartEscortMatch,
  handleTransferToStudy,
  handleUpdateHabitState,
  handleUpdatePrefs,
  handleUpdateRepertoireMastery,
  handleUpdateStyleProfile,
  setActiveTab,
  useAppStore,
} from '@/store/appStore';
import { ChallengeWorkspace } from './ChallengeWorkspace';
import { TabPageShell } from './TabPageShell';

const loadPlayWorkspace = () => import('./PlayWorkspace').then((m) => ({ default: m.PlayWorkspace }));
const loadOpeningWorkspace = () => import('./OpeningWorkspace').then((m) => ({ default: m.OpeningWorkspace }));
const loadStudioWorkspace = () => import('./StudioWorkspace').then((m) => ({ default: m.StudioWorkspace }));

const LazyPlayWorkspace = lazy(loadPlayWorkspace);
const LazyOpeningWorkspace = lazy(loadOpeningWorkspace);
const LazyStudioWorkspace = lazy(loadStudioWorkspace);

const TabChunkFallback: React.FC<{ label: string }> = ({ label }) => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 px-4 text-center">
    <div
      className="w-9 h-9 rounded-full border-2 border-t-transparent animate-spin"
      style={{ borderColor: 'var(--xq-accent-gold)', borderTopColor: 'transparent' }}
    />
    <div className="text-xs xq-text-secondary font-medium">正在加载{label}模块…</div>
  </div>
);

interface TabActivityBoundaryProps {
  active: boolean;
  children: React.ReactNode;
}

const TabActivityBoundary: React.FC<TabActivityBoundaryProps> = ({ active, children }) => (
  <div style={{ display: active ? 'block' : 'none' }} aria-hidden={!active}>
    {children}
  </div>
);

export const H5WorkspaceSwitcher: React.FC = () => {
  const store = useAppStore();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const processUrl = () => {
      handleIncomingDuelUrl(window.location.href);
    };
    processUrl();
    window.addEventListener('hashchange', processUrl);
    if (
      process.env.NODE_ENV === 'production' &&
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    return () => window.removeEventListener('hashchange', processUrl);
  }, []);

  const handlePrefetchTab = useCallback((tab: MobileTab) => {
    if (tab === 'play') void loadPlayWorkspace();
    if (tab === 'opening') void loadOpeningWorkspace();
    if (tab === 'studio') void loadStudioWorkspace();
  }, []);

  return (
    <TabPageShell onPrefetchTab={handlePrefetchTab}>
      <TabActivityBoundary active={store.activeTab === 'challenge'}>
        <ChallengeWorkspace
          prefs={store.prefs}
          progress={store.progress}
          userNickname={store.accountSession.profile?.nickname}
          userSealChar={store.accountSession.profile?.sealChar}
          mysteryChallenge={store.mysteryChallenge}
          onClearMysteryChallenge={handleClearMysteryChallenge}
          quickShortcut={store.challengeShortcut}
          onConsumeQuickShortcut={handleConsumeChallengeShortcut}
          repertoireQuickJump={store.openingQuickJump}
          onConsumeRepertoireQuickJump={handleConsumeOpeningQuickJump}
          onUpdateRepertoireMastery={handleUpdateRepertoireMastery}
          onSaveCustomRepertoire={handleSaveCustomRepertoire}
          onDeleteCustomRepertoire={handleDeleteCustomRepertoire}
          onUpdateHabitState={handleUpdateHabitState}
          onSpendPointsForHabit={handleSpendPointsForHabit}
          onAwardHabitMilestonePoints={handleAwardHabitMilestonePoints}
          onSendToPlay={handleRouteToPlay}
          onMarkSolved={handleMarkPuzzleSolved}
          onRecordDailySolve={handleRecordDailySolve}
          onReviewMistakeOutcome={handleReviewMistakeOutcome}
          onRecordStreakResult={handleRecordStreakResult}
          onDeleteMistake={handleDeleteMistake}
          onMasterTactic={handleMasterTactic}
          onClearEndgame={handleClearEndgame}
          onClearBlindfold={handleClearBlindfold}
          onCompleteOnboarding={handleCompleteOnboarding}
          onConsumeFeature={handleConsumePointsFeature}
          onSendToAnalysis={handleTransferToStudy}
          onGoToPlay={() => setActiveTab('play')}
          onStartGraduationMatch={handleStartEscortMatch}
        />
      </TabActivityBoundary>

      {store.visitedTabs.play && (
        <TabActivityBoundary active={store.activeTab === 'play'}>
          <Suspense fallback={<TabChunkFallback label="实战对弈" />}>
            <LazyPlayWorkspace
              isActive={store.activeTab === 'play'}
              prefs={store.prefs}
              rankProfile={store.progress.rankProfile}
              styleProfile={store.progress.styleProfile}
              onboardingCompletedCount={Object.keys(store.progress.onboardingCompleted).length}
              firstRunBannerDismissed={store.progress.firstRunBannerDismissed}
              externalLoad={store.externalLoad}
              savedMistakeBook={store.progress.mistakeBook}
              customRepertoires={store.progress.customRepertoires}
              pointsWallet={store.progress.pointsWallet}
              onConsumeFeature={handleConsumePointsFeature}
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
            />
          </Suspense>
        </TabActivityBoundary>
      )}

      {store.visitedTabs.opening && (
        <TabActivityBoundary active={store.activeTab === 'opening'}>
          <Suspense fallback={<TabChunkFallback label="拆棋复盘" />}>
            <LazyOpeningWorkspace
              prefs={store.prefs}
              progress={store.progress}
              studyLoad={store.studyLoad}
              onConsumeStudyLoad={handleConsumeStudyLoad}
              onJumpToRepertoire={handleJumpToRepertoire}
              onOpenRepertoireLibrary={() => handleOpenChallengeShortcut('repertoire')}
              onAddMistakes={handleAddMistakes}
              onSaveGame={handleSaveGame}
              onSendToPlay={handleRouteToPlay}
            />
          </Suspense>
        </TabActivityBoundary>
      )}

      {store.visitedTabs.studio && (
        <TabActivityBoundary active={store.activeTab === 'studio'}>
          <Suspense fallback={<TabChunkFallback label="局面编辑" />}>
            <LazyStudioWorkspace
              prefs={store.prefs}
              progress={store.progress}
              quickShortcut={store.studioShortcut}
              onConsumeQuickShortcut={handleConsumeStudioShortcut}
              onAddMistakes={handleAddMistakes}
              onSendToPlay={handleRouteToPlay}
              onTransferToStudy={handleTransferToStudy}
              onSaveToArchive={handleSaveGame}
              onSaveToRepertoire={handleSaveCustomRepertoire}
              onRenameSavedGame={handleRenameSavedGame}
              onDeleteSavedGame={handleDeleteSavedGame}
            />
          </Suspense>
        </TabActivityBoundary>
      )}
    </TabPageShell>
  );
};
