import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, BookMarked, ChevronRight, Flame, GitBranch, ImageDown, Play, RotateCcw, Sparkles } from 'lucide-react';
import {
  Camp,
  EngineEvaluation,
  explainBestMove,
  HighlightMoment,
  MoveQuality,
  MoveRecord,
  synthesizePlainReviewSummary,
} from '@xiangqix/core';
import { computePhaseAccuracy } from '@/adapters/engineClient';
import { EvalGraph } from './EvalGraph';
import { EngineStatusBadge } from './EngineStatusBadge';
import { SegmentedTabs } from './ui';

interface AnalysisPanelProps {
  moves: MoveRecord[];
  activePly: number;
  evaluation: EngineEvaluation | null;
  analysisEnabled: boolean;
  isEvaluating: boolean;
  isReviewing: boolean;
  reviewProgress: { completed: number; total: number } | null;
  savedMistakeIds?: Set<string>;
  highlights?: HighlightMoment[];
  onSelectPly: (ply: number) => void;
  onPlayPvMove: (iccs: string) => void;
  onRunReview: () => void;
  onToggleAnalysis: () => void;
  onCollectAllMistakes?: () => void;
  onCollectSingleMistake?: (move: MoveRecord) => void;
  onStartRetryMistake?: (move: MoveRecord) => void;
  retryingPly?: number;
  onTryBestMove?: (move: MoveRecord) => void;
  onExportReport?: () => void;
  isExportingReport?: boolean;
  reviewCostHint?: string;
  controlledTab?: 'moves' | 'engine' | 'review';
  hideInternalTabs?: boolean;
  showMovesInEngine?: boolean;
  reviewTopSlot?: React.ReactNode;
  /** 优先聚焦的用户阵营（存在时默认只展示己方漏着，支持手动切换双方） */
  focusCamp?: Camp;
}

const QUALITY_TEXT: Record<MoveQuality, { label: string; color: string }> = {
  brilliant: { label: '妙', color: 'var(--xq-badge-best)' },
  good: { label: '好', color: 'var(--xq-badge-good)' },
  neutral: { label: '', color: 'var(--xq-text-muted)' },
  inaccuracy: { label: '缓', color: 'var(--xq-badge-inaccuracy)' },
  mistake: { label: '疑', color: 'var(--xq-badge-mistake)' },
  blunder: { label: '漏', color: 'var(--xq-badge-blunder)' },
};

export const AnalysisPanel: React.FC<AnalysisPanelProps> = React.memo(({
  moves,
  activePly,
  evaluation,
  analysisEnabled,
  isEvaluating,
  isReviewing,
  reviewProgress,
  savedMistakeIds,
  highlights = [],
  onSelectPly,
  onPlayPvMove,
  onRunReview,
  onToggleAnalysis,
  onCollectAllMistakes,
  onCollectSingleMistake,
  onStartRetryMistake,
  retryingPly,
  onTryBestMove,
  onExportReport,
  isExportingReport = false,
  reviewCostHint,
  controlledTab,
  hideInternalTabs = false,
  showMovesInEngine = false,
  reviewTopSlot,
  focusCamp,
}) => {
  const [subTab, setSubTab] = useState<'moves' | 'engine' | 'review'>('moves');
  const [mistakeSideFilter, setMistakeSideFilter] = useState<'all' | Camp>(focusCamp ?? 'all');

  useEffect(() => {
    setMistakeSideFilter(focusCamp ?? 'all');
  }, [focusCamp]);

  const bestMoveExplanation = useMemo(() => {
    if (!evaluation || !evaluation.bestMoveIccs) return null;
    try {
      return explainBestMove({ fen: evaluation.fen, evaluation });
    } catch {
      return null;
    }
  }, [evaluation]);

  const pairedMoves = useMemo(() => {
    const pairs: { round: number; red?: MoveRecord; black?: MoveRecord }[] = [];
    for (let i = 0; i < moves.length; i += 2) {
      pairs.push({
        round: Math.floor(i / 2) + 1,
        red: moves[i],
        black: moves[i + 1],
      });
    }
    return pairs;
  }, [moves]);

  const reviewStats = useMemo(() => {
    const reviewed = moves.filter((m) => m.quality !== undefined);
    if (reviewed.length === 0) return null;
    const calcAcc = (camp: 'red' | 'black') => {
      const list = reviewed.filter((m) => m.camp === camp);
      if (list.length === 0) return 100;
      const avgLoss =
        list.reduce((acc, m) => acc + Math.min(350, Math.max(0, -(m.deltaCp ?? 0))), 0) / list.length;
      return Math.max(25, Math.min(99, Math.round(100 - avgLoss * 0.22)));
    };
    const mistakes = reviewed.filter((m) => m.quality === 'mistake' || m.quality === 'blunder');
    const turningPoints = reviewed.filter(
      (m) => m.quality === 'blunder' || m.quality === 'mistake' || m.quality === 'brilliant'
    );
    const phases = computePhaseAccuracy(moves);
    return {
      redAccuracy: calcAcc('red'),
      blackAccuracy: calcAcc('black'),
      phases,
      mistakes,
      turningPoints,
    };
  }, [moves]);

  const displayedMistakes = useMemo(() => {
    const list = reviewStats?.mistakes ?? [];
    if (mistakeSideFilter === 'all') return list;
    return list.filter((m) => m.camp === mistakeSideFilter);
  }, [reviewStats?.mistakes, mistakeSideFilter]);

  const qualityCounts = useMemo(() => {
    const reviewed = moves.filter((m) => m.quality !== undefined);
    const scoped =
      mistakeSideFilter === 'all' ? reviewed : reviewed.filter((m) => m.camp === mistakeSideFilter);
    const counts = { brilliant: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
    for (const m of scoped) {
      if (m.quality && m.quality in counts) {
        counts[m.quality as keyof typeof counts] += 1;
      }
    }
    return counts;
  }, [moves, mistakeSideFilter]);

  const dedupedHighlights = useMemo(() => {
    if (!reviewStats) return highlights;
    const mistakePlies = new Set(reviewStats.mistakes.map((m) => m.ply));
    return highlights.filter((h) => !mistakePlies.has(h.ply));
  }, [highlights, reviewStats]);

  const formatCp = (cp: number) => {
    const val = (cp / 100).toFixed(2);
    return cp >= 0 ? `+${val}` : val;
  };

  const activeSubTab = controlledTab ?? (analysisEnabled ? subTab : 'moves');

  const renderMovesTable = (maxHeightClass = 'max-h-60') => (
    <div className="rounded-xl overflow-hidden xq-elevated">
      <div
        className="grid grid-cols-[32px_1fr_1fr] sm:grid-cols-[40px_1fr_1fr] text-xs font-medium px-2.5 sm:px-3 py-2 border-b xq-text-muted"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <span>回</span>
        <span>红方着法</span>
        <span>黑方着法</span>
      </div>
      {pairedMoves.length === 0 ? (
        <div className="py-6 text-center text-xs xq-text-muted">在棋盘执子走棋，着法将按中文纵线实时记录</div>
      ) : (
        <div className={`${maxHeightClass} overflow-y-auto`}>
          {pairedMoves.map((pair, idx) => (
            <div
              key={pair.round}
              className={`grid grid-cols-[32px_1fr_1fr] sm:grid-cols-[40px_1fr_1fr] items-center px-2 sm:px-3 py-1 text-sm ${idx > 0 ? 'border-t' : ''}`}
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <span className="font-mono-tabular text-xs xq-text-muted">{pair.round}.</span>
              {pair.red ? (
                <button
                  type="button"
                  onClick={() => onSelectPly(pair.red!.ply)}
                  className={`min-h-[44px] sm:min-h-[36px] px-1.5 sm:px-2 py-1 rounded-md text-left flex items-center justify-between gap-1 min-w-0 cursor-pointer transition-colors ${
                    activePly === pair.red.ply ? 'font-bold' : 'hover:bg-[var(--xq-bg-hover)]'
                  }`}
                  style={
                    activePly === pair.red.ply
                      ? { backgroundColor: 'var(--xq-bg-active)', color: 'var(--xq-eval-red)' }
                      : undefined
                  }
                >
                  <span className="font-serif-sc whitespace-nowrap truncate">{pair.red.notation}</span>
                  {analysisEnabled && (
                    <span className="flex items-center gap-0.5 sm:gap-1 text-xs font-mono-tabular shrink-0">
                      {pair.red.quality && QUALITY_TEXT[pair.red.quality].label && (
                        <span
                          style={{
                            color: QUALITY_TEXT[pair.red.quality].color,
                            borderColor: QUALITY_TEXT[pair.red.quality].color,
                          }}
                          className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-[3px] border text-xs font-serif-sc font-bold leading-none"
                        >
                          {QUALITY_TEXT[pair.red.quality].label}
                        </span>
                      )}
                      {pair.red.evalAfter !== undefined && (
                        <span className="xq-text-muted">{formatCp(pair.red.evalAfter)}</span>
                      )}
                    </span>
                  )}
                </button>
              ) : (
                <span />
              )}

              {pair.black ? (
                <button
                  type="button"
                  onClick={() => onSelectPly(pair.black!.ply)}
                  className={`min-h-[44px] sm:min-h-[36px] px-1.5 sm:px-2 py-1 rounded-md text-left flex items-center justify-between gap-1 min-w-0 cursor-pointer transition-colors ${
                    activePly === pair.black.ply ? 'font-bold' : 'hover:bg-[var(--xq-bg-hover)]'
                  }`}
                  style={
                    activePly === pair.black.ply
                      ? { backgroundColor: 'var(--xq-bg-active)', color: 'var(--xq-text-primary)' }
                      : undefined
                  }
                >
                  <span className="font-serif-sc whitespace-nowrap truncate">{pair.black.notation}</span>
                  {analysisEnabled && (
                    <span className="flex items-center gap-0.5 sm:gap-1 text-xs font-mono-tabular shrink-0">
                      {pair.black.quality && QUALITY_TEXT[pair.black.quality].label && (
                        <span
                          style={{
                            color: QUALITY_TEXT[pair.black.quality].color,
                            borderColor: QUALITY_TEXT[pair.black.quality].color,
                          }}
                          className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-[3px] border text-xs font-serif-sc font-bold leading-none"
                        >
                          {QUALITY_TEXT[pair.black.quality].label}
                        </span>
                      )}
                      {pair.black.evalAfter !== undefined && (
                        <span className="xq-text-muted">{formatCp(pair.black.evalAfter)}</span>
                      )}
                    </span>
                  )}
                </button>
              ) : (
                <span className="px-2 text-xs xq-text-muted">待落子</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {!hideInternalTabs && analysisEnabled && (
        <SegmentedTabs
          fullWidth
          ariaLabel="棋局分析面板切换"
          value={subTab}
          onChange={setSubTab}
          items={[
            { id: 'moves', label: `着法棋谱 (${moves.length})` },
            { id: 'engine', label: '实时分析' },
            { id: 'review', label: '全盘分析' },
          ]}
        />
      )}

      {activeSubTab === 'moves' && renderMovesTable('max-h-60')}

      {activeSubTab === 'engine' && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-0.5 gap-2">
            <div className="text-xs xq-text-secondary flex items-center gap-1.5 min-w-0 flex-wrap">
              <EngineStatusBadge
                variant="pill"
                lastDepth={evaluation?.depth}
                lastNodes={evaluation?.nodes}
                lastBackend={evaluation?.engineBackend}
              />
            </div>
            <button
              type="button"
              onClick={onToggleAnalysis}
              className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                analysisEnabled ? 'xq-btn-engine-on' : 'xq-btn-secondary'
              }`}
            >
              {analysisEnabled ? '引擎已开' : '开启引擎'}
            </button>
          </div>

          {!analysisEnabled ? (
            <div className="p-4 rounded-xl text-xs xq-text-muted text-center xq-elevated">
              已暂停实时分析，点击右上“开启引擎”即可查看推荐变例与威胁提示
            </div>
          ) : isEvaluating && !evaluation ? (
            <div className="p-4 rounded-xl text-xs xq-text-muted text-center xq-elevated">
              本地引擎正在计算最佳变例…
            </div>
          ) : evaluation && evaluation.pvs.length > 0 ? (
            <div className="flex flex-col gap-2">
              {bestMoveExplanation && (
                <div
                  className="rounded-xl border p-3 xq-elevated flex flex-col gap-1.5"
                  style={{
                    borderColor: 'rgba(42, 112, 83, 0.28)',
                    backgroundColor: 'rgba(42, 112, 83, 0.06)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
                      <span className="text-xs font-semibold" style={{ color: 'var(--xq-accent-jade)' }}>
                        最佳着原理
                      </span>
                      {bestMoveExplanation.tags.map((tag) => (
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
                    </div>

                  </div>
                  <div className="text-xs leading-relaxed xq-text-primary">
                    {bestMoveExplanation.headline}
                  </div>
                  {bestMoveExplanation.detail && (
                    <div className="text-xs leading-snug xq-text-secondary">
                      {bestMoveExplanation.detail}
                    </div>
                  )}
                </div>
              )}
              <div className="rounded-xl overflow-hidden xq-elevated">
              {evaluation.pvs.map((pv, idx) => (
                <button
                  key={pv.rank}
                  type="button"
                  onClick={() => pv.movesIccs[0] && onPlayPvMove(pv.movesIccs[0])}
                  className={`w-full text-left p-3 hover:bg-[var(--xq-bg-hover)] transition-colors cursor-pointer flex items-center justify-between gap-2 ${idx > 0 ? 'border-t' : ''}`}
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className="font-mono-tabular font-bold"
                        style={{ color: pv.rank === 1 ? 'var(--xq-accent-jade)' : 'var(--xq-text-secondary)' }}
                      >
                        主变 {pv.rank}
                      </span>
                      <span className="font-mono-tabular font-semibold xq-text-primary">{formatCp(pv.scoreCp)}</span>
                      <span aria-hidden="true" className="xq-text-muted">·</span>
                      <span className="font-mono-tabular xq-text-muted">红胜率 {pv.winRateRed}%</span>
                    </div>
                    <div className="mt-1 font-serif-sc text-sm xq-text-primary truncate">
                      {pv.movesNotation.join('  ')}
                    </div>
                  </div>
                  <span className="text-xs xq-text-muted flex items-center gap-0.5 shrink-0">
                    <Play className="w-3.5 h-3.5" />
                    试演
                  </span>
                </button>
              ))}
              {evaluation.threatMoveNotation && (
                <div
                  className="px-3 py-2.5 text-xs border-t flex items-center justify-between"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <span className="xq-text-secondary">对方潜在威胁着法</span>
                  <span className="font-serif-sc font-semibold" style={{ color: 'var(--xq-eval-red)' }}>
                    {evaluation.threatMoveNotation}
                  </span>
                </div>
              )}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl text-xs xq-text-muted text-center xq-elevated">
              当前局面已无合法着法
            </div>
          )}
          {showMovesInEngine && moves.length > 0 && (
            <div className="pt-1">
              <div className="flex items-center justify-between px-0.5 mb-1.5 text-xs xq-text-muted">
                <span>着法记录</span>
                <span className="font-mono-tabular">共 {moves.length} 手</span>
              </div>
              {renderMovesTable('max-h-52')}
            </div>
          )}
        </div>
      )}

      {activeSubTab === 'review' && (
        <div className="flex flex-col gap-3">
          {reviewTopSlot}
          {!reviewStats && (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs xq-text-secondary">
                {analysisEnabled ? '全盘分析与失着诊断' : '当前未开启分析'}
                {analysisEnabled && reviewCostHint && (
                  <span className="ml-1.5 font-mono-tabular text-xs" style={{ color: 'var(--xq-accent-gold)' }}>
                    · {reviewCostHint}
                  </span>
                )}
              </div>
              {analysisEnabled && (
                <button
                  type="button"
                  disabled={moves.length < 2 || isReviewing}
                  onClick={onRunReview}
                  className={`min-h-[36px] px-3 rounded-lg text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    moves.length < 2 || isReviewing
                      ? 'xq-btn-disabled font-medium'
                      : 'xq-btn-primary font-semibold cursor-pointer'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {isReviewing && reviewProgress
                      ? `分析中 ${reviewProgress.completed}/${reviewProgress.total}`
                      : '全盘分析'}
                  </span>
                </button>
              )}
            </div>
          )}

          {!analysisEnabled ? (
            <div className="p-4 rounded-xl text-xs xq-text-muted text-center xq-elevated flex flex-col items-center gap-2.5">
              <span>当前已关闭分析，开启“分析”后即可查看胜率走势、阶段精准度与关键失误诊断</span>
              <button
                type="button"
                onClick={onToggleAnalysis}
                className="min-h-[40px] sm:min-h-[38px] px-3.5 rounded-lg xq-btn-primary text-xs font-medium cursor-pointer"
              >
                开启分析
              </button>
            </div>
          ) : (
            <>
              {/* 1. 总览成绩卡（单卡融合：红黑精准度 + 妙/好/缓/疑/漏分布 + 开中残 + 导出长图） */}
              {reviewStats && (
                <div className="rounded-xl xq-card overflow-hidden">
                  <div
                    className="px-3 py-2 border-b flex items-center justify-between gap-2"
                    style={{ borderColor: 'var(--xq-border-subtle)' }}
                  >
                    <span className="text-xs font-semibold xq-text-primary">对局总览</span>
                    {onExportReport && (
                      <button
                        type="button"
                        disabled={moves.length === 0 || isExportingReport}
                        onClick={onExportReport}
                        className="min-h-[32px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <ImageDown className="w-3.5 h-3.5 shrink-0" />
                        <span>{isExportingReport ? '生成中…' : '导出长图'}</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2">
                    <div className="p-3 border-r" style={{ borderColor: 'var(--xq-border-subtle)' }}>
                      <div className="text-xs xq-text-muted">红方整局精准度</div>
                      <div className="text-lg font-bold font-mono-tabular mt-0.5" style={{ color: 'var(--xq-eval-red)' }}>
                        {reviewStats.redAccuracy}%
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-xs xq-text-muted">黑方整局精准度</div>
                      <div className="text-lg font-bold font-mono-tabular mt-0.5 xq-text-primary">
                        {reviewStats.blackAccuracy}%
                      </div>
                    </div>
                  </div>

                  {/* 着法质量分布计数条（妙 / 好 / 缓 / 疑 / 漏） */}
                  <div
                    className="grid grid-cols-5 px-2 py-2 border-t text-center font-mono-tabular text-xs"
                    style={{ borderColor: 'var(--xq-border-subtle)' }}
                  >
                    {(
                      [
                        { key: 'brilliant', label: '妙', color: 'var(--xq-badge-best)' },
                        { key: 'good', label: '好', color: 'var(--xq-badge-good)' },
                        { key: 'inaccuracy', label: '缓', color: 'var(--xq-badge-inaccuracy)' },
                        { key: 'mistake', label: '疑', color: 'var(--xq-badge-mistake)' },
                        { key: 'blunder', label: '漏', color: 'var(--xq-badge-blunder)' },
                      ] as const
                    ).map((item) => (
                      <div key={item.key} className="flex flex-col items-center gap-0.5">
                        <span className="font-serif-sc font-bold" style={{ color: item.color }}>
                          {item.label}
                        </span>
                        <span className="font-bold xq-text-primary">{qualityCounts[item.key]}</span>
                      </div>
                    ))}
                  </div>

                  <div
                    className="grid grid-cols-3 gap-2 p-2.5 border-t text-center"
                    style={{ borderColor: 'var(--xq-border-subtle)' }}
                  >
                    <div>
                      <div className="text-xs xq-text-muted">开局</div>
                      <div className="text-sm font-bold font-mono-tabular xq-text-primary mt-0.5">
                        {reviewStats.phases.opening !== null ? `${reviewStats.phases.opening}%` : '--'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs xq-text-muted">中局</div>
                      <div className="text-sm font-bold font-mono-tabular xq-text-primary mt-0.5">
                        {reviewStats.phases.middlegame !== null ? `${reviewStats.phases.middlegame}%` : '--'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs xq-text-muted">残局</div>
                      <div className="text-sm font-bold font-mono-tabular xq-text-primary mt-0.5">
                        {reviewStats.phases.endgame !== null ? `${reviewStats.phases.endgame}%` : '--'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. 双色可拖动胜率曲线 */}
              <EvalGraph moves={moves} activePly={activePly} onSelectPly={onSelectPly} />

              {dedupedHighlights.length > 0 && (
                <div className="rounded-xl overflow-hidden xq-elevated">
                  <div className="px-3 py-2 text-xs font-medium xq-text-secondary flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5" style={{ color: 'var(--xq-eval-red)' }} />
                    <span>精彩高光时刻（点选直达）</span>
                  </div>
                  {dedupedHighlights.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onSelectPly(h.ply)}
                      className="w-full px-3 py-2.5 border-t text-left hover:bg-[var(--xq-bg-hover)] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      style={{ borderColor: 'var(--xq-border-subtle)' }}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-serif-sc font-bold xq-text-primary truncate">{h.title}</div>
                        <div className="text-xs xq-text-muted mt-0.5 leading-relaxed">{h.subtitle}</div>
                      </div>
                      <ChevronRight className="w-4 h-4 xq-text-muted shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {/* 3. 统一白话失误拆解（去重唯一列表：每条均支持重走 + 试演正着 + 收错题） */}
              {reviewStats ? (
                reviewStats.mistakes.length > 0 ? (
                  <div className="rounded-xl xq-card">
                    <div className="px-3 py-2 text-xs font-medium xq-text-secondary flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <BarChart3 className="w-3.5 h-3.5" />
                        <span>失误拆解（点选直达盘面）</span>
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <div
                          className="inline-flex items-center rounded-lg p-0.5 border text-xs"
                          style={{ borderColor: 'var(--xq-border-subtle)' }}
                        >
                          {(
                            [
                              { id: 'red', label: focusCamp === 'red' ? '红(我)' : '红方' },
                              { id: 'black', label: focusCamp === 'black' ? '黑(我)' : '黑方' },
                              { id: 'all', label: '双方' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setMistakeSideFilter(opt.id)}
                              className={`min-h-[34px] px-2.5 rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                                mistakeSideFilter === opt.id
                                  ? 'xq-option-selected font-semibold'
                                  : 'xq-text-muted hover:text-[var(--xq-text-primary)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {onCollectAllMistakes && (
                          <button
                            type="button"
                            onClick={onCollectAllMistakes}
                            className="min-h-[34px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <BookMarked className="w-3.5 h-3.5" />
                            <span>全收错题</span>
                          </button>
                        )}
                      </div>
                    </div>
                    {displayedMistakes.length === 0 ? (
                      <div
                        className="px-3 py-4 border-t text-center text-xs xq-text-muted"
                        style={{ borderColor: 'var(--xq-border-subtle)' }}
                      >
                        {mistakeSideFilter === 'red' ? '红方' : '黑方'}本局无明显疑着或漏着
                      </div>
                    ) : (
                      displayedMistakes.slice(0, 8).map((m) => {
                        const diagnosis = synthesizePlainReviewSummary(m);
                        const isFocused = activePly === Math.max(0, m.ply - 1);
                        const isRetryingThis = retryingPly === m.ply;
                        const diagColor =
                          diagnosis.tone === 'crimson'
                            ? 'var(--xq-badge-blunder)'
                            : diagnosis.tone === 'amber'
                            ? 'var(--xq-badge-mistake)'
                            : 'var(--xq-accent-jade)';
                        return (
                          <div
                            key={m.id}
                            className="px-3 py-2.5 border-t flex flex-col gap-2 transition-colors"
                            style={{
                              borderColor: 'var(--xq-border-subtle)',
                              ...(isFocused ? { backgroundColor: 'var(--xq-bg-active)' } : {}),
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectPly(Math.max(0, m.ply - 1))}
                              className="w-full text-left cursor-pointer"
                            >
                              <div className="text-xs flex items-center flex-wrap gap-1.5">
                                <span
                                  className="px-1 py-0.5 rounded text-xs font-semibold leading-none"
                                  style={{
                                    backgroundColor:
                                      m.camp === 'red' ? 'var(--xq-crimson-soft-bg)' : 'rgba(120, 120, 128, 0.16)',
                                    color: m.camp === 'red' ? 'var(--xq-eval-red)' : 'var(--xq-text-secondary)',
                                  }}
                                >
                                  {m.camp === 'red' ? '红' : '黑'}
                                </span>
                                <span className="font-mono-tabular xq-text-muted">第{m.ply}手</span>
                                <span className="font-serif-sc font-semibold xq-text-primary">{m.notation}</span>
                                <span
                                  className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-[3px] border text-xs font-serif-sc font-bold leading-none"
                                  style={{
                                    color: QUALITY_TEXT[m.quality!].color,
                                    borderColor: QUALITY_TEXT[m.quality!].color,
                                  }}
                                >
                                  {QUALITY_TEXT[m.quality!].label}
                                </span>
                                <span className="text-xs font-semibold" style={{ color: diagColor }}>
                                  {diagnosis.category}
                                </span>
                                {diagnosis.pawnLossText && (
                                  <span className="text-xs font-mono-tabular xq-text-muted">
                                    · {diagnosis.pawnLossText}
                                  </span>
                                )}
                              </div>
                              {m.bestMoveNotation && (
                                <div className="text-xs mt-1 flex items-center gap-1.5 flex-wrap">
                                  <span className="xq-text-muted">实战</span>
                                  <span
                                    className="font-serif-sc xq-text-secondary line-through"
                                    style={{ textDecorationColor: 'var(--xq-eval-red)' }}
                                  >
                                    {m.notation}
                                  </span>
                                  <span className="xq-text-muted" aria-hidden="true">→</span>
                                  <span className="font-semibold" style={{ color: 'var(--xq-accent-jade)' }}>
                                    正着 {m.bestMoveNotation}
                                  </span>
                                </div>
                              )}
                              <div className="text-xs xq-text-secondary mt-1 leading-relaxed">
                                {diagnosis.summary}
                              </div>
                            </button>

                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pt-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {onStartRetryMistake && m.bestMoveIccs && (
                                  <button
                                    type="button"
                                    onClick={() => onStartRetryMistake(m)}
                                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                                      isRetryingThis ? 'xq-btn-primary' : 'xq-btn-secondary'
                                    }`}
                                  >
                                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                    <span>{isRetryingThis ? '重走中' : '重走'}</span>
                                  </button>
                                )}
                                {onTryBestMove && m.bestMoveIccs && (
                                  <button
                                    type="button"
                                    onClick={() => onTryBestMove(m)}
                                    className="min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    style={{ color: 'var(--xq-accent-jade)' }}
                                  >
                                    <GitBranch className="w-3.5 h-3.5 shrink-0" />
                                    <span>试演正着</span>
                                  </button>
                                )}
                              </div>

                              {onCollectSingleMistake && m.bestMoveIccs && (() => {
                                const isSaved = savedMistakeIds?.has(`${m.ply}-${m.iccs}`);
                                return (
                                  <button
                                    type="button"
                                    disabled={isSaved}
                                    onClick={() => onCollectSingleMistake(m)}
                                    title={isSaved ? '已在错题本中' : '加入我的错题本'}
                                    className={`min-h-[36px] px-2.5 rounded-lg flex items-center justify-center gap-1 text-xs shrink-0 whitespace-nowrap ${
                                      isSaved ? 'xq-btn-disabled' : 'xq-btn-secondary cursor-pointer'
                                    }`}
                                  >
                                    <BookMarked
                                      className="w-3.5 h-3.5 shrink-0"
                                      style={{ color: isSaved ? 'var(--xq-accent-jade)' : 'var(--xq-accent-gold)' }}
                                    />
                                    <span>{isSaved ? '已收' : '收错题'}</span>
                                  </button>
                                );
                              })()}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl text-xs xq-text-secondary xq-elevated text-center">
                    本局双方着法稳健，未发现明显大漏
                  </div>
                )
              ) : (
                <div className="p-3 rounded-xl text-xs xq-text-muted text-center xq-elevated">
                  点击上方「全盘分析」，本地引擎将逐手评测精准度、阶段表现与关键失着
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
});
