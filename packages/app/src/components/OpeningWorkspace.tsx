import Taro from '@tarojs/taro';
import { showWeappToast } from '@/adapters/taroAdapter';
import { findSavedGameMatch, handleCanConsumeFeature, handleConsumeFeatureDetailed, openPointsInsufficientPrompt } from '@/store/appStore';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Award,
  BookMarked,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Compass,
  Cpu,
  GitBranch,
  GraduationCap,
  ListOrdered,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Monitor,
  MoreHorizontal,
  Play,
  QrCode,
  RotateCcw,
  Sparkles,
  Swords,
  Trash2,
} from 'lucide-react';
import { queryOpeningBookContinuations } from '@xiangqix/core/data/openingBook';
import { ALL_BUILTIN_REPERTOIRE_TREES } from '@xiangqix/core/data/proRepertoires';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import {
  AccountSessionState,
  Camp,
  EngineEvaluation,
  MistakePuzzleItem,
  MoveRecord,
  Piece,
  SavedGameItem,
  UserPreferences,
  UserProgress,
} from '@xiangqix/core';
import {
  detectOpeningDeviation,
  formatGameFingerprint,
  getFeatureQuotaInfo,
  restoreStudyBranchesFromPgn,
  serializeStudyBranchesToPgn,
} from '@xiangqix/core';
import { engineClient, extractMistakeCandidates } from '@/adapters/engineClient';
import { detectGameHighlights, pickReviewLandingPly, type ReviewLandingStrategy } from '@xiangqix/core';
import type { ThreeStepKillFrame } from '@/adapters/shareCardCanvas';
import { buildDuelShareUrl, encodeDuelToken } from '@xiangqix/core';
import {
  playGuidedSuccessSound,
  playInvalidTapSound,
  playWoodClackSound,
  speakXiangqiMove,
  stopSpeech,
  triggerHapticFeedback,
} from '@/adapters/soundEffects';
import { setKeepScreenOnCrossPlatform } from '@/adapters/platformBridge';
import {
  applyMoveOnBoard,
  BoardMatrix,
  computeCapturedAndMaterial,
  coordsToIccs,
  evaluateBoardEndState,
  formatChineseMove,
  getLegalMovesForSquare,
  iccsToCoords,
  isCampInCheck,
  parseFen,
  serializeFen,
  STANDARD_FEN,
} from '@xiangqix/core';
import { AnalysisPanel } from './AnalysisPanel';
import { CapturedPiecesBar } from './CapturedPiecesBar';
import {
  type LibraryLoadToStudyPayload,
  type LibraryShareTarget,
  type LibrarySourceTab,
} from './ChessLibraryPanel';
import { DesktopHandoffPayload } from './DesktopHandoffModal';
import { EvalBar } from './EvalBar';
import { OpeningVerticalEvalBar } from './opening/OpeningVerticalEvalBar';
import { OpeningAnalysisDock } from './opening/OpeningAnalysisDock';
import { OpeningBranchBar } from './opening/OpeningBranchBar';
import { OpeningMoveRibbon } from './opening/OpeningMoveRibbon';
import { OpeningMoreToolsSheet } from './opening/OpeningMoreToolsSheet';
import { OpeningOverlays } from './opening/OpeningOverlays';
import { OpeningDesktopStepBar, OpeningMobileStepBar } from './opening/OpeningStepControls';
import { SegmentedTabs } from './ui';
import { BoardArrow, XiangqiBoard } from '@/components/board/XiangqiBoard';

export interface StudyLoadPayload {
  id: number;
  baseFen: string;
  movesIccs: string[];
  pgnText?: string;
  currentPly?: number;
  flipped?: boolean;
  title?: string;
  redName?: string;
  blackName?: string;
  autoRunReview?: boolean;
  /** 实战玩家阵营（用于精准收录玩家失着与智能定位首处失着） */
  humanCamp?: Camp;
  /** 复盘完成后的智能停靠策略 */
  landingStrategy?: ReviewLandingStrategy;
  /** 实战终局已完成扫描的评级着法，免重复计算 */
  preAnalyzedMoves?: MoveRecord[];
}

interface OpeningWorkspaceProps {
  isActive?: boolean;
  prefs: UserPreferences;
  progress: UserProgress;
  accountSession?: AccountSessionState;
  isOnline?: boolean;
  studyLoad?: StudyLoadPayload | null;
  onConsumeStudyLoad?: () => void;
  onJumpToRepertoire?: (payload: {
    repertoireId: string;
    branchIndex: number;
    cursorPly: number;
  }) => void;
  onOpenRepertoireLibrary?: () => void;
  onAddMistakes?: (items: MistakePuzzleItem[]) => void;
  onSaveGame?: (payload: {
    title: string;
    source?: SavedGameItem['source'];
    baseFen: string;
    movesIccs: string[];
    redName: string;
    blackName: string;
    pgnText?: string;
    starred?: boolean;
    cloudCatalogId?: string;
    category?: SavedGameItem['category'];
    event?: string;
    result?: SavedGameItem['result'];
    folderId?: string;
  }) => void;
  onToggleStarSavedGame?: (id: string) => void;
  onRenameSavedGame?: (id: string, title: string) => void;
  onDeleteSavedGame?: (id: string) => void;
  onCreateFolder?: (name: string) => void;
  onDeleteFolder?: (folderId: string) => void;
  onAssignGameFolder?: (gameId: string, folderId: string | undefined) => void;
  onTriggerSync?: () => void;
  onOpenLogin?: () => void;
  onSendToPlay: (payload: {
    baseFen: string;
    movesIccs: string[];
    redName: string;
    blackName: string;
    opponentMode?: 'ai' | 'local-pvp';
    enableAnalysis?: boolean;
  }) => void;
  onOpenDesktopHandoff?: (payload: DesktopHandoffPayload) => void;
  onSyncHandoffProvider?: (getter: () => DesktopHandoffPayload) => void;
}

function reconstructMovesFromIccs(
  baseFen: string,
  movesIccs: string[],
  commentsByPly?: (string | undefined)[]
): MoveRecord[] {
  const initial = parseFen(baseFen);
  let curBoard = initial.board;
  let curTurn = initial.turn;
  const records: MoveRecord[] = [];

  for (let i = 0; i < movesIccs.length; i++) {
    const iccs = movesIccs[i];
    const c = iccsToCoords(iccs);
    if (!c) break;
    const movingPiece = curBoard[c.fromRow]?.[c.fromCol];
    if (!movingPiece) break;

    const notation = formatChineseMove(curBoard, c.fromRow, c.fromCol, c.toRow, c.toCol);
    const { nextBoard, captured } = applyMoveOnBoard(curBoard, c.fromRow, c.fromCol, c.toRow, c.toCol);
    const nextTurn: Camp = curTurn === 'red' ? 'black' : 'red';
    const isCheck = isCampInCheck(nextBoard, nextTurn);
    const fenAfter = serializeFen(nextBoard, nextTurn, Math.floor(i / 2) + 1);

    records.push({
      id: `study-mv-${i + 1}-${iccs}`,
      ply: i + 1,
      camp: curTurn,
      fromRow: c.fromRow,
      fromCol: c.fromCol,
      toRow: c.toRow,
      toCol: c.toCol,
      iccs,
      notation,
      captured,
      isCheck,
      fenAfter,
      comment: commentsByPly?.[i],
    });

    curBoard = nextBoard;
    curTurn = nextTurn;
  }

  return records;
}

interface StudyBranch {
  id: string;
  label: string;
  forkPly: number;
  moves: MoveRecord[];
}

export const OpeningWorkspace: React.FC<OpeningWorkspaceProps> = ({
  isActive = true,
  prefs,
  progress,
  accountSession,
  isOnline = true,
  studyLoad,
  onConsumeStudyLoad,
  onJumpToRepertoire,
  onOpenRepertoireLibrary,
  onAddMistakes,
  onSaveGame,
  onToggleStarSavedGame,
  onRenameSavedGame,
  onDeleteSavedGame,
  onCreateFolder,
  onDeleteFolder,
  onAssignGameFolder,
  onTriggerSync,
  onOpenLogin,
  onSendToPlay,
  onOpenDesktopHandoff,
  onSyncHandoffProvider,
}) => {
  // 拆棋复盘核心状态（支持无损多分支变着树推演）
  const [studyTitle, setStudyTitle] = useState<string>('自由拆棋与定式推演');
  const [redName, setRedName] = useState<string>('红方');
  const [blackName, setBlackName] = useState<string>('黑方');
  const [baseFen, setBaseFen] = useState<string>(STANDARD_FEN);
  const [branches, setBranches] = useState<StudyBranch[]>(() => [
    { id: 'main', label: '主变原谱', forkPly: 0, moves: [] },
  ]);
  const [activeBranchId, setActiveBranchId] = useState<string>('main');
  const [activePly, setActivePly] = useState<number>(0);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [analysisEnabled, setAnalysisEnabled] = useState<boolean>(true);
  const [selectedSquare, setSelectedSquare] = useState<{ row: number; col: number } | null>(null);

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === activeBranchId) || branches[0],
    [branches, activeBranchId]
  );
  const moves = activeBranch.moves;

  // 引擎实时分析与整局复盘状态
  const [evaluation, setEvaluation] = useState<EngineEvaluation | null>(null);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [isReviewing, setIsReviewing] = useState<boolean>(false);
  const [reviewProgress, setReviewProgress] = useState<{ completed: number; total: number } | null>(null);
  const [noticeText, setNoticeText] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState<boolean>(false);
  const [libraryModal, setLibraryModal] = useState<{ open: boolean; tab: LibrarySourceTab }>({
    open: false,
    tab: 'all',
  });
  const [libraryShareTarget, setLibraryShareTarget] = useState<LibraryShareTarget | null>(null);
  const [exportingKillPoster, setExportingKillPoster] = useState<boolean>(false);
  const [mobileSheetMode, setMobileSheetMode] = useState<'none' | 'analysis' | 'more'>('none');
  const [studyDockTab, setStudyDockTab] = useState<'engine' | 'review' | 'book'>('engine');
  const [commentEditorOpen, setCommentEditorOpen] = useState<boolean>(false);
  const [commentDraft, setCommentDraft] = useState<string>('');
  const ribbonRef = useRef<HTMLDivElement | null>(null);
  const activeRibbonChipRef = useRef<HTMLButtonElement | null>(null);
  const stepHoldDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepHoldIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stepHoldFiredRef = useRef(false);
  const movesLenRef = useRef(moves.length);
  movesLenRef.current = moves.length;
  const stopStepHold = () => {
    if (stepHoldDelayRef.current) {
      clearTimeout(stepHoldDelayRef.current);
      stepHoldDelayRef.current = null;
    }
    if (stepHoldIntervalRef.current) {
      clearInterval(stepHoldIntervalRef.current);
      stepHoldIntervalRef.current = null;
    }
  };
  const startStepHold = (delta: -1 | 1) => {
    stopStepHold();
    stopSpeech();
    stepHoldFiredRef.current = false;
    stepHoldDelayRef.current = setTimeout(() => {
      stepHoldIntervalRef.current = setInterval(() => {
        stepHoldFiredRef.current = true;
        setSelectedSquare(null);
        setActivePly((p) => {
          const next = delta < 0 ? Math.max(0, p - 1) : Math.min(movesLenRef.current, p + 1);
          if (next <= 0 || next >= movesLenRef.current) {
            stopStepHold();
          }
          return next;
        });
      }, 140);
    }, 350);
  };
  useEffect(() => {
    if (activePly <= 0 || activePly >= moves.length) {
      stopStepHold();
    }
  }, [activePly, moves.length]);
  useEffect(() => {
    const handleEnterBackground = () => {
      stopSpeech();
    };
    const onVis = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        handleEnterBackground();
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVis);
    }
    const hasAppHide = typeof Taro.onAppHide === 'function';
    if (hasAppHide) Taro.onAppHide(handleEnterBackground);
    return () => {
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVis);
      }
      if (hasAppHide && typeof Taro.offAppHide === 'function') {
        Taro.offAppHide(handleEnterBackground);
      }
      stopStepHold();
      stopSpeech();
      setKeepScreenOnCrossPlatform(false);
    };
  }, []);

  // 全盘引擎复盘期间保持屏幕常亮，避免手机息屏挂起 WASM Worker 导致复盘中断；
  // 切后台回前台后重新申请 Wake Lock（H5 浏览器切后台会自动释放）。
  useEffect(() => {
    setKeepScreenOnCrossPlatform(isReviewing);
    if (!isReviewing) return;
    const onVis = () => {
      if (typeof document === 'undefined') return;
      setKeepScreenOnCrossPlatform(!document.hidden && isReviewing);
    };
    const handleAppShow = () => {
      setKeepScreenOnCrossPlatform(true);
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVis);
    }
    const hasAppShow = typeof Taro.onAppShow === 'function';
    if (hasAppShow) Taro.onAppShow(handleAppShow);
    return () => {
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVis);
      }
      if (hasAppShow && typeof Taro.offAppShow === 'function') {
        Taro.offAppShow(handleAppShow);
      }
      setKeepScreenOnCrossPlatform(false);
    };
  }, [isReviewing]);

  // 切换棋局分支时清空上一分支残留播报
  useEffect(() => {
    stopSpeech();
  }, [activeBranchId]);

  const activeMove = activePly > 0 && activePly <= moves.length ? moves[activePly - 1] : null;

  useEffect(() => {
    setCommentDraft(activeMove?.comment || '');
  }, [activeBranchId, activePly, activeMove?.comment]);

  const handleSaveMoveComment = useCallback(
    (nextText: string) => {
      if (activePly <= 0) return;
      const trimmed = nextText.replace(/[{}]/g, ' ').trim();
      setBranches((prev) =>
        prev.map((b) => {
          if (b.id !== activeBranchId) return b;
          return {
            ...b,
            moves: b.moves.map((m, idx) =>
              idx === activePly - 1 ? { ...m, comment: trimmed || undefined } : m
            ),
          };
        })
      );
      setCommentEditorOpen(false);
    },
    [activeBranchId, activePly]
  );

  // 「在此手重练」交互状态（对标桌面版 GameReviewPanel 败着当场重练）
  const [retryMistake, setRetryMistake] = useState<{
    ply: number;
    playedIccs: string;
    playedNotation: string;
    bestMoveIccs: string;
    bestMoveNotation: string;
    status: 'prompt' | 'solved' | 'wrong';
    feedback: string;
  } | null>(null);

  const noticeTimerRef = useRef<number | null>(null);
  const showNotice = useCallback((msg: string) => {
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    setNoticeText(msg);
    if (process.env.TARO_ENV === 'weapp') {
      showWeappToast(msg, 2400);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNoticeText(null);
      noticeTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const [reviewFocusCamp, setReviewFocusCamp] = useState<Camp | undefined>(undefined);
  const [isExportingReport, setIsExportingReport] = useState(false);
  const userTouchedPlyDuringReviewRef = useRef(false);

  // 进入复盘/拆棋页后延后 350ms 预热 Worker 与 WASM/NNUE 权重，避免与小程序首屏渲染及图集解码争抢主线程
  useEffect(() => {
    const timer = window.setTimeout(() => {
      engineClient.warmup();
    }, 350);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  // 整局复盘执行函数（写入指定分支，支持智能停靠至玩家首个关键失着）
  const runFullReview = useCallback(
    async (
      targetBaseFen: string,
      targetMoves: MoveRecord[],
      targetBranchId = activeBranchId,
      opts?: {
        title?: string;
        focusCamp?: Camp;
        landingStrategy?: ReviewLandingStrategy;
        openReportOnFinish?: boolean;
        chargeQuota?: boolean;
      }
    ) => {
      if (targetMoves.length === 0) return;
      const effectiveTitle = opts?.title || studyTitle;
      const effectiveCamp = opts?.focusCamp ?? reviewFocusCamp;
      const strategy = opts?.landingStrategy ?? 'first-mistake';
      const gameFingerprint = opts?.chargeQuota
        ? formatGameFingerprint(
            targetBaseFen,
            targetMoves.map((m) => m.iccs)
          )
        : undefined;
      if (opts?.chargeQuota) {
        const preCheck = handleCanConsumeFeature({
          feature: 'game_review',
          gameFingerprint,
        });
        if (!preCheck.allowed) {
          openPointsInsufficientPrompt({
            feature: 'game_review',
            featureLabel: '全盘分析',
            cost: preCheck.cost,
            balance: preCheck.balance,
            onRetry: () => void runFullReview(targetBaseFen, targetMoves, targetBranchId, opts),
          });
          return;
        }
      }
      userTouchedPlyDuringReviewRef.current = false;

      setIsReviewing(true);
      setReviewProgress({ completed: 0, total: targetMoves.length + 1 });
      try {
        const reviewed = await engineClient.reviewGame(targetBaseFen, targetMoves, (completed, total) => {
          setReviewProgress({ completed, total });
        });
        if (opts?.chargeQuota) {
          const consumeRes = handleConsumeFeatureDetailed({
            feature: 'game_review',
            gameFingerprint,
            customTitle: '复盘页 · 全盘分析',
          });
          if (consumeRes.allowed && !consumeRes.alreadyUnlocked) {
            if (consumeRes.cost > 0) {
              showNotice(`全盘分析完成 · 已消耗 ${consumeRes.cost} 积分`);
            } else if (consumeRes.usedFreeQuota) {
              showNotice(`全盘分析完成 · 今日免费剩余 ${consumeRes.remainingFreeQuota} 次`);
            }
          }
        }
        setBranches((prev) =>
          prev.map((b) => {
            if (b.id !== targetBranchId) return b;
            return {
              ...b,
              moves: reviewed.map((rev, idx) => ({
                ...rev,
                comment: b.moves[idx]?.comment ?? rev.comment,
              })),
            };
          })
        );
        const errs = extractMistakeCandidates(targetBaseFen, reviewed, effectiveTitle, effectiveCamp);
        if (errs.length > 0 && onAddMistakes) {
          onAddMistakes(errs);
        }
        setStudyDockTab('review');
        if (
          opts?.openReportOnFinish &&
          (process.env.TARO_ENV === 'weapp' || (typeof window !== 'undefined' && window.innerWidth < 1024))
        ) {
          setMobileSheetMode('analysis');
        }

        const landing = pickReviewLandingPly(reviewed, effectiveCamp, strategy);
        if (!userTouchedPlyDuringReviewRef.current && strategy !== 'keep') {
          setSelectedSquare(null);
          setActivePly(landing.ply);
        }

        if (landing.targetMove && (landing.reason === 'first-blunder' || landing.reason === 'first-mistake')) {
          showNotice(
            `复盘完成 · 已定位至第 ${landing.targetMove.ply} 手关键失着前（共收录 ${errs.length} 处至「错题档案」）`
          );
        } else if (errs.length > 0) {
          showNotice(`整局深算完成 · 发现 ${errs.length} 处关键失误（已收录至「错题档案」）`);
        } else {
          showNotice('整局扫描完成 · 本局发挥稳健，未见明显大漏');
        }
      } catch {
        showNotice('本地复盘引擎繁忙，请稍后重试');
      } finally {
        setIsReviewing(false);
        setReviewProgress(null);
      }
    },
    [activeBranchId, studyTitle, reviewFocusCamp, onAddMistakes, showNotice, progress.pointsWallet]
  );

  // 统一棋谱载荷还原（用于外部转入、#share= 直链以及顶部棋谱库一键载入）
  const applyStudyPayload = useCallback(
    (payload: {
      baseFen: string;
      movesIccs: string[];
      pgnText?: string;
      currentPly?: number;
      flipped?: boolean;
      title?: string;
      redName?: string;
      blackName?: string;
      autoRunReview?: boolean;
      humanCamp?: Camp;
      landingStrategy?: ReviewLandingStrategy;
      preAnalyzedMoves?: MoveRecord[];
    }) => {
      const restoredTree = payload.pgnText ? restoreStudyBranchesFromPgn(payload.pgnText) : null;
      const cleanFen = restoredTree?.baseFen || payload.baseFen || STANDARD_FEN;

      let nextBranches: StudyBranch[];
      if (restoredTree && restoredTree.branches.length > 0) {
        nextBranches = restoredTree.branches.map((br) => ({
          id: br.id,
          label: br.label,
          forkPly: br.forkPly,
          moves: reconstructMovesFromIccs(
            cleanFen,
            br.moves.map((m) => m.iccs),
            br.moves.map((m) => m.comment)
          ),
        }));
      } else if (
        payload.preAnalyzedMoves &&
        payload.preAnalyzedMoves.length === (payload.movesIccs || []).length &&
        payload.preAnalyzedMoves.length > 0
      ) {
        nextBranches = [{ id: 'main', label: '主变原谱', forkPly: 0, moves: payload.preAnalyzedMoves }];
      } else {
        const reconstructed = reconstructMovesFromIccs(cleanFen, payload.movesIccs || []);
        nextBranches = [{ id: 'main', label: '主变原谱', forkPly: 0, moves: reconstructed }];
      }

      const mainMoves = nextBranches[0]?.moves || [];
      const hasPreAnalysis =
        mainMoves.length > 0 && mainMoves.some((m) => m.quality !== undefined);
      const nextTitle =
        payload.title ||
        restoredTree?.title ||
        (mainMoves.length > 0 ? '实战复盘与深度拆解' : '自摆局面拆解');
      const strategy: ReviewLandingStrategy =
        payload.landingStrategy ?? (payload.autoRunReview !== false ? 'first-mistake' : 'keep');

      let targetPly =
        typeof payload.currentPly === 'number'
          ? Math.max(0, Math.min(mainMoves.length, payload.currentPly))
          : mainMoves.length;
      if (hasPreAnalysis && strategy !== 'keep') {
        const landing = pickReviewLandingPly(mainMoves, payload.humanCamp, strategy);
        targetPly = landing.ply;
      }

      setBaseFen(cleanFen);
      setBranches(nextBranches);
      setActiveBranchId(nextBranches[0]?.id || 'main');
      setActivePly(targetPly);
      setFlipped(Boolean(payload.flipped));
      setStudyTitle(nextTitle);
      setReviewFocusCamp(payload.humanCamp);
      setRedName(payload.redName || restoredTree?.redName || '红方');
      setBlackName(payload.blackName || restoredTree?.blackName || '黑方');
      setSelectedSquare(null);
      setRetryMistake(null);
      setCommentEditorOpen(false);
      setAnalysisEnabled(true);

      if (hasPreAnalysis) {
        setStudyDockTab('review');
        const landing = pickReviewLandingPly(mainMoves, payload.humanCamp, strategy);
        if (landing.targetMove && (landing.reason === 'first-blunder' || landing.reason === 'first-mistake')) {
          showNotice(`已载入复盘 · 自动定位至第 ${landing.targetMove.ply} 手关键失着前`);
        }
      } else if (payload.autoRunReview !== false && mainMoves.length >= 2) {
        void runFullReview(cleanFen, mainMoves, nextBranches[0]?.id || 'main', {
          title: nextTitle,
          focusCamp: payload.humanCamp,
          landingStrategy: strategy,
          chargeQuota: true,
        });
      }
    },
    [runFullReview, showNotice]
  );

  // 接收来自「实战对弈 / 专项特训 / 摆盘 / #share= 直链」转入的棋局载荷（支持多分支与批注无损还原）
  const lastStudyLoadIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!studyLoad || studyLoad.id === lastStudyLoadIdRef.current) return;
    lastStudyLoadIdRef.current = studyLoad.id;
    applyStudyPayload(studyLoad);
    onConsumeStudyLoad?.();
  }, [studyLoad, onConsumeStudyLoad, applyStudyPayload]);

  const handleLoadFromLibrary = useCallback(
    (payload: LibraryLoadToStudyPayload) => {
      applyStudyPayload(payload);
      setLibraryModal((prev) => ({ ...prev, open: false }));
      showNotice(`已载入「${payload.title}」`);
    },
    [applyStudyPayload, showNotice]
  );

  // 计算当前游标手数对应的盘面、轮走方、子力差与终局状态
  const currentPosition = useMemo(() => {
    const initial = parseFen(baseFen);
    if (activePly === 0 || moves.length === 0) {
      const material = computeCapturedAndMaterial(initial.board, []);
      const endState = evaluateBoardEndState(initial.board, initial.turn, 0);
      const inCheckCamp = isCampInCheck(initial.board, initial.turn) ? initial.turn : null;
      return {
        board: initial.board,
        turn: initial.turn,
        fen: baseFen,
        lastMove: null,
        material,
        endState,
        inCheckCamp,
      };
    }
    const targetIdx = Math.min(activePly, moves.length) - 1;
    const targetMove = moves[targetIdx];
    const parsed = parseFen(targetMove.fenAfter);
    const material = computeCapturedAndMaterial(parsed.board, moves.slice(0, targetIdx + 1));
    const endState = evaluateBoardEndState(parsed.board, parsed.turn, 0);
    const inCheckCamp = isCampInCheck(parsed.board, parsed.turn) ? parsed.turn : null;
    return {
      board: parsed.board,
      turn: parsed.turn,
      fen: targetMove.fenAfter,
      lastMove: {
        fromRow: targetMove.fromRow,
        fromCol: targetMove.fromCol,
        toRow: targetMove.toRow,
        toCol: targetMove.toCol,
      },
      material,
      endState,
      inCheckCamp,
    };
  }, [baseFen, moves, activePly]);

  const initialAnalysisSettledRef = useRef(false);

  // 实时触发本地引擎分析当前盘面（首帧让出 320ms 给棋盘与图集渲染，后续滑谱保持 75ms 防抖）
  useEffect(() => {
    if (!isActive) return;
    if (!analysisEnabled) {
      setEvaluation(null);
      setIsEvaluating(false);
      return;
    }
    let cancelled = false;
    setIsEvaluating(true);
    const delayMs = initialAnalysisSettledRef.current ? 75 : 320;
    const timer = window.setTimeout(() => {
      initialAnalysisSettledRef.current = true;
      engineClient
        .analyze(currentPosition.fen, { maxDepth: 4, timeLimitMs: 360, multiPv: 3 })
        .then((res) => {
          if (!cancelled) {
            setEvaluation(res);
            setIsEvaluating(false);
          }
        })
        .catch(() => {
          if (!cancelled) setIsEvaluating(false);
        });
    }, delayMs);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isActive, analysisEnabled, currentPosition.fen]);

  // 当前已走 ICCS 序列（截至 activePly）
  const activeMovesIccs = useMemo(
    () => moves.slice(0, activePly).map((m) => m.iccs),
    [moves, activePly]
  );

  // 实时定式查询（O(1) 匹配当前盘面开局与下一手定式候选）
  const bookLookup = useMemo(() => {
    if (baseFen !== STANDARD_FEN) {
      return { currentOpening: null, continuations: [] };
    }
    return queryOpeningBookContinuations(activeMovesIccs);
  }, [baseFen, activeMovesIccs]);

  // 自动检测整局开局脱谱点（比对内置 12 套 + 用户自建开局库）
  const allRepertoires = useMemo(
    () => [...(progress.customRepertoires || []), ...ALL_BUILTIN_REPERTOIRE_TREES],
    [progress.customRepertoires]
  );

  const openingDeviation = useMemo(() => {
    if (baseFen !== STANDARD_FEN || moves.length < 3) return null;
    return detectOpeningDeviation({
      baseFen,
      moves,
      repertoires: allRepertoires,
    });
  }, [baseFen, moves, allRepertoires]);

  // 高光时刻与已存错题 ID 集合
  const highlights = useMemo(
    () => detectGameHighlights(moves, currentPosition.endState),
    [moves, currentPosition.endState]
  );

  const savedMistakeIds = useMemo(() => {
    const s = new Set<string>();
    for (const item of progress.mistakeBook || []) {
      s.add(`${item.ply}-${item.badMoveIccs}`);
    }
    return s;
  }, [progress.mistakeBook]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare) return [];
    const p = currentPosition.board[selectedSquare.row]?.[selectedSquare.col];
    if (!p || p.camp !== currentPosition.turn) return [];
    return getLegalMovesForSquare(currentPosition.board, selectedSquare.row, selectedSquare.col);
  }, [selectedSquare, currentPosition.board, currentPosition.turn]);

  // 棋盘箭头：失着即练时叠画实着(红虚线)与正着(翠玉绿)；常规拆棋画主变最佳与威胁
  const boardArrows = useMemo<BoardArrow[]>(() => {
    if (retryMistake && retryMistake.status !== 'solved') {
      const list: BoardArrow[] = [];
      if (retryMistake.playedIccs) {
        list.push({
          iccs: retryMistake.playedIccs,
          color: '#A62E28',
          dashed: true,
          label: '实着',
        });
      }
      if (retryMistake.status === 'wrong' && retryMistake.bestMoveIccs) {
        list.push({
          iccs: retryMistake.bestMoveIccs,
          color: '#226E50',
          label: '正着',
        });
      }
      return list;
    }
    const upcomingMove = moves[activePly];
    if (
      upcomingMove &&
      (upcomingMove.quality === 'mistake' || upcomingMove.quality === 'blunder') &&
      upcomingMove.bestMoveIccs &&
      upcomingMove.bestMoveIccs !== upcomingMove.iccs
    ) {
      return [
        {
          iccs: upcomingMove.iccs,
          color: '#A62E28',
          dashed: true,
          label: '实着',
        },
        {
          iccs: upcomingMove.bestMoveIccs,
          color: '#226E50',
          label: '正着',
        },
      ];
    }
    if (!analysisEnabled || !evaluation) return [];
    const list: BoardArrow[] = [];
    if (evaluation.bestMoveIccs) {
      list.push({
        iccs: evaluation.bestMoveIccs,
        color: '#226E50',
        label: '荐',
      });
    }
    if (evaluation.threatMoveIccs) {
      list.push({
        iccs: evaluation.threatMoveIccs,
        color: '#A62E28',
        dashed: true,
        label: '胁',
      });
    }
    return list;
  }, [analysisEnabled, evaluation, retryMistake, moves, activePly]);

  // 自动将着法丝带滚动至当前步居中
  useEffect(() => {
    const chip = activeRibbonChipRef.current;
    if (chip && typeof chip.scrollIntoView === 'function') {
      chip.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activePly, activeBranchId]);

  // 打包「传桌面深拆」无损载荷并同步给顶栏入口
  const buildHandoffPayload = useCallback((): DesktopHandoffPayload => {
    const resolvedTitle =
      studyTitle === '自由拆棋与定式推演' && bookLookup.currentOpening
        ? `拆棋 · ${bookLookup.currentOpening.name}`
        : studyTitle;
    const annotationCount = branches.reduce(
      (sum, br) => sum + br.moves.filter((m) => Boolean(m.comment && m.comment.trim())).length,
      0
    );
    return {
      title: resolvedTitle,
      baseFen,
      currentFen: currentPosition.fen,
      movesIccs: moves.map((m) => m.iccs),
      currentPly: activePly,
      flipped,
      redName,
      blackName,
      branchCount: branches.length,
      annotationCount,
      pgnText: serializeStudyBranchesToPgn({
        title: resolvedTitle,
        redName,
        blackName,
        baseFen,
        branches,
      }),
    };
  }, [studyTitle, bookLookup.currentOpening, branches, baseFen, currentPosition.fen, moves, activePly, flipped, redName, blackName]);

  useEffect(() => {
    onSyncHandoffProvider?.(buildHandoffPayload);
  }, [onSyncHandoffProvider, buildHandoffPayload]);

  // 在当前盘面执行一步着法（若与主线下一手相同则直接前进一步，否则从当前手数分叉推演）
  const executeMoveIccs = useCallback(
    (iccs: string) => {
      const c = iccsToCoords(iccs);
      if (!c) return;
      const piece = currentPosition.board[c.fromRow]?.[c.fromCol];
      if (!piece || piece.camp !== currentPosition.turn) return;

      // 若正处于「在此手重练」状态，先校验是否走中正着
      if (retryMistake && retryMistake.status !== 'solved') {
        if (iccs === retryMistake.bestMoveIccs) {
          playGuidedSuccessSound(prefs.soundEnabled);
          triggerHapticFeedback('mate', prefs.hapticsEnabled);
          setRetryMistake({
            ...retryMistake,
            status: 'solved',
            feedback: `好棋！成功走出正着「${retryMistake.bestMoveNotation}」，化解了实战中的失误。`,
          });
        } else {
          playInvalidTapSound(prefs.soundEnabled);
          triggerHapticFeedback('invalid', prefs.hapticsEnabled);
          setRetryMistake({
            ...retryMistake,
            status: 'wrong',
            feedback: `此手并非最佳解，提示：请寻找「${retryMistake.bestMoveNotation}」`,
          });
          setSelectedSquare(null);
          return;
        }
      }

      // 如果恰好等于原谱下一手，直接前进游标，保留原谱后续复盘数据
      if (activePly < moves.length && moves[activePly].iccs === iccs) {
        const nextMove = moves[activePly];
        setActivePly(activePly + 1);
        setSelectedSquare(null);
        playWoodClackSound(c.toRow, c.toCol, {
          isCapture: !!nextMove.captured,
          isCheck: nextMove.isCheck,
          enabled: prefs.soundEnabled,
        });
        speakXiangqiMove(nextMove.notation, {
          isCapture: !!nextMove.captured,
          isCheck: nextMove.isCheck,
          enabled: prefs.voiceEnabled,
        });
        triggerHapticFeedback(
          nextMove.isCheck ? 'check' : nextMove.captured ? 'capture' : 'move',
          prefs.hapticsEnabled
        );
        return;
      }

      // 如果处于当前路线末尾，直接续写当前路线；若在半途走出异着，自动无损派生/切换分支变着树，绝不覆盖主线复盘！
      const notation = formatChineseMove(currentPosition.board, c.fromRow, c.fromCol, c.toRow, c.toCol);
      const { nextBoard, captured } = applyMoveOnBoard(
        currentPosition.board,
        c.fromRow,
        c.fromCol,
        c.toRow,
        c.toCol
      );
      const nextTurn: Camp = currentPosition.turn === 'red' ? 'black' : 'red';
      const isCheck = isCampInCheck(nextBoard, nextTurn);
      const nextPly = activePly + 1;
      const fenAfter = serializeFen(nextBoard, nextTurn, Math.floor(nextPly / 2) + 1);

      const newRecord: MoveRecord = {
        id: `study-mv-${Date.now()}-${nextPly}`,
        ply: nextPly,
        camp: currentPosition.turn,
        fromRow: c.fromRow,
        fromCol: c.fromCol,
        toRow: c.toRow,
        toCol: c.toCol,
        iccs,
        notation,
        captured,
        isCheck,
        fenAfter,
      };

      if (activePly === moves.length) {
        setBranches((prev) =>
          prev.map((b) => (b.id === activeBranchId ? { ...b, moves: [...b.moves, newRecord] } : b))
        );
      } else {
        const prefixIccs = moves
          .slice(0, activePly)
          .map((m) => m.iccs)
          .join(',');
        const existingMatch = branches.find((b) => {
          if (b.moves.length <= activePly) return false;
          const bPrefix = b.moves
            .slice(0, activePly)
            .map((m) => m.iccs)
            .join(',');
          return bPrefix === prefixIccs && b.moves[activePly]?.iccs === iccs;
        });

        if (existingMatch) {
          setActiveBranchId(existingMatch.id);
        } else {
          const newBranchId = `var-${Date.now()}`;
          const varIndex = branches.filter((b) => b.id !== 'main').length + 1;
          const newBranch: StudyBranch = {
            id: newBranchId,
            label: `变${varIndex} · 第${nextPly}手${notation}`,
            forkPly: activePly,
            moves: [...moves.slice(0, activePly), newRecord],
          };
          setBranches((prev) => [...prev, newBranch].slice(0, 9));
          setActiveBranchId(newBranchId);
          showNotice(`已从第 ${nextPly} 手新建「${newBranch.label}」，主变原谱完整保留`);
        }
      }

      setActivePly(nextPly);
      setSelectedSquare(null);
      playWoodClackSound(c.toRow, c.toCol, {
        isCapture: !!captured,
        isCheck,
        enabled: prefs.soundEnabled,
      });
      speakXiangqiMove(notation, {
        isCapture: !!captured,
        isCheck,
        enabled: prefs.voiceEnabled,
      });
      triggerHapticFeedback(isCheck ? 'check' : captured ? 'capture' : 'move', prefs.hapticsEnabled);
    },
    [
      currentPosition.board,
      currentPosition.turn,
      activePly,
      moves,
      branches,
      activeBranchId,
      retryMistake,
      prefs.soundEnabled,
      prefs.voiceEnabled,
      prefs.hapticsEnabled,
      showNotice,
    ]
  );

  const canDragStudyPiece = useCallback(
    (piece: Piece) => piece.camp === currentPosition.turn && currentPosition.endState === null,
    [currentPosition.turn, currentPosition.endState]
  );

  const getLegalTargetsForStudyDrag = useCallback(
    (row: number, col: number) => getLegalMovesForSquare(currentPosition.board, row, col),
    [currentPosition.board]
  );

  const handleStudyDropMove = useCallback(
    (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
      executeMoveIccs(coordsToIccs(fromRow, fromCol, toRow, toCol));
    },
    [executeMoveIccs]
  );

  const handleBoardSquareClick = useCallback(
    (row: number, col: number) => {
      const clicked = currentPosition.board[row]?.[col];
      if (selectedSquare) {
        if (selectedSquare.row === row && selectedSquare.col === col) {
          setSelectedSquare(null);
          return;
        }
        if (legalTargets.some((t) => t.toRow === row && t.toCol === col)) {
          executeMoveIccs(coordsToIccs(selectedSquare.row, selectedSquare.col, row, col));
          return;
        }
      }
      if (clicked && clicked.camp === currentPosition.turn) {
        setSelectedSquare({ row, col });
      } else {
        setSelectedSquare(null);
      }
    },
    [currentPosition.board, currentPosition.turn, selectedSquare, legalTargets, executeMoveIccs]
  );

  const handleBoardSwipeStep = useCallback(
    (dir: 'prev' | 'next') => {
      setSelectedSquare(null);
      if (dir === 'prev') {
        setActivePly((p) => Math.max(0, p - 1));
      } else {
        setActivePly((p) => Math.min(moves.length, p + 1));
      }
    },
    [moves.length]
  );

  const handlePromoteCurrentBranch = useCallback(() => {
    if (activeBranchId === 'main') return;
    setBranches((prev) => {
      const current = prev.find((b) => b.id === activeBranchId);
      const oldMain = prev.find((b) => b.id === 'main');
      if (!current || !oldMain) return prev;
      const others = prev.filter((b) => b.id !== activeBranchId && b.id !== 'main');
      const archivedOldMain: StudyBranch = {
        id: `var-prev-${Date.now()}`,
        label: `原谱备份 (${oldMain.moves.length}手)`,
        forkPly: current.forkPly,
        moves: oldMain.moves,
      };
      return [{ id: 'main', label: '主变原谱', forkPly: 0, moves: current.moves }, archivedOldMain, ...others].slice(
        0,
        9
      );
    });
    setActiveBranchId('main');
    showNotice('已将当前推演分支升为主变');
  }, [activeBranchId, showNotice]);

  const handleDeleteCurrentBranch = useCallback(() => {
    if (activeBranchId === 'main') return;
    const fork = activeBranch.forkPly;
    setBranches((prev) => prev.filter((b) => b.id !== activeBranchId));
    setActiveBranchId('main');
    setActivePly((cur) => Math.min(cur, fork));
    setSelectedSquare(null);
    showNotice('已移除该分支并回到分叉点');
  }, [activeBranchId, activeBranch.forkPly, showNotice]);

  // 开启败着「在此手重练」
  const handleStartRetryMistake = useCallback(
    (m: MoveRecord) => {
      if (!m.bestMoveIccs) return;
      const targetPly = Math.max(0, m.ply - 1);
      // 若当前处于其他分支且该分支不包含此失着，切回主变原谱以保证局面与提示一致
      const mainMoves = branches.find((b) => b.id === 'main')?.moves || moves;
      const useMain = activeBranchId !== 'main' && moves[m.ply - 1]?.id !== m.id;
      const sourceMoves = useMain ? mainMoves : moves;
      const prevFen = targetPly === 0 ? baseFen : sourceMoves[targetPly - 1]?.fenAfter || baseFen;
      const parsed = parseFen(prevFen);
      const c = iccsToCoords(m.bestMoveIccs);
      const piece = c ? parsed.board[c.fromRow]?.[c.fromCol] : null;
      const isLegalBest =
        !!c &&
        !!piece &&
        piece.camp === parsed.turn &&
        getLegalMovesForSquare(parsed.board, c.fromRow, c.fromCol).some(
          (mv) => mv.toRow === c.toRow && mv.toCol === c.toCol
        );
      if (!isLegalBest) {
        showNotice('该手正着提示与当前局面不匹配，已跳过');
        return;
      }
      const verifiedBestNotation = formatChineseMove(
        parsed.board,
        c.fromRow,
        c.fromCol,
        c.toRow,
        c.toCol
      );

      if (useMain) {
        setActiveBranchId('main');
      }
      setActivePly(targetPly);
      setSelectedSquare(null);
      setRetryMistake({
        ply: m.ply,
        playedIccs: m.iccs,
        playedNotation: m.notation,
        bestMoveIccs: m.bestMoveIccs,
        bestMoveNotation: verifiedBestNotation || m.bestMoveNotation || m.bestMoveIccs,
        status: 'prompt',
        feedback: `第 ${m.ply} 手实战走出了「${m.notation}」，请在棋盘上直接走出更优正着！`,
      });
    },
    [activeBranchId, baseFen, branches, moves, showNotice]
  );

  // 若用户主动切换了手数（上步/下步/棋谱条跳转），自动退出未完成的失着即练，避免提示与当前盘面错位
  useEffect(() => {
    if (retryMistake && retryMistake.status !== 'solved' && activePly !== Math.max(0, retryMistake.ply - 1)) {
      setRetryMistake(null);
    }
  }, [activePly, retryMistake]);

  // 一键「试演正着」：无损创建/切入正着变例分支并自动走出一手正着，主变原谱完整保留
  const handleTryBestMoveVariation = useCallback(
    (m: MoveRecord) => {
      if (!m.bestMoveIccs) return;
      const targetPly = Math.max(0, m.ply - 1);
      const c = iccsToCoords(m.bestMoveIccs);
      if (!c) return;
      const prevFen = targetPly === 0 ? baseFen : moves[targetPly - 1]?.fenAfter || baseFen;
      const parsed = parseFen(prevFen);
      const movingPiece = parsed.board[c.fromRow]?.[c.fromCol];
      if (!movingPiece || movingPiece.camp !== parsed.turn) return;

      const notation = formatChineseMove(parsed.board, c.fromRow, c.fromCol, c.toRow, c.toCol);
      const { nextBoard, captured } = applyMoveOnBoard(
        parsed.board,
        c.fromRow,
        c.fromCol,
        c.toRow,
        c.toCol
      );
      const nextTurn: Camp = parsed.turn === 'red' ? 'black' : 'red';
      const isCheck = isCampInCheck(nextBoard, nextTurn);
      const nextPly = targetPly + 1;
      const fenAfter = serializeFen(nextBoard, nextTurn, Math.floor(nextPly / 2) + 1);

      const prefixIccs = moves
        .slice(0, targetPly)
        .map((mv) => mv.iccs)
        .join(',');
      const existingMatch = branches.find((b) => {
        if (b.moves.length <= targetPly) return false;
        const bPrefix = b.moves
          .slice(0, targetPly)
          .map((mv) => mv.iccs)
          .join(',');
        return bPrefix === prefixIccs && b.moves[targetPly]?.iccs === m.bestMoveIccs;
      });

      if (existingMatch) {
        setActiveBranchId(existingMatch.id);
      } else {
        const newRecord: MoveRecord = {
          id: `study-best-${Date.now()}-${nextPly}`,
          ply: nextPly,
          camp: parsed.turn,
          fromRow: c.fromRow,
          fromCol: c.fromCol,
          toRow: c.toRow,
          toCol: c.toCol,
          iccs: m.bestMoveIccs,
          notation,
          captured,
          isCheck,
          fenAfter,
        };
        const newBranchId = `var-best-${Date.now()}`;
        const newBranch: StudyBranch = {
          id: newBranchId,
          label: `正着 · 第${nextPly}手${notation}`,
          forkPly: targetPly,
          moves: [...moves.slice(0, targetPly), newRecord],
        };
        setBranches((prev) => [...prev, newBranch].slice(0, 9));
        setActiveBranchId(newBranchId);
      }

      setRetryMistake(null);
      setSelectedSquare(null);
      setActivePly(nextPly);
      playWoodClackSound(c.toRow, c.toCol, {
        isCapture: !!captured,
        isCheck,
        enabled: prefs.soundEnabled,
      });
      speakXiangqiMove(notation, {
        isCapture: !!captured,
        isCheck,
        enabled: prefs.voiceEnabled,
      });
      triggerHapticFeedback(isCheck ? 'check' : captured ? 'capture' : 'move', prefs.hapticsEnabled);
      showNotice(`已切入正着变例「${notation}」，可继续拆演或一键切回主变原谱`);
    },
    [baseFen, moves, branches, prefs.soundEnabled, prefs.voiceEnabled, prefs.hapticsEnabled, showNotice]
  );

  // 收入单道或全部错题
  const handleCollectAllMistakes = useCallback(() => {
    if (!onAddMistakes) return;
    const items = extractMistakeCandidates(baseFen, moves, studyTitle, reviewFocusCamp);
    if (items.length === 0) {
      showNotice('当前棋谱暂无可收录的关键失误');
      return;
    }
    onAddMistakes(items);
    showNotice(`已将 ${items.length} 道失误收入「错题档案」`);
  }, [baseFen, moves, studyTitle, reviewFocusCamp, onAddMistakes, showNotice]);

  // 复盘页导出带完整胜率曲线与三阶段精准度的战报图
  const handleExportStudyReport = useCallback(async () => {
    if (moves.length === 0 || isExportingReport) return;
    setIsExportingReport(true);
    try {
      const { shareOrDownloadReport } = await import('@/adapters/shareCardCanvas');
      const reportFen = moves[moves.length - 1]?.fenAfter || baseFen;
      const reportToken = encodeDuelToken({
        fen: reportFen,
        movesIccs: moves.length <= 12 ? moves.map((m) => m.iccs) : [],
        flipped,
        title: studyTitle || `${redName} vs ${blackName}`,
        redName,
        blackName,
      });
      const outcome = await shareOrDownloadReport({
        redName,
        blackName,
        openingName: studyTitle,
        board: currentPosition.board,
        flipped,
        themeId: prefs.boardThemeId || prefs.themeId || 'xuan-rosewood',
        useTraditionalChar: prefs.useTraditionalChar,
        moves,
        endState: null,
        shareToken: reportToken,
        qrUrl: buildDuelShareUrl(reportToken),
      });
      showNotice(outcome === 'shared' ? '完整复盘战报海报已就绪' : '完整复盘战报已保存至本地');
    } catch (err) {
      console.warn('[OpeningWorkspace] handleExportStudyReport failed:', err);
      showNotice('战报图生成失败，请稍后重试');
    } finally {
      setIsExportingReport(false);
    }
  }, [
    moves,
    isExportingReport,
    redName,
    blackName,
    baseFen,
    studyTitle,
    currentPosition.board,
    flipped,
    prefs.boardThemeId,
    prefs.themeId,
    prefs.useTraditionalChar,
    showNotice,
  ]);

  const handleCollectSingleMistake = useCallback(
    (m: MoveRecord) => {
      if (!onAddMistakes || !m.bestMoveIccs) return;
      const prevFen = m.ply <= 1 ? baseFen : moves[m.ply - 2]?.fenAfter || baseFen;
      const item: MistakePuzzleItem = {
        id: `err-${prevFen.split(' ')[0].slice(0, 18)}-${m.ply}-${m.iccs}`,
        title: `${studyTitle} · 第${m.ply}手`,
        createdAt: Date.now(),
        fen: prevFen,
        camp: m.camp,
        ply: m.ply,
        badMoveIccs: m.iccs,
        badMoveNotation: m.notation,
        bestMoveIccs: m.bestMoveIccs,
        bestMoveNotation: m.bestMoveNotation || m.bestMoveIccs,
        lossCp: Math.max(150, -(m.deltaCp ?? 0)),
        coachComment: m.coachComment,
        solved: false,
      };
      onAddMistakes([item]);
      showNotice(`已将第 ${m.ply} 手加入错题本`);
    },
    [baseFen, moves, studyTitle, onAddMistakes, showNotice]
  );

  // 导出三步杀招分解长图
  const handleExportKillPoster = useCallback(async () => {
    if (moves.length < 3 || exportingKillPoster) return;
    setExportingKillPoster(true);
    try {
      const startIdx = Math.max(0, moves.length - 3);
      const slice = moves.slice(startIdx);
      const stepRoles = ['造势引离', '照将逼宫', '一锤定音'];
      const frames: ThreeStepKillFrame[] = slice.map((mv, idx) => {
        const prevFen = mv.ply <= 1 ? baseFen : moves[mv.ply - 2]?.fenAfter || baseFen;
        return {
          stepTitle: stepRoles[idx] || `第 ${idx + 1} 步`,
          notation: mv.notation,
          boardBefore: parseFen(prevFen).board,
          boardAfter: parseFen(mv.fenAfter).board,
          fromRow: mv.fromRow,
          fromCol: mv.fromCol,
          toRow: mv.toRow,
          toCol: mv.toCol,
          camp: mv.camp,
        };
      });
      const killStartFen = startIdx > 0 ? moves[startIdx - 1]?.fenAfter || baseFen : baseFen;
      const shareToken = encodeDuelToken({
        fen: killStartFen,
        movesIccs: [],
        title: `${studyTitle} · 三步杀招`,
        redName,
        blackName,
      });
      const qrUrl = buildDuelShareUrl(shareToken);
      const rankName = getRankForElo(progress.rankProfile.elo).current.name;
      const { shareOrDownloadThreeStepKillPoster } = await import('@/adapters/shareCardCanvas');
      await shareOrDownloadThreeStepKillPoster({
        title: `${studyTitle} · 三步杀招精解`,
        subtitle: `${redName} vs ${blackName} · 共 ${moves.length} 手`,
        frames,
        flipped,
        themeId: prefs.boardThemeId || prefs.themeId || 'xuan-rosewood',
        useTraditionalChar: prefs.useTraditionalChar,
        qrUrl,
        shareToken,
        rankName,
      });
    } finally {
      setExportingKillPoster(false);
    }
  }, [
    moves,
    exportingKillPoster,
    baseFen,
    studyTitle,
    redName,
    blackName,
    progress.rankProfile.elo,
    flipped,
    prefs.boardThemeId,
    prefs.themeId,
    prefs.useTraditionalChar,
  ]);

  const topCamp: Camp = flipped ? 'red' : 'black';
  const bottomCamp: Camp = flipped ? 'black' : 'red';
  const mistakeList = useMemo(
    () =>
      moves.filter(
        (m) =>
          (m.quality === 'mistake' || m.quality === 'blunder') &&
          m.bestMoveIccs &&
          (!reviewFocusCamp || m.camp === reviewFocusCamp)
      ),
    [moves, reviewFocusCamp]
  );
  const hasReviewed = useMemo(
    () => moves.length >= 2 && moves.some((m) => m.quality !== undefined),
    [moves]
  );
  const reviewCostState = useMemo(() => {
    if (moves.length < 2) return { hint: undefined as string | undefined, paidCost: 0, freeRemaining: 0 };
    const fp = formatGameFingerprint(
      baseFen,
      moves.map((m) => m.iccs)
    );
    const alreadyUnlocked = progress.pointsWallet?.reviewedGameKeys?.includes(fp);
    if (alreadyUnlocked || hasReviewed) return { hint: '本局已解锁', paidCost: 0, freeRemaining: 0 };
    const quota = getFeatureQuotaInfo(progress.pointsWallet, 'game_review');
    if (quota.freeRemaining > 0) {
      return {
        hint: `今日免费剩余 ${quota.freeRemaining} 次`,
        paidCost: 0,
        freeRemaining: quota.freeRemaining,
      };
    }
    return { hint: `${quota.cost} 积分/次`, paidCost: quota.cost, freeRemaining: 0 };
  }, [baseFen, moves, hasReviewed, progress.pointsWallet]);
  const reviewCostHint = reviewCostState.hint;

  return (
    <div className="w-full min-w-0 flex flex-col gap-2.5 sm:gap-3.5 max-w-6xl mx-auto">
      {process.env.TARO_ENV !== 'weapp' && noticeText && (
        <div
          className="px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 xq-elevated"
          style={{ borderColor: 'var(--xq-accent-gold)', color: 'var(--xq-text-primary)' }}
        >
          <span className="truncate">{noticeText}</span>
          <button
            type="button"
            onClick={() => setNoticeText(null)}
            className="text-xs xq-text-muted hover:text-[var(--xq-text-primary)] cursor-pointer shrink-0"
          >
            收起
          </button>
        </div>
      )}

      {/* 拆棋与复盘报告（移动端启用紧凑视口尺度 + 全宽棋盘，桌面端双栏常驻） */}
      <div className="xq-stage-compact w-full flex-1 min-w-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,600px)_minmax(0,1fr)] gap-3.5 lg:gap-5 lg:items-start">
        {/* 左侧棋盘舞台（与对弈页对齐 600px 上限） */}
        <div className="min-w-0 flex-1 flex flex-col justify-between lg:justify-start gap-1.5 sm:gap-2.5">
          <div className="flex flex-col gap-1.5 sm:gap-2">
            {/* 桌面端紧凑顶栏（电脑续拆已由全局顶栏统一承接，消除重复按钮） */}
            <div className="hidden lg:flex xq-board-stage px-3.5 py-2 rounded-2xl xq-card items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-serif-sc font-bold xq-text-primary truncate">
                  {studyTitle}
                  {bookLookup.currentOpening && (
                    <span className="ml-1.5 text-xs font-normal" style={{ color: 'var(--xq-accent-gold)' }}>
                      · {bookLookup.currentOpening.name}
                    </span>
                  )}
                </div>
                <div className="text-xs xq-text-muted font-mono-tabular truncate">
                  {redName} vs {blackName} · 第 {activePly}/{moves.length} 手 ·{' '}
                  {currentPosition.turn === 'red' ? '红先' : '黑先'}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setLibraryModal({ open: true, tab: 'all' })}
                  title="打开棋谱库（与桌面端同账号自动同步）"
                  className="min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <BookMarked className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                  <span>棋谱库</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAnalysisEnabled((v) => !v)}
                  className={`min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    analysisEnabled ? 'xq-btn-engine-on font-semibold' : 'xq-btn-secondary'
                  }`}
                >
                  <Cpu className="w-3.5 h-3.5 shrink-0" />
                  <span>{analysisEnabled ? '引擎开' : '引擎关'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  title="上下翻转棋盘"
                  className="min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>翻转</span>
                </button>
              </div>
            </div>

            {/* 移动端紧凑控制条（40px 触控热区）+ 左侧 6px 纵向胜率条 */}
            <div className="lg:hidden xq-board-stage px-2.5 sm:px-0 flex flex-col gap-1">
              <div className="flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px]">
                <button
                  type="button"
                  onClick={() => setAnalysisEnabled((v) => !v)}
                  className={`min-h-[40px] sm:min-h-[36px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer ${
                    analysisEnabled ? 'xq-btn-engine-on' : 'xq-btn-secondary'
                  }`}
                >
                  <Cpu className="w-3.5 h-3.5 shrink-0" />
                  <span>{analysisEnabled ? '引擎开' : '引擎关'}</span>
                </button>
                <div className="flex-1 min-w-0 flex items-center gap-1.5">
                  {analysisEnabled ? (
                    <>
                      <span
                        className="text-xs font-bold font-mono-tabular shrink-0"
                        style={{
                          color:
                            (evaluation?.scoreCp ?? 0) >= 0 ? 'var(--xq-eval-red)' : 'var(--xq-text-primary)',
                        }}
                      >
                        {evaluation?.mateIn
                          ? `杀${Math.abs(evaluation.mateIn)}`
                          : `${(evaluation?.scoreCp ?? 0) >= 0 ? '+' : ''}${((evaluation?.scoreCp ?? 0) / 100).toFixed(1)}`}
                      </span>
                      <span className="text-xs font-mono-tabular xq-text-muted truncate">
                        红{Math.round(evaluation?.winRateRed ?? 50)}% · {bookLookup.currentOpening?.name || `${activePly}/${moves.length}手`}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs xq-text-muted truncate">
                      {bookLookup.currentOpening?.name || studyTitle} · {activePly}/{moves.length}手
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setLibraryModal({ open: true, tab: 'all' })}
                  className="min-h-[40px] sm:min-h-[36px] px-2.5 rounded-xl xq-btn-secondary text-xs font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <BookMarked className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                  <span>棋谱库</span>
                </button>
              </div>
            </div>

            {/* 单行可横滑着法时间轴（40px 行高 / 34px 芯片热区，轻高亮当前手） */}
            <div className="px-2.5 sm:px-0">
              <OpeningMoveRibbon
                ribbonRef={ribbonRef}
                activeRibbonChipRef={activeRibbonChipRef}
                activePly={activePly}
                moves={moves}
                onSelectPly={(ply) => {
                  userTouchedPlyDuringReviewRef.current = true;
                  setSelectedSquare(null);
                  setActivePly(ply);
                }}
              />
            </div>

            {/* 桌面端胜率条 */}
            {analysisEnabled && (
              <div className="hidden lg:block">
                <EvalBar
                  winRateRed={evaluation?.winRateRed ?? 50}
                  scoreCp={evaluation?.scoreCp ?? 0}
                  mateIn={evaluation?.mateIn}
                  depth={evaluation?.depth}
                  isEvaluating={isEvaluating}
                  flipped={flipped}
                />
              </div>
            )}

            {/* 棋盘主体（移动端左侧嵌 6px Lichess 风格纵向胜率条，零垂直高度占用） */}
            <div className="xq-board-stage xq-chrome-opening flex items-stretch gap-1 lg:block">
              {analysisEnabled && (
                <div className="flex lg:hidden py-1 pl-0.5">
                  <OpeningVerticalEvalBar
                    winRateRed={evaluation?.winRateRed ?? 50}
                    flipped={flipped}
                    enabled={analysisEnabled}
                  />
                </div>
              )}
              <div className="flex-1 min-w-0">
            <XiangqiBoard
              board={currentPosition.board}
              flipped={flipped}
              themeId={prefs.boardThemeId}
              fontScheme={prefs.fontScheme}
              effectsLevel="light"
              soundEnabled={prefs.soundEnabled}
              craftStyle={prefs.pieceCraft}
              boardMaterial={prefs.boardMaterial}
              showCoordinates={prefs.showCoordinates}
              selectedSquare={selectedSquare}
              legalTargets={legalTargets}
              lastMove={currentPosition.lastMove}
              inCheckCamp={currentPosition.inCheckCamp}
              arrows={boardArrows}
              canDragPiece={canDragStudyPiece}
              getLegalTargetsForDrag={getLegalTargetsForStudyDrag}
              onDropMove={handleStudyDropMove}
              onSquareClick={handleBoardSquareClick}
              onSwipeStep={handleBoardSwipeStep}
            />
              </div>
            </div>

            <div className="px-2.5 sm:px-0 flex flex-col gap-1.5 sm:gap-2">
            {/* 败着「在此手重练」交互提示条（置于棋盘下方，不挤动棋盘，文字自然换行完整展示） */}
            {retryMistake && (
              <div
                className="xq-board-stage px-3 py-2.5 rounded-xl border xq-elevated flex flex-col gap-2"
                style={{
                  borderColor:
                    retryMistake.status === 'solved' ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold xq-text-primary flex items-center gap-1.5 min-w-0">
                    <GraduationCap className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                    <span className="truncate">失着即练 · 第 {retryMistake.ply} 手</span>
                    {retryMistake.playedNotation && (
                      <span
                        className="px-1.5 py-0.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap"
                        style={{
                          backgroundColor: 'rgba(166, 46, 40, 0.14)',
                          color: 'var(--xq-badge-blunder)',
                        }}
                      >
                        误着：{retryMistake.playedNotation}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {retryMistake.status !== 'solved' && (
                      <button
                        type="button"
                        onClick={() => executeMoveIccs(retryMistake.bestMoveIccs)}
                        className="min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap"
                      >
                        看正着
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setRetryMistake(null)}
                      className="min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg xq-btn-primary text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {retryMistake.status === 'solved' ? '完成' : '退出'}
                    </button>
                  </div>
                </div>
                <div
                  className="text-xs leading-relaxed break-words"
                  style={{
                    color:
                      retryMistake.status === 'solved'
                        ? 'var(--xq-accent-jade)'
                        : 'var(--xq-text-secondary)',
                  }}
                >
                  {retryMistake.feedback}
                </div>
              </div>
            )}

            {/* 复盘快捷定位导览条（置于棋盘下方，避免被小程序 Canvas 遮挡） */}
            {moves.length >= 2 && moves.some((m) => m.quality !== undefined) && (() => {
              const scopedMistakes = (reviewFocusCamp ? moves.filter((m) => m.camp === reviewFocusCamp) : moves).filter(
                (m) => m.quality === 'blunder' || m.quality === 'mistake'
              );
              const firstMistake = scopedMistakes[0];
              const worstMistake = scopedMistakes.reduce<MoveRecord | undefined>(
                (worst, m) => (!worst || (m.deltaCp ?? 0) < (worst.deltaCp ?? 0) ? m : worst),
                undefined
              );
              return (
                <div className="xq-board-stage flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 text-xs">
                  <span className="xq-text-muted shrink-0">定位：</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSquare(null);
                      setActivePly(0);
                    }}
                    className={`min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg border shrink-0 cursor-pointer ${
                      activePly === 0 ? 'xq-option-selected font-semibold' : 'xq-btn-secondary'
                    }`}
                  >
                    开局
                  </button>
                  {firstMistake && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSquare(null);
                        setActivePly(Math.max(0, firstMistake.ply - 1));
                      }}
                      className={`min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg border shrink-0 cursor-pointer ${
                        activePly === Math.max(0, firstMistake.ply - 1)
                          ? 'xq-option-selected font-semibold'
                          : 'xq-btn-secondary'
                      }`}
                    >
                      首处失着(第{firstMistake.ply}手)
                    </button>
                  )}
                  {worstMistake && worstMistake.ply !== firstMistake?.ply && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSquare(null);
                        setActivePly(Math.max(0, worstMistake.ply - 1));
                      }}
                      className={`min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg border shrink-0 cursor-pointer ${
                        activePly === Math.max(0, worstMistake.ply - 1)
                          ? 'xq-option-selected font-semibold'
                          : 'xq-btn-secondary'
                      }`}
                    >
                      最大漏着(第{worstMistake.ply}手)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSquare(null);
                      setActivePly(moves.length);
                    }}
                    className={`min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg border shrink-0 cursor-pointer ${
                      activePly === moves.length ? 'xq-option-selected font-semibold' : 'xq-btn-secondary'
                    }`}
                  >
                    终局
                  </button>
                </div>
              );
            })()}

            {/* 多分支变着树切换栏（双行舒展布局：首行分支横滑，次行操作按钮不拥挤） */}
            <OpeningBranchBar
              branches={branches}
              activeBranchId={activeBranchId}
              onSelectBranch={(id, movesLength) => {
                setActiveBranchId(id);
                setActivePly((cur) => Math.min(cur, movesLength));
                setSelectedSquare(null);
              }}
              onBackToMain={() => {
                const mainBr = branches.find((b) => b.id === 'main');
                setActiveBranchId('main');
                if (mainBr) setActivePly((cur) => Math.min(cur, mainBr.moves.length));
                setSelectedSquare(null);
              }}
              onPromoteCurrent={handlePromoteCurrentBranch}
              onDeleteCurrent={handleDeleteCurrentBranch}
            />

            {/* 桌面端按需展示子力差条（仅产生吃子时显现，开局保持零视觉冗余） */}
            {currentPosition.material.capturedByRed.length + currentPosition.material.capturedByBlack.length > 0 && (
              <div className="hidden lg:block">
                <CapturedPiecesBar
                  capturedByTop={
                    topCamp === 'red'
                      ? currentPosition.material.capturedByRed
                      : currentPosition.material.capturedByBlack
                  }
                  capturedByBottom={
                    bottomCamp === 'red'
                      ? currentPosition.material.capturedByRed
                      : currentPosition.material.capturedByBlack
                  }
                  topCamp={topCamp}
                  netRedAdvantage={currentPosition.material.netRedAdvantage}
                  openingName={bookLookup.currentOpening?.name}
                  analysisEnabled={analysisEnabled}
                />
              </div>
            )}

            {/* 当手手写批注条（编辑态改为两行舒展卡片，彻底消除窄屏输入框裁切） */}
            {activeMove && (commentEditorOpen || activeMove.comment) && (
              <div
                className="xq-board-stage px-3 py-2.5 rounded-xl border xq-surface flex flex-col gap-2 text-xs"
                style={{ borderColor: commentEditorOpen ? 'var(--xq-gold-border)' : 'var(--xq-border-subtle)' }}
              >
                {commentEditorOpen ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular font-semibold xq-text-secondary truncate">
                        第 {activeMove.ply} 手{' '}
                        <span className="font-serif-sc xq-text-primary">{activeMove.notation}</span>
                        <span className="mx-1 opacity-50">·</span>
                        <span>本手批注</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setCommentDraft(activeMove.comment || '');
                            setCommentEditorOpen(false);
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveMoveComment(commentDraft)}
                          className="min-h-[32px] px-3 rounded-lg xq-btn-primary text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>保存</span>
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveMoveComment(commentDraft);
                        else if (e.key === 'Escape') setCommentEditorOpen(false);
                      }}
                      placeholder="记录此手心得、飞刀要点或复盘手记…"
                      maxLength={120}
                      autoFocus
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border xq-elevated xq-text-primary text-[13px] leading-normal focus:outline-none focus:border-[var(--xq-accent-gold)]"
                      style={{ borderColor: 'var(--xq-border-strong)' }}
                    />
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 truncate xq-text-primary">
                      <span className="xq-text-muted font-mono-tabular">#{activeMove.ply} 批注 · </span>
                      <span>{activeMove.comment}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCommentDraft(activeMove.comment || '');
                        setCommentEditorOpen(true);
                      }}
                      className="min-h-[32px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                    >
                      编辑
                    </button>
                  </div>
                )}
              </div>
            )}

            </div>
          </div>

          <div className="px-2.5 sm:px-0 flex flex-col gap-2 pt-1">
            {/* 移动端实时主变摘要条 / 全盘分析进度条（统一打开算路与复盘报告抽屉） */}
            <div
              className="lg:hidden xq-board-stage min-h-[44px] px-2.5 py-1 rounded-xl border xq-elevated flex flex-col justify-center gap-1"
              style={{
                borderColor: isReviewing ? 'var(--xq-gold-border)' : 'var(--xq-border-subtle)',
              }}
            >
              {isReviewing ? (
                <div className="py-1 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 xq-text-primary font-medium truncate">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                      <span>
                        全盘分析中
                        {reviewProgress
                          ? ` ${Math.min(reviewProgress.completed, reviewProgress.total)}/${reviewProgress.total} 手`
                          : '…'}
                      </span>
                    </span>
                    {reviewProgress && reviewProgress.total > 0 && (
                      <span className="font-mono-tabular font-semibold shrink-0" style={{ color: 'var(--xq-accent-gold)' }}>
                        {Math.min(100, Math.round((reviewProgress.completed / reviewProgress.total) * 100))}%
                      </span>
                    )}
                  </div>
                  <div className="h-1 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--xq-bg-hover)' }}>
                    <div
                      className="h-full rounded-full transition-[width] duration-200"
                      style={{
                        width: `${
                          reviewProgress && reviewProgress.total > 0
                            ? Math.max(6, Math.min(100, Math.round((reviewProgress.completed / reviewProgress.total) * 100)))
                            : 15
                        }%`,
                        backgroundColor: 'var(--xq-accent-gold)',
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (hasReviewed) setStudyDockTab('review');
                      setMobileSheetMode('analysis');
                    }}
                    className="flex-1 min-w-0 min-h-[40px] sm:min-h-[36px] text-left flex items-center gap-2 cursor-pointer"
                  >
                    {!analysisEnabled ? (
                      <span className="text-xs xq-text-muted truncate">引擎已关闭 · 点击查看分析与复盘</span>
                    ) : evaluation?.pvs?.[0] ? (
                      <>
                        <span
                          className="text-xs font-mono-tabular font-bold shrink-0"
                          style={{
                            color:
                              evaluation.pvs[0].scoreCp >= 0 ? 'var(--xq-eval-red)' : 'var(--xq-text-secondary)',
                          }}
                        >
                          {evaluation.pvs[0].scoreCp >= 0 ? '+' : ''}
                          {(evaluation.pvs[0].scoreCp / 100).toFixed(1)}
                        </span>
                        <span className="text-xs font-serif-sc xq-text-primary truncate">
                          {evaluation.pvs[0].movesNotation.slice(0, 5).join(' ')}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs xq-text-muted truncate">
                        {isEvaluating
                          ? '正在计算…'
                          : bookLookup.currentOpening?.name || '点击查看分析与复盘'}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (hasReviewed) setStudyDockTab('review');
                      setMobileSheetMode('analysis');
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {mistakeList.length > 0
                        ? `失着 ${mistakeList.length}`
                        : hasReviewed
                        ? '报告'
                        : '分析'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* 移动端舒展 4 键拇指栏（≥46px：上步 · 下步 · 棋谱库/全盘分析/复盘报告 · 更多） */}
            <OpeningMobileStepBar
              activePly={activePly}
              movesLength={moves.length}
              isReviewing={isReviewing}
              primaryKind={hasReviewed ? 'report' : 'review'}
              primaryLabel={
                hasReviewed
                  ? mistakeList.length > 0
                    ? `报告(${mistakeList.length})`
                    : '分析报告'
                  : '全盘分析'
              }
              primarySubLabel={
                !hasReviewed && moves.length >= 2
                  ? reviewCostState.paidCost > 0
                    ? `${reviewCostState.paidCost} 积分`
                    : reviewCostState.freeRemaining > 0
                    ? `免费剩${reviewCostState.freeRemaining}次`
                    : undefined
                  : undefined
              }
              primaryDisabled={isReviewing || moves.length < 2}
              onPrev={() => {
                if (stepHoldFiredRef.current) {
                  stepHoldFiredRef.current = false;
                  return;
                }
                setSelectedSquare(null);
                setActivePly((p) => Math.max(0, p - 1));
              }}
              onNext={() => {
                if (stepHoldFiredRef.current) {
                  stepHoldFiredRef.current = false;
                  return;
                }
                setSelectedSquare(null);
                setActivePly((p) => Math.min(moves.length, p + 1));
              }}
              onPrimary={() => {
                if (hasReviewed) {
                  setStudyDockTab('review');
                  setMobileSheetMode('analysis');
                } else {
                  void runFullReview(baseFen, moves, activeBranchId, {
                    openReportOnFinish: true,
                    chargeQuota: true,
                  });
                }
              }}
              onOpenMore={() => setMobileSheetMode('more')}
              onHoldStart={startStepHold}
              onHoldStop={stopStepHold}
            />

          </div>

            {/* 桌面端单排 6 键主操作栏（收拢二级低频动作至「更多」面板，消除双排工具栏压迫感） */}
            <OpeningDesktopStepBar
              activePly={activePly}
              movesLength={moves.length}
              isReviewing={isReviewing}
              onStart={() => {
                userTouchedPlyDuringReviewRef.current = true;
                setSelectedSquare(null);
                setActivePly(0);
              }}
              onPrev={() => {
                setSelectedSquare(null);
                setActivePly((p) => Math.max(0, p - 1));
              }}
              onNext={() => {
                setSelectedSquare(null);
                setActivePly((p) => Math.min(moves.length, p + 1));
              }}
              onEnd={() => {
                setSelectedSquare(null);
                setActivePly(moves.length);
              }}
              onRunReview={() => void runFullReview(baseFen, moves, activeBranchId, { chargeQuota: true })}
              onOpenMore={() => setMobileSheetMode('more')}
            />
          </div>

          {/* 桌面端右侧单一聚合分析舱（统一 算路 / 复盘 / 定式 三段切换，消除多卡纵向堆叠） */}
          <aside className="hidden lg:flex min-w-0 flex-col">
            <div className="rounded-2xl p-4 xq-card flex flex-col gap-3.5">
              <SegmentedTabs
                fullWidth
                ariaLabel="拆棋复盘工作舱切换"
                value={studyDockTab === 'book' && bookLookup.continuations.length === 0 ? 'engine' : studyDockTab}
                onChange={setStudyDockTab}
                items={[
                  { id: 'engine', label: '实时分析' },
                  {
                    id: 'review',
                    label: mistakeList.length > 0 ? `全盘分析 (${mistakeList.length})` : '全盘分析',
                  },
                  ...(bookLookup.continuations.length > 0
                    ? [
                        {
                          id: 'book' as const,
                          label: `定式 (${bookLookup.continuations.length})`,
                        },
                      ]
                    : []),
                ]}
              />

              <OpeningAnalysisDock
                variant="desktop"
                tab={studyDockTab === 'book' && bookLookup.continuations.length === 0 ? 'engine' : studyDockTab}
                moves={moves}
                activePly={activePly}
                evaluation={evaluation}
                analysisEnabled={analysisEnabled}
                isEvaluating={isEvaluating}
                isReviewing={isReviewing}
                reviewProgress={reviewProgress}
                reviewCostHint={reviewCostHint}
                savedMistakeIds={savedMistakeIds}
                highlights={highlights}
                reviewFocusCamp={reviewFocusCamp}
                mistakeList={mistakeList}
                retryMistake={retryMistake}
                board={currentPosition.board}
                bookLookup={bookLookup}
                openingDeviation={openingDeviation}
                onCollectAllMistakes={handleCollectAllMistakes}
                onCollectSingleMistake={handleCollectSingleMistake}
                onStartRetryMistake={handleStartRetryMistake}
                onSelectPly={(ply) => {
                  setSelectedSquare(null);
                  setActivePly(ply);
                }}
                onPlayPvMove={executeMoveIccs}
                onRunReview={() => void runFullReview(baseFen, moves, activeBranchId, { chargeQuota: true })}
                onToggleAnalysis={() => setAnalysisEnabled((v) => !v)}
                onTryBestMove={handleTryBestMoveVariation}
                onExportReport={handleExportStudyReport}
                isExportingReport={isExportingReport}
                onPlayBookMove={executeMoveIccs}
                onOpenCloudLibrary={() => setLibraryModal({ open: true, tab: 'cloud' })}
                onOpenRepertoireLibrary={onOpenRepertoireLibrary}
              />
            </div>
          </aside>
        </div>

      {/* 通用拆棋工具抽屉（移动与桌面统一承载批注、收藏、续战、电脑续拆与导出） */}
      <OpeningMoreToolsSheet
        open={mobileSheetMode === 'more'}
        onClose={() => setMobileSheetMode('none')}
        onDesktopHandoff={() => {
          if (onOpenDesktopHandoff) {
            onOpenDesktopHandoff(buildHandoffPayload());
          } else {
            setShareOpen(true);
          }
        }}
        canRunReview={moves.length >= 2}
        isReviewing={isReviewing}
        hasReviewed={hasReviewed}
        reviewCostSubLabel={
          reviewCostState.paidCost > 0
            ? `${reviewCostState.paidCost}积分`
            : reviewCostState.freeRemaining > 0
            ? `免费剩${reviewCostState.freeRemaining}次`
            : undefined
        }
        onRunReview={() => void runFullReview(baseFen, moves, activeBranchId, { openReportOnFinish: true, chargeQuota: true })}
        onFlipBoard={() => setFlipped((f) => !f)}
        onSendToPlay={() =>
          onSendToPlay({
            baseFen,
            movesIccs: activeMovesIccs,
            redName,
            blackName: '象棋X 引擎',
            opponentMode: 'ai',
            enableAnalysis: false,
          })
        }
        hasActiveMove={Boolean(activeMove)}
        hasActiveMoveComment={Boolean(activeMove?.comment)}
        onEditComment={() => {
          if (!activeMove) return;
          setCommentDraft(activeMove.comment || '');
          setCommentEditorOpen(true);
        }}
        isStarred={Boolean(
          findSavedGameMatch(progress.savedGames, {
            baseFen,
            movesIccs: moves.map((m) => m.iccs),
          })?.starred
        )}
        onSaveToFavorites={
          onSaveGame
            ? () => {
                const matched = findSavedGameMatch(progress.savedGames, {
                  baseFen,
                  movesIccs: moves.map((m) => m.iccs),
                });
                if (matched?.starred && onToggleStarSavedGame) {
                  onToggleStarSavedGame(matched.id);
                  showNotice('已取消收藏');
                  return;
                }
                const resolvedTitle =
                  studyTitle === '自由拆棋与定式推演' && bookLookup.currentOpening
                    ? `拆棋 · ${bookLookup.currentOpening.name}`
                    : studyTitle;
                onSaveGame({
                  title: resolvedTitle,
                  source: 'study',
                  baseFen,
                  movesIccs: moves.map((m) => m.iccs),
                  redName,
                  blackName,
                  starred: true,
                  pgnText: serializeStudyBranchesToPgn({
                    title: resolvedTitle,
                    redName,
                    blackName,
                    baseFen,
                    branches,
                  }),
                });
                showNotice(
                  branches.length > 1
                    ? `已连同 ${branches.length} 条分支与批注加入「我的收藏」`
                    : '已加入「我的收藏」'
                );
              }
            : undefined
        }
        canReset={moves.length > 0 || baseFen !== STANDARD_FEN}
        onResetStandard={() => {
          setBaseFen(STANDARD_FEN);
          setBranches([{ id: 'main', label: '主变原谱', forkPly: 0, moves: [] }]);
          setActiveBranchId('main');
          setActivePly(0);
          setStudyTitle('自由拆棋与定式推演');
          setSelectedSquare(null);
          setRetryMistake(null);
        }}
        canExportKillPoster={moves.length >= 3}
        exportingKillPoster={exportingKillPoster}
        onExportKillPoster={() => void handleExportKillPoster()}
      />

      <OpeningOverlays
        analysisSheetOpen={mobileSheetMode === 'analysis'}
        onCloseAnalysisSheet={() => setMobileSheetMode('none')}
        studyDockTab={studyDockTab}
        onChangeStudyDockTab={setStudyDockTab}
        analysisDockProps={{
          moves,
          activePly,
          evaluation,
          analysisEnabled,
          isEvaluating,
          isReviewing,
          reviewProgress,
          reviewCostHint,
          savedMistakeIds,
          highlights,
          reviewFocusCamp,
          mistakeList,
          retryMistake,
          board: currentPosition.board,
          bookLookup,
          openingDeviation,
          onCollectAllMistakes: handleCollectAllMistakes,
          onCollectSingleMistake: handleCollectSingleMistake,
          onStartRetryMistake: (m) => {
            handleStartRetryMistake(m);
            setMobileSheetMode('none');
          },
          onSelectPly: (ply) => {
            setSelectedSquare(null);
            setActivePly(ply);
            setMobileSheetMode('none');
          },
          onPlayPvMove: (iccs) => {
            executeMoveIccs(iccs);
            setMobileSheetMode('none');
          },
          onRunReview: () => void runFullReview(baseFen, moves, activeBranchId, { openReportOnFinish: true, chargeQuota: true }),
          onToggleAnalysis: () => setAnalysisEnabled((v) => !v),
          onTryBestMove: (m) => {
            handleTryBestMoveVariation(m);
            setMobileSheetMode('none');
          },
          onExportReport: handleExportStudyReport,
          isExportingReport,
          onPlayBookMove: (iccs) => {
            executeMoveIccs(iccs);
            setMobileSheetMode('none');
          },
          onOpenCloudLibrary: () => {
            setMobileSheetMode('none');
            setLibraryModal({ open: true, tab: 'cloud' });
          },
          onOpenRepertoireLibrary: onOpenRepertoireLibrary
            ? () => {
                setMobileSheetMode('none');
                onOpenRepertoireLibrary();
              }
            : undefined,
        }}
        libraryModal={libraryModal}
        onCloseLibraryModal={() => setLibraryModal((prev) => ({ ...prev, open: false }))}
        progress={progress}
        accountSession={accountSession}
        isOnline={isOnline}
        onLoadFromLibrary={handleLoadFromLibrary}
        onSaveGame={onSaveGame}
        onToggleStarSavedGame={onToggleStarSavedGame}
        onRenameSavedGame={onRenameSavedGame}
        onDeleteSavedGame={onDeleteSavedGame}
        onCreateFolder={onCreateFolder}
        onDeleteFolder={onDeleteFolder}
        onAssignGameFolder={onAssignGameFolder}
        onTriggerSync={onTriggerSync}
        onOpenLogin={onOpenLogin}
        onShareLibraryGame={(target) => {
          setLibraryModal((prev) => ({ ...prev, open: false }));
          setLibraryShareTarget(target);
        }}
        shareOpen={shareOpen}
        onCloseShare={() => setShareOpen(false)}
        studyTitle={studyTitle}
        redName={redName}
        blackName={blackName}
        activePly={activePly}
        moves={moves}
        baseFen={baseFen}
        currentBoard={currentPosition.board}
        flipped={flipped}
        boardMaterial={prefs.boardMaterial}
        libraryShareTarget={libraryShareTarget}
        onCloseLibraryShare={() => setLibraryShareTarget(null)}
      />
    </div>
  );
};
