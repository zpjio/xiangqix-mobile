import React from 'react';
import {
  AlertTriangle,
  Award,
  GitBranch,
  GraduationCap,
  ImageDown,
  Lightbulb,
  Radar,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { BestMoveExplanation, EngineEvaluation, GameEndState } from '@xiangqix/core';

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
          <p className="text-xs xq-text-secondary leading-relaxed mt-0.5">{guard.reason}</p>
          {guard.safeSuggestions.length > 0 && (
            <div className="text-xs mt-1 leading-snug">
              <span className="font-semibold" style={{ color: 'var(--xq-accent-jade)' }}>
                安全参考：
              </span>
              <span className="font-serif-sc font-medium xq-text-primary">
                {guard.safeSuggestions.join(' · ')}
              </span>
            </div>
          )}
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
        照走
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

export const HintCardBanner: React.FC<{ hint: ActiveHintState; onClose: () => void }> = ({
  hint,
  onClose,
}) => (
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
        <span className="text-xs font-serif-sc font-bold xq-text-primary">
          支招：{hint.evaluation.bestMoveNotation || hint.evaluation.bestMoveIccs}
        </span>
        {hint.explanation?.tags.map((tag) => (
          <span
            key={tag}
            className="px-1.5 py-0.5 rounded-md text-xs font-semibold"
            style={{
              backgroundColor: 'var(--xq-jade-soft-bg)',
              color: 'var(--xq-accent-jade)',
            }}
          >
            {tag}
          </span>
        ))}
        <span className="text-xs font-mono-tabular xq-text-muted">D{hint.evaluation.depth}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="关闭支招提示"
        className="p-1 rounded-lg xq-text-muted hover:text-[var(--xq-text-primary)] cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
    {hint.explanation && (
      <>
        <div className="text-xs leading-relaxed xq-text-primary">{hint.explanation.headline}</div>
        {hint.explanation.detail && (
          <div className="text-xs leading-snug xq-text-secondary">{hint.explanation.detail}</div>
        )}
      </>
    )}
    {hint.explanation && hint.explanation.pvNotation.length >= 2 && (
      <div className="text-xs font-serif-sc xq-text-muted truncate">
        后续主变：{hint.explanation.pvNotation.slice(0, 5).join(' → ')}
      </div>
    )}
  </div>
);

export const EndgameSummaryBanner: React.FC<{
  endState: GameEndState;
  humanCamp: 'red' | 'black';
  lastMatchDelta: number | null;
  movesLength: number;
  isExportingReport: boolean;
  onExportReport: () => void;
  isPostGameScanning: boolean;
  hasPostGameReviewed: boolean;
  postGameMistakeCount: number;
  onOpenMistakeBook?: () => void;
}> = ({
  endState,
  humanCamp,
  lastMatchDelta,
  movesLength,
  isExportingReport,
  onExportReport,
  isPostGameScanning,
  hasPostGameReviewed,
  postGameMistakeCount,
  onOpenMistakeBook,
}) => (
  <div
    className="xq-board-stage px-3.5 py-2.5 rounded-xl border flex flex-col gap-2 xq-elevated"
    style={{
      borderColor:
        endState.winner === humanCamp ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)',
    }}
  >
    <div className="flex items-center justify-between gap-2.5">
      <div className="min-w-0">
        <span
          className="font-serif-sc font-bold text-sm"
          style={{
            color: endState.winner === humanCamp ? 'var(--xq-accent-jade)' : 'var(--xq-eval-red)',
          }}
        >
          {endState.label}
        </span>
        <span className="mx-1.5 xq-text-muted">·</span>
        <span className="text-xs xq-text-secondary">{endState.detail}</span>
        {lastMatchDelta !== null && (
          <span
            className="ml-2 font-mono-tabular text-xs font-bold"
            style={{
              color: lastMatchDelta >= 0 ? 'var(--xq-accent-jade)' : 'var(--xq-eval-red)',
            }}
          >
            {lastMatchDelta >= 0 ? `+${lastMatchDelta}` : lastMatchDelta} 分
          </span>
        )}
      </div>
      {movesLength > 0 && (
        <button
          type="button"
          disabled={isExportingReport}
          onClick={onExportReport}
          title="分享战报图"
          aria-label="分享战报图"
          className="min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <ImageDown className="w-3.5 h-3.5 shrink-0" />
          <span>{isExportingReport ? '生成中…' : '战报'}</span>
        </button>
      )}
    </div>
    {(isPostGameScanning || hasPostGameReviewed) && (
      <div
        className="pt-1.5 border-t flex items-center justify-between gap-2 text-xs"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <span className="xq-text-secondary truncate">
          {isPostGameScanning
            ? '引擎正在快速诊断本局失着与胜率曲线…'
            : postGameMistakeCount > 0
            ? `发现 ${postGameMistakeCount} 处本方关键失着 · 已自动收录至「错题档案」`
            : '本局发挥稳健 · 未发现明显大漏'}
        </span>
        {!isPostGameScanning && postGameMistakeCount > 0 && onOpenMistakeBook && (
          <button
            type="button"
            onClick={onOpenMistakeBook}
            className="font-semibold shrink-0 cursor-pointer"
            style={{ color: 'var(--xq-accent-gold)' }}
          >
            去练错题 →
          </button>
        )}
      </div>
    )}
  </div>
);
