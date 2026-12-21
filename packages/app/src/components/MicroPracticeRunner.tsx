import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, Flame, RotateCcw, Sparkles, Swords, XCircle } from 'lucide-react';
import { Camp, getFeatureQuotaInfo } from '@xiangqix/core';
import { engineClient } from '@/adapters/engineClient';
import {
  applyMoveOnBoard,
  coordsToIccs,
  evaluateBoardEndState,
  formatChineseMove,
  getAllLegalMoves,
  iccsToCoords,
  isCampInCheck,
  parseFen,
  serializeFen,
} from '@xiangqix/core';
import { playInvalidTapSound, playWoodClackSound, triggerHapticFeedback } from '@/adapters/soundEffects';
import { BoardArrow, XiangqiBoard } from '@/components/board/XiangqiBoard';
import { MicroPracticeHeader } from './microPractice/MicroPracticeHeader';
import { MicroPracticeReceiptView } from './microPractice/MicroPracticeReceiptView';
import { MicroPracticeSidePanel } from './microPractice/MicroPracticeSidePanel';
import type { MicroPracticeRunnerProps, RunnerStage } from './microPractice/types';

export type {
  MicroPracticeReceipt,
  MicroPracticeSessionProgress,
  MicroPracticeTask,
} from './microPractice/types';

function formatPawnScore(cp: number, camp: Camp): string {
  const rel = camp === 'red' ? cp : -cp;
  const pawns = rel / 100;
  if (Math.abs(pawns) >= 50) {
    return pawns > 0 ? '胜势确立' : '陷入败势';
  }
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)} 兵`;
}

export const MicroPracticeRunner: React.FC<MicroPracticeRunnerProps> = ({
  task,
  prefs,
  pointsWallet,
  onConsumeFeature,
  onExit,
  onComplete,
  onBonusSparringOutcome,
  onNextTask,
  hasNextTask,
  nextTaskLabel,
  sessionProgress,
}) => {
  const isMistakeTask = task.sourceKind === 'mistake';
  const initialParsed = useMemo(() => parseFen(task.fen), [task.fen]);
  const [board, setBoard] = useState(initialParsed.board);
  const [turn, setTurn] = useState<Camp>(initialParsed.turn);
  const [stage, setStage] = useState<RunnerStage>('solve');
  const [solutionCursor, setSolutionCursor] = useState(0);
  const [selectedSquare, setSelectedSquare] = useState<{ row: number; col: number } | null>(null);
  const [lastMove, setLastMove] = useState<{ fromRow: number; fromCol: number; toRow: number; toCol: number } | null>(null);
  const [wrongMoveIccs, setWrongMoveIccs] = useState<string | null>(null);
  const [showHintArrow, setShowHintArrow] = useState(false);
  const [usedHintInRun, setUsedHintInRun] = useState(false);
  const [unlockedHintSteps, setUnlockedHintSteps] = useState<Record<number, boolean>>({});
  const puzzleQuota = useMemo(() => getFeatureQuotaInfo(pointsWallet, 'puzzle_hint'), [pointsWallet]);
  const isCurrentStepHintUnlocked = Boolean(unlockedHintSteps[solutionCursor]);
  const [attempts, setAttempts] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string>(task.principle);

  const targetRounds = task.sparringRounds ?? 3;
  const [sparringRound, setSparringRound] = useState(0);
  const [aiThinking, setAiThinking] = useState(false);
  const [liveEvalCp, setLiveEvalCp] = useState<number>(0);
  const [wonByCheckmate, setWonByCheckmate] = useState(false);
  const [lostByCheckmate, setLostByCheckmate] = useState(false);
  const [bonusSparring, setBonusSparring] = useState(false);
  const [sparringOutcome, setSparringOutcome] = useState<
    'pending' | 'survived' | 'blown' | 'skipped' | null
  >(null);
  const [receiptSent, setReceiptSent] = useState(false);
  const recentFensRef = useRef<string[]>([task.fen]);
  const timerRef = useRef<number | null>(null);

  const resetRunner = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const parsed = parseFen(task.fen);
    setBoard(parsed.board);
    setTurn(parsed.turn);
    setStage('solve');
    setSolutionCursor(0);
    setSelectedSquare(null);
    setLastMove(null);
    setWrongMoveIccs(null);
    setShowHintArrow(false);
    setUsedHintInRun(false);
    setAttempts(0);
    setSparringRound(0);
    setAiThinking(false);
    setLiveEvalCp(0);
    setWonByCheckmate(false);
    setLostByCheckmate(false);
    setBonusSparring(false);
    setSparringOutcome(null);
    setReceiptSent(false);
    setStatusMessage(task.principle);
    recentFensRef.current = [task.fen];
  }, [task]);

  useEffect(() => {
    resetRunner();
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [resetRunner]);

  const legalMoves = useMemo(() => {
    if (stage === 'receipt' || aiThinking || turn !== task.camp) return [];
    return getAllLegalMoves(board, turn);
  }, [board, turn, stage, aiThinking, task.camp]);

  const selectedTargets = useMemo(() => {
    if (!selectedSquare) return [];
    return legalMoves
      .filter((m) => m.fromRow === selectedSquare.row && m.fromCol === selectedSquare.col)
      .map((m) => ({ toRow: m.toRow, toCol: m.toCol }));
  }, [legalMoves, selectedSquare]);

  const inCheckCamp = useMemo(() => {
    if (isCampInCheck(board, 'red')) return 'red';
    if (isCampInCheck(board, 'black')) return 'black';
    return null;
  }, [board]);

  const finishWithReceipt = useCallback(
    async (
      finalBoard: typeof board,
      finalTurn: Camp,
      completedRounds: number,
      mated: boolean,
      fireCallback = true,
      lostByMate = false
    ) => {
      let evalCp = task.camp === 'red' ? 320 : -320;
      if (mated) {
        evalCp = task.camp === 'red' ? 9999 : -9999;
      } else if (lostByMate) {
        evalCp = task.camp === 'red' ? -9999 : 9999;
      } else {
        try {
          const evalRes = await engineClient.analyze(serializeFen(finalBoard, finalTurn), {
            maxDepth: 4,
            timeLimitMs: 360,
            multiPv: 1,
          });
          evalCp = evalRes.scoreCp;
        } catch {
          // keep fallback estimate
        }
      }
      setLiveEvalCp(evalCp);
      setWonByCheckmate(mated);
      setLostByCheckmate(lostByMate);
      setStage('receipt');
      if (fireCallback && !receiptSent) {
        const passed = !lostByMate || isMistakeTask;
        setReceiptSent(true);
        onComplete({
          taskId: task.id,
          sourceKind: task.sourceKind,
          passed,
          solvedCleanly: passed && attempts === 0 && !showHintArrow && !usedHintInRun,
          attemptsOnKeyMove: attempts,
          sparringCompletedRounds: completedRounds,
          sparringTargetRounds: targetRounds,
          finalEvalCp: evalCp,
          wonByCheckmate: mated,
        });
      }
      // 错题可选加练收尾（fireCallback=false）：正着命中时巩固已即时成立，
      // 这里只回报稳守/被反杀信号，供下次复测调整引擎难度。
      if (!fireCallback && isMistakeTask) {
        const rel = task.camp === 'red' ? evalCp : -evalCp;
        const survived = mated || (!lostByMate && rel >= 150);
        setSparringOutcome(survived ? 'survived' : 'blown');
        onBonusSparringOutcome?.(task.id, survived, task.sparringDifficulty);
      }
    },
    [
      attempts,
      isMistakeTask,
      onComplete,
      onBonusSparringOutcome,
      receiptSent,
      showHintArrow,
      usedHintInRun,
      targetRounds,
      task.camp,
      task.id,
      task.sourceKind,
      task.sparringDifficulty,
    ]
  );

  const runEngineSparringReply = useCallback(
    (nextBoard: typeof board, nextTurn: Camp, completedHumanRounds: number) => {
      const fire = !bonusSparring;
      const fenNow = serializeFen(nextBoard, nextTurn);
      const status = evaluateBoardEndState(nextBoard, nextTurn, 0);
      if (status) {
        const mated = status.winner === task.camp;
        void finishWithReceipt(nextBoard, nextTurn, completedHumanRounds, mated, fire, !mated);
        return;
      }

      if (completedHumanRounds >= targetRounds) {
        void finishWithReceipt(nextBoard, nextTurn, completedHumanRounds, false, fire);
        return;
      }

      setAiThinking(true);
      timerRef.current = window.setTimeout(async () => {
        try {
          const reply = await engineClient.pickBotMove(
            fenNow,
            task.sparringDifficulty || 'am-3',
            recentFensRef.current
          );
          if (!reply?.iccs) {
            setAiThinking(false);
            void finishWithReceipt(nextBoard, nextTurn, completedHumanRounds, true, fire);
            return;
          }
          const coords = iccsToCoords(reply.iccs);
          if (!coords) {
            setAiThinking(false);
            void finishWithReceipt(nextBoard, nextTurn, completedHumanRounds, false, fire);
            return;
          }
          const { nextBoard: afterAi, captured } = applyMoveOnBoard(
            nextBoard,
            coords.fromRow,
            coords.fromCol,
            coords.toRow,
            coords.toCol
          );
          const afterTurn: Camp = nextTurn === 'red' ? 'black' : 'red';
          const notation = formatChineseMove(
            nextBoard,
            coords.fromRow,
            coords.fromCol,
            coords.toRow,
            coords.toCol
          );
          recentFensRef.current = [...recentFensRef.current.slice(-6), serializeFen(afterAi, afterTurn)];
          setBoard(afterAi);
          setTurn(afterTurn);
          setLastMove(coords);
          setAiThinking(false);
          if (prefs.soundEnabled) {
            playWoodClackSound(coords.toRow, coords.toCol, {
              isCapture: Boolean(captured),
              isCheck: isCampInCheck(afterAi, afterTurn),
              enabled: true,
            });
          }
          setStatusMessage(
            `对手应以「${notation}」，请继续稳守或扩大优势（第 ${Math.min(
              completedHumanRounds + 1,
              targetRounds
            )}/${targetRounds} 回合）。`
          );

          const postStatus = evaluateBoardEndState(afterAi, afterTurn, 0);
          if (postStatus) {
            const mated = postStatus.winner === task.camp;
            void finishWithReceipt(afterAi, afterTurn, completedHumanRounds, mated, fire, !mated);
          }
        } catch {
          setAiThinking(false);
          void finishWithReceipt(nextBoard, nextTurn, completedHumanRounds, false, fire);
        }
      }, 320);
    },
    [bonusSparring, finishWithReceipt, prefs.soundEnabled, targetRounds, task.camp, task.sparringDifficulty]
  );

  const startBonusSparring = useCallback(() => {
    setBonusSparring(true);
    setStage('sparring');
    setSparringRound(0);
    setStatusMessage(`加练开始：与引擎实战稳守 ${targetRounds} 回合，守住胜势。`);
    runEngineSparringReply(board, turn, 0);
  }, [board, runEngineSparringReply, targetRounds, turn]);

  const endBonusSparringEarly = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setAiThinking(false);
    setSparringOutcome('skipped');
    setStage('receipt');
    setStatusMessage('加练已提前结束：巩固保持成立，本次不调整难度。');
  }, []);

  const executeHumanMove = useCallback(
    (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
      if (stage === 'receipt' || aiThinking || turn !== task.camp) return;
      const isLegal = legalMoves.some(
        (m) => m.fromRow === fromRow && m.fromCol === fromCol && m.toRow === toRow && m.toCol === toCol
      );
      if (!isLegal) return;

      const iccs = coordsToIccs(fromRow, fromCol, toRow, toCol);
      const notation = formatChineseMove(board, fromRow, fromCol, toRow, toCol);

      if (stage === 'solve') {
        const expectedIccs = task.solutionIccs[solutionCursor];
        const { nextBoard, captured } = applyMoveOnBoard(board, fromRow, fromCol, toRow, toCol);
        const nextTurn: Camp = turn === 'red' ? 'black' : 'red';
        const directWinStatus = evaluateBoardEndState(nextBoard, nextTurn, 0);
        const deliversCheckmate = Boolean(directWinStatus && directWinStatus.winner === task.camp);
        if (expectedIccs && iccs !== expectedIccs && !deliversCheckmate) {
          setAttempts((n) => n + 1);
          setWrongMoveIccs(iccs);
          setSelectedSquare(null);
          if (prefs.soundEnabled) playInvalidTapSound(true);
          triggerHapticFeedback('invalid', prefs.hapticsEnabled);
          setStatusMessage(`「${notation}」未切中要害（红虚线箭头），可再试一手或点击「看提示」对比正着。`);
          return;
        }
        setBoard(nextBoard);
        setTurn(nextTurn);
        setLastMove({ fromRow, fromCol, toRow, toCol });
        setSelectedSquare(null);
        setWrongMoveIccs(null);
        setShowHintArrow(false);
        recentFensRef.current = [...recentFensRef.current.slice(-6), serializeFen(nextBoard, nextTurn)];
        const inCheckAfter = isCampInCheck(nextBoard, nextTurn);
        if (prefs.soundEnabled) {
          playWoodClackSound(toRow, toCol, {
            isCapture: Boolean(captured),
            isCheck: inCheckAfter,
            isMate: deliversCheckmate,
            enabled: true,
          });
        }
        triggerHapticFeedback(
          deliversCheckmate ? 'mate' : inCheckAfter ? 'check' : captured ? 'capture' : 'move',
          prefs.hapticsEnabled
        );

        const status = directWinStatus;
        if (status && status.winner === task.camp) {
          setStatusMessage(`正着「${notation}」一击绝杀！`);
          void finishWithReceipt(nextBoard, nextTurn, targetRounds, true);
          return;
        }

        const nextIndex = solutionCursor + 1;
        if (nextIndex < task.solutionIccs.length) {
          const replyIccs = task.solutionIccs[nextIndex];
          const replyCoords = iccsToCoords(replyIccs);
          if (replyCoords) {
            setAiThinking(true);
            setStatusMessage(`好棋「${notation}」！对手被迫应招，请继续走下一步杀招。`);
            timerRef.current = window.setTimeout(() => {
              const { nextBoard: afterReply, captured: repCap } = applyMoveOnBoard(
                nextBoard,
                replyCoords.fromRow,
                replyCoords.fromCol,
                replyCoords.toRow,
                replyCoords.toCol
              );
              const afterTurn: Camp = nextTurn === 'red' ? 'black' : 'red';
              setBoard(afterReply);
              setTurn(afterTurn);
              setLastMove(replyCoords);
              setSolutionCursor(nextIndex + 1);
              setAiThinking(false);
              if (prefs.soundEnabled) {
                playWoodClackSound(replyCoords.toRow, replyCoords.toCol, {
                  isCapture: Boolean(repCap),
                  isCheck: isCampInCheck(afterReply, afterTurn),
                  enabled: true,
                });
              }
              if (nextIndex + 1 >= task.solutionIccs.length) {
                if (targetRounds <= 0) {
                  void finishWithReceipt(afterReply, afterTurn, 0, false);
                } else {
                  setStage('sparring');
                  setSparringRound(0);
                  setStatusMessage(`破招成功！请继续与引擎实战稳守 ${targetRounds} 回合以巩固棋感。`);
                }
              }
            }, 340);
            return;
          }
        }

        if (targetRounds <= 0) {
          void finishWithReceipt(nextBoard, nextTurn, 0, false);
          return;
        }
        if (isMistakeTask) {
          // 走出正着即巩固成立：立即记录间隔复习（reviewBox +1），
          // 微实战降级为「可选加练」，只作为优势转化的质量信号。
          setSparringOutcome('pending');
          setStatusMessage(`正着「${notation}」命中！本轮巩固已记录，可选加练 ${targetRounds} 回合稳守。`);
          void finishWithReceipt(nextBoard, nextTurn, 0, false);
          return;
        }
        setStage('sparring');
        setSparringRound(0);
        setStatusMessage(`找到正着「${notation}」！进入 ${targetRounds} 回合微实战：稳守胜势。`);
        runEngineSparringReply(nextBoard, nextTurn, 0);
        return;
      }

      if (stage === 'sparring') {
        const { nextBoard, captured } = applyMoveOnBoard(board, fromRow, fromCol, toRow, toCol);
        const nextTurn: Camp = turn === 'red' ? 'black' : 'red';
        const nextRound = sparringRound + 1;
        setBoard(nextBoard);
        setTurn(nextTurn);
        setLastMove({ fromRow, fromCol, toRow, toCol });
        setSelectedSquare(null);
        setSparringRound(nextRound);
        recentFensRef.current = [...recentFensRef.current.slice(-6), serializeFen(nextBoard, nextTurn)];
        const sparringCheck = isCampInCheck(nextBoard, nextTurn);
        if (prefs.soundEnabled) {
          playWoodClackSound(toRow, toCol, {
            isCapture: Boolean(captured),
            isCheck: sparringCheck,
            enabled: true,
          });
        }
        triggerHapticFeedback(
          sparringCheck ? 'check' : captured ? 'capture' : 'move',
          prefs.hapticsEnabled
        );
        runEngineSparringReply(nextBoard, nextTurn, nextRound);
      }
    },
    [
      aiThinking,
      board,
      finishWithReceipt,
      isMistakeTask,
      legalMoves,
      prefs.hapticsEnabled,
      prefs.soundEnabled,
      runEngineSparringReply,
      solutionCursor,
      sparringRound,
      stage,
      targetRounds,
      task.camp,
      task.solutionIccs,
      turn,
    ]
  );

  const handleSquareClick = useCallback(
    (row: number, col: number) => {
      if (stage === 'receipt' || aiThinking || turn !== task.camp) return;
      const clicked = board[row][col];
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
          executeHumanMove(matched.fromRow, matched.fromCol, matched.toRow, matched.toCol);
          return;
        }
      }
      if (clicked && clicked.camp === task.camp) {
        setSelectedSquare({ row, col });
        triggerHapticFeedback('select', prefs.hapticsEnabled);
      } else {
        setSelectedSquare(null);
      }
    },
    [aiThinking, board, executeHumanMove, legalMoves, prefs.hapticsEnabled, selectedSquare, stage, task.camp, turn]
  );

  const boardArrows = useMemo<BoardArrow[]>(() => {
    const list: BoardArrow[] = [];
    if (stage === 'solve') {
      const badIccs = wrongMoveIccs || (solutionCursor === 0 ? task.badMoveIccs : undefined);
      if (badIccs) {
        list.push({
          iccs: badIccs,
          color: '#C73E3A',
          dashed: true,
          label: wrongMoveIccs ? '误着' : '原着',
        });
      }
      if (showHintArrow && task.solutionIccs[solutionCursor]) {
        list.push({
          iccs: task.solutionIccs[solutionCursor],
          color: '#1F9E6B',
          label: '正着',
        });
      }
    }
    return list;
  }, [showHintArrow, solutionCursor, stage, task.badMoveIccs, task.solutionIccs, wrongMoveIccs]);

  const flipped = task.camp === 'black';

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col lg:grid lg:grid-cols-[minmax(0,520px)_minmax(300px,1fr)] lg:items-start gap-3 lg:gap-5 py-1">
      {/* 左侧/主视区：紧凑顶栏 + 棋盘 + 底部拇指栏 */}
      <div className="flex flex-col gap-2 w-full">
        <MicroPracticeHeader
          task={task}
          stage={stage}
          bonusSparring={bonusSparring}
          sparringRound={sparringRound}
          targetRounds={targetRounds}
          isMistakeTask={isMistakeTask}
          sparringOutcome={sparringOutcome}
          sessionProgress={sessionProgress}
          onExit={onExit}
        />

        {/* 棋盘舞台（交由 --xq-chrome-v 参数化缩放，严格计入 0.89 宽高比与安全区） */}
        <div className="xq-chrome-drill w-full">
        <div className="xq-board-stage mx-auto w-full">
          <XiangqiBoard
            board={board}
            flipped={flipped}
            themeId={prefs.boardThemeId}
            fontScheme={prefs.fontScheme}
            effectsLevel="full"
            soundEnabled={prefs.soundEnabled}
            craftStyle={prefs.pieceCraft}
            boardMaterial={prefs.boardMaterial}
            showCoordinates={prefs.showCoordinates}
            selectedSquare={selectedSquare}
            legalTargets={selectedTargets}
            lastMove={lastMove}
            arrows={boardArrows}
            inkEffectsEnabled={prefs.inkEffectsEnabled}
            inCheckCamp={inCheckCamp}
            canDragPiece={(p) => stage !== 'receipt' && !aiThinking && p.camp === task.camp && turn === task.camp}
            getLegalTargetsForDrag={(r, c) =>
              legalMoves.filter((m) => m.fromRow === r && m.fromCol === c).map((m) => ({ toRow: m.toRow, toCol: m.toCol }))
            }
            onDropMove={executeHumanMove}
            onSquareClick={handleSquareClick}
          />
        </div>
        </div>

        {/* 棋盘下极简讲解条（按答错/回执切换语义色框） */}
        <div
          className="rounded-xl border xq-elevated px-3.5 py-2.5 text-[12.5px] leading-relaxed transition-colors"
          style={{
            borderColor:
              (stage === 'solve' && Boolean(wrongMoveIccs)) || (stage === 'receipt' && lostByCheckmate && !isMistakeTask)
                ? 'var(--xq-accent-crimson)'
                : stage === 'receipt'
                ? 'var(--xq-accent-jade)'
                : 'var(--xq-border-subtle)',
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-semibold xq-text-primary inline-flex items-center gap-1.5">
              {stage === 'sparring' ? (
                <Swords className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-gold)' }} />
              ) : stage === 'receipt' ? (
                <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-jade)' }} />
              ) : (
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-crimson)' }} />
              )}
              {stage === 'solve'
                ? '破招指引'
                : stage === 'sparring'
                ? aiThinking
                  ? '引擎思考应对中…'
                  : bonusSparring
                    ? `可选加练（第 ${Math.min(sparringRound + 1, targetRounds)}/${targetRounds} 回合）`
                    : `微实战巩固（第 ${Math.min(sparringRound + 1, targetRounds)}/${targetRounds} 回合）`
                : isMistakeTask && sparringOutcome === 'pending'
                ? '本轮巩固已记录'
                : '本次巩固完成'}
            </span>
            {typeof task.lossCp === 'number' && task.lossCp > 0 && stage === 'solve' && (
              <span
                className="text-xs font-semibold font-mono-tabular whitespace-nowrap"
                style={{ color: 'var(--xq-accent-crimson)' }}
              >
                原着亏 {(task.lossCp / 100).toFixed(1)} 兵
              </span>
            )}
          </div>
          <p className="text-[12.5px] xq-text-secondary">{statusMessage}</p>
          {stage === 'solve' && (task.badMoveLabel || (showHintArrow && task.bestMoveLabel)) && (
            <div
              className="lg:hidden mt-2 pt-2 border-t flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              {task.badMoveLabel && (
                <span style={{ color: 'var(--xq-accent-crimson)' }}>原着/陷阱：{task.badMoveLabel}</span>
              )}
              {showHintArrow && task.bestMoveLabel && (
                <span className="font-semibold" style={{ color: 'var(--xq-accent-jade)' }}>
                  正着参考：{task.bestMoveLabel}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 底部拇指操作栏 */}
        {/* 棋盘舞台（交由 --xq-chrome-v 参数化缩放，严格计入 0.89 宽高比与安全区） */}
        <div className="xq-chrome-drill w-full">
        <div className="xq-board-stage mx-auto w-full">
          <XiangqiBoard
            board={board}
            flipped={flipped}
            themeId={prefs.boardThemeId}
            fontScheme={prefs.fontScheme}
            effectsLevel="full"
            soundEnabled={prefs.soundEnabled}
            craftStyle={prefs.pieceCraft}
            boardMaterial={prefs.boardMaterial}
            showCoordinates={prefs.showCoordinates}
            selectedSquare={selectedSquare}
            legalTargets={selectedTargets}
            lastMove={lastMove}
            arrows={boardArrows}
            inkEffectsEnabled={prefs.inkEffectsEnabled}
            inCheckCamp={inCheckCamp}
            canDragPiece={(p) => stage !== 'receipt' && !aiThinking && p.camp === task.camp && turn === task.camp}
            getLegalTargetsForDrag={(r, c) =>
              legalMoves.filter((m) => m.fromRow === r && m.fromCol === c).map((m) => ({ toRow: m.toRow, toCol: m.toCol }))
            }
            onDropMove={executeHumanMove}
            onSquareClick={handleSquareClick}
          />
        </div>
        </div>

        {/* 棋盘下极简讲解条（按答错/回执切换语义色框） */}
        <div
          className="rounded-xl border xq-elevated px-3.5 py-2.5 text-[12.5px] leading-relaxed transition-colors"
          style={{
            borderColor:
              (stage === 'solve' && Boolean(wrongMoveIccs)) || (stage === 'receipt' && lostByCheckmate && !isMistakeTask)
                ? 'var(--xq-accent-crimson)'
                : stage === 'receipt'
                ? 'var(--xq-accent-jade)'
                : 'var(--xq-border-subtle)',
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-semibold xq-text-primary inline-flex items-center gap-1.5">
              {stage === 'sparring' ? (
                <Swords className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-gold)' }} />
              ) : stage === 'receipt' ? (
                <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-jade)' }} />
              ) : (
                <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--xq-accent-crimson)' }} />
              )}
              {stage === 'solve'
                ? '破招指引'
                : stage === 'sparring'
                ? aiThinking
                  ? '引擎思考应对中…'
                  : bonusSparring
                    ? `可选加练（第 ${Math.min(sparringRound + 1, targetRounds)}/${targetRounds} 回合）`
                    : `微实战巩固（第 ${Math.min(sparringRound + 1, targetRounds)}/${targetRounds} 回合）`
                : isMistakeTask && sparringOutcome === 'pending'
                ? '本轮巩固已记录'
                : '本次巩固完成'}
            </span>
            {typeof task.lossCp === 'number' && task.lossCp > 0 && stage === 'solve' && (
              <span
                className="text-xs font-semibold font-mono-tabular whitespace-nowrap"
                style={{ color: 'var(--xq-accent-crimson)' }}
              >
                原着亏 {(task.lossCp / 100).toFixed(1)} 兵
              </span>
            )}
          </div>
          <p className="text-[12.5px] xq-text-secondary">{statusMessage}</p>
          {stage === 'solve' && (task.badMoveLabel || (showHintArrow && task.bestMoveLabel)) && (
            <div
              className="lg:hidden mt-2 pt-2 border-t flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              {task.badMoveLabel && (
                <span style={{ color: 'var(--xq-accent-crimson)' }}>原着/陷阱：{task.badMoveLabel}</span>
              )}
              {showHintArrow && task.bestMoveLabel && (
                <span className="font-semibold" style={{ color: 'var(--xq-accent-jade)' }}>
                  正着参考：{task.bestMoveLabel}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 底部拇指操作栏 */}
        {stage !== 'receipt' ? (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={resetRunner}
              className="min-h-[44px] rounded-xl xq-btn-secondary text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              重练本局
            </button>
            {stage === 'sparring' && bonusSparring ? (
              <button
                type="button"
                onClick={endBonusSparringEarly}
                className="min-h-[44px] rounded-xl xq-btn-secondary text-[13px] font-semibold inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
              >
                结束加练
              </button>
            ) : (
              <button
                type="button"
                disabled={stage !== 'solve'}
                onClick={() => {
                  if (showHintArrow) {
                    setShowHintArrow(false);
                    return;
                  }
                  if (isCurrentStepHintUnlocked || !onConsumeFeature) {
                    setShowHintArrow(true);
                    setUsedHintInRun(true);
                    return;
                  }
                  const willSpendPoints = puzzleQuota.freeRemaining === 0;
                  const ok = onConsumeFeature({
                    feature: 'puzzle_hint',
                    customTitle: `残局提示 · ${task.title}`,
                  });
                  if (!ok) {
                    setStatusMessage(
                      `积分不足（提示需 ${puzzleQuota.cost} 积分，当前 ${puzzleQuota.balance} 积分），可前往个人中心每日签到领取。`
                    );
                    return;
                  }
                  setUnlockedHintSteps((prev) => ({ ...prev, [solutionCursor]: true }));
                  setShowHintArrow(true);
                  setUsedHintInRun(true);
                  if (willSpendPoints) {
                    setStatusMessage(`已消耗 ${puzzleQuota.cost} 积分，已用绿色箭头标出本步正着。`);
                  }
                }}
                title={
                  isCurrentStepHintUnlocked
                    ? '本步提示已解锁，可免费反复查看'
                    : puzzleQuota.freeRemaining > 0
                    ? `今日剩余 ${puzzleQuota.freeRemaining} 次免费残局提示`
                    : `本次提示消耗 ${puzzleQuota.cost} 积分（当前余额 ${puzzleQuota.balance}）`
                }
                className="min-h-[44px] px-2 rounded-xl xq-btn-secondary text-xs font-semibold disabled:opacity-40 inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Eye className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-jade)' }} />
                <span>
                  {showHintArrow
                    ? '隐藏正着'
                    : isCurrentStepHintUnlocked || !onConsumeFeature
                    ? '看提示'
                    : puzzleQuota.freeRemaining > 0
                    ? `提示 · 免${puzzleQuota.freeRemaining}`
                    : `提示 · -${puzzleQuota.cost}分`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onExit}
              className="min-h-[44px] rounded-xl xq-btn-secondary text-[13px] font-medium xq-text-secondary inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
            >
              稍后再练
            </button>
          </div>
        ) : (
          <MicroPracticeReceiptView
            task={task}
            isMistakeTask={isMistakeTask}
            wonByCheckmate={wonByCheckmate}
            lostByCheckmate={lostByCheckmate}
            sparringOutcome={sparringOutcome}
            liveEvalCp={liveEvalCp}
            attempts={attempts}
            showHintArrow={showHintArrow}
            usedHintInRun={usedHintInRun}
            sessionProgress={sessionProgress}
            targetRounds={targetRounds}
            hasNextTask={hasNextTask}
            nextTaskLabel={nextTaskLabel}
            startBonusSparring={startBonusSparring}
            resetRunner={resetRunner}
            onNextTask={onNextTask}
            onExit={onExit}
          />
        )}
      </div>

      <MicroPracticeSidePanel
        task={task}
        stage={stage}
        isMistakeTask={isMistakeTask}
        targetRounds={targetRounds}
        showHintArrow={showHintArrow}
      />
    </div>
  );
};
