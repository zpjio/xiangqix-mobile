import React from 'react';
import { Compass, GraduationCap, Play } from 'lucide-react';
import {
  type BoardMatrix,
  type Camp,
  type EngineEvaluation,
  type HighlightMoment,
  type MoveRecord,
  type detectOpeningDeviation,
  formatChineseMove,
  iccsToCoords,
} from '@xiangqix/core';
import type { queryOpeningBookContinuations } from '@xiangqix/core/data/openingBook';
import { AnalysisPanel } from '../AnalysisPanel';

export type OpeningDockTab = 'engine' | 'review' | 'book';

export interface OpeningRetryMistake {
  ply: number;
  playedIccs: string;
  playedNotation: string;
  bestMoveIccs: string;
  bestMoveNotation: string;
  status: 'prompt' | 'solved' | 'wrong';
  feedback: string;
}

export type OpeningBookLookup = ReturnType<typeof queryOpeningBookContinuations>;
export type OpeningDeviation = ReturnType<typeof detectOpeningDeviation>;

export interface OpeningAnalysisDockProps {
  /** desktop = 右侧聚合分析舱；mobile = 底部抽屉（列表更舒展、行更大） */
  variant: 'desktop' | 'mobile';
  tab: OpeningDockTab;
  moves: MoveRecord[];
  activePly: number;
  evaluation: EngineEvaluation | null;
  analysisEnabled: boolean;
  isEvaluating: boolean;
  isReviewing: boolean;
  reviewProgress: { completed: number; total: number } | null;
  reviewCostHint?: string;
  savedMistakeIds: Set<string>;
  highlights: HighlightMoment[];
  reviewFocusCamp?: Camp;
  mistakeList: MoveRecord[];
  retryMistake: OpeningRetryMistake | null;
  board: BoardMatrix;
  bookLookup: OpeningBookLookup;
  openingDeviation: OpeningDeviation;
  onCollectAllMistakes: () => void;
  onCollectSingleMistake: (move: MoveRecord) => void;
  onStartRetryMistake: (move: MoveRecord) => void;
  onSelectPly: (ply: number) => void;
  onPlayPvMove: (iccs: string) => void;
  onRunReview: () => void;
  onToggleAnalysis: () => void;
  onTryBestMove: (move: MoveRecord) => void;
  onExportReport: () => void;
  isExportingReport: boolean;
  onPlayBookMove: (iccs: string) => void;
  onOpenCloudLibrary: () => void;
  onOpenRepertoireLibrary?: () => void;
}

/**
 * 拆棋分析舱内容：桌面右侧聚合分析舱与移动端底部抽屉共用，
 * 统一「算路 / 复盘 / 定式」三段内容与败着当场重练入口。
 */
export const OpeningAnalysisDock: React.FC<OpeningAnalysisDockProps> = (props) => {
  const {
    variant,
    tab,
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
    board,
    bookLookup,
    openingDeviation,
    onCollectAllMistakes,
    onCollectSingleMistake,
    onStartRetryMistake,
    onSelectPly,
    onPlayPvMove,
    onRunReview,
    onToggleAnalysis,
    onTryBestMove,
    onExportReport,
    isExportingReport,
    onPlayBookMove,
    onOpenCloudLibrary,
    onOpenRepertoireLibrary,
  } = props;

  if (tab !== 'book') {
    const keyTurningPoints = [...mistakeList]
      .sort((a, b) => Math.abs(b.deltaCp ?? 0) - Math.abs(a.deltaCp ?? 0))
      .slice(0, 2);

    const reviewTopSlot =
      keyTurningPoints.length > 0 ? (
        <div className="p-3 rounded-xl xq-elevated flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold font-serif-sc xq-text-primary flex items-center gap-1.5">
              <GraduationCap
                className="w-4 h-4 shrink-0"
                style={{ color: 'var(--xq-accent-gold)' }}
              />
              <span>本局关键拐点（共 {mistakeList.length} 处失着）</span>
            </span>
            <button
              type="button"
              onClick={onCollectAllMistakes}
              className="min-h-[34px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              全收错题本
            </button>
          </div>
          <div className="flex flex-col gap-1.5">
            {keyTurningPoints.map((m) => {
              const isRetryingThis = retryMistake?.ply === m.ply;
              const absLoss = Math.abs(m.deltaCp ?? 0);
              const lossLabel =
                absLoss >= 100 ? `亏 ${(absLoss / 100).toFixed(1)} 兵` : '丢先手';
              return (
                <div
                  key={m.id}
                  className="px-2.5 py-2 rounded-lg xq-surface flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex items-center gap-1.5 text-xs">
                    <span className="font-mono-tabular xq-text-muted shrink-0">
                      第{m.ply}手
                    </span>
                    <span className="font-serif-sc font-semibold xq-text-primary shrink-0">
                      {m.notation}
                    </span>
                    <span
                      className="font-mono-tabular truncate"
                      style={{ color: 'var(--xq-eval-red)' }}
                    >
                      {lossLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartRetryMistake(m)}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer whitespace-nowrap ${
                      isRetryingThis ? 'xq-btn-primary' : 'xq-btn-secondary'
                    }`}
                  >
                    {isRetryingThis ? '重走中' : '重走这一步'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null;

    return (
      <AnalysisPanel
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
        controlledTab={tab}
        hideInternalTabs
        showMovesInEngine
        focusCamp={reviewFocusCamp}
        reviewTopSlot={reviewTopSlot}
        onSelectPly={onSelectPly}
        onPlayPvMove={onPlayPvMove}
        onRunReview={onRunReview}
        onToggleAnalysis={onToggleAnalysis}
        onCollectAllMistakes={onCollectAllMistakes}
        onCollectSingleMistake={onCollectSingleMistake}
        onTryBestMove={onTryBestMove}
        onExportReport={onExportReport}
        isExportingReport={isExportingReport}
      />
    );
  }

  const continuations = variant === 'desktop' ? bookLookup.continuations.slice(0, 6) : bookLookup.continuations;

  if (continuations.length === 0) {
    if (variant === 'mobile') {
      return (
        <div className="p-4 rounded-xl xq-elevated flex flex-col items-center gap-2.5 text-center">
          <span className="text-xs xq-text-secondary">
            当前盘面已进入中残局自由拆解阶段，可前往「开局背谱」系统训练多分支谱库。
          </span>
          <div className="flex items-center gap-2 flex-wrap justify-center">
            <button
              type="button"
              onClick={onOpenCloudLibrary}
              className="min-h-[42px] px-4 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
            >
              浏览云端谱库
            </button>
            {onOpenRepertoireLibrary && (
              <button
                type="button"
                onClick={onOpenRepertoireLibrary}
                className="min-h-[42px] px-4 rounded-xl xq-btn-secondary text-xs font-semibold cursor-pointer"
              >
                去开局背谱
              </button>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5">
            <Compass className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
            <span className="text-xs font-semibold xq-text-primary">
              {bookLookup.currentOpening
                ? `${bookLookup.currentOpening.category} · ${bookLookup.currentOpening.name}`
                : '已进入中残局推演'}
            </span>
          </div>
        </div>
        <div className="p-4 rounded-xl xq-elevated flex flex-col items-start gap-2.5">
          <span className="text-xs xq-text-secondary leading-relaxed">
            {openingDeviation
              ? `第 ${openingDeviation.divergePly} 手已脱谱，谱库正着推荐「${openingDeviation.expectedNotation}」。`
              : '当前盘面已脱离基础定式词典，可切回「分析」结合引擎推荐拆解，或前往开局背谱系统训练。'}
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onOpenCloudLibrary}
              className="min-h-[38px] px-3 rounded-lg xq-btn-primary text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              浏览云端谱库
            </button>
            {onOpenRepertoireLibrary && (
              <button
                type="button"
                onClick={onOpenRepertoireLibrary}
                className="min-h-[38px] px-3 rounded-lg xq-btn-secondary text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                去开局背谱
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      {variant === 'desktop' && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5">
            <Compass className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
            <span className="text-xs font-semibold xq-text-primary">
              {bookLookup.currentOpening
                ? `${bookLookup.currentOpening.category} · ${bookLookup.currentOpening.name}`
                : activePly <= 14
                ? '标准开局定式词典'
                : '已进入中残局推演'}
            </span>
          </div>
        </div>
      )}
      <div className="rounded-xl overflow-hidden xq-elevated">
        {continuations.map((cont, idx) => {
          const c = iccsToCoords(cont.nextIccs);
          const chineseMove = c
            ? formatChineseMove(board, c.fromRow, c.fromCol, c.toRow, c.toCol)
            : cont.nextIccs;
          return (
            <button
              key={cont.nextIccs}
              type="button"
              onClick={() => onPlayBookMove(cont.nextIccs)}
              className={`w-full ${
                variant === 'desktop' ? 'px-3 py-2.5' : 'px-3.5 py-3'
              } text-left hover:bg-[var(--xq-bg-hover)] transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                idx > 0 ? 'border-t' : ''
              }`}
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-serif-sc font-bold xq-text-primary">{chineseMove}</span>
                  <span className="xq-text-muted">·</span>
                  <span className="xq-text-secondary truncate">{cont.variationName}</span>
                </div>
                <div className="text-xs xq-text-muted mt-0.5">
                  {cont.category} · 谱深 {cont.depthPlies} 手
                </div>
              </div>
              <span
                className="text-xs font-medium flex items-center gap-1 shrink-0"
                style={{ color: 'var(--xq-accent-gold)' }}
              >
                <Play className={variant === 'desktop' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                <span>走此变</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
