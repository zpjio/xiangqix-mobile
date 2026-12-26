import React, { lazy, Suspense, useCallback, useEffect } from 'react';
import { MobileTab } from '@xiangqix/core';
import {
  handleAddMistakes,
  handleApplyQuickAssessment,
  handleAssignGameFolder,
  handleChallengeSendToAnalysis,
  handleClearAntiTrap,
  handleClearEndgame,
  handleCompleteOnboarding,
  handleCompletePlayMatch,
  handleConsumeChallengeShortcut,
  handleConsumeFeature,
  handleConsumeStudioShortcut,
  handleConsumeStudyLoad,
  handleCreateArchiveFolder,
  handleDeleteArchiveFolder,
  handleClearMasteredMistakes,
  handleDeleteMistake,
  handleDeleteSavedGame,
  handleGoToPlayTab,
  handleReturnFromImmersive,
  handleIncomingDuelUrl,
  openIncomingMbtiModal,
  handleJumpToRepertoire,
  handleMasterTactic,
  handleMistakeSparringOutcome,
  handleOpenChallengeShortcut,
  handleRecordRankedResult,
  handleRenameSavedGame,
  handleReviewMistakeOutcome,
  handleRouteToPlay,
  handleSaveCustomRepertoire,
  handleSaveGame,
  handleStartEscortMatch,
  handleStartRatedExam,
  handleSyncStudioHandoff,
  handleSyncStudyHandoff,
  handleToggleStarSavedGame,
  handleTransferToStudy,
  handleTriggerSync,
  handleUpdatePrefs,
  handleUpdateStyleProfile,
  setActiveTab,
  setHandoffPayload,
  setLoginModalOpen,
  useAppStoreSelector,
} from '@/store/appStore';
import { detectPlatformEnvironment } from '@/adapters/platformBridge';
import { setMineTabActive, useNavUiState } from '@/store/navUiStore';
import { TabPageShell } from './TabPageShell';

const loadChallengeWorkspace = () => import('./ChallengeWorkspace').then((m) => ({ default: m.ChallengeWorkspace }));
const loadPlayWorkspace = () => import('./PlayWorkspace').then((m) => ({ default: m.PlayWorkspace }));
const loadOpeningWorkspace = () => import('./OpeningWorkspace').then((m) => ({ default: m.OpeningWorkspace }));
const loadStudioWorkspace = () => import('./StudioWorkspace').then((m) => ({ default: m.StudioWorkspace }));
const loadMineWorkspace = () => import('./MineWorkspace').then((m) => ({ default: m.MineWorkspace }));

const LazyChallengeWorkspace = lazy(loadChallengeWorkspace);
const LazyPlayWorkspace = lazy(loadPlayWorkspace);
const LazyOpeningWorkspace = lazy(loadOpeningWorkspace);
const LazyStudioWorkspace = lazy(loadStudioWorkspace);
const LazyMineWorkspace = lazy(loadMineWorkspace);

const TabChunkFallback: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex-1 min-h-[60vh] w-full max-w-lg mx-auto flex flex-col gap-3 px-3 py-4 animate-pulse" aria-label={`正在加载${label}`}>
    <div className="h-11 rounded-xl" style={{ backgroundColor: 'var(--xq-bg-surface)' }} />
    <div className="aspect-[9/10] w-full rounded-2xl" style={{ backgroundColor: 'var(--xq-bg-surface)' }} />
    <div className="grid grid-cols-3 gap-2">
      <div className="h-10 rounded-xl" style={{ backgroundColor: 'var(--xq-bg-surface)' }} />
      <div className="h-10 rounded-xl" style={{ backgroundColor: 'var(--xq-bg-surface)' }} />
      <div className="h-10 rounded-xl" style={{ backgroundColor: 'var(--xq-bg-surface)' }} />
    </div>
  </div>
);

interface TabActivityBoundaryProps {
  active: boolean;
  children: React.ReactNode;
}

const TabActivityBoundary: React.FC<TabActivityBoundaryProps> = React.memo(
  ({ active, children }) => (
    <div
      className="flex-1 min-h-0 flex flex-col"
      style={{ display: active ? 'flex' : 'none' }}
      aria-hidden={!active}
    >
      {children}
    </div>
  ),
  // 隐藏态冻结门控：当工作区保持隐藏（prev/next 均为 false）时跳过整棵子树重渲染，
  // 避免 progress/prefs 高频更新触发后台 3 大工作区同步重算；切回激活时立即同步最新状态。
  (prev, next) => !prev.active && !next.active
);

const openMistakeBookShortcut = () => handleOpenChallengeShortcut('mistakes');
const openRepertoireLibraryShortcut = () => handleOpenChallengeShortcut('repertoire');
const openLoginModal = () => setLoginModalOpen(true);

export const H5WorkspaceSwitcher: React.FC = () => {
  const navUi = useNavUiState();
  // 精细化订阅工作区所需状态，避免开关设置/个人中心/登录弹窗或云端权益刷新触发 4 大工作区全量重渲染
  const store = useAppStoreSelector((s) => ({
    activeTab: s.activeTab,
    visitedTabs: s.visitedTabs,
    prefs: s.prefs,
    progress: s.progress,
    accountSession: s.accountSession,
    isOnline: s.isOnline,
    challengeShortcut: s.challengeShortcut,
    studioShortcut: s.studioShortcut,
    externalLoad: s.externalLoad,
    studyLoad: s.studyLoad,
  }));

  // H5 / Capacitor 顶层 Tab 历史栈同步：从对弈/复盘/摆盘/我的侧滑返回时退回来源页或首页，不再直接退出应用
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.history?.pushState !== 'function') return;
    const tab = store.activeTab;
    const currentTabForHistory: MobileTab | 'mine' =
      tab === 'challenge' && navUi.mineTabActive ? 'mine' : tab;
    const currentHash = window.location.hash || '';
    if (
      currentTabForHistory !== 'challenge' &&
      !currentHash.startsWith('#share=') &&
      !currentHash.startsWith('#duel=')
    ) {
      const targetHash = `#/tab/${currentTabForHistory}`;
      if (window.location.hash !== targetHash && window.history.state?.xqTab !== currentTabForHistory) {
        try {
          window.history.pushState({ xqTab: currentTabForHistory }, '', targetHash);
        } catch {
          // ignore restricted history environments
        }
      }
    }
    const onPopState = (ev: PopStateEvent) => {
      const nextTab = ev.state?.xqTab as (MobileTab | 'mine') | undefined;
      if (nextTab === 'mine') {
        setMineTabActive(true);
        if (tab !== 'challenge') setActiveTab('challenge');
        return;
      }
      if (nextTab && ['challenge', 'play', 'opening', 'studio'].includes(nextTab)) {
        setMineTabActive(false);
        if (nextTab !== tab) {
          setActiveTab(nextTab);
        }
        return;
      }
      if (!ev.state?.xqSubView && currentTabForHistory !== 'challenge') {
        setMineTabActive(false);
        if (tab !== 'challenge') {
          handleReturnFromImmersive();
          setActiveTab('challenge');
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [store.activeTab, navUi.mineTabActive]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const processUrl = () => {
      const mbtiParam = new URLSearchParams(window.location.search).get('mbti');
      if (mbtiParam && /^[A-Za-z]{4}$/.test(mbtiParam.trim())) {
        openIncomingMbtiModal(mbtiParam.trim());
        return;
      }
      handleIncomingDuelUrl(window.location.href);
    };
    processUrl();
    window.addEventListener('hashchange', processUrl);
    // 原生 App 壳（Capacitor iOS/Android 与鸿蒙 ArkWeb）自带本地包资源，
    // 禁止注册 PWA Service Worker，防止硬编码缓存名在覆盖升级后锁死旧版前端资源。
    const isNativeShell = detectPlatformEnvironment().isNativeApp;
    if (
      !isNativeShell &&
      process.env.NODE_ENV === 'production' &&
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    return () => window.removeEventListener('hashchange', processUrl);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // 弱网 / 省流模式不主动后台预载其他工作区，避免与首屏及 NNUE 权重下载争抢带宽
    const navConn = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    if (
      navConn?.saveData ||
      navConn?.effectiveType === 'slow-2g' ||
      navConn?.effectiveType === '2g' ||
      navConn?.effectiveType === '3g'
    ) {
      return;
    }
    // 错峰至首屏稳定与 NNUE 预热之后，仅静默预载最高频的「对弈」工作区；
    // 其余工作区交由底部导航触碰/悬停时的 onPrefetchTab 按需预热。
    const warmPlayChunk = () => {
      void loadPlayWorkspace();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const timer = window.setTimeout(() => {
      if (typeof w.requestIdleCallback === 'function') {
        w.requestIdleCallback(warmPlayChunk, { timeout: 1500 });
      } else {
        warmPlayChunk();
      }
    }, 2800);
    return () => window.clearTimeout(timer);
  }, []);

  const handlePrefetchTab = useCallback((tab: MobileTab) => {
    if (tab === 'challenge') void loadChallengeWorkspace();
    if (tab === 'play') void loadPlayWorkspace();
    if (tab === 'opening') void loadOpeningWorkspace();
    if (tab === 'studio') void loadStudioWorkspace();
  }, []);

  return (
    <TabPageShell onPrefetchTab={handlePrefetchTab}>
      <TabActivityBoundary active={store.activeTab === 'challenge' && !navUi.mineTabActive}>
        <Suspense fallback={<TabChunkFallback label="练棋" />}>
          <LazyChallengeWorkspace
            prefs={store.prefs}
            progress={store.progress}
            quickShortcut={store.challengeShortcut}
            onConsumeQuickShortcut={handleConsumeChallengeShortcut}
            onReviewMistakeOutcome={handleReviewMistakeOutcome}
            onMistakeSparringOutcome={handleMistakeSparringOutcome}
            onDeleteMistake={handleDeleteMistake}
            onClearMasteredMistakes={handleClearMasteredMistakes}
            onMasterTactic={handleMasterTactic}
            onClearEndgame={handleClearEndgame}
            onClearAntiTrap={handleClearAntiTrap}
            onCompleteOnboarding={handleCompleteOnboarding}
            onSendToAnalysis={handleChallengeSendToAnalysis}
            onGoToPlay={handleGoToPlayTab}
            onStartRatedExam={handleStartRatedExam}
            onStartEscortMatch={handleStartEscortMatch}
            onApplyQuickAssessment={handleApplyQuickAssessment}
            onConsumeFeature={handleConsumeFeature}
          />
        </Suspense>
      </TabActivityBoundary>

      {store.visitedTabs.play && (
        <TabActivityBoundary active={store.activeTab === 'play'}>
          <Suspense fallback={<TabChunkFallback label="对弈" />}>
            <LazyPlayWorkspace
              isActive={store.activeTab === 'play'}
              prefs={store.prefs}
              rankProfile={store.progress.rankProfile}
              styleProfile={store.progress.styleProfile}
              externalLoad={store.externalLoad}
              savedMistakeBook={store.progress.mistakeBook}
              customRepertoires={store.progress.customRepertoires}
              pointsWallet={store.progress.pointsWallet}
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
              onOpenMistakeBook={openMistakeBookShortcut}
            />
          </Suspense>
        </TabActivityBoundary>
      )}

      {store.visitedTabs.opening && (
        <TabActivityBoundary active={store.activeTab === 'opening'}>
          <Suspense fallback={<TabChunkFallback label="复盘" />}>
            <LazyOpeningWorkspace
              isActive={store.activeTab === 'opening'}
              prefs={store.prefs}
              progress={store.progress}
              accountSession={store.accountSession}
              isOnline={store.isOnline}
              studyLoad={store.studyLoad}
              onConsumeStudyLoad={handleConsumeStudyLoad}
              onJumpToRepertoire={handleJumpToRepertoire}
              onOpenRepertoireLibrary={openRepertoireLibraryShortcut}
              onAddMistakes={handleAddMistakes}
              onSaveGame={handleSaveGame}
              onToggleStarSavedGame={handleToggleStarSavedGame}
              onRenameSavedGame={handleRenameSavedGame}
              onDeleteSavedGame={handleDeleteSavedGame}
              onCreateFolder={handleCreateArchiveFolder}
              onDeleteFolder={handleDeleteArchiveFolder}
              onAssignGameFolder={handleAssignGameFolder}
              onTriggerSync={handleTriggerSync}
              onOpenLogin={openLoginModal}
              onSendToPlay={handleRouteToPlay}
              onOpenDesktopHandoff={setHandoffPayload}
              onSyncHandoffProvider={handleSyncStudyHandoff}
            />
          </Suspense>
        </TabActivityBoundary>
      )}

      {store.visitedTabs.studio && (
        <TabActivityBoundary active={store.activeTab === 'studio'}>
          <Suspense fallback={<TabChunkFallback label="摆盘" />}>
            <LazyStudioWorkspace
              prefs={store.prefs}
              progress={store.progress}
              accountSession={store.accountSession}
              isOnline={store.isOnline}
              quickShortcut={store.studioShortcut}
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
              onOpenLogin={openLoginModal}
              onOpenDesktopHandoff={setHandoffPayload}
              onSyncHandoffProvider={handleSyncStudioHandoff}
            />
          </Suspense>
        </TabActivityBoundary>
      )}
      {navUi.mineTabActive && (
        <TabActivityBoundary active={store.activeTab === 'challenge' && navUi.mineTabActive}>
          <Suspense fallback={<TabChunkFallback label="个人中心" />}>
            <LazyMineWorkspace />
          </Suspense>
        </TabActivityBoundary>
      )}
    </TabPageShell>
  );
};
