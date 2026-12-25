import React, { useEffect, useMemo, useState } from 'react';
import { Button as TaroButton } from '@tarojs/components';
import {
  AlertTriangle,
  Award,
  ChevronDown,
  ChevronUp,
  GitBranch,
  GraduationCap,
  ImageDown,
  Lightbulb,
  Loader2,
  Radar,
  Share2,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { encodeDuelToken, parseFen } from '@xiangqix/core';
import { resolveXiangqiThemeId } from '@xiangqix/core/data/xiangqiThemes';
import type { BestMoveExplanation, EngineEvaluation, GameEndState, MoveRecord } from '@xiangqix/core';
import { renderWeappShareBoardCover } from '@/adapters/share/shareCover';
import { setActiveWeappSharePayload } from '@/adapters/weappShareContext';
import {
  requestWeappSubscribe,
  tryPiggybackWeappSubscribe,
  useHasAcceptedWeappSubscribe,
  useWeappSubscribeSceneConfigured,
} from '@/adapters/weappSubscribe';
import { useAppStoreSelector } from '@/store/appStore';

export interface PendingBlunderGuard {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  riskKind: 'major-hang' | 'king-danger';
  pieceName: string;
  moveNotation: string;
  reason: string;
  coachHeadline: string;
  threatArrowIccs?: string;
  intendedArrowIccs?: string;
  safeSuggestions: string[];
}

export interface GuidedReplayNode {
  ply: number;
  camp: 'red' | 'black';
  fenBefore: string;
  playedNotation: string;
  playedIccs: string;
  bestMoveIccs: string;
  bestMoveNotation: string;
  lossCp: number;
  coachComment?: string;
  isTurningPoint?: boolean;
}

export interface GuidedReplayState {
  active: boolean;
  nodes: GuidedReplayNode[];
  currentIndex: number;
  attempts: number;
  status: 'prompt' | 'hinted' | 'revealed' | 'resolved';
  feedback: string;
  checking: boolean;
  resolvedMove?: { fromRow: number; fromCol: number; toRow: number; toCol: number };
}

export interface ActiveHintState {
  fen: string;
  evaluation: EngineEvaluation;
  explanation: BestMoveExplanation | null;
  threatMoveIccs?: string | null;
  threatMoveNotation?: string | null;
  threatIsSerious?: boolean;
}

export interface SandboxBannerState {
  branchStartPly: number;
  activePly: number;
  moves: unknown[];
}

export interface ThreatItem {
  reason: string;
}

/**
 * 智能防误触拦截横幅：大子白送或将帅险招时给出安全参考与三种取舍。
 */
export const BlunderGuardBanner: React.FC<{
  guard: PendingBlunderGuard;
  onRechoose: () => void;
  onProceed: () => void;
  onMuteAndProceed: () => void;
}> = ({ guard, onRechoose, onProceed, onMuteAndProceed }) => (
  <div
    role="alertdialog"
    aria-label="智能防误触确认"
    className="xq-board-stage rounded-2xl xq-float animate-risk-bar p-3.5 flex flex-col gap-2.5"
    style={{
      borderColor:
        guard.riskKind === 'king-danger' ? 'var(--xq-eval-red)' : 'var(--xq-radar-warn)',
    }}
  >
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-start gap-2 min-w-0">
        <ShieldCheck
          className="w-4 h-4 shrink-0 mt-0.5"
          style={{
            color:
              guard.riskKind === 'king-danger' ? 'var(--xq-eval-red)' : 'var(--xq-radar-warn)',
          }}
        />
        <div className="min-w-0">
          <div className="text-[13px] font-serif-sc font-bold xq-text-primary leading-snug">
            {guard.coachHeadline}
          </div>
          <p className="text-xs xq-text-secondary leading-relaxed mt-0.5">
            {guard.reason}
          </p>
        </div>
      </div>
      <button
        type="button"
        aria-label="取消并重选"
        onClick={onRechoose}
        className="min-w-[36px] min-h-[36px] -mr-1 -mt-1 rounded-lg flex items-center justify-center xq-text-muted hover:text-[var(--xq-text-primary)] cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
    <div className="grid grid-cols-[1.2fr_1fr_auto] gap-2">
      <button
        type="button"
        onClick={onRechoose}
        className="min-h-[44px] px-3 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer whitespace-nowrap"
      >
        换一步
      </button>
      <button
        type="button"
        onClick={onProceed}
        className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap"
      >
        仍要照走
      </button>
      <button
        type="button"
        onClick={onMuteAndProceed}
        className="min-h-[44px] px-2.5 rounded-xl text-xs font-medium xq-text-muted hover:text-[var(--xq-text-primary)] cursor-pointer whitespace-nowrap"
      >
        本局暂关
      </button>
    </div>
  </div>
);

export const TapConfirmBanner: React.FC<{ onCancel: () => void }> = ({ onCancel }) => (
  <div
    className="xq-board-stage px-3.5 py-1.5 rounded-xl xq-card flex items-center justify-between gap-2 text-xs"
    style={{ borderColor: 'var(--xq-accent-gold)' }}
  >
    <span className="xq-text-primary">再次点击目标交点即可确认落子</span>
    <button
      type="button"
      onClick={onCancel}
      className="min-h-[40px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap"
    >
      取消选择
    </button>
  </div>
);

export const FoulOrThreatBanner: React.FC<{
  foulLabel: string | null;
  threats: ThreatItem[];
  onShowThreatDetail: (tip: string) => void;
}> = ({ foulLabel, threats, onShowThreatDetail }) => {
  if (foulLabel) {
    return (
      <div
        className="xq-board-stage min-h-[38px] px-3 py-1.5 rounded-xl border flex items-center gap-2 xq-elevated text-xs"
        style={{ borderColor: 'var(--xq-eval-red)' }}
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-eval-red)' }} />
        <span className="font-semibold truncate" style={{ color: 'var(--xq-eval-red)' }}>
          棋规预警：{foulLabel}
        </span>
      </div>
    );
  }
  if (threats.length === 0) return null;
  const fullDetailTip = `受攻预警：${threats[0].reason}${
    threats.length > 1 ? `（另有 ${threats.length - 1} 处子力受攻）` : ''
  }`;
  return (
    <button
      type="button"
      onClick={() => onShowThreatDetail(fullDetailTip)}
      title={fullDetailTip}
      className="xq-board-stage w-full min-h-[38px] px-3 py-1.5 rounded-xl border xq-elevated flex items-center gap-1.5 text-xs text-left cursor-pointer"
      style={{ borderColor: 'var(--xq-radar-warn)' }}
    >
      <Radar className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-eval-red)' }} />
      <span className="font-semibold shrink-0" style={{ color: 'var(--xq-eval-red)' }}>
        受攻预警
      </span>
      <span className="xq-text-muted shrink-0">·</span>
      <span className="font-medium xq-text-primary truncate">{threats[0].reason}</span>
    </button>
  );
};

export const SandboxOrHistoryBanner: React.FC<{
  sandboxBranch: SandboxBannerState | null;
  guidedActive: boolean;
  activePly: number;
  movesLength: number;
  hasEndState: boolean;
  onCommitSandbox: () => void;
  onExitSandbox: () => void;
  onJumpLatest: () => void;
}> = ({
  sandboxBranch,
  guidedActive,
  activePly,
  movesLength,
  hasEndState,
  onCommitSandbox,
  onExitSandbox,
  onJumpLatest,
}) => {
  if (sandboxBranch) {
    return (
      <div
        className="xq-board-stage px-3 py-1.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 xq-elevated text-xs"
        style={{ borderColor: 'var(--xq-accent-gold)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GitBranch className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
          <span className="font-semibold xq-text-primary truncate">
            试下沙盒 · 自第 {sandboxBranch.branchStartPly} 手演练第 {sandboxBranch.activePly}/
            {sandboxBranch.moves.length} 步
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onCommitSandbox}
            className="min-h-[38px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            覆盖为主线
          </button>
          <button
            type="button"
            onClick={onExitSandbox}
            className="min-h-[38px] px-2.5 rounded-lg xq-btn-primary text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            退出沙盒回主线
          </button>
        </div>
      </div>
    );
  }
  if (guidedActive || activePly >= movesLength || hasEndState) return null;
  return (
    <div
      className="xq-board-stage px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 xq-elevated text-xs"
      style={{ borderColor: 'var(--xq-accent-gold)' }}
    >
      <span className="xq-text-primary truncate">
        正在回看第{' '}
        <strong className="font-mono-tabular">
          {activePly}/{movesLength}
        </strong>{' '}
        手 · 走子将开启非破坏性试下沙盒
      </span>
      <button
        type="button"
        onClick={onJumpLatest}
        className="min-h-[38px] px-2.5 rounded-lg xq-btn-primary text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
      >
        回到最新
      </button>
    </div>
  );
};

export const GuidedReplayBanner: React.FC<{
  guidedReplay: GuidedReplayState;
  currentNode: GuidedReplayNode;
  onExit: () => void;
  onReveal: () => void;
  onAdvance: () => void;
}> = ({ guidedReplay, currentNode, onExit, onReveal, onAdvance }) => (
  <div
    className="xq-board-stage p-3 rounded-xl border xq-elevated flex flex-col gap-2"
    style={{
      borderColor:
        guidedReplay.status === 'resolved' ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)',
    }}
  >
    <div className="flex items-center justify-between gap-2">
      <div className="text-xs font-semibold xq-text-primary flex items-center gap-1.5 min-w-0">
        <GraduationCap className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
        <span className="truncate font-mono-tabular">
          带教复盘 · 第 {guidedReplay.currentIndex + 1}/{guidedReplay.nodes.length} 题（第{' '}
          {currentNode.ply} 手）
        </span>
      </div>
      <button
        type="button"
        onClick={onExit}
        className="min-h-[40px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
      >
        退出带教
      </button>
    </div>
    <div
      className="text-xs leading-relaxed"
      style={{
        color:
          guidedReplay.status === 'resolved'
            ? 'var(--xq-accent-jade)'
            : 'var(--xq-text-primary)',
      }}
    >
      {guidedReplay.feedback}
    </div>
    <div className="flex items-center justify-end gap-2">
      {guidedReplay.attempts >= 1 &&
        guidedReplay.status !== 'resolved' &&
        guidedReplay.status !== 'revealed' && (
          <button
            type="button"
            onClick={onReveal}
            className="min-h-[42px] px-3 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            查看正着指示
          </button>
        )}
      {guidedReplay.status === 'resolved' && (
        <button
          type="button"
          onClick={onAdvance}
          className="min-h-[42px] px-3.5 rounded-lg xq-btn-primary text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          {guidedReplay.currentIndex + 1 >= guidedReplay.nodes.length
            ? '完成带教复盘'
            : '下一关键手'}
        </button>
      )}
    </div>
  </div>
);

export const PromotedBanner: React.FC<{
  rankName: string;
  delta: number;
  rankElo: number;
  onDismiss: () => void;
}> = ({ rankName, delta, rankElo, onDismiss }) => (
  <div
    className="xq-board-stage p-3 rounded-xl border xq-elevated flex items-center justify-between gap-2"
    style={{ borderColor: 'var(--xq-accent-gold)' }}
  >
    <div className="flex items-center gap-2 min-w-0">
      <Award className="w-5 h-5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
      <div className="min-w-0">
        <div className="text-xs sm:text-sm font-serif-sc font-bold xq-text-primary">
          晋级大吉 · 荣升「{rankName}」
        </div>
        <div className="text-xs xq-text-muted font-mono-tabular">
          本局 +{delta} 分 · 当前 {rankElo} 分
        </div>
      </div>
    </div>
    <button
      type="button"
      onClick={onDismiss}
      className="min-h-[40px] px-3 rounded-lg xq-btn-secondary text-xs cursor-pointer shrink-0"
    >
      收起
    </button>
  </div>
);

export const HintCardBanner: React.FC<{
  hint: ActiveHintState;
  onClose: () => void;
  onApplyHint?: () => void;
  showThreatOverlay?: boolean;
  onToggleThreatOverlay?: () => void;
}> = ({ hint, onClose, onApplyHint, showThreatOverlay = false, onToggleThreatOverlay }) => {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [hint.fen]);

  const hasDetail = Boolean(hint.explanation?.detail);
  const hasPv = Boolean(hint.explanation && hint.explanation.pvNotation.length >= 2);
  const hasExtraDetails = hasDetail || hasPv;
  const showThreatButton = Boolean(hint.threatIsSerious && hint.threatMoveIccs && onToggleThreatOverlay);
  const primaryTag = hint.explanation?.tags[0];

  return (
    <div
      className="xq-board-stage rounded-xl border p-3 xq-elevated flex flex-col gap-1.5"
      style={{
        borderColor: 'var(--xq-jade-border)',
        backgroundColor: 'var(--xq-jade-soft-bg)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <Lightbulb className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
          <span className="text-sm font-serif-sc font-bold xq-text-primary">
            {hint.evaluation.bestMoveNotation || hint.evaluation.bestMoveIccs}
          </span>
          {primaryTag && (
            <span
              className="px-1.5 py-0.5 rounded-md text-xs font-semibold"
              style={{
                backgroundColor: 'var(--xq-jade-soft-bg)',
                color: 'var(--xq-accent-jade)',
              }}
            >
              {primaryTag}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {hint.evaluation.bestMoveIccs && onApplyHint && (
            <button
              type="button"
              onClick={onApplyHint}
              className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'var(--xq-accent-jade)' }}
            >
              照此落子
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭支招提示"
            className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center xq-text-muted hover:text-[var(--xq-text-primary)] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      {hint.explanation && (
        <div className="text-xs leading-relaxed xq-text-primary">{hint.explanation.headline}</div>
      )}
      {expanded && hasExtraDetails && (
        <div
          className="pt-1.5 border-t flex flex-col gap-1"
          style={{ borderColor: 'var(--xq-jade-border)' }}
        >
          {hasDetail && (
            <div className="text-xs leading-snug xq-text-secondary">{hint.explanation?.detail}</div>
          )}
          {hasPv && (
            <div className="text-xs font-serif-sc xq-text-muted truncate min-w-0">
              后续主变：{hint.explanation!.pvNotation.slice(0, 5).join(' → ')}
            </div>
          )}
        </div>
      )}
      {(hasExtraDetails || showThreatButton) && (
        <div className="flex items-center justify-between gap-2">
          {hasExtraDetails ? (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-0.5 text-xs font-medium xq-text-secondary hover:text-[var(--xq-text-primary)] cursor-pointer whitespace-nowrap"
            >
              <span>{expanded ? '收起主变' : '主变与对比'}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          ) : (
            <span />
          )}
          {showThreatButton && (
            <button
              type="button"
              onClick={onToggleThreatOverlay}
              aria-pressed={showThreatOverlay}
              className="px-2 py-0.5 rounded-md border text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              style={
                showThreatOverlay
                  ? {
                      borderColor: 'var(--xq-eval-red)',
                      color: 'var(--xq-eval-red)',
                      backgroundColor: 'rgba(181, 61, 51, 0.1)',
                    }
                  : {
                      borderColor: 'var(--xq-border-subtle)',
                      color: 'var(--xq-text-secondary)',
                    }
              }
            >
              {showThreatOverlay ? '隐藏威胁' : '看对方威胁'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

function calcCampAccuracy(reviewed: MoveRecord[], camp: 'red' | 'black'): number {
  const list = reviewed.filter((m) => m.camp === camp);
  if (list.length === 0) return 100;
  const avgLoss =
    list.reduce((acc, m) => acc + Math.min(350, Math.max(0, -(m.deltaCp ?? 0))), 0) / list.length;
  return Math.max(25, Math.min(99, Math.round(100 - avgLoss * 0.22)));
}

export const EndgameSummaryBanner: React.FC<{
  endState: GameEndState;
  humanCamp: 'red' | 'black';
  opponentMode?: 'ai' | 'local-pvp';
  isRatedExam?: boolean;
  lastMatchDelta: number | null;
  movesLength: number;
  isStarred?: boolean;
  onToggleStar?: () => void;
  isExportingReport: boolean;
  onExportReport: () => void;
  isPostGameScanning: boolean;
  hasPostGameReviewed: boolean;
  reviewedMoves?: MoveRecord[] | null;
  baseFen?: string;
  postGameMistakeCount: number;
  onJumpToReviewPly?: (ply: number) => void;
  onOpenMistakeBook?: () => void;
}> = ({
  endState,
  humanCamp,
  opponentMode = 'ai',
  isRatedExam = false,
  lastMatchDelta,
  movesLength,
  isStarred = false,
  onToggleStar,
  isExportingReport,
  onExportReport,
  isPostGameScanning,
  hasPostGameReviewed,
  reviewedMoves,
  baseFen,
  postGameMistakeCount,
  onJumpToReviewPly,
  onOpenMistakeBook,
}) => {
  const analysisDigest = useMemo(() => {
    if (!reviewedMoves || reviewedMoves.length === 0) return null;
    const reviewed = reviewedMoves.filter((m) => m.quality !== undefined);
    if (reviewed.length === 0) return null;

    const redAcc = calcCampAccuracy(reviewed, 'red');
    const blackAcc = calcCampAccuracy(reviewed, 'black');
    const focusMoves = opponentMode === 'ai' ? reviewed.filter((m) => m.camp === humanCamp) : reviewed;

    let greatCount = 0;
    let inaccuracyCount = 0;
    let mistakeCount = 0;
    for (const m of focusMoves) {
      if (m.quality === 'brilliant' || m.quality === 'good') greatCount += 1;
      else if (m.quality === 'inaccuracy') inaccuracyCount += 1;
      else if (m.quality === 'mistake' || m.quality === 'blunder') mistakeCount += 1;
    }

    // 优先定位本方最大失着转折点，其次取全局波动最大手
    const focusMistakes = focusMoves
      .filter((m) => m.quality === 'blunder' || m.quality === 'mistake')
      .sort((a, b) => Math.abs(b.deltaCp ?? 0) - Math.abs(a.deltaCp ?? 0));
    const fallbackTurning = reviewed
      .filter((m) => m.quality === 'blunder' || m.quality === 'mistake' || m.quality === 'brilliant')
      .sort((a, b) => Math.abs(b.deltaCp ?? 0) - Math.abs(a.deltaCp ?? 0));
    const keyMove = focusMistakes[0] ?? fallbackTurning[0] ?? null;
    let keyMoveFenBefore: string | undefined;
    if (keyMove) {
      const keyIndex = reviewedMoves.findIndex((m) => m.id === keyMove.id);
      keyMoveFenBefore =
        keyIndex > 0 ? reviewedMoves[keyIndex - 1]?.fenAfter : baseFen || undefined;
    }

    return {
      primaryAccuracy: humanCamp === 'red' ? redAcc : blackAcc,
      redAcc,
      blackAcc,
      greatCount,
      inaccuracyCount,
      mistakeCount,
      keyMove,
      keyMoveFenBefore,
    };
  }, [reviewedMoves, opponentMode, humanCamp, baseFen]);

  const isWin = endState.winner === humanCamp;
  const isHighlightGame = isWin || (analysisDigest !== null && analysisDigest.primaryAccuracy >= 85);
  const boardMaterial = useAppStoreSelector((s) => s.prefs.boardMaterial);
  const useTraditionalChar = useAppStoreSelector((s) => s.prefs.useTraditionalChar !== false);
  const [endgameCoverUrl, setEndgameCoverUrl] = useState<string | undefined>(undefined);
  const showDailyTrainSubscribe = useWeappSubscribeSceneConfigured('daily_train');
  const hasDailyTrainSubscribed = useHasAcceptedWeappSubscribe(['daily_train']);
  const [dailyTrainRemindDone, setDailyTrainRemindDone] = useState(false);
  const finalFen = reviewedMoves && reviewedMoves.length > 0 ? reviewedMoves[reviewedMoves.length - 1]?.fenAfter : undefined;

  useEffect(() => {
    if (process.env.TARO_ENV !== 'weapp' || !finalFen || movesLength <= 0) {
      setEndgameCoverUrl(undefined);
      return;
    }
    let cancelled = false;
    try {
      const parsed = parseFen(finalFen);
      const rounds = Math.max(1, Math.ceil(movesLength / 2));
      void renderWeappShareBoardCover({
        board: parsed.board,
        flipped: humanCamp === 'black',
        themeId: resolveXiangqiThemeId(undefined, boardMaterial),
        useTraditionalChar,
        badge: analysisDigest ? `精准度 ${analysisDigest.primaryAccuracy}%` : isWin ? '对局获胜' : '精彩对局',
        headline: endState.label,
        subline: `${rounds} 回合 · ${endState.detail}`,
        accent: isWin ? 'jade' : 'gold',
      })
        .then((filePath) => {
          if (!cancelled) setEndgameCoverUrl(filePath);
        })
        .catch(() => {
          if (!cancelled) setEndgameCoverUrl(undefined);
        });
    } catch {
      setEndgameCoverUrl(undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [finalFen, movesLength, humanCamp, boardMaterial, useTraditionalChar, analysisDigest, isWin, endState.label, endState.detail]);

  useEffect(() => {
    if (movesLength <= 0) {
      setActiveWeappSharePayload(null);
      return;
    }
    const rounds = Math.max(1, Math.ceil(movesLength / 2));
    const shareTitle =
      isWin && analysisDigest
        ? `刚赢了一盘象棋，精准度 ${analysisDigest.primaryAccuracy}%，来帮我看看这局下得怎么样`
        : isWin
        ? `刚赢了一盘 ${rounds} 回合的象棋，来切磋一局？`
        : analysisDigest && analysisDigest.primaryAccuracy >= 85
        ? `刚下完一盘精准度 ${analysisDigest.primaryAccuracy}% 的象棋，来帮我复盘看看`
        : `刚下完一盘 ${rounds} 回合的象棋，来帮我看看关键步`;
    const targetFen = analysisDigest?.keyMoveFenBefore || finalFen;
    let sharePath = '/pages/index/index';
    if (targetFen) {
      try {
        const token = encodeDuelToken({
          fen: targetFen,
          movesIccs: [],
          flipped: humanCamp === 'black',
          title: analysisDigest?.keyMove
            ? `关键转折 · 第 ${Math.ceil(analysisDigest.keyMove.ply / 2)} 回合`
            : endState.label,
        });
        if (token) {
          sharePath = `/pages/index/index?xqx=${encodeURIComponent(token)}`;
        }
      } catch {
        sharePath = '/pages/index/index';
      }
    }
    setActiveWeappSharePayload({
      title: shareTitle,
      path: sharePath,
      imageUrl: endgameCoverUrl,
      source: 'endgame_share',
    });
    return () => {
      setActiveWeappSharePayload(null);
    };
  }, [movesLength, isWin, analysisDigest, endgameCoverUrl, finalFen, humanCamp, endState.label]);

  return (
    <div
      className="xq-board-stage px-3.5 py-2.5 rounded-xl border flex flex-col gap-2 xq-elevated"
      style={{
        borderColor: isWin ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)',
      }}
    >
      {/* 第一层：结果确认 + 轻量次级动作（收藏 / 分享战报） */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
          <span
            className="font-serif-sc font-bold text-sm"
            style={{
              color: isWin ? 'var(--xq-accent-jade)' : 'var(--xq-eval-red)',
            }}
          >
            {endState.label}
          </span>
          <span className="xq-text-muted text-xs">·</span>
          <span className="text-xs xq-text-secondary truncate">{endState.detail}</span>
          {lastMatchDelta !== null && (
            <span
              className="font-mono-tabular text-xs font-bold px-1.5 py-0.5 rounded-md"
              style={{
                color: lastMatchDelta >= 0 ? 'var(--xq-accent-jade)' : 'var(--xq-eval-red)',
                backgroundColor:
                  lastMatchDelta >= 0 ? 'var(--xq-jade-soft-bg)' : 'var(--xq-crimson-soft-bg)',
              }}
            >
              {isRatedExam ? '评测 ' : ''}
              {lastMatchDelta >= 0 ? `+${lastMatchDelta}` : lastMatchDelta} 分
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleStar && movesLength > 0 && (
            <button
              type="button"
              onClick={onToggleStar}
              title={isStarred ? '取消收藏' : '收藏本局'}
              aria-label={isStarred ? '取消收藏' : '收藏本局'}
              className="min-w-[34px] min-h-[34px] rounded-lg xq-btn-secondary inline-flex items-center justify-center cursor-pointer"
            >
              <Star
                className="w-3.5 h-3.5 shrink-0"
                fill={isStarred ? 'currentColor' : 'none'}
                style={isStarred ? { color: 'var(--xq-accent-gold)' } : undefined}
              />
            </button>
          )}
          {process.env.TARO_ENV === 'weapp' && movesLength > 0 && isHighlightGame && (
            <TaroButton
              openType="share"
              className="min-h-[34px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1"
              style={{ margin: 0, lineHeight: 'normal' }}
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>{isWin ? '晒局发群' : '发给棋友'}</span>
            </TaroButton>
          )}
          {movesLength > 0 && (
            <button
              type="button"
              disabled={isExportingReport}
              onClick={onExportReport}
              title="保存复盘长图"
              aria-label="保存复盘长图"
              className="min-w-[34px] min-h-[34px] rounded-lg xq-btn-secondary inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              {isExportingReport ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <ImageDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* 第二层：即时对局分析数据（终局核心关注点） */}
      {isPostGameScanning ? (
        <div
          className="px-2.5 py-2 rounded-lg xq-surface flex items-center gap-2 text-xs xq-text-secondary"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
          <span className="truncate">引擎正在诊断本局精准度、着法质量与关键转折…</span>
        </div>
      ) : hasPostGameReviewed && analysisDigest ? (
        <div className="px-2.5 py-2 rounded-lg xq-surface flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
            <div className="flex items-center gap-1.5 font-mono-tabular">
              <span className="xq-text-muted">
                {opponentMode === 'ai' ? '本方精准度' : '精准度'}
              </span>
              {opponentMode === 'ai' ? (
                <span className="font-bold text-[13px]" style={{ color: 'var(--xq-accent-gold)' }}>
                  {analysisDigest.primaryAccuracy}%
                </span>
              ) : (
                <span className="font-bold text-xs xq-text-primary">
                  红 {analysisDigest.redAcc}% · 黑 {analysisDigest.blackAcc}%
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 font-mono-tabular">
              <span style={{ color: 'var(--xq-accent-jade)' }}>佳着 {analysisDigest.greatCount}</span>
              <span className="xq-text-muted">缓 {analysisDigest.inaccuracyCount}</span>
              <span
                style={{
                  color:
                    analysisDigest.mistakeCount > 0
                      ? 'var(--xq-eval-red)'
                      : 'var(--xq-text-muted)',
                }}
              >
                失着 {analysisDigest.mistakeCount}
              </span>
            </div>
          </div>

          {analysisDigest.keyMove ? (
            <div
              className="pt-1.5 border-t flex items-center justify-between gap-2 text-xs"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <span className="xq-text-secondary truncate">
                关键转折：第 {Math.ceil(analysisDigest.keyMove.ply / 2)} 回合{' '}
                <span className="font-serif-sc font-semibold xq-text-primary">
                  {analysisDigest.keyMove.notation}
                </span>
              </span>
              {onJumpToReviewPly && (
                <button
                  type="button"
                  onClick={() => onJumpToReviewPly(Math.max(0, analysisDigest.keyMove!.ply - 1))}
                  className="font-semibold shrink-0 cursor-pointer whitespace-nowrap"
                  style={{ color: 'var(--xq-accent-gold)' }}
                >
                  查看该手 →
                </button>
              )}
            </div>
          ) : (
            <div
              className="pt-1.5 border-t text-xs xq-text-muted"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              全盘发挥稳健 · 未出现明显大漏
            </div>
          )}

          {postGameMistakeCount > 0 && onOpenMistakeBook && (
            <div
              className="pt-1.5 border-t flex items-center justify-between gap-2 text-xs"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <span className="xq-text-muted truncate">
                {isRatedExam && !isWin
                  ? `先练这 ${postGameMistakeCount} 处失着再战考官，胜率更高`
                  : `已收录 ${postGameMistakeCount} 处本方失着至错题本`}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {showDailyTrainSubscribe && !hasDailyTrainSubscribed && !dailyTrainRemindDone && (
                  <button
                    type="button"
                    onClick={() => {
                      void requestWeappSubscribe(['daily_train']).then((res) => {
                        if (res.acceptedScenes.includes('daily_train')) {
                          setDailyTrainRemindDone(true);
                        }
                      });
                    }}
                    className="xq-text-secondary hover:underline cursor-pointer whitespace-nowrap"
                  >
                    明日提醒
                  </button>
                )}
                {dailyTrainRemindDone && (
                  <span className="whitespace-nowrap" style={{ color: 'var(--xq-accent-jade)' }}>
                    已设提醒
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    tryPiggybackWeappSubscribe('daily_train');
                    onOpenMistakeBook();
                  }}
                  className="font-semibold cursor-pointer whitespace-nowrap"
                  style={{ color: 'var(--xq-accent-gold)' }}
                >
                  去练错题 →
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};
