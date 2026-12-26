import type { QuotaFeatureId } from '@xiangqix/core';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button as TaroButton } from '@tarojs/components';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Compass,
  GraduationCap,
  Flag,
  Play,
  Check,
  RotateCcw,
  Share2,
  ShieldCheck,
  Swords,
  Target,
  Flame,
  Trash2,
  Trophy,
} from 'lucide-react';
import { QuickAssessmentOutcome } from '@xiangqix/core/data/assessmentPack';
import { getRankForElo, PROVISIONAL_RATED_GAMES, XIANGQI_RANK_TIERS } from '@xiangqix/core/data/rankSystem';
import { resolveXiangqiThemeId } from '@xiangqix/core/data/xiangqiThemes';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';
import { renderWeappShareBoardCover } from '@/adapters/share/shareCover';
import { setActiveWeappSharePayload } from '@/adapters/weappShareContext';
import { clearIncomingAssessmentInvite, setChallengeImmersive, setLoginModalOpen, useAppStoreSelector } from '@/store/appStore';
import {
  getMergedAntiTrapScenarios,
  getMergedEndgameTheoryList,
  getMergedTacticEncyclopedia,
  refreshCloudTrainingCatalog,
  subscribeCloudTrainingCatalog,
} from '@/adapters/cloudTrainingCatalog';
import {
  getMistakeReviewRank,
  isDueMistake,
  isMasteredMistake,
  MistakePuzzleItem,
  UserPreferences,
  UserProgress,
} from '@xiangqix/core';
import { analyzeMistakeWeaknessProfile, DifficultyLevel, encodeDuelToken, parseFen } from '@xiangqix/core';
import { MicroPracticeReceipt, MicroPracticeRunner, MicroPracticeTask } from './MicroPracticeRunner';
import { OnboardingStage } from './OnboardingStage';
import { QuickAssessmentRunner } from './QuickAssessmentRunner';
import { SegmentedTabs, WeappSubscribeBanner } from './ui';
import {
  useWeappSubscribeSceneConfigured,
  tryPiggybackWeappSubscribe,
} from '@/adapters/weappSubscribe';

interface ChallengeWorkspaceProps {
  prefs: UserPreferences;
  progress: UserProgress;
  quickShortcut?: {
    id: number;
    target: 'daily' | 'mistakes' | 'onboarding' | 'path' | 'repertoire';
    repertoirePayload?: { repertoireId: string; branchIndex: number; cursorPly: number };
  } | null;
  onConsumeQuickShortcut?: () => void;
  onReviewMistakeOutcome: (id: string, success: boolean) => void;
  onMistakeSparringOutcome?: (id: string, survived: boolean, usedDifficulty?: DifficultyLevel) => void;
  onDeleteMistake: (id: string) => void;
  onClearMasteredMistakes?: () => void;
  onMasterTactic: (tacticId: string, attempts: number) => void;
  onClearEndgame: (endgameId: string, steps: number) => void;
  onClearAntiTrap?: (scenarioId: string, rounds: number) => void;
  onClearBlindfold?: (drillId: string, attempts: number) => void;
  onCompleteOnboarding: (lessonId: string, attempts: number) => void;
  onSendToAnalysis: (payload: { baseFen: string; movesIccs: string[]; title?: string }) => void;
  onGoToPlay: () => void;
  onStartRatedExam?: () => void;
  onStartEscortMatch?: () => void;
  onApplyQuickAssessment?: (outcome: QuickAssessmentOutcome, missedMistakes: MistakePuzzleItem[]) => void;
  onConsumeFeature?: (params: {
    feature: QuotaFeatureId;
    gameFingerprint?: string;
    isExemptFree?: boolean;
    exemptReason?: string;
    customTitle?: string;
  }) => boolean;
}

type TopicTab = 'mistakes' | 'antitrap' | 'tactics' | 'endgame';
type SubView = 'hub' | 'topics' | 'quick-test' | 'micro-practice' | 'onboarding';

const SESSION_BATCH_SIZE = 5;

interface SessionQueueEntry {
  task: MicroPracticeTask;
  isRetry?: boolean;
}

interface SessionSummaryState {
  initialCount: number;
  firstPassCleanCount: number;
  requeuedCount: number;
  maxCombo: number;
  elapsedSec: number;
}

function formatSessionDuration(sec: number): string {
  const safe = Math.max(1, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  if (m === 0) return `${s} 秒`;
  return `${m} 分 ${s} 秒`;
}

function getMistakePhase(ply: number): 'opening' | 'middlegame' | 'endgame' {
  if (ply <= 14) return 'opening';
  if (ply <= 44) return 'middlegame';
  return 'endgame';
}

function formatNextReviewHint(m: MistakePuzzleItem, nowTs: number): string {
  const diffMs = (m.nextReviewAt ?? 0) - nowTs;
  if (diffMs <= 0) return '即将复测';
  const days = Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
  return `${days} 天后复测`;
}

function extractOpeningRound(family: string): number {
  const m = family.match(/第\s*(\d+)\s*回合/);
  return m ? Number(m[1]) : 99;
}

export const ChallengeWorkspace: React.FC<ChallengeWorkspaceProps> = React.memo(({
  prefs,
  progress,
  quickShortcut,
  onConsumeQuickShortcut,
  onReviewMistakeOutcome,
  onMistakeSparringOutcome,
  onDeleteMistake,
  onClearMasteredMistakes,
  onMasterTactic,
  onClearEndgame,
  onClearAntiTrap,
  onCompleteOnboarding,
  onSendToAnalysis,
  onGoToPlay,
  onStartRatedExam,
  onStartEscortMatch,
  onApplyQuickAssessment,
  onConsumeFeature,
}) => {
  const [topicTab, setTopicTab] = useState<TopicTab>(() =>
    progress.mistakeBook.length > 0 ? 'mistakes' : 'antitrap'
  );
  const [topicFilter, setTopicFilter] = useState<string>(() =>
    progress.mistakeBook.length > 0 ? 'due' : 'all'
  );
  const [confirmClearMastered, setConfirmClearMastered] = useState(false);
  const [pendingDeleteMistakeId, setPendingDeleteMistakeId] = useState<string | null>(null);
  const [subView, setSubView] = useState<SubView>('hub');

  useEffect(() => {
    if (!pendingDeleteMistakeId) return;
    const timer = window.setTimeout(() => setPendingDeleteMistakeId(null), 3000);
    return () => window.clearTimeout(timer);
  }, [pendingDeleteMistakeId]);
  /** 微实战结束后回到发起它的那一层（首页 / 专题列表） */
  const [practiceOrigin, setPracticeOrigin] = useState<'hub' | 'topics'>('hub');
  const [fullQueue, setFullQueue] = useState<MicroPracticeTask[]>([]);
  const [nextBatchStartIdx, setNextBatchStartIdx] = useState(0);
  const [sessionQueue, setSessionQueue] = useState<SessionQueueEntry[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [sessionCombo, setSessionCombo] = useState(0);
  const [sessionMaxCombo, setSessionMaxCombo] = useState(0);
  const [sessionClearedCount, setSessionClearedCount] = useState(0);
  const [sessionFirstPassClean, setSessionFirstPassClean] = useState(0);
  const [sessionRequeuedIds, setSessionRequeuedIds] = useState<Record<string, boolean>>({});
  const [sessionCompletedSlots, setSessionCompletedSlots] = useState<Record<number, boolean>>({});
  const [sessionStartedAt, setSessionStartedAt] = useState<number>(() => Date.now());
  const [sessionSummary, setSessionSummary] = useState<SessionSummaryState | null>(null);
  const [summaryShareCopied, setSummaryShareCopied] = useState(false);
  const [summaryCoverUrl, setSummaryCoverUrl] = useState<string | undefined>(undefined);
  const incomingAssessmentInvite = useAppStoreSelector((s) => s.incomingAssessmentInvite);

  useEffect(() => {
    if (incomingAssessmentInvite && subView !== 'quick-test') {
      setSubView('quick-test');
    }
  }, [incomingAssessmentInvite, subView]);

  useEffect(() => {
    if (process.env.TARO_ENV !== 'weapp' || subView !== 'micro-practice' || !sessionSummary) {
      setSummaryCoverUrl(undefined);
      return;
    }
    const sampleTask = sessionQueue[0]?.task;
    if (!sampleTask?.fen) return;
    let cancelled = false;
    try {
      const parsed = parseFen(sampleTask.fen);
      const pct = Math.round(
        (sessionSummary.firstPassCleanCount / Math.max(1, sessionSummary.initialCount)) * 100
      );
      void renderWeappShareBoardCover({
        board: parsed.board,
        flipped: sampleTask.camp === 'black',
        themeId: resolveXiangqiThemeId(prefs.boardThemeId, prefs.boardMaterial),
        useTraditionalChar: prefs.useTraditionalChar !== false,
        badge: '杀法残局考友',
        headline: sampleTask.title || '经典杀招局面',
        subline: `一次命中 ${pct}% · 最高 ${sessionSummary.maxCombo} 连对`,
        accent: 'jade',
      })
        .then((filePath) => {
          if (!cancelled) setSummaryCoverUrl(filePath);
        })
        .catch(() => {
          if (!cancelled) setSummaryCoverUrl(undefined);
        });
    } catch {
      setSummaryCoverUrl(undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [subView, sessionSummary, sessionQueue, prefs.boardThemeId, prefs.boardMaterial, prefs.useTraditionalChar]);

  useEffect(() => {
    if (subView !== 'micro-practice' || !sessionSummary) return;
    const pct = Math.round(
      (sessionSummary.firstPassCleanCount / Math.max(1, sessionSummary.initialCount)) * 100
    );
    const sampleTask = sessionQueue[0]?.task;
    let sharePath = '/pages/index/index';
    if (sampleTask?.fen) {
      try {
        const token = encodeDuelToken({
          fen: sampleTask.fen,
          movesIccs: [],
          flipped: sampleTask.camp === 'black',
          title: sampleTask.title || '考考棋友 · 经典局面',
        });
        if (token) {
          sharePath = `/pages/index/index?xqx=${encodeURIComponent(token)}`;
        }
      } catch {
        sharePath = '/pages/index/index';
      }
    }
    setActiveWeappSharePayload({
      title: `这组象棋题我一次命中率 ${pct}%，这步杀招你能几秒看出来？`,
      path: sharePath,
      imageUrl: summaryCoverUrl,
      source: 'micro_practice',
    });
    return () => {
      setActiveWeappSharePayload(null);
    };
  }, [subView, sessionSummary, sessionQueue, summaryCoverUrl]);
  const showDailyTrainSubscribe = useWeappSubscribeSceneConfigured('daily_train');
  const [localClearedAntiTrapIds, setLocalClearedAntiTrapIds] = useState<Record<string, boolean>>({});
  const [catalogRevision, setCatalogRevision] = useState(0);

  useEffect(() => {
    const unsub = subscribeCloudTrainingCatalog(() => setCatalogRevision((n) => n + 1));
    // 错开冷启动首屏渲染与核心引擎/登录请求高峰，2.5s 后静默拉取云端增量题库
    const timer = setTimeout(() => {
      void refreshCloudTrainingCatalog();
    }, 2500);
    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, []);

  const ANTI_TRAP_SCENARIOS = useMemo(() => getMergedAntiTrapScenarios(), [catalogRevision]);
  const TACTIC_ENCYCLOPEDIA = useMemo(() => getMergedTacticEncyclopedia(), [catalogRevision]);
  const ENDGAME_THEORY_LIST = useMemo(() => getMergedEndgameTheoryList(), [catalogRevision]);

  const handleSelectTopicTab = (nextTab: TopicTab) => {
    setTopicTab(nextTab);
    setTopicFilter(nextTab === 'mistakes' ? 'due' : 'all');
    setConfirmClearMastered(false);
    setPendingDeleteMistakeId(null);
  };

  // 单顶栏沉浸态同步：进入专项列表/微实战/3分钟快测/入门教学时隐藏全局顶栏与底部 Tab，消除二级页双顶栏并释放视口空间
  useEffect(() => {
    setChallengeImmersive(subView !== 'hub');
    return () => setChallengeImmersive(false);
  }, [subView]);

  // H5 浏览器侧滑/返回键子视图堆栈支持：避免从二级题库直接退出应用，并清理 UI 返回残留栈帧
  const poppingFromBrowserRef = useRef(false);
  useEffect(() => {
    if (process.env.TARO_ENV === 'weapp') return;
    if (typeof window === 'undefined' || typeof window.history?.pushState !== 'function') return;
    if (subView === 'hub') {
      if (!poppingFromBrowserRef.current && window.history.state?.xqSubView) {
        try {
          window.history.replaceState(null, '');
        } catch {
          // ignore restricted history environments
        }
      }
      poppingFromBrowserRef.current = false;
      return;
    }
    const stateKey = `xq-challenge-${subView}`;
    if (!poppingFromBrowserRef.current && window.history.state?.xqSubView !== stateKey) {
      try {
        // 深入二级/三级训练页时保留上一层历史帧，避免返回两次直接退出 H5/Capacitor 应用
        window.history.pushState({ xqSubView: stateKey }, '');
      } catch {
        // ignore restricted history environments
      }
    }
    poppingFromBrowserRef.current = false;
    const onPopState = () => {
      poppingFromBrowserRef.current = true;
      setSessionSummary(null);
      setSubView((curr) => (curr === 'micro-practice' ? practiceOrigin : 'hub'));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [subView, practiceOrigin]);

  useEffect(() => {
    if (!quickShortcut) return;
    if (quickShortcut.target === 'mistakes') {
      setSubView('topics');
      setTopicTab('mistakes');
      setTopicFilter('due');
      setConfirmClearMastered(false);
    } else if (quickShortcut.target === 'onboarding') {
      setSubView('onboarding');
    } else if (quickShortcut.target === 'path') {
      setSubView('topics');
      setTopicTab('antitrap');
      setTopicFilter('all');
      setConfirmClearMastered(false);
    } else if (quickShortcut.target === 'repertoire') {
      setSubView('topics');
      setTopicTab('antitrap');
      setTopicFilter('all');
      const targetId = quickShortcut.repertoirePayload?.repertoireId;
      if (targetId) {
        const matchedIdx = ANTI_TRAP_SCENARIOS.findIndex(
          (item) => item.id === targetId || item.title.includes(targetId)
        );
        if (matchedIdx >= 0) {
          launchMicroPractice(ANTI_TRAP_SCENARIOS.map(antiTrapToTask), matchedIdx);
        }
      }
    } else {
      setSubView('hub');
    }
    onConsumeQuickShortcut?.();
  }, [quickShortcut, onConsumeQuickShortcut]);

  const isLoggedIn = useAppStoreSelector((s) => s.accountSession.isLoggedIn);
  const rankProfile = progress.rankProfile;
  const isCalibrated =
    rankProfile.rankedGames > 0 || Boolean(rankProfile.quickAssessmentCompletedAt);
  const rankInfo = useMemo(() => getRankForElo(rankProfile.elo), [rankProfile.elo]);
  const promotionTarget = useMemo(() => {
    if (!rankProfile.promotionReadyTierId) return null;
    return XIANGQI_RANK_TIERS.find((t) => t.id === rankProfile.promotionReadyTierId) || rankInfo.next;
  }, [rankInfo.next, rankProfile.promotionReadyTierId]);

  const examDifficulty = rankInfo.current.recommendedDifficulty;
  const winRatePct =
    rankProfile.rankedGames > 0 ? Math.round((rankProfile.wins / rankProfile.rankedGames) * 100) : 0;

  // 错题薄弱诊断
  const weakness = useMemo(
    () => analyzeMistakeWeaknessProfile(progress.mistakeBook),
    [progress.mistakeBook]
  );

  // 每分钟刷新一次，避免跨天后「待巩固」徽标与「N 天后复测」文案滞留
  const [nowTs, setNowTs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowTs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const sortedMistakes = useMemo(() => {
    return [...progress.mistakeBook].sort((a, b) => {
      const aRank = getMistakeReviewRank(a, nowTs);
      const bRank = getMistakeReviewRank(b, nowTs);
      if (aRank !== bRank) return aRank - bRank;
      // 间隔冷却中的错题按最快到期时间优先；待巩固/已掌握按亏损兵力降序
      if (aRank === 1) {
        const aNext = a.nextReviewAt ?? Number.MAX_SAFE_INTEGER;
        const bNext = b.nextReviewAt ?? Number.MAX_SAFE_INTEGER;
        if (aNext !== bNext) return aNext - bNext;
      }
      return b.lossCp - a.lossCp;
    });
  }, [nowTs, progress.mistakeBook]);

  const dueMistakes = useMemo(
    () => sortedMistakes.filter((m) => isDueMistake(m, nowTs)),
    [nowTs, sortedMistakes]
  );

  const archivedMistakes = useMemo(
    () => sortedMistakes.filter((m) => !isDueMistake(m, nowTs)),
    [nowTs, sortedMistakes]
  );

  const masteredMistakes = useMemo(
    () => sortedMistakes.filter((m) => isMasteredMistake(m)),
    [sortedMistakes]
  );

  const coolingMistakesCount = Math.max(0, archivedMistakes.length - masteredMistakes.length);

  // 将四类专题统一转为 3 分钟微实战任务对象
  const mistakeToTask = (m: MistakePuzzleItem): MicroPracticeTask => ({
    id: m.id,
    sourceKind: 'mistake',
    title: m.title || `第 ${m.ply} 手关键漏着`,
    subtitle: `错题档案 · 第 ${m.ply} 手`,
    fen: m.fen,
    camp: m.camp,
    solutionIccs: [m.bestMoveIccs],
    badMoveIccs: m.badMoveIccs,
    badMoveLabel: m.badMoveNotation,
    bestMoveLabel: m.bestMoveNotation,
    lossCp: m.lossCp,
    principle:
      m.coachComment ||
      `原局「${m.badMoveNotation}」亏 ${(m.lossCp / 100).toFixed(1)} 兵，走出正着「${m.bestMoveNotation}」即可巩固`,
    sparringRounds: 3,
    sparringDifficulty: m.sparringDifficulty ?? examDifficulty,
  });

  const antiTrapToTask = (item: (typeof ANTI_TRAP_SCENARIOS)[number]): MicroPracticeTask => ({
    id: item.id,
    sourceKind: 'anti-trap',
    title: item.title,
    subtitle: `${item.openingFamily} · ${item.trapName}`,
    fen: item.fen,
    camp: item.camp,
    solutionIccs: [item.bestMoveIccs],
    badMoveIccs: item.badMoveIccs,
    badMoveLabel: item.badMoveLabel,
    bestMoveLabel: item.bestMoveLabel,
    principle: item.principle,
    sparringRounds: item.sparringMoves,
    sparringDifficulty: 'am-3',
  });

  const tacticToTask = (t: (typeof TACTIC_ENCYCLOPEDIA)[number]): MicroPracticeTask => ({
    id: t.id,
    sourceKind: 'tactic',
    title: t.name,
    subtitle: `杀法直觉 · ${t.categoryLabel}`,
    fen: t.fen,
    camp: 'red',
    solutionIccs: t.solutionIccs,
    principle: `${t.mnemonic}（${t.drillHint}）`,
    sparringRounds: 2,
    sparringDifficulty: 'am-3',
  });

  const endgameToTask = (e: (typeof ENDGAME_THEORY_LIST)[number]): MicroPracticeTask => ({
    id: e.id,
    sourceKind: 'endgame',
    title: e.title,
    subtitle: `残局赢棋 · ${e.goalLabel}`,
    fen: e.fen,
    camp: 'red',
    solutionIccs: e.openingHintIccs ? [e.openingHintIccs] : [],
    principle: e.keyPrinciple,
    sparringRounds: 3,
    sparringDifficulty: 'am-3',
  });

  const startSessionBatch = (tasks: MicroPracticeTask[], startIdx = 0) => {
    if (tasks.length === 0) return;
    const safeStart = Math.max(0, Math.min(startIdx, tasks.length - 1));
    const batchEnd = Math.min(tasks.length, safeStart + SESSION_BATCH_SIZE);
    const batchEntries: SessionQueueEntry[] = tasks
      .slice(safeStart, batchEnd)
      .map((task) => ({ task, isRetry: false }));
    setFullQueue(tasks);
    setNextBatchStartIdx(batchEnd);
    setSessionQueue(batchEntries);
    setQueueIndex(0);
    setSessionCombo(0);
    setSessionMaxCombo(0);
    setSessionClearedCount(0);
    setSessionFirstPassClean(0);
    setSessionRequeuedIds({});
    setSessionCompletedSlots({});
    setSessionStartedAt(Date.now());
    setSessionSummary(null);
    setSubView('micro-practice');
  };

  const launchMicroPractice = (tasks: MicroPracticeTask[], startIdx = 0) => {
    if (tasks.length === 0) return;
    setPracticeOrigin(subView === 'topics' ? 'topics' : 'hub');
    startSessionBatch(tasks, startIdx);
  };

  const handleLaunchTodayRecommended = () => {
    if (dueMistakes.length > 0) {
      launchMicroPractice(dueMistakes.map(mistakeToTask), 0);
      return;
    }
    // 无待巩固错题时，按未通关优先级自动续练：防飞刀 → 杀法直觉 → 残局赢棋 → 已有错题复盘
    const pendingAntiTraps = ANTI_TRAP_SCENARIOS.filter(
      (a) => !Boolean(progress.antiTrapClears?.[a.id] || localClearedAntiTrapIds[a.id])
    ).sort((a, b) => extractOpeningRound(a.openingFamily) - extractOpeningRound(b.openingFamily));
    if (pendingAntiTraps.length > 0) {
      launchMicroPractice(pendingAntiTraps.map(antiTrapToTask), 0);
      return;
    }
    const pendingTactics = TACTIC_ENCYCLOPEDIA.filter((t) => !progress.masteredTactics?.[t.id]).sort(
      (a, b) => a.expectedSteps - b.expectedSteps
    );
    if (pendingTactics.length > 0) {
      launchMicroPractice(pendingTactics.map(tacticToTask), 0);
      return;
    }
    const pendingEndgames = ENDGAME_THEORY_LIST.filter((e) => !progress.endgameClears?.[e.id]);
    if (pendingEndgames.length > 0) {
      launchMicroPractice(pendingEndgames.map(endgameToTask), 0);
      return;
    }
    if (sortedMistakes.length > 0) {
      launchMicroPractice(sortedMistakes.map(mistakeToTask), 0);
      return;
    }
    launchMicroPractice(ANTI_TRAP_SCENARIOS.map(antiTrapToTask), 0);
  };

  const handleCompleteMicroPractice = (receipt: MicroPracticeReceipt) => {
    if (sessionCompletedSlots[queueIndex]) return;
    setSessionCompletedSlots((prev) => ({ ...prev, [queueIndex]: true }));
    const currentEntry = sessionQueue[queueIndex];
    const isRetryPass = Boolean(currentEntry?.isRetry);

    const didPass = receipt.passed !== false;
    if (!isRetryPass && didPass) {
      if (receipt.sourceKind === 'mistake') {
        onReviewMistakeOutcome(receipt.taskId, true);
      } else if (receipt.sourceKind === 'tactic') {
        onMasterTactic(receipt.taskId, Math.max(1, receipt.attemptsOnKeyMove + 1));
      } else if (receipt.sourceKind === 'endgame') {
        onClearEndgame(receipt.taskId, Math.max(1, receipt.sparringCompletedRounds + 1));
      } else if (receipt.sourceKind === 'anti-trap') {
        setLocalClearedAntiTrapIds((prev) => ({ ...prev, [receipt.taskId]: true }));
        onClearAntiTrap?.(receipt.taskId, Math.max(1, receipt.sparringCompletedRounds));
      }
    }

    setSessionClearedCount((prev) => prev + 1);

    if (didPass && receipt.solvedCleanly) {
      const nextCombo = sessionCombo + 1;
      setSessionCombo(nextCombo);
      setSessionMaxCombo((prev) => Math.max(prev, nextCombo));
      if (!isRetryPass) {
        setSessionFirstPassClean((prev) => prev + 1);
      }
    } else {
      setSessionCombo(0);
      if (!isRetryPass && currentEntry && !sessionRequeuedIds[receipt.taskId]) {
        setSessionRequeuedIds((prev) => ({ ...prev, [receipt.taskId]: true }));
        setSessionQueue((prev) => [...prev, { task: currentEntry.task, isRetry: true }]);
      }
    }
  };

  const handleStartExam = () => {
    if (onStartRatedExam) {
      onStartRatedExam();
    } else {
      onGoToPlay();
    }
  };

  // 子视图：3 分钟 5 题快测 / 棋力复测
  if (subView === 'quick-test') {
    return (
      <QuickAssessmentRunner
        prefs={prefs}
        currentElo={rankProfile.elo}
        lastQaElo={rankProfile.quickAssessmentLastElo}
        hasRankedGames={rankProfile.rankedGames > 0}
        hasCompletedQuickTest={Boolean(rankProfile.quickAssessmentCompletedAt)}
        isLoggedIn={isLoggedIn}
        inviterChallenge={incomingAssessmentInvite}
        onRequestLogin={() => setLoginModalOpen(true)}
        onExit={() => {
          clearIncomingAssessmentInvite();
          setSubView('hub');
        }}
        onApplyResult={(outcome, missed) => {
          onApplyQuickAssessment?.(outcome, missed);
          if (missed.length > 0) {
            setTopicTab('mistakes');
            setTopicFilter('due');
          }
        }}
        onPracticeMissedMistakes={(missed) => {
          clearIncomingAssessmentInvite();
          if (missed.length > 0) {
            setPracticeOrigin('hub');
            startSessionBatch(missed.map(mistakeToTask), 0);
          } else {
            setSubView('hub');
          }
        }}
        onStartRatedExam={() => {
          clearIncomingAssessmentInvite();
          setSubView('hub');
          handleStartExam();
        }}
      />
    );
  }

  // 子视图：本组训练战报（5 题微循环收官回执）
  if (subView === 'micro-practice' && sessionSummary) {
    const accuracyPct = Math.round(
      (sessionSummary.firstPassCleanCount / Math.max(1, sessionSummary.initialCount)) * 100
    );
    const remainingInFull = Math.max(0, fullQueue.length - nextBatchStartIdx);
    return (
      <div className="w-full max-w-xl mx-auto flex flex-col gap-3 py-1 pb-6">
        <div
          className="flex items-center justify-between gap-2 min-h-[44px]"
          style={{ paddingRight: 'var(--xq-capsule-right-inset, 0px)' }}
        >
          <button
            type="button"
            onClick={() => {
              setSessionSummary(null);
              setSubView(practiceOrigin);
            }}
            className="min-h-[44px] px-2.5 -ml-1 rounded-xl text-[13px] font-semibold xq-text-secondary hover:text-[var(--xq-text-primary)] hover:bg-[var(--xq-bg-hover)] transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            返回
          </button>
          <span className="text-[13.5px] font-bold xq-text-primary">本组小结</span>
          <span className="w-12" />
        </div>

        <div
          className="rounded-2xl border xq-elevated p-5 flex flex-col gap-4"
          style={{ borderColor: 'var(--xq-accent-jade)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <div
                className="text-xs font-semibold inline-flex items-center gap-1"
                style={{ color: 'var(--xq-accent-jade)' }}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                专项微实战 · 本组收官
              </div>
              <h2 className="text-[20px] font-bold font-serif-sc xq-text-primary leading-snug">
                {accuracyPct === 100
                  ? '全组一次破招，棋感稳健'
                  : sessionSummary.requeuedCount > 0
                  ? '错题回炉全部攻克'
                  : '本组巩固已完成'}
              </h2>
              <p className="text-xs xq-text-secondary">
                共完成 {sessionSummary.initialCount} 道核心题
                {sessionSummary.requeuedCount > 0
                  ? `，并完成 ${sessionSummary.requeuedCount} 道错题回炉巩固`
                  : ''}
              </p>
            </div>
            <div
              className="w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0"
              style={{
                borderColor: 'var(--xq-accent-gold)',
                background: 'var(--xq-bg-surface)',
                color: 'var(--xq-accent-gold)',
              }}
            >
              <Trophy className="w-5 h-5" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div
              className="rounded-xl border px-3 py-2.5 flex flex-col gap-1"
              style={{
                borderColor: 'var(--xq-border-subtle)',
                background: 'var(--xq-bg-surface)',
              }}
            >
              <span className="text-xs xq-text-muted">一次命中率</span>
              <span
                className="text-[18px] font-bold font-mono-tabular"
                style={{ color: 'var(--xq-accent-jade)' }}
              >
                {accuracyPct}%
              </span>
            </div>
            <div
              className="rounded-xl border px-3 py-2.5 flex flex-col gap-1"
              style={{
                borderColor: 'var(--xq-border-subtle)',
                background: 'var(--xq-bg-surface)',
              }}
            >
              <span className="text-xs xq-text-muted">最高连对</span>
              <span
                className="text-[18px] font-bold font-mono-tabular inline-flex items-center gap-1"
                style={{ color: 'var(--xq-accent-gold)' }}
              >
                {sessionSummary.maxCombo >= 2 && <Flame className="w-4 h-4 shrink-0" />}
                {sessionSummary.maxCombo} 连
              </span>
            </div>
            <div
              className="rounded-xl border px-3 py-2.5 flex flex-col gap-1"
              style={{
                borderColor: 'var(--xq-border-subtle)',
                background: 'var(--xq-bg-surface)',
              }}
            >
              <span className="text-xs xq-text-muted">本组用时</span>
              <span className="text-[16px] font-bold font-mono-tabular xq-text-primary leading-[27px]">
                {formatSessionDuration(sessionSummary.elapsedSec)}
              </span>
            </div>
          </div>

          {showDailyTrainSubscribe && (
            <WeappSubscribeBanner
              scenes={['daily_train']}
              title="每日 3 题巩固提醒"
              description="开启微信服务通知，勾选「总是保持」可持续提醒练棋"
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {remainingInFull > 0 ? (
              <button
                type="button"
                onClick={() => {
                  tryPiggybackWeappSubscribe('daily_train');
                  startSessionBatch(fullQueue, nextBatchStartIdx);
                }}
                className="min-h-[46px] rounded-xl xq-btn-primary text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4" />
                再来一组（剩 {remainingInFull} 题）
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  tryPiggybackWeappSubscribe('daily_train');
                  setSessionSummary(null);
                  setSubView('hub');
                  onGoToPlay();
                }}
                className="min-h-[46px] rounded-xl xq-btn-primary text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                打一盘实战检验
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                tryPiggybackWeappSubscribe('daily_train');
                setSessionSummary(null);
                setSubView(practiceOrigin);
              }}
              className="min-h-[46px] rounded-xl xq-btn-secondary text-[13.5px] font-semibold inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
            >
              返回练棋中心
            </button>
          </div>

          {process.env.TARO_ENV === 'weapp' ? (
            <TaroButton
              openType="share"
              className="w-full min-h-[42px] rounded-xl xq-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5"
              style={{ margin: 0, lineHeight: 'normal' }}
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
              <span>发题考考微信棋友</span>
            </TaroButton>
          ) : (
            <button
              type="button"
              onClick={async () => {
                const text = `我刚在「象棋X」完成一组专项特训：一次命中率 ${accuracyPct}%，最高 ${sessionSummary.maxCombo} 连对！来试试看：${typeof window !== 'undefined' ? window.location.origin : 'https://app.xiangqix.com'}`;
                const ok = await copyTextCrossPlatform(text);
                if (ok) {
                  setSummaryShareCopied(true);
                  setTimeout(() => setSummaryShareCopied(false), 2200);
                }
              }}
              className="w-full min-h-[42px] rounded-xl xq-btn-secondary text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {summaryShareCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
                  <span>战绩分享文案已复制</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                  <span>发题考考棋友</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  // 子视图：3 分钟微实战（破招 → 3 回合对练 → 成长回执）
  if (subView === 'micro-practice' && sessionQueue[queueIndex]) {
    const activeEntry = sessionQueue[queueIndex];
    const activeTask = activeEntry.task;
    const hasMoreInSession = queueIndex + 1 < sessionQueue.length;
    return (
      <MicroPracticeRunner
        key={`${activeTask.id}-${queueIndex}-${activeEntry.isRetry ? 'retry' : 'first'}`}
        task={activeTask}
        prefs={prefs}
        pointsWallet={progress.pointsWallet}
        onConsumeFeature={onConsumeFeature}
        onExit={() => {
          setSessionSummary(null);
          setSubView(practiceOrigin);
        }}
        onComplete={handleCompleteMicroPractice}
        onBonusSparringOutcome={onMistakeSparringOutcome}
        onSendToAnalysis={() => {
          setSessionSummary(null);
          setSubView('hub');
          onSendToAnalysis({
            baseFen: activeTask.fen,
            movesIccs: [],
            title: activeTask.title,
          });
        }}
        hasNextTask={true}
        nextTaskLabel={hasMoreInSession ? '进入下一题' : '查看本组小结'}
        sessionProgress={{
          clearedCount: sessionClearedCount,
          totalCount: sessionQueue.length,
          combo: sessionCombo,
          isRetryPass: Boolean(activeEntry.isRetry),
          requeuedForRetry: !activeEntry.isRetry && Boolean(sessionRequeuedIds[activeTask.id]),
        }}
        onNextTask={() => {
          if (queueIndex + 1 < sessionQueue.length) {
            setQueueIndex((i) => i + 1);
            return;
          }
          const initialCount = sessionQueue.filter((e) => !e.isRetry).length;
          const requeuedCount = sessionQueue.filter((e) => e.isRetry).length;
          const elapsedSec = Math.max(1, Math.round((Date.now() - sessionStartedAt) / 1000));
          setSessionSummary({
            initialCount,
            firstPassCleanCount: sessionFirstPassClean,
            requeuedCount,
            maxCombo: sessionMaxCombo,
            elapsedSec,
          });
        }}
      />
    );
  }

  // 次级入口：入门基础走法（OnboardingStage 内部自带 BoardStageHeader 返回栏，避免双重返回按钮）
  if (subView === 'onboarding') {
    return (
      <OnboardingStage
        prefs={prefs}
        progress={progress}
        onCompleteLesson={onCompleteOnboarding}
        onExitToLibrary={() => setSubView('hub')}
        onGoToPlay={onGoToPlay}
        onStartGraduationMatch={() => {
          setSubView('hub');
          if (onStartEscortMatch) {
            onStartEscortMatch();
          } else {
            onGoToPlay();
          }
        }}
      />
    );
  }

  const phaseLabels: Record<'opening' | 'middlegame' | 'endgame', string> = {
    opening: '开局',
    middlegame: '中局',
    endgame: '残局',
  };

  const handleJumpToDiagnosisMistakes = () => {
    setTopicTab('mistakes');
    if (dueMistakes.length > 0) {
      setTopicFilter('due');
    } else if (weakness && weakness.totalMistakes > 0) {
      setTopicFilter(weakness.weakestPhase);
    } else {
      setTopicFilter('all');
    }
    setSubView('topics');
  };

  const openTopic = (tab: TopicTab) => {
    handleSelectTopicTab(tab);
    setSubView('topics');
  };

  // 已定级态动态计算唯一主推荐动作；仅在存在待巩固错题时展示次按钮，避免与下方专题重复
  const primaryAction = promotionTarget
    ? {
        label: '开始晋级守关赛',
        icon: Play,
        onClick: handleStartExam,
      }
    : dueMistakes.length > 0
    ? {
        label: `今日微实战（${dueMistakes.length}）`,
        icon: Swords,
        onClick: handleLaunchTodayRecommended,
      }
    : {
        label: '开始棋力评测',
        icon: Play,
        onClick: handleStartExam,
      };

  const secondaryAction =
    dueMistakes.length > 0
      ? promotionTarget
        ? {
            label: `巩固漏着(${dueMistakes.length})`,
            onClick: handleLaunchTodayRecommended,
          }
        : {
            label: '棋力评测',
            onClick: handleStartExam,
          }
      : !promotionTarget
      ? {
          label: '专项微实战',
          onClick: handleLaunchTodayRecommended,
        }
      : null;

  const PrimaryActionIcon = primaryAction.icon;

  // 首页 2×2 专项训练入口所需的进度摘要
  const hubAntiTrapCleared = ANTI_TRAP_SCENARIOS.filter(
    (item) => Boolean(progress.antiTrapClears?.[item.id] || localClearedAntiTrapIds[item.id])
  ).length;
  const hubTacticsMastered = TACTIC_ENCYCLOPEDIA.filter((t) => Boolean(progress.masteredTactics?.[t.id])).length;
  const hubEndgameCleared = ENDGAME_THEORY_LIST.filter((e) => Boolean(progress.endgameClears?.[e.id])).length;
  const trainingTiles: {
    id: TopicTab;
    title: string;
    meta: string;
    pct: number;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
    alert?: boolean;
  }[] = [
    {
      id: 'mistakes',
      title: '错题档案',
      meta:
        sortedMistakes.length === 0
          ? '对局漏着自动收录'
          : dueMistakes.length > 0
          ? `待巩固 ${dueMistakes.length} 题`
          : `已巩固 ${archivedMistakes.length} 题`,
      pct: sortedMistakes.length === 0 ? 0 : Math.round((archivedMistakes.length / sortedMistakes.length) * 100),
      icon: RotateCcw,
      alert: dueMistakes.length > 0,
    },
    {
      id: 'antitrap',
      title: '防飞刀',
      meta: `前 8 手避坑 · ${hubAntiTrapCleared}/${ANTI_TRAP_SCENARIOS.length}`,
      pct: Math.round((hubAntiTrapCleared / Math.max(1, ANTI_TRAP_SCENARIOS.length)) * 100),
      icon: ShieldCheck,
    },
    {
      id: 'tactics',
      title: '杀法直觉',
      meta: `经典杀势 · ${hubTacticsMastered}/${TACTIC_ENCYCLOPEDIA.length}`,
      pct: Math.round((hubTacticsMastered / Math.max(1, TACTIC_ENCYCLOPEDIA.length)) * 100),
      icon: Target,
    },
    {
      id: 'endgame',
      title: '残局赢棋',
      meta: `实用残局 · ${hubEndgameCleared}/${ENDGAME_THEORY_LIST.length}`,
      pct: Math.round((hubEndgameCleared / Math.max(1, ENDGAME_THEORY_LIST.length)) * 100),
      icon: Flag,
    },
  ];

  // 二级页：专题列表（移动端走干净单顶栏并避让微信胶囊；顶部安全区由 NavigationShell 统一承接，勿叠加 pt-safe）
  if (subView === 'topics') {
    return (
      <div className="w-full max-w-5xl mx-auto flex flex-col gap-3 sm:gap-4 py-1 pb-6 px-3 sm:px-0">
        <div
          className="flex items-center justify-between gap-2 min-h-[44px]"
          style={{ paddingRight: 'var(--xq-capsule-right-inset, 0px)' }}
        >
          <button
            type="button"
            onClick={() => setSubView('hub')}
            aria-label="返回练棋首页"
            className="min-h-[44px] px-2.5 -ml-2 rounded-xl inline-flex items-center gap-1 text-[13.5px] font-semibold xq-text-secondary hover:text-[var(--xq-text-primary)] hover:bg-[var(--xq-bg-hover)] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>返回</span>
          </button>
          <h2 className="text-[16px] sm:text-[18px] font-bold font-serif-sc xq-text-primary leading-tight truncate">
            专项训练
          </h2>
          <span className="w-12 shrink-0" aria-hidden="true" />
        </div>
      {/* 专题列表（二级页）：分类 Tab + 进度摘要 + 筛选 + 双列卡片 */}
      {(() => {
        const isAntiTrapCleared = (id: string) =>
          Boolean(progress.antiTrapClears?.[id] || localClearedAntiTrapIds[id]);

        const antiTrapClearedCount = ANTI_TRAP_SCENARIOS.filter((item) => isAntiTrapCleared(item.id)).length;
        const tacticsMasteredCount = TACTIC_ENCYCLOPEDIA.filter((t) => Boolean(progress.masteredTactics?.[t.id])).length;
        const endgameClearedCount = ENDGAME_THEORY_LIST.filter((e) => Boolean(progress.endgameClears?.[e.id])).length;

        const filteredMistakes = sortedMistakes.filter((m) => {
          if (topicFilter === 'all') return true;
          if (topicFilter === 'due') return isDueMistake(m, nowTs);
          if (topicFilter === 'archived') return !isDueMistake(m, nowTs);
          return getMistakePhase(m.ply) === topicFilter;
        });

        // 防飞刀：未通关优先 → 开局回合由浅入深（第 3 → 4 → 5 → 6 回合）
        const filteredAntiTraps = ANTI_TRAP_SCENARIOS.filter((item) => {
          if (topicFilter === 'todo') return !isAntiTrapCleared(item.id);
          if (topicFilter === 'done') return isAntiTrapCleared(item.id);
          return true;
        }).sort((a, b) => {
          const aDone = Number(isAntiTrapCleared(a.id));
          const bDone = Number(isAntiTrapCleared(b.id));
          if (aDone !== bDone) return aDone - bDone;
          return extractOpeningRound(a.openingFamily) - extractOpeningRound(b.openingFamily);
        });

        // 杀法直觉：未掌握优先 → 杀招步数由浅入深（1 步杀 → 2 步杀）→ 经典原序
        const tacticBaseIndex = new Map(TACTIC_ENCYCLOPEDIA.map((t, i) => [t.id, i]));
        const filteredTactics = TACTIC_ENCYCLOPEDIA.filter((t) => {
          if (topicFilter === 'all') return true;
          if (topicFilter === 'todo') return !progress.masteredTactics?.[t.id];
          if (topicFilter === 'done') return Boolean(progress.masteredTactics?.[t.id]);
          return t.categoryLabel === topicFilter;
        }).sort((a, b) => {
          const aDone = Number(Boolean(progress.masteredTactics?.[a.id]));
          const bDone = Number(Boolean(progress.masteredTactics?.[b.id]));
          if (aDone !== bDone) return aDone - bDone;
          if (a.expectedSteps !== b.expectedSteps) return a.expectedSteps - b.expectedSteps;
          return (tacticBaseIndex.get(a.id) ?? 0) - (tacticBaseIndex.get(b.id) ?? 0);
        });

        // 残局赢棋：未通关优先 → 教学阶梯原序（兵卒 → 车类 → 马类 → 炮类 → 守和）
        const endgameBaseIndex = new Map(ENDGAME_THEORY_LIST.map((e, i) => [e.id, i]));
        const filteredEndgames = ENDGAME_THEORY_LIST.filter((e) => {
          if (topicFilter === 'all') return true;
          if (topicFilter === 'todo') return !progress.endgameClears?.[e.id];
          if (topicFilter === 'done') return Boolean(progress.endgameClears?.[e.id]);
          return e.categoryLabel === topicFilter;
        }).sort((a, b) => {
          const aDone = Number(Boolean(progress.endgameClears?.[a.id]));
          const bDone = Number(Boolean(progress.endgameClears?.[b.id]));
          if (aDone !== bDone) return aDone - bDone;
          return (endgameBaseIndex.get(a.id) ?? 0) - (endgameBaseIndex.get(b.id) ?? 0);
        });

        const antiTrapRemainingCount = Math.max(0, ANTI_TRAP_SCENARIOS.length - antiTrapClearedCount);
        const tacticsRemainingCount = Math.max(0, TACTIC_ENCYCLOPEDIA.length - tacticsMasteredCount);
        const endgameRemainingCount = Math.max(0, ENDGAME_THEORY_LIST.length - endgameClearedCount);

        const filterOptions: { id: string; label: string }[] =
          topicTab === 'mistakes'
            ? [
                { id: 'due', label: `待巩固(${dueMistakes.length})` },
                { id: 'archived', label: `已巩固(${archivedMistakes.length})` },
                { id: 'opening', label: '开局' },
                { id: 'middlegame', label: '中局' },
                { id: 'endgame', label: '残局' },
                { id: 'all', label: `全部(${sortedMistakes.length})` },
              ]
            : topicTab === 'antitrap'
            ? [
                { id: 'all', label: '全部' },
                { id: 'todo', label: `未通关(${antiTrapRemainingCount})` },
                { id: 'done', label: `已通关(${antiTrapClearedCount})` },
              ]
            : topicTab === 'tactics'
            ? [
                { id: 'all', label: '全部' },
                { id: 'todo', label: `未掌握(${tacticsRemainingCount})` },
                { id: 'done', label: `已掌握(${tacticsMasteredCount})` },
                { id: '车杀体系', label: '车杀' },
                { id: '马杀体系', label: '马杀' },
                { id: '炮杀体系', label: '炮杀' },
                { id: '兵将联合', label: '兵将' },
              ]
            : [
                { id: 'all', label: '全部' },
                { id: 'todo', label: `未通关(${endgameRemainingCount})` },
                { id: 'done', label: `已通关(${endgameClearedCount})` },
                { id: '兵卒残局', label: '兵卒' },
                { id: '车类残局', label: '车类' },
                { id: '马类残局', label: '马类' },
                { id: '炮类残局', label: '炮类' },
                { id: '守和定式', label: '守和' },
              ];

        const progressSummary =
          topicTab === 'mistakes'
            ? {
                label:
                  sortedMistakes.length === 0
                    ? '暂无错题记录'
                    : dueMistakes.length > 0
                    ? `待巩固 ${dueMistakes.length} · 已巩固 ${archivedMistakes.length}`
                    : `今日已清零（归档 ${archivedMistakes.length} 题）`,
                pct:
                  sortedMistakes.length === 0
                    ? 0
                    : Math.round((archivedMistakes.length / sortedMistakes.length) * 100),
                accent: dueMistakes.length > 0 ? 'var(--xq-accent-crimson)' : 'var(--xq-accent-jade)',
              }
            : topicTab === 'antitrap'
            ? {
                label: `防飞刀通关 ${antiTrapClearedCount} / ${ANTI_TRAP_SCENARIOS.length}`,
                pct: Math.round((antiTrapClearedCount / Math.max(1, ANTI_TRAP_SCENARIOS.length)) * 100),
                accent: 'var(--xq-accent-jade)',
              }
            : topicTab === 'tactics'
            ? {
                label: `杀法掌握 ${tacticsMasteredCount} / ${TACTIC_ENCYCLOPEDIA.length}`,
                pct: Math.round((tacticsMasteredCount / Math.max(1, TACTIC_ENCYCLOPEDIA.length)) * 100),
                accent: 'var(--xq-accent-jade)',
              }
            : {
                label: `残局通关 ${endgameClearedCount} / ${ENDGAME_THEORY_LIST.length}`,
                pct: Math.round((endgameClearedCount / Math.max(1, ENDGAME_THEORY_LIST.length)) * 100),
                accent: 'var(--xq-accent-jade)',
              };

        const currentTopicTasks: MicroPracticeTask[] =
          topicTab === 'mistakes'
            ? filteredMistakes.map(mistakeToTask)
            : topicTab === 'antitrap'
            ? filteredAntiTraps.map(antiTrapToTask)
            : topicTab === 'tactics'
            ? filteredTactics.map(tacticToTask)
            : filteredEndgames.map(endgameToTask);

        const quickBatchSize = Math.min(SESSION_BATCH_SIZE, currentTopicTasks.length);

        return (
          <section className="flex flex-col gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <SegmentedTabs<TopicTab>
                value={topicTab}
                onChange={handleSelectTopicTab}
                items={[
                  {
                    id: 'mistakes',
                    label:
                      dueMistakes.length > 0
                        ? `错题档案(${dueMistakes.length})`
                        : '错题档案',
                  },
                  { id: 'antitrap', label: '防飞刀' },
                  { id: 'tactics', label: '杀法直觉' },
                  { id: 'endgame', label: '残局赢棋' },
                ]}
              />
            </div>

            {/* 紧凑进度摘要 + 一键连刷主按钮 + 语义分类筛选条 */}
            <div className="px-0.5 py-1 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xs font-semibold xq-text-primary font-mono-tabular whitespace-nowrap">
                    {progressSummary.label}
                  </span>
                  <div
                    className="w-20 sm:w-28 h-1.5 rounded-full overflow-hidden shrink-0"
                    style={{ backgroundColor: 'var(--xq-bg-hover)' }}
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${progressSummary.pct}%`,
                        backgroundColor: progressSummary.accent,
                      }}
                    />
                  </div>
                </div>

                {currentTopicTasks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => launchMicroPractice(currentTopicTasks, 0)}
                    className="h-8 px-3 rounded-full xq-btn-primary text-xs font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer active:scale-[0.97] transition-transform"
                  >
                    <Play className="w-3.5 h-3.5 shrink-0" />
                    <span>继续特训 ({quickBatchSize}题)</span>
                  </button>
                )}
              </div>

              <div
                className="flex items-center gap-1 overflow-x-auto no-scrollbar"
                role="group"
                aria-label="专题分类筛选"
              >
                {filterOptions.map((opt) => {
                  const active = topicFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTopicFilter(opt.id);
                        setConfirmClearMastered(false);
                        setPendingDeleteMistakeId(null);
                      }}
                      className={`min-h-[36px] px-2.5 rounded-lg text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'xq-option-selected font-semibold'
                          : 'xq-text-secondary hover:bg-[var(--xq-bg-hover)] hover:text-[var(--xq-text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tab 1: 错题档案 */}
            {topicTab === 'mistakes' && (
              <>
                {sortedMistakes.length === 0 ? (
                  <div className="rounded-2xl xq-card p-6 text-center flex flex-col items-center gap-3">
                    <div className="text-[14px] font-semibold xq-text-primary">暂无错题记录</div>
                    <p className="text-[13px] xq-text-muted max-w-md mx-auto">
                      快测或复盘中发现的关键失误将自动收入这里。
                    </p>
                    <div className="flex items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={isCalibrated ? handleStartExam : () => setSubView('quick-test')}
                        className="min-h-[44px] px-4 rounded-xl xq-btn-primary text-xs font-bold whitespace-nowrap cursor-pointer"
                      >
                        {isCalibrated ? '打一盘实战评测' : '做 3 分钟快测采集'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectTopicTab('antitrap')}
                        className="min-h-[44px] px-4 rounded-xl xq-btn-secondary text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        先练防飞刀专题
                      </button>
                    </div>
                  </div>
                ) : filteredMistakes.length === 0 && topicFilter === 'due' ? (
                  <div className="rounded-2xl xq-card p-6 text-center flex flex-col items-center gap-3">
                    <div
                      className="inline-flex items-center justify-center gap-1.5 text-[14px] font-semibold"
                      style={{ color: 'var(--xq-accent-jade)' }}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>今日错题已全部巩固</span>
                    </div>
                    <p className="text-[13px] xq-text-muted max-w-md mx-auto font-mono-tabular">
                      {coolingMistakesCount > 0 && masteredMistakes.length > 0
                        ? `${coolingMistakesCount} 题已进入间隔复习，${masteredMistakes.length} 题满阶已掌握并归档。`
                        : masteredMistakes.length > 0
                        ? `共 ${masteredMistakes.length} 题已满阶掌握并自动归档，随时可在归档中回看。`
                        : `${coolingMistakesCount} 题已进入遗忘曲线间隔，到期后自动回到待巩固。`}
                    </p>
                    <div className="flex items-center justify-center gap-2.5 pt-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setTopicFilter('archived')}
                        className="min-h-[40px] px-3.5 rounded-xl xq-btn-secondary text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        查看已巩固归档 ({archivedMistakes.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectTopicTab('antitrap')}
                        className="min-h-[40px] px-3.5 rounded-xl xq-btn-secondary text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        去练防飞刀
                      </button>
                    </div>
                  </div>
                ) : filteredMistakes.length === 0 ? (
                  <div className="rounded-2xl xq-card p-6 text-center flex flex-col items-center gap-2.5">
                    <div className="text-xs xq-text-muted">当前筛选下暂无错题</div>
                    <button
                      type="button"
                      onClick={() => setTopicFilter(dueMistakes.length > 0 ? 'due' : 'all')}
                      className="min-h-[38px] px-3.5 rounded-xl xq-btn-secondary text-xs font-semibold cursor-pointer"
                    >
                      {dueMistakes.length > 0 ? '回到待巩固' : '查看全部错题'}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {/* 已巩固归档页头：清晰告知保留意义 + 安全二次确认一键清理已掌握 */}
                    {topicFilter === 'archived' &&
                      masteredMistakes.length > 0 &&
                      onClearMasteredMistakes && (
                        <div className="rounded-xl xq-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="xq-text-secondary">
                            已掌握{' '}
                            <span className="font-mono-tabular font-semibold xq-text-primary">
                              {masteredMistakes.length}
                            </span>{' '}
                            题（默认保留，用于开中残薄弱画像统计）
                          </span>
                          {confirmClearMastered ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmClearMastered(false)}
                                className="min-h-[34px] px-2.5 rounded-lg xq-btn-secondary text-xs cursor-pointer whitespace-nowrap"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onClearMasteredMistakes();
                                  setConfirmClearMastered(false);
                                }}
                                className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                                style={{
                                  backgroundColor: 'var(--xq-accent-crimson)',
                                  color: 'var(--xq-text-on-accent)',
                                }}
                              >
                                确认清理 ({masteredMistakes.length})
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmClearMastered(true)}
                              className="min-h-[34px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium xq-text-secondary hover:text-[var(--xq-accent-crimson)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>一键清理已掌握</span>
                            </button>
                          )}
                        </div>
                      )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {filteredMistakes.map((m, idx) => {
                        const isDue = isDueMistake(m, nowTs);
                        const isMastered = isMasteredMistake(m);
                        const box = m.reviewBox ?? (m.solved ? 1 : 0);
                        const phase = phaseLabels[getMistakePhase(m.ply)];
                        return (
                          <div
                            key={m.id}
                            className="rounded-xl xq-card px-3.5 py-3 flex items-center justify-between gap-2.5 hover:border-[var(--xq-border-strong)] transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => launchMicroPractice(filteredMistakes.map(mistakeToTask), idx)}
                              className="flex-1 min-w-0 flex flex-col items-stretch justify-center text-left cursor-pointer overflow-hidden"
                            >
                              <div className="flex items-center gap-2 min-w-0 w-full">
                                <span className="text-[14px] font-semibold xq-text-primary truncate min-w-0">
                                  {m.title || `第 ${m.ply} 手漏着`}
                                </span>
                                {isDue ? (
                                  <span
                                    className="text-xs font-semibold shrink-0"
                                    style={{ color: 'var(--xq-accent-crimson)' }}
                                  >
                                    待巩固
                                  </span>
                                ) : isMastered ? (
                                  <span
                                    className="inline-flex items-center gap-0.5 text-xs font-semibold shrink-0"
                                    style={{ color: 'var(--xq-accent-jade)' }}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    已掌握
                                  </span>
                                ) : (
                                  <span
                                    className="text-xs font-semibold font-mono-tabular shrink-0"
                                    style={{ color: 'var(--xq-accent-jade)' }}
                                  >
                                    巩固中 {box}/3 · {formatNextReviewHint(m, nowTs)}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 text-[12px] xq-text-muted font-mono-tabular truncate w-full">
                                {isDue ? (
                                  <>
                                    {phase} · 实着 {m.badMoveNotation} · 亏 {(m.lossCp / 100).toFixed(1)} 兵 · 待破招
                                  </>
                                ) : (
                                  <>
                                    {phase} · 实着 {m.badMoveNotation} → 正着 {m.bestMoveNotation} · 亏{' '}
                                    {(m.lossCp / 100).toFixed(1)} 兵
                                  </>
                                )}
                              </div>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onSendToAnalysis({
                                    baseFen: m.fen,
                                    movesIccs: [],
                                    title: m.title || '错题拆解',
                                  })
                                }
                                title="转入拆棋复盘深拆"
                                aria-label="转入拆棋复盘深拆"
                                className="min-w-[40px] min-h-[40px] rounded-lg xq-btn-secondary flex items-center justify-center cursor-pointer"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                              </button>
                              {pendingDeleteMistakeId === m.id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteMistake(m.id);
                                    setPendingDeleteMistakeId(null);
                                  }}
                                  aria-label="确认移出错题档案"
                                  className="min-h-[40px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                                  style={{
                                    backgroundColor: 'var(--xq-accent-crimson)',
                                    color: 'var(--xq-text-on-accent)',
                                  }}
                                >
                                  确认删？
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteMistakeId(m.id)}
                                  title="移出错题档案"
                                  aria-label="移出错题档案"
                                  className="min-w-[40px] min-h-[40px] rounded-lg xq-btn-secondary flex items-center justify-center xq-text-muted hover:text-[var(--xq-accent-crimson)] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Tab 2: 防飞刀（前 8 手避坑） */}
            {topicTab === 'antitrap' &&
              (filteredAntiTraps.length === 0 ? (
                <div
                  className="rounded-2xl border xq-elevated p-6 text-center flex flex-col items-center gap-2.5"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <div className="text-xs xq-text-muted">当前筛选下暂无防飞刀关卡</div>
                  <button
                    type="button"
                    onClick={() => setTopicFilter('all')}
                    className="min-h-[38px] px-3.5 rounded-xl xq-btn-secondary text-xs font-semibold cursor-pointer"
                  >
                    查看全部关卡
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredAntiTraps.map((item, idx) => {
                    const cleared = isAntiTrapCleared(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => launchMicroPractice(filteredAntiTraps.map(antiTrapToTask), idx)}
                        className="w-full rounded-xl xq-card px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:border-[var(--xq-border-strong)] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[14px] font-semibold xq-text-primary truncate">
                              {item.title}
                            </span>
                            {cleared && (
                              <span
                                className="inline-flex items-center gap-0.5 text-xs font-semibold shrink-0"
                                style={{ color: 'var(--xq-accent-jade)' }}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                已通关
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[12px] xq-text-muted truncate">
                            {item.openingFamily} · {item.trapName}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
                      </button>
                    );
                  })}
                </div>
              ))}

            {/* Tab 3: 杀法直觉 */}
            {topicTab === 'tactics' &&
              (filteredTactics.length === 0 ? (
                <div
                  className="rounded-2xl border xq-elevated p-6 text-center flex flex-col items-center gap-2.5"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <div className="text-xs xq-text-muted">
                    {topicFilter === 'done' ? '暂未掌握任何杀法，先去练一关吧' : '该分类下杀法已全部掌握'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTopicFilter('all')}
                    className="min-h-[38px] px-3.5 rounded-xl xq-btn-secondary text-xs font-semibold cursor-pointer"
                  >
                    查看全部杀法
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredTactics.map((t, idx) => {
                    const mastered = Boolean(progress.masteredTactics?.[t.id]);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => launchMicroPractice(filteredTactics.map(tacticToTask), idx)}
                        className="w-full rounded-xl xq-card px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:border-[var(--xq-border-strong)] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[14px] font-semibold xq-text-primary truncate">
                              {t.name}
                            </span>
                            {mastered && (
                              <span
                                className="inline-flex items-center gap-0.5 text-xs font-semibold shrink-0"
                                style={{ color: 'var(--xq-accent-jade)' }}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                已掌握
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[12px] xq-text-muted truncate">
                            {t.categoryLabel} · {t.expectedSteps} 步杀 · {t.mnemonic}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
                      </button>
                    );
                  })}
                </div>
              ))}

            {/* Tab 4: 残局赢棋 */}
            {topicTab === 'endgame' &&
              (filteredEndgames.length === 0 ? (
                <div
                  className="rounded-2xl border xq-elevated p-6 text-center flex flex-col items-center gap-2.5"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <div className="text-xs xq-text-muted">
                    {topicFilter === 'done' ? '暂未通关任何残局，先去练一关吧' : '该分类下残局已全部通关'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTopicFilter('all')}
                    className="min-h-[38px] px-3.5 rounded-xl xq-btn-secondary text-xs font-semibold cursor-pointer"
                  >
                    查看全部残局
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredEndgames.map((e, idx) => {
                    const cleared = Boolean(progress.endgameClears?.[e.id]);
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => launchMicroPractice(filteredEndgames.map(endgameToTask), idx)}
                        className="w-full rounded-xl xq-card px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:border-[var(--xq-border-strong)] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[14px] font-semibold xq-text-primary truncate">
                              {e.title}
                            </span>
                            {cleared && (
                              <span
                                className="inline-flex items-center gap-0.5 text-xs font-semibold shrink-0"
                                style={{ color: 'var(--xq-accent-jade)' }}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                已通关
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[12px] xq-text-muted truncate">
                            {e.categoryLabel} · {e.goalLabel} · {e.keyPrinciple}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
                      </button>
                    );
                  })}
                </div>
              ))}
          </section>
        );
      })()}
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-3 sm:gap-4 pb-4">
      {/* 1. 棋力中枢单卡（新老分态 + 段位与诊断合并 + 唯一焦点主按钮，释放移动端首屏空间给实用专题） */}
      {!isCalibrated ? (
        <section
          className="rounded-2xl xq-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 lg:gap-6"
          style={{ borderColor: 'var(--xq-selection-border)' }}
        >
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center justify-between lg:justify-start gap-2.5 text-[12px] font-semibold xq-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-gold)' }} />
                <span>棋力定级</span>
              </span>
              <span className="font-mono-tabular">5 题 · 约 3 分钟</span>
            </div>
            <h1 className="text-[24px] font-bold font-serif-sc xq-text-primary leading-tight">
              测一测当前棋力
            </h1>
            <p className="text-[13px] xq-text-secondary leading-relaxed">
              5 道实战题测出当前段位，找出开中残短板。
            </p>
          </div>

          <div className="grid grid-cols-[1.45fr_1fr] gap-2.5 shrink-0 lg:min-w-[310px]">
            <button
              type="button"
              onClick={() => setSubView('quick-test')}
              className="min-h-[46px] px-3.5 rounded-xl xq-btn-primary text-[14px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>开始 3 分钟快测</span>
            </button>
            <button
              type="button"
              onClick={onGoToPlay}
              className="min-h-[46px] px-3 rounded-xl xq-btn-secondary text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>直接下棋</span>
            </button>
          </div>
          {!isLoggedIn && (
            <div
              className="lg:col-span-2 flex items-center justify-between gap-2 pt-2.5 border-t text-[12px]"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <span className="xq-text-muted">已有账号？登录后自动恢复历史段位</span>
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="font-semibold hover:underline shrink-0 whitespace-nowrap cursor-pointer"
                style={{ color: 'var(--xq-accent-gold)' }}
              >
                立即登录
              </button>
            </div>
          )}
        </section>
      ) : (
        <section
          className="rounded-2xl xq-card p-4 sm:p-5 flex flex-col lg:grid lg:grid-cols-[1.15fr_1fr] lg:items-center gap-3 lg:gap-6"
          style={{ borderColor: 'var(--xq-selection-border)' }}
        >
          {/* 左/上：段位坐标 + 进度条 + 单行精简战绩 */}
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2 min-w-0">
                <h1 className="text-[24px] font-bold font-serif-sc xq-text-primary leading-tight truncate">
                  {rankInfo.current.name}
                </h1>
                {rankProfile.lastDelta !== null && rankProfile.lastDelta !== 0 && (
                  <span
                    className="text-[12px] font-bold font-mono-tabular shrink-0"
                    style={{
                      color:
                        rankProfile.lastDelta > 0
                          ? 'var(--xq-accent-jade)'
                          : 'var(--xq-accent-crimson)',
                    }}
                  >
                    {rankProfile.lastDelta > 0 ? `+${rankProfile.lastDelta}` : rankProfile.lastDelta}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1 font-mono-tabular shrink-0">
                <span
                  className="text-[24px] font-extrabold leading-none"
                  style={{ color: 'var(--xq-accent-gold)' }}
                >
                  {rankProfile.elo}
                </span>
                <span className="text-xs xq-text-muted">分</span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div
                className="w-full h-1.5 rounded-full overflow-hidden"
                style={{ backgroundColor: 'var(--xq-border-subtle)' }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${promotionTarget ? 100 : rankInfo.progressPct}%`,
                    backgroundColor: 'var(--xq-accent-gold)',
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[12px] xq-text-secondary font-mono-tabular">
                <span className="truncate">
                  {promotionTarget ? (
                    <span className="font-semibold" style={{ color: 'var(--xq-accent-gold)' }}>
                      已解锁「{promotionTarget.name}」晋级守关赛
                    </span>
                  ) : rankInfo.next ? (
                    `距 ${rankInfo.next.name} 差 ${rankInfo.pointsToNext} 分`
                  ) : (
                    '已达最高棋力段位'
                  )}
                </span>
                <span className="shrink-0 xq-text-muted">
                  {rankProfile.rankedGames > 0
                    ? rankProfile.rankedGames < PROVISIONAL_RATED_GAMES
                      ? `定位加速 ${rankProfile.rankedGames}/${PROVISIONAL_RATED_GAMES} 局`
                      : `胜率 ${winRatePct}% · ${rankProfile.rankedGames} 局`
                    : `定位加速 0/${PROVISIONAL_RATED_GAMES} 局`}
                </span>
              </div>
            </div>
          </div>

          {/* 右/下：仅在存在待巩固漏着时展示紧凑诊断条，清零后自动收起释放首屏空间 */}
          <div
            className={`lg:border-l lg:pl-6 flex flex-col gap-3 ${
              dueMistakes.length > 0 && weakness && weakness.totalMistakes > 0
                ? 'border-t pt-3 lg:border-t-0 lg:pt-0'
                : 'pt-0.5 lg:pt-0'
            }`}
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            {dueMistakes.length > 0 && weakness && weakness.totalMistakes > 0 && (
              <button
                type="button"
                onClick={handleJumpToDiagnosisMistakes}
                className="w-full min-h-[40px] -mx-1.5 px-1.5 py-1 rounded-xl text-left hover:bg-[var(--xq-bg-hover)] transition-colors flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="text-[12px] xq-text-primary font-medium truncate">
                  薄弱：{phaseLabels[weakness.weakestPhase]} ·{' '}
                  <span className="font-mono-tabular" style={{ color: 'var(--xq-accent-crimson)' }}>
                    均损 {weakness.avgLossPawns} 兵
                  </span>
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  <span
                    className="text-[12px] font-semibold font-mono-tabular whitespace-nowrap"
                    style={{ color: 'var(--xq-accent-crimson)' }}
                  >
                    待巩固 {dueMistakes.length}
                  </span>
                  <ChevronRight className="w-4 h-4 xq-text-muted" />
                </span>
              </button>
            )}

            {secondaryAction ? (
              <div className="grid grid-cols-[1.45fr_1fr] gap-2.5">
                <button
                  type="button"
                  onClick={primaryAction.onClick}
                  className="min-h-[46px] px-3.5 rounded-xl xq-btn-primary text-[14px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <PrimaryActionIcon className="w-4 h-4 shrink-0" />
                  <span>{primaryAction.label}</span>
                </button>
                <button
                  type="button"
                  onClick={secondaryAction.onClick}
                  className="min-h-[46px] px-3 rounded-xl xq-btn-secondary text-[13px] font-semibold inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
                >
                  <span>{secondaryAction.label}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="w-full min-h-[46px] px-4 rounded-xl xq-btn-primary text-[14px] font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <PrimaryActionIcon className="w-4 h-4 shrink-0" />
                <span>{primaryAction.label}</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* 2. 专项训练 2×2：首页只给入口与进度，列表下沉到二级页 */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-2 px-0.5">
          <h2 className="text-[15px] font-semibold xq-text-primary">专项训练</h2>
          <span className="text-xs xq-text-muted">每题约 3 分钟</span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {trainingTiles.map((tile) => {
            const TileIcon = tile.icon;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => openTopic(tile.id)}
                className="relative rounded-2xl xq-card p-3.5 min-h-[104px] flex flex-col items-stretch justify-between gap-2.5 text-left hover:border-[var(--xq-border-strong)] active:scale-[0.98] transition-[border-color,transform] duration-150 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--xq-selection-bg)' }}
                  >
                    <TileIcon className="w-4 h-4" style={{ color: 'var(--xq-accent-gold)' }} />
                  </span>
                  {tile.alert ? (
                    <span
                      aria-label={`${dueMistakes.length} 题待巩固`}
                      className="text-xs font-bold font-mono-tabular px-2 py-0.5 rounded-full whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: 'var(--xq-crimson-soft-bg)',
                        color: 'var(--xq-accent-crimson)',
                      }}
                    >
                      {dueMistakes.length} 题
                    </span>
                  ) : (
                    <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
                  )}
                </div>
                <div className="min-w-0 flex flex-col gap-1">
                  <span className="text-[14px] font-semibold xq-text-primary truncate">{tile.title}</span>
                  <span
                    className="text-xs font-mono-tabular truncate"
                    style={{ color: tile.alert ? 'var(--xq-accent-crimson)' : 'var(--xq-text-muted)' }}
                  >
                    {tile.meta}
                  </span>
                </div>
                <div
                  className="w-full h-[3px] rounded-full overflow-hidden"
                  style={{
                    backgroundColor: 'var(--xq-border-subtle)',
                    opacity: tile.pct > 0 ? 1 : 0.45,
                  }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${tile.pct}%`, backgroundColor: 'var(--xq-accent-jade)' }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 次级安静入口：结构化分组条（替代散落灰字，确保 44px 触控区与视觉边界） */}
      <div
        className={`rounded-2xl xq-surface border grid ${
          isCalibrated ? 'grid-cols-2' : 'grid-cols-1'
        } overflow-hidden text-xs font-medium xq-text-secondary`}
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        {isCalibrated && (
          <button
            type="button"
            onClick={() => setSubView('quick-test')}
            className="min-h-[44px] px-2 border-r inline-flex items-center justify-center gap-1.5 hover:bg-[var(--xq-bg-hover)] hover:text-[var(--xq-text-primary)] transition-colors whitespace-nowrap cursor-pointer"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            <Compass className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
            <span>棋力复测</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubView('onboarding')}
          className="min-h-[44px] px-2 inline-flex items-center justify-center gap-1.5 hover:bg-[var(--xq-bg-hover)] hover:text-[var(--xq-text-primary)] transition-colors whitespace-nowrap cursor-pointer"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <GraduationCap className="w-3.5 h-3.5 shrink-0" />
          <span>走法入门</span>
        </button>
      </div>
    </div>
  );
});
