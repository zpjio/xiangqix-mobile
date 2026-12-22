import React from 'react';
import { useDidShow, useLoad, useShareAppMessage, useShareTimeline } from '@tarojs/taro';
import { fetchShareSnapshot } from '@/adapters/backendApi';
import { trackShareInbound } from '@/adapters/shareAnalytics';
import {
  buildDefaultWeappSharePayload,
  getActiveWeappSharePayload,
  getActiveWeappTimelineShare,
} from '@/adapters/weappShareContext';
import { ChallengeWorkspace } from '@/components/ChallengeWorkspace';
import { TabPageShell } from '@/components/TabPageShell';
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
  handleIncomingDuelUrl,
  openIncomingAssessmentInvite,
  openIncomingMbtiModal,
  handleMasterTactic,
  handleMistakeSparringOutcome,
  handleReviewMistakeOutcome,
  handleStartEscortMatch,
  handleStartRatedExam,
  syncActiveTabFromRoute,
  useAppStoreSelector,
} from '@/store/appStore';

const WeappChallengePage: React.FC = () => {
  const slice = useAppStoreSelector((s) => ({
    prefs: s.prefs,
    progress: s.progress,
    challengeShortcut: s.challengeShortcut,
  }));

  useLoad((query) => {
    trackShareInbound(query as Record<string, string | undefined>);
    const mbtiCode = query?.mbti ? decodeURIComponent(query.mbti).trim() : '';
    if (mbtiCode) {
      openIncomingMbtiModal(mbtiCode);
      return;
    }
    const assessEloRaw = query?.assess_elo || query?.assess;
    if (assessEloRaw) {
      const parsedElo = Number(decodeURIComponent(assessEloRaw).trim());
      if (Number.isFinite(parsedElo) && parsedElo >= 800 && parsedElo <= 2600) {
        const parsedRank = query?.assess_rank ? decodeURIComponent(query.assess_rank).trim() : undefined;
        openIncomingAssessmentInvite(parsedElo, parsedRank);
        return;
      }
    }
    const token = query?.xqx || query?.share || query?.q;
    if (token) {
      handleIncomingDuelUrl(decodeURIComponent(token));
      return;
    }
    const rawScene = query?.scene ? decodeURIComponent(query.scene).trim() : '';
    if (rawScene.startsWith('s_') && rawScene.length > 2) {
      void fetchShareSnapshot(rawScene.slice(2)).then((resolvedToken) => {
        if (resolvedToken) {
          handleIncomingDuelUrl(resolvedToken);
        }
      });
    }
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
