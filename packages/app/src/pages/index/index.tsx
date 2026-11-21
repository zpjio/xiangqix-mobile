import React, { useCallback } from 'react';
import { useDidShow, useLoad, useShareAppMessage } from '@tarojs/taro';
import { ChallengeWorkspace } from '@/components/ChallengeWorkspace';
import { TabPageShell } from '@/components/TabPageShell';
import {
  getAppStoreSnapshot,
  handleAwardHabitMilestonePoints,
  handleClearBlindfold,
  handleClearEndgame,
  handleClearMysteryChallenge,
  handleCompleteOnboarding,
  handleConsumeChallengeShortcut,
  handleConsumeOpeningQuickJump,
  handleConsumePointsFeature,
  handleDeleteCustomRepertoire,
  handleDeleteMistake,
  handleIncomingDuelUrl,
  handleMarkPuzzleSolved,
  handleMasterTactic,
  handleRecordDailySolve,
  handleRecordStreakResult,
  handleReviewMistakeOutcome,
  handleRouteToPlay,
  handleSaveCustomRepertoire,
  handleSpendPointsForHabit,
  handleStartEscortMatch,
  handleTransferToStudy,
  handleUpdateHabitState,
  handleUpdateRepertoireMastery,
  setActiveTab,
  useAppStoreSelector,
} from '@/store/appStore';

const WeappChallengePage: React.FC = () => {
  const slice = useAppStoreSelector((s) => ({
    prefs: s.prefs,
    progress: s.progress,
    userNickname: s.accountSession.profile?.nickname,
    userSealChar: s.accountSession.profile?.sealChar,
    mysteryChallenge: s.mysteryChallenge,
    challengeShortcut: s.challengeShortcut,
    openingQuickJump: s.openingQuickJump,
  }));

  useLoad((query) => {
    const token = query?.xqx || query?.share || query?.q;
    if (token) {
      handleIncomingDuelUrl(decodeURIComponent(token));
    }
  });

  useDidShow(() => {
    if (getAppStoreSnapshot().activeTab !== 'challenge') {
      setActiveTab('challenge');
    }
  });

  useShareAppMessage(() => ({
    title: '象棋X — 十横九纵随身棋院 · 残局特训与实战分析',
    path: '/pages/index/index',
  }));

  const handleGoToPlay = useCallback(() => setActiveTab('play'), []);

  return (
    <TabPageShell pageTab="challenge">
      <ChallengeWorkspace
        prefs={slice.prefs}
        progress={slice.progress}
        userNickname={slice.userNickname}
        userSealChar={slice.userSealChar}
        mysteryChallenge={slice.mysteryChallenge}
        onClearMysteryChallenge={handleClearMysteryChallenge}
        quickShortcut={slice.challengeShortcut}
        onConsumeQuickShortcut={handleConsumeChallengeShortcut}
        repertoireQuickJump={slice.openingQuickJump}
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
        onGoToPlay={handleGoToPlay}
        onStartGraduationMatch={handleStartEscortMatch}
      />
    </TabPageShell>
  );
};

export default function IndexPage() {
  if (process.env.TARO_ENV !== 'weapp') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { H5WorkspaceSwitcher } = require('@/components/H5WorkspaceSwitcher') as typeof import('@/components/H5WorkspaceSwitcher');
    return <H5WorkspaceSwitcher />;
  }

  return <WeappChallengePage />;
}
