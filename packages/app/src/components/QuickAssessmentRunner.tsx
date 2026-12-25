import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button as TaroButton } from '@tarojs/components';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Eye, Share2, ShieldCheck, XCircle } from 'lucide-react';
import {
  calibrateQuickAssessmentResult,
  QuickAssessmentOutcome,
  selectQuickAssessmentQuestions,
} from '@xiangqix/core/data/assessmentPack';
import { getRankForElo } from '@xiangqix/core/data/rankSystem';
import { resolveXiangqiThemeId } from '@xiangqix/core/data/xiangqiThemes';
import { MistakePuzzleItem, UserPreferences } from '@xiangqix/core';
import {
  applyMoveOnBoard,
  coordsToIccs,
  formatChineseMove,
  getAllLegalMoves,
  iccsToCoords,
  isCampInCheck,
  parseFen,
} from '@xiangqix/core';
import { playGuidedSuccessSound, playInvalidTapSound, playWoodClackSound, triggerHapticFeedback } from '@/adapters/soundEffects';
import { copyTextCrossPlatform } from '@/adapters/taroAdapter';
import { renderWeappShareBoardCover } from '@/adapters/share/shareCover';
import { setActiveWeappSharePayload } from '@/adapters/weappShareContext';
import { useWeappSubscribeSceneConfigured } from '@/adapters/weappSubscribe';
import { BoardArrow, XiangqiBoard } from '@/components/board/XiangqiBoard';
import { WeappSubscribeBanner } from '@/components/ui';

interface QuickAssessmentRunnerProps {
  prefs: UserPreferences;
  currentElo?: number;
  lastQaElo?: number;
  hasRankedGames?: boolean;
  hasCompletedQuickTest?: boolean;
  isLoggedIn?: boolean;
  inviterChallenge?: { elo: number; rankName: string } | null;
  onRequestLogin?: () => void;
  onExit: () => void;
  onApplyResult: (outcome: QuickAssessmentOutcome, missedMistakes: MistakePuzzleItem[]) => void;
  onPracticeMissedMistakes?: (mistakes: MistakePuzzleItem[]) => void;
  onStartRatedExam: () => void;
}

interface AnswerRecord {
  questionId: string;
  correct: boolean;
  usedHint?: boolean;
  skipped?: boolean;
  playedIccs: string;
  playedNotation: string;
}

let lastSampledQuickAssessmentIds: string[] = [];

export const QuickAssessmentRunner: React.FC<QuickAssessmentRunnerProps> = ({
  prefs,
  currentElo = 1000,
  lastQaElo,
  hasRankedGames = false,
  hasCompletedQuickTest = false,
  isLoggedIn = true,
  inviterChallenge = null,
  onRequestLogin,
  onExit,
  onApplyResult,
  onPracticeMissedMistakes,
  onStartRatedExam,
}) => {
  // 冻结进入快测前的定级快照，避免 onApplyResult 写回状态后回执页文案跳变
  const initialSnapshotRef = useRef({
    currentElo,
    lastQaElo,
    hasRankedGames,
    hasCompletedQuickTest,
  });
  const isRetestMode =
    initialSnapshotRef.current.hasCompletedQuickTest ||
    initialSnapshotRef.current.hasRankedGames;

  const [questions] = useState(() => {
    const picked = selectQuickAssessmentQuestions(lastSampledQuickAssessmentIds);
    lastSampledQuickAssessmentIds = picked.map((q) => q.id);
    return picked;
  });
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedSquare, setSelectedSquare] = useState<{ row: number; col: number } | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [hintUsedForCurrent, setHintUsedForCurrent] = useState(false);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [currentFeedback, setCurrentFeedback] = useState<{
    correct: boolean;
    skipped?: boolean;
    playedIccs: string;
    playedNotation: string;
    bestNotation: string;
  } | null>(null);
  const [tapHint, setTapHint] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<QuickAssessmentOutcome | null>(null);
  const [generatedMissedMistakes, setGeneratedMissedMistakes] = useState<MistakePuzzleItem[]>([]);
  const [shareCopied, setShareCopied] = useState(false);
  const [assessCoverUrl, setAssessCoverUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (process.env.TARO_ENV !== 'weapp' || !outcome) {
      setAssessCoverUrl(undefined);
      return;
    }
    const sampleQuestion = questions[questions.length - 1] ?? questions[0];
    if (!sampleQuestion?.fen) return;
    let cancelled = false;
    try {
      const parsed = parseFen(sampleQuestion.fen);
      const displayName = getRankForElo(
        Math.max(outcome.calibratedElo, initialSnapshotRef.current.currentElo)
      ).current.name;
      void renderWeappShareBoardCover({
        board: parsed.board,
        flipped: sampleQuestion.camp === 'black',
        themeId: resolveXiangqiThemeId(prefs.boardThemeId, prefs.boardMaterial),
        useTraditionalChar: prefs.useTraditionalChar !== false,
        badge: '3分钟棋力快测',
        headline: `${displayName} · ${outcome.calibratedElo}分`,
        subline: `答对 ${outcome.correctCount}/${outcome.totalCount} 题 · 来测测你能几级`,
        accent: 'gold',
      })
        .then((filePath) => {
          if (!cancelled) setAssessCoverUrl(filePath);
        })
        .catch(() => {
          if (!cancelled) setAssessCoverUrl(undefined);
        });
    } catch {
      setAssessCoverUrl(undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [outcome, questions, prefs.boardThemeId, prefs.boardMaterial, prefs.useTraditionalChar]);

  useEffect(() => {
    if (!outcome) return;
    const displayName = getRankForElo(
      Math.max(outcome.calibratedElo, initialSnapshotRef.current.currentElo)
    ).current.name;
    const shareTitle = `刚测了下象棋棋力：${displayName}（${outcome.calibratedElo}分），你来试试能测几级？`;
    const sharePath = `/pages/index/index?assess_elo=${outcome.calibratedElo}&assess_rank=${encodeURIComponent(displayName)}`;
    setActiveWeappSharePayload({
      title: shareTitle,
      path: sharePath,
      imageUrl: assessCoverUrl,
      source: 'quick_assessment',
    });
    return () => {
      setActiveWeappSharePayload(null);
    };
  }, [outcome, assessCoverUrl]);
  const showDailyTrainSubscribe = useWeappSubscribeSceneConfigured('daily_train');

  const question = questions[currentIdx];
  const baseParsed = useMemo(() => parseFen(question.fen), [question.fen]);

  const displayBoard = useMemo(() => {
    if (!currentFeedback || currentFeedback.skipped || !currentFeedback.playedIccs) {
      return baseParsed.board;
    }
    const coords = iccsToCoords(currentFeedback.playedIccs);
    if (!coords) return baseParsed.board;
    return applyMoveOnBoard(
      baseParsed.board,
      coords.fromRow,
      coords.fromCol,
      coords.toRow,
      coords.toCol
    ).nextBoard;
  }, [baseParsed.board, currentFeedback]);

  const legalMoves = useMemo(() => {
    if (currentFeedback || outcome) return [];
    return getAllLegalMoves(baseParsed.board, question.camp);
  }, [baseParsed.board, currentFeedback, outcome, question.camp]);

  const selectedTargets = useMemo(() => {
    if (!selectedSquare) return [];
    return legalMoves
      .filter((m) => m.fromRow === selectedSquare.row && m.fromCol === selectedSquare.col)
      .map((m) => ({ toRow: m.toRow, toCol: m.toCol }));
  }, [legalMoves, selectedSquare]);

  const inCheckCamp = useMemo(() => {
    if (isCampInCheck(displayBoard, 'red')) return 'red';
    if (isCampInCheck(displayBoard, 'black')) return 'black';
    return null;
  }, [displayBoard]);

  const submitMove = useCallback(
    (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
      if (currentFeedback || outcome) return;
      const legal = legalMoves.some(
        (m) => m.fromRow === fromRow && m.fromCol === fromCol && m.toRow === toRow && m.toCol === toCol
      );
      if (!legal) {
        if (prefs.soundEnabled) playInvalidTapSound(true);
        triggerHapticFeedback('invalid', prefs.hapticsEnabled);
        setTapHint('该落点不符合该棋子的走法规则，请按绿点提示落子。');
        return;
      }

      setTapHint(null);
      const playedIccs = coordsToIccs(fromRow, fromCol, toRow, toCol);
      const playedNotation = formatChineseMove(baseParsed.board, fromRow, fromCol, toRow, toCol);
      const bestCoords = iccsToCoords(question.bestMoveIccs);
      const bestNotation = bestCoords
        ? formatChineseMove(
            baseParsed.board,
            bestCoords.fromRow,
            bestCoords.fromCol,
            bestCoords.toRow,
            bestCoords.toCol
          )
        : question.bestMoveIccs;

      const accepted = new Set([question.bestMoveIccs, ...(question.acceptedIccs || [])]);
      const oppCamp = question.camp === 'red' ? 'black' : 'red';
      const nextBoard = applyMoveOnBoard(baseParsed.board, fromRow, fromCol, toRow, toCol).nextBoard;
      const deliversCheckmate =
        isCampInCheck(nextBoard, oppCamp) && getAllLegalMoves(nextBoard, oppCamp).length === 0;
      const isCorrect = accepted.has(playedIccs) || deliversCheckmate;

      setSelectedSquare(null);
      setCurrentFeedback({
        correct: isCorrect,
        playedIccs,
        playedNotation,
        bestNotation,
      });
      setAnswers((prev) => [
        ...prev.filter((a) => a.questionId !== question.id),
        {
          questionId: question.id,
          correct: isCorrect,
          usedHint: hintUsedForCurrent,
          playedIccs,
          playedNotation,
        },
      ]);

      const captured = Boolean(baseParsed.board[toRow][toCol]);
      const inCheckAfter = isCampInCheck(nextBoard, oppCamp);
      if (prefs.soundEnabled) {
        if (isCorrect) {
          playWoodClackSound(toRow, toCol, {
            isCapture: captured,
            isCheck: inCheckAfter,
            isMate: deliversCheckmate,
            enabled: true,
          });
          playGuidedSuccessSound(true);
        } else {
          playInvalidTapSound(true);
        }
      }
      triggerHapticFeedback(
        !isCorrect ? 'invalid' : deliversCheckmate ? 'mate' : inCheckAfter ? 'check' : captured ? 'capture' : 'move',
        prefs.hapticsEnabled
      );
    },
    [baseParsed.board, currentFeedback, hintUsedForCurrent, legalMoves, outcome, prefs.hapticsEnabled, prefs.soundEnabled, question]
  );

  const handleSquareClick = useCallback(
    (row: number, col: number) => {
      if (currentFeedback || outcome) return;
      const piece = baseParsed.board[row][col];
      if (selectedSquare) {
        if (selectedSquare.row === row && selectedSquare.col === col) {
          setSelectedSquare(null);
          return;
        }
        const matched = legalMoves.find(
          (m) =>
            m.fromRow === selectedSquare.row &&
            m.fromCol === selectedSquare.col &&
            m.toRow === row &&
            m.toCol === col
        );
        if (matched) {
          submitMove(matched.fromRow, matched.fromCol, matched.toRow, matched.toCol);
          return;
        }
        if (piece && piece.camp === question.camp) {
          setSelectedSquare({ row, col });
          triggerHapticFeedback('select', prefs.hapticsEnabled);
          setTapHint(null);
          return;
        }
        if (prefs.soundEnabled) playInvalidTapSound(true);
        triggerHapticFeedback('invalid', prefs.hapticsEnabled);
        setTapHint('该落点不符合该棋子的走法规则，请按绿点提示落子。');
        return;
      }
      if (piece && piece.camp === question.camp) {
        setSelectedSquare({ row, col });
        triggerHapticFeedback('select', prefs.hapticsEnabled);
        setTapHint(null);
      } else if (piece && piece.camp !== question.camp) {
        if (prefs.soundEnabled) playInvalidTapSound(true);
        triggerHapticFeedback('invalid', prefs.hapticsEnabled);
        setTapHint(`本题轮到${question.camp === 'red' ? '红方' : '黑方'}走子，请先点选己方棋子。`);
      } else {
        setSelectedSquare(null);
      }
    },
    [baseParsed.board, currentFeedback, legalMoves, outcome, prefs.hapticsEnabled, prefs.soundEnabled, question.camp, selectedSquare, submitMove]
  );

  const handleAdvance = () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((i) => i + 1);
      setSelectedSquare(null);
      setShowHint(false);
      setHintUsedForCurrent(false);
      setTapHint(null);
      setCurrentFeedback(null);
      return;
    }

    const res = calibrateQuickAssessmentResult(answers, questions);
    const now = Date.now();
    const missedMistakes: MistakePuzzleItem[] = [];
    for (const q of questions) {
      const ans = answers.find((a) => a.questionId === q.id);
      if (ans && !ans.correct) {
        const parsed = parseFen(q.fen);
        const bc = iccsToCoords(q.bestMoveIccs);
        const bestNotation = bc
          ? formatChineseMove(parsed.board, bc.fromRow, bc.fromCol, bc.toRow, bc.toCol)
          : q.bestMoveIccs;
        missedMistakes.push({
          id: `qa-miss-${q.id}`,
          title: `快测错题 · ${q.title}`,
          createdAt: now,
          fen: q.fen,
          camp: q.camp,
          ply: q.phase === 'opening' ? 8 : q.phase === 'middlegame' ? 28 : 54,
          badMoveIccs: ans.skipped ? (q.trapMoveIccs || '') : ans.playedIccs,
          badMoveNotation: ans.skipped ? '未作答' : ans.playedNotation,
          bestMoveIccs: q.bestMoveIccs,
          bestMoveNotation: bestNotation,
          lossCp: 260,
          coachComment: q.explanation,
          solved: false,
          reviewBox: 0,
          nextReviewAt: 0,
        });
      }
    }

    setGeneratedMissedMistakes(missedMistakes);
    setOutcome(res);
    onApplyResult(res, missedMistakes);
  };

  const handleIllegalDrop = useCallback(() => {
    if (currentFeedback || outcome) return;
    if (prefs.soundEnabled) playInvalidTapSound(true);
    triggerHapticFeedback('invalid', prefs.hapticsEnabled);
    setTapHint('该落点不符合该棋子的走法规则，请按绿点提示落子。');
  }, [currentFeedback, outcome, prefs.hapticsEnabled, prefs.soundEnabled]);

  const arrows = useMemo<BoardArrow[]>(() => {
    const list: BoardArrow[] = [];
    if (currentFeedback) {
      if (!currentFeedback.correct && !currentFeedback.skipped && currentFeedback.playedIccs) {
        list.push({ iccs: currentFeedback.playedIccs, color: '#C73E3A', dashed: true, label: '实着' });
      }
      list.push({ iccs: question.bestMoveIccs, color: '#1F9E6B', label: '正着' });
    } else if (showHint) {
      list.push({ iccs: question.bestMoveIccs, color: '#1F9E6B', dashed: true, label: '提示' });
    }
    return list;
  }, [currentFeedback, question.bestMoveIccs, showHint]);

  if (outcome) {
    const snap = initialSnapshotRef.current;
    const isFirstCalibration = !snap.hasCompletedQuickTest && !snap.hasRankedGames;
    const isUnrankedRecalibration = snap.hasCompletedQuickTest && !snap.hasRankedGames;
    const isUpwardCalibration =
      !snap.hasCompletedQuickTest && snap.hasRankedGames && outcome.calibratedElo > snap.currentElo;
    const preservedHigherRank = !isFirstCalibration && !isUnrankedRecalibration && !isUpwardCalibration;
    const preservedRankName = getRankForElo(snap.currentElo).current.name;
    const prevQaDiff =
      typeof snap.lastQaElo === 'number' ? outcome.calibratedElo - snap.lastQaElo : null;
    const phaseRows: { key: 'opening' | 'middlegame' | 'endgame'; label: string }[] = [
      { key: 'opening', label: '开局避坑' },
      { key: 'middlegame', label: '中局杀感' },
      { key: 'endgame', label: '残局收官' },
    ];
    const hasMissedForPractice = generatedMissedMistakes.length > 0 && Boolean(onPracticeMissedMistakes);

    return (
      <div className="w-full max-w-xl mx-auto py-2 px-3 sm:px-0 pb-6">
        <div
          className="rounded-2xl border xq-elevated p-4 sm:p-5 flex flex-col gap-3.5"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold" style={{ color: 'var(--xq-accent-gold)' }}>
                {isFirstCalibration
                  ? '3 分钟快测 · 初始定级回执'
                  : isUnrankedRecalibration
                  ? '3 分钟快测 · 初始段位已更新'
                  : isUpwardCalibration
                  ? '3 分钟快测 · 段位向上校准'
                  : '3 分钟快测 · 棋力复测回执'}
              </div>
              <div className="flex items-baseline gap-2 mt-1 flex-wrap">
                <h2 className="text-[22px] font-bold xq-text-primary font-serif-sc leading-tight">
                  {preservedHigherRank ? preservedRankName : outcome.rankName}
                </h2>
                {prevQaDiff !== null && prevQaDiff !== 0 && (
                  <span
                    className="text-xs font-bold font-mono-tabular px-2 py-0.5 rounded-full whitespace-nowrap"
                    style={{
                      backgroundColor:
                        prevQaDiff > 0 ? 'var(--xq-jade-soft-bg)' : 'var(--xq-crimson-soft-bg)',
                      color: prevQaDiff > 0 ? 'var(--xq-accent-jade)' : 'var(--xq-accent-crimson)',
                    }}
                  >
                    较上次 {prevQaDiff > 0 ? `+${prevQaDiff}` : prevQaDiff} 分
                  </span>
                )}
              </div>
            </div>
            <div className="text-right font-mono-tabular shrink-0">
              <div className="text-xs xq-text-muted">
                {preservedHigherRank ? '本次复测评估' : '校准等级分'}
              </div>
              <div
                className="text-[24px] font-extrabold leading-tight"
                style={{
                  color: preservedHigherRank ? 'var(--xq-accent-gold)' : 'var(--xq-accent-crimson)',
                }}
              >
                {outcome.calibratedElo}
              </div>
            </div>
          </div>

          {preservedHigherRank && (
            <div
              className="border-t pt-2.5 flex items-start gap-2 text-xs leading-relaxed xq-text-secondary"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <ShieldCheck
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: 'var(--xq-accent-jade)' }}
              />
              <span>
                已保留当前实战段位分{' '}
                <strong className="font-mono-tabular xq-text-primary">{snap.currentElo}</strong>
                （{preservedRankName}），复测不覆盖实战段位，仅刷新薄弱诊断与错题本。
              </span>
            </div>
          )}

          {/* 开·中·残三维能力诊断条 + 5 题逐题结果点 */}
          <div
            className="rounded-xl border p-3 flex flex-col gap-2.5"
            style={{
              borderColor: 'var(--xq-border-subtle)',
              backgroundColor: 'var(--xq-bg-surface)',
            }}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold xq-text-primary">开 · 中 · 残三维诊断</span>
              <div className="flex items-center gap-1.5 font-mono-tabular">
                <div className="flex items-center gap-1" aria-label="逐题作答结果">
                  {questions.map((q) => {
                    const ans = answers.find((a) => a.questionId === q.id);
                    return (
                      <span
                        key={q.id}
                        className="w-2.5 h-2.5 rounded-full"
                        style={{
                          backgroundColor: ans?.correct
                            ? 'var(--xq-accent-jade)'
                            : 'var(--xq-accent-crimson)',
                        }}
                      />
                    );
                  })}
                </div>
                <span className="font-bold xq-text-primary">
                  {outcome.correctCount}/{outcome.totalCount}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {phaseRows.map(({ key, label }) => {
                const stat = outcome.phaseBreakdown[key];
                const pct = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
                const statusLabel = pct === 100 ? '稳健' : pct > 0 ? '待强化' : '薄弱';
                const toneColor =
                  pct === 100
                    ? 'var(--xq-accent-jade)'
                    : pct > 0
                    ? 'var(--xq-accent-gold)'
                    : 'var(--xq-accent-crimson)';
                return (
                  <div
                    key={key}
                    className="rounded-lg px-2.5 py-2 xq-elevated flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-1 text-xs">
                      <span className="xq-text-secondary truncate">{label}</span>
                      <span className="font-semibold whitespace-nowrap shrink-0" style={{ color: toneColor }}>
                        {statusLabel}
                      </span>
                    </div>
                    <div
                      className="w-full h-1.5 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--xq-border-subtle)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(pct, 12)}%`,
                          backgroundColor: toneColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {inviterChallenge && (() => {
            const diff = outcome.calibratedElo - inviterChallenge.elo;
            const verdict =
              diff > 30
                ? `比好友高 +${diff} 分 · 棋力占优`
                : diff < -30
                ? `距好友差 ${Math.abs(diff)} 分 · 再练两局可反超`
                : '与好友棋力相当 · 旗鼓相当';
            return (
              <div
                className="rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                style={{
                  borderColor: 'var(--xq-accent-gold)',
                  background: 'var(--xq-bg-surface)',
                }}
              >
                <div className="min-w-0">
                  <div className="font-semibold xq-text-primary">{verdict}</div>
                  <div className="xq-text-muted mt-0.5 font-mono-tabular">
                    好友：{inviterChallenge.rankName}（{inviterChallenge.elo}分） · 我：{outcome.calibratedElo}分
                  </div>
                </div>
              </div>
            );
          })()}

          <p className="text-xs leading-relaxed xq-text-secondary">{outcome.weakSummary}</p>

          {showDailyTrainSubscribe && (
            <WeappSubscribeBanner
              scenes={['daily_train']}
              title="每日 3 题巩固错题"
              description="开启微信服务通知，勾选「总是保持」可持续提醒练棋"
            />
          )}

          {!isLoggedIn && onRequestLogin && (
            <div
              className="rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5"
              style={{
                borderColor: 'var(--xq-border-subtle)',
                background: 'var(--xq-bg-surface)',
              }}
            >
              <div className="min-w-0 flex flex-col gap-0.5">
                <div className="text-xs font-semibold xq-text-primary">
                  云端保存当前定级
                </div>
                <div className="text-xs xq-text-muted">
                  登录后自动同步段位与错题档案，换机不丢失
                </div>
              </div>
              <button
                type="button"
                onClick={onRequestLogin}
                className="min-h-[34px] px-3 rounded-lg xq-btn-secondary text-xs font-semibold shrink-0 whitespace-nowrap cursor-pointer"
              >
                登录保存
              </button>
            </div>
          )}

          {/* 诊断即开方：有错题时主 CTA 优先趁热攻克刚错的题，全对则直通正式评测验真 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {hasMissedForPractice ? (
              <>
                <button
                  type="button"
                  onClick={() => onPracticeMissedMistakes?.(generatedMissedMistakes)}
                  className="min-h-[46px] rounded-xl xq-btn-primary text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  趁热攻克这 {generatedMissedMistakes.length} 道薄弱题
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onStartRatedExam}
                  className="min-h-[46px] rounded-xl xq-btn-secondary text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  开始正式评测
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onStartRatedExam}
                  className="min-h-[46px] rounded-xl xq-btn-primary text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  开始正式评测验真
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[46px] rounded-xl xq-btn-secondary text-[13.5px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  返回练棋中心
                </button>
              </>
            )}
          </div>

          {hasMissedForPractice && (
            <button
              type="button"
              onClick={onExit}
              className="w-full min-h-[38px] rounded-xl text-xs font-medium xq-text-muted hover:text-[var(--xq-text-primary)] cursor-pointer"
            >
              稍后再练 · 返回练棋中心
            </button>
          )}

          {process.env.TARO_ENV === 'weapp' ? (
            <TaroButton
              openType="share"
              className="w-full min-h-[42px] rounded-xl xq-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5"
              style={{ margin: 0, lineHeight: 'normal' }}
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
              <span>分享定级 · 邀请好友PK</span>
            </TaroButton>
          ) : (
            <button
              type="button"
              onClick={async () => {
                const displayRank = preservedHigherRank ? preservedRankName : outcome.rankName;
                const text = `我刚在「象棋X」完成 3 分钟棋力快测，评级「${displayRank}」（${outcome.calibratedElo}分）！来测测你的棋力：${typeof window !== 'undefined' ? window.location.origin : 'https://app.xiangqix.com'}`;
                const ok = await copyTextCrossPlatform(text);
                if (ok) {
                  setShareCopied(true);
                  setTimeout(() => setShareCopied(false), 2200);
                }
              }}
              className="w-full min-h-[42px] rounded-xl xq-btn-secondary text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {shareCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
                  <span>定级分享文案已复制</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                  <span>分享定级 · 邀请好友PK</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col lg:grid lg:grid-cols-[minmax(0,520px)_minmax(300px,1fr)] lg:items-start gap-3 lg:gap-5 py-1">
      <div className="flex flex-col gap-2 w-full">
        {/* 顶部进度栏（右侧避让微信小程序胶囊） */}
        <div
          className="flex items-center justify-between gap-2 min-h-[44px]"
          style={{ paddingRight: 'var(--xq-capsule-right-inset, 0px)' }}
        >
          <button
            type="button"
            onClick={onExit}
            className="min-h-[44px] px-2.5 -ml-1 rounded-xl text-[13px] font-semibold xq-text-secondary hover:text-[var(--xq-text-primary)] hover:bg-[var(--xq-bg-hover)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {isRetestMode ? '退出复测' : '退出快测'}
          </button>
          <div className="min-w-0 text-center flex-1">
            <div className="text-[13.5px] font-bold xq-text-primary truncate">{question.title}</div>
            <div className="text-xs xq-text-muted font-mono-tabular">
              {question.tag} · {question.difficultyLabel}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className="inline-flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5 rounded-full border whitespace-nowrap"
              style={{
                borderColor: question.camp === 'red' ? 'rgba(181, 46, 37, 0.32)' : 'var(--xq-border-strong)',
                backgroundColor: question.camp === 'red' ? 'rgba(181, 46, 37, 0.08)' : 'var(--xq-bg-surface)',
                color: question.camp === 'red' ? 'var(--xq-eval-red)' : 'var(--xq-text-primary)',
              }}
            >
              {question.camp === 'red' ? '执红' : '执黑'}
            </span>
            <span
              className="text-xs font-bold font-mono-tabular"
              style={{ color: 'var(--xq-accent-gold)' }}
            >
              {currentIdx + 1}/{questions.length}
            </span>
          </div>
        </div>

        {inviterChallenge && (
          <div
            className="rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 xq-elevated"
            style={{ borderColor: 'var(--xq-accent-gold)' }}
          >
            <span className="xq-text-secondary truncate">
              好友刚测出「<strong className="xq-text-primary">{inviterChallenge.rankName}</strong>」
              （<span className="font-mono-tabular">{inviterChallenge.elo}</span>分）
            </span>
            <span className="font-semibold shrink-0" style={{ color: 'var(--xq-accent-gold)' }}>
              来比一比
            </span>
          </div>
        )}

        {/* 5 格细进度条 */}
        <div className="grid grid-cols-5 gap-1.5">
          {questions.map((q, i) => {
            const ans = answers.find((a) => a.questionId === q.id);
            const bg = ans
              ? ans.correct
                ? 'var(--xq-accent-jade)'
                : 'var(--xq-accent-crimson)'
              : i === currentIdx
              ? 'var(--xq-accent-gold)'
              : 'var(--xq-border-strong)';
            return <div key={q.id} className="h-1 rounded-full" style={{ backgroundColor: bg }} />;
          })}
        </div>

        {/* 棋盘（交由 --xq-chrome-v 参数化缩放，严格计入 0.89 宽高比与安全区） */}
        <div className="xq-chrome-drill w-full">
        <div className="xq-board-stage mx-auto w-full">
          <XiangqiBoard
            board={displayBoard}
            flipped={question.camp === 'black'}
            themeId={prefs.boardThemeId}
            fontScheme={prefs.fontScheme}
            effectsLevel="full"
            soundEnabled={prefs.soundEnabled}
            craftStyle={prefs.pieceCraft}
            boardMaterial={prefs.boardMaterial}
            showCoordinates={prefs.showCoordinates}
            selectedSquare={selectedSquare}
            legalTargets={selectedTargets}
            lastMove={
              currentFeedback && !currentFeedback.skipped && currentFeedback.playedIccs
                ? iccsToCoords(currentFeedback.playedIccs)
                : null
            }
            arrows={arrows}
            inkEffectsEnabled={prefs.inkEffectsEnabled}
            inCheckCamp={inCheckCamp}
            canDragPiece={(p) => !currentFeedback && p.camp === question.camp}
            getLegalTargetsForDrag={(r, c) =>
              legalMoves.filter((m) => m.fromRow === r && m.fromCol === c).map((m) => ({ toRow: m.toRow, toCol: m.toCol }))
            }
            onDropMove={submitMove}
            onIllegalDrop={handleIllegalDrop}
            onSquareClick={handleSquareClick}
          />
        </div>
        </div>

        {/* 题目说明 / 判题解析 */}
        <div
          className="rounded-xl border xq-elevated px-3.5 py-2.5 text-[12.5px] leading-relaxed"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          {!currentFeedback ? (
            <div className="flex flex-col gap-1.5">
              <div className="xq-text-primary font-medium">{question.prompt}</div>
              {showHint && (
                <div
                  className="text-xs font-medium pt-1 border-t lg:hidden"
                  style={{ borderColor: 'var(--xq-border-subtle)', color: 'var(--xq-accent-jade)' }}
                >
                  思路提示（本题计半分）：{question.hint}
                </div>
              )}
              {tapHint && (
                <div className="text-[12px] font-medium" style={{ color: 'var(--xq-accent-crimson)' }}>
                  {tapHint}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <div
                className="font-bold inline-flex items-center gap-1.5"
                style={{
                  color: currentFeedback.correct ? 'var(--xq-accent-jade)' : 'var(--xq-accent-crimson)',
                }}
              >
                {currentFeedback.correct ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                {currentFeedback.correct
                  ? `判断准确：${currentFeedback.playedNotation}`
                  : currentFeedback.skipped
                  ? `已跳过 · 正着应走 ${currentFeedback.bestNotation}`
                  : `实着 ${currentFeedback.playedNotation} · 正着应走 ${currentFeedback.bestNotation}`}
              </div>
              <p className="xq-text-secondary">{question.explanation}</p>
            </div>
          )}
        </div>

        {/* 底部动作栏 */}
        {!currentFeedback ? (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowHint((v) => {
                  const next = !v;
                  if (next) setHintUsedForCurrent(true);
                  return next;
                });
              }}
              className="min-h-[44px] rounded-xl xq-btn-secondary text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-4 h-4" style={{ color: 'var(--xq-accent-jade)' }} />
              {showHint ? '隐藏思路' : '思路提示（计半分）'}
            </button>
            <button
              type="button"
              onClick={() => {
                const bestCoords = iccsToCoords(question.bestMoveIccs);
                const bestNotation = bestCoords
                  ? formatChineseMove(
                      baseParsed.board,
                      bestCoords.fromRow,
                      bestCoords.fromCol,
                      bestCoords.toRow,
                      bestCoords.toCol
                    )
                  : question.bestMoveIccs;
                setSelectedSquare(null);
                setTapHint(null);
                setCurrentFeedback({
                  correct: false,
                  skipped: true,
                  playedIccs: '',
                  playedNotation: '未作答',
                  bestNotation,
                });
                setAnswers((prev) => [
                  ...prev.filter((a) => a.questionId !== question.id),
                  {
                    questionId: question.id,
                    correct: false,
                    skipped: true,
                    playedIccs: '',
                    playedNotation: '未作答',
                  },
                ]);
              }}
              className="min-h-[44px] rounded-xl xq-btn-secondary text-[13px] font-medium xq-text-secondary whitespace-nowrap cursor-pointer"
            >
              跳过看正解
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleAdvance}
            className="w-full min-h-[46px] rounded-xl xq-btn-primary text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {currentIdx + 1 < questions.length ? '进入下一题' : '生成棋力定级回执'}
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 桌面端侧栏说明 */}
      <aside
        className="hidden lg:flex flex-col gap-3 rounded-2xl border xq-elevated p-4"
        style={{ borderColor: 'var(--xq-border-subtle)' }}
      >
        <div className="text-xs font-semibold" style={{ color: 'var(--xq-accent-gold)' }}>
          {isRetestMode ? '3 分钟 5 题棋力复测' : '3 分钟 5 题快测'}
        </div>
        <h3 className="text-[16px] font-bold xq-text-primary">
          {isRetestMode ? '复测诊断（保护现有段位）' : '快速定级'}
        </h3>
        <p className="text-[12.5px] leading-relaxed xq-text-secondary">
          {isRetestMode
            ? '涵盖杀法、配合、防飞刀、中局反击与残局 5 题，复测不会覆盖更高的实战分，答错题将自动归入错题档案。'
            : '涵盖杀法、配合、防飞刀、中局反击与残局 5 题，完成后校准棋力分并自动归类错题。'}
        </p>
        {showHint && !currentFeedback && (
          <div
            className="border-t pt-3 text-[12.5px]"
            style={{ borderColor: 'var(--xq-border-subtle)', color: 'var(--xq-accent-jade)' }}
          >
            思路提示：{question.hint}
          </div>
        )}
      </aside>
    </div>
  );
};
