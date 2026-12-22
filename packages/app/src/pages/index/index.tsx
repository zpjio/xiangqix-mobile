import React from 'react';
import { useDidShow, useLoad, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { handleIncomingWeappQuery } from '@/adapters/weappIncomingQuery';

import {
  buildDefaultWeappSharePayload,
  getActiveWeappSharePayload,
  getActiveWeappTimelineShare,
} from '@/adapters/weappShareContext';
import { ChallengeWorkspace } from '@/components/ChallengeWorkspace';
import { MineWorkspace } from '@/components/MineWorkspace';
import { TabPageShell } from '@/components/TabPageShell';
import { useNavUiState } from '@/store/navUiStore';
import {
  handleApplyQuickAssessment,
  handleChallengeSendToAnalysis,
  handleClearAntiTrap,
  handleClearBlindfold,
  handleClearEndgame,
  handleCompleteOnboarding,
  handleConsumeChallengeShortcut,
  handleConsumeFeature,
  handleClearMasteredMistakes,
  handleDeleteMistake,
  handleGoToPlayTab,
  handleMasterTactic,
  handleMistakeSparringOutcome,
  handleReviewMistakeOutcome,
  handleStartEscortMatch,
  handleStartRatedExam,
  syncActiveTabFromRoute,
  useAppStoreSelector,
} from '@/store/appStore';

const WeappChallengePage: React.FC = () => {
  const navUi = useNavUiState();
  const slice = useAppStoreSelector((s) => ({
    prefs: s.prefs,
    progress: s.progress,
    challengeShortcut: s.challengeShortcut,
  }));

  useLoad((query) => {
    handleIncomingWeappQuery(query as Record<string, string | undefined>);
  });

  useDidShow(() => {
    syncActiveTabFromRoute('challenge');
  });

  useShareAppMessage(() => {
    const active = getActiveWeappSharePayload();
    if (active) return active;
    return buildDefaultWeappSharePayload('来下盘象棋，顺便测测棋力？', '/pages/index/index', 'page_default');
  });

  useShareTimeline(() => getActiveWeappTimelineShare('来下盘象棋，顺便测测棋力？'));

  if (navUi.mineTabActive) {
    return (
      <TabPageShell pageTab="challenge">
        <MineWorkspace />
      </TabPageShell>
    );
  }

  return (
    <TabPageShell pageTab="challenge">
      <ChallengeWorkspace
        prefs={slice.prefs}
        progress={slice.progress}
        quickShortcut={slice.challengeShortcut}
        onConsumeQuickShortcut={handleConsumeChallengeShortcut}
        onReviewMistakeOutcome={handleReviewMistakeOutcome}
        onMistakeSparringOutcome={handleMistakeSparringOutcome}
        onDeleteMistake={handleDeleteMistake}
        onClearMasteredMistakes={handleClearMasteredMistakes}
        onMasterTactic={handleMasterTactic}
        onClearEndgame={handleClearEndgame}
        onClearAntiTrap={handleClearAntiTrap}
        onClearBlindfold={handleClearBlindfold}
        onCompleteOnboarding={handleCompleteOnboarding}
        onSendToAnalysis={handleChallengeSendToAnalysis}
        onGoToPlay={handleGoToPlayTab}
        onStartRatedExam={handleStartRatedExam}
        onStartEscortMatch={handleStartEscortMatch}
        onApplyQuickAssessment={handleApplyQuickAssessment}
        onConsumeFeature={handleConsumeFeature}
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
