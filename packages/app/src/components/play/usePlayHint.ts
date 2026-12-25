import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BoardMatrix,
  Camp,
  EngineEvaluation,
  explainBestMove,
  GameEndState,
  getAiHintQuotaInfo,
  isCampInCheck,
  PlayOpponentMode,
  PointsWalletState,
  QuotaFeatureId,
} from '@xiangqix/core';
import { engineClient } from '@/adapters/engineClient';
import { handleCanConsumeFeature, openPointsInsufficientPrompt } from '@/store/appStore';
import type { ActiveHintState } from './PlayStatusBanners';

export const MAX_HINTS_PER_GAME = 3;

export interface UsePlayHintParams {
  currentFen: string;
  currentBoard: BoardMatrix;
  currentTurn: Camp;
  endState: GameEndState | null;
  isExploringVariation: boolean;
  isBotThinking: boolean;
  opponentMode: PlayOpponentMode;
  humanCamp: Camp;
  escortMode: boolean;
  analysisEnabled: boolean;
  pointsWallet?: PointsWalletState;
  onConsumeFeature?: (params: {
    feature: QuotaFeatureId;
    gameFingerprint?: string;
    isExemptFree?: boolean;
    exemptReason?: string;
    customTitle?: string;
  }) => boolean;
  onSetIsEvaluating: (evaluating: boolean) => void;
  onSetEvaluation: (evaluation: EngineEvaluation) => void;
  onFenChange?: () => void;
  showToast: (msg: string) => void;
}

export function usePlayHint({
  currentFen,
  currentBoard,
  currentTurn,
  endState,
  isExploringVariation,
  isBotThinking,
  opponentMode,
  humanCamp,
  escortMode,
  analysisEnabled,
  pointsWallet,
  onConsumeFeature,
  onSetIsEvaluating,
  onSetEvaluation,
  onFenChange,
  showToast,
}: UsePlayHintParams) {
  const [activeHint, setActiveHint] = useState<ActiveHintState | null>(null);
  const [hintVisible, setHintVisible] = useState(false);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [hintsUsedInGame, setHintsUsedInGame] = useState(0);

  // 局面变化时自动收起旧支招锦囊，并同步追踪最新 FEN 防止异步支招结果回写到过期局面
  const latestFenRef = useRef(currentFen);
  latestFenRef.current = currentFen;
  const onFenChangeRef = useRef(onFenChange);
  onFenChangeRef.current = onFenChange;

  useEffect(() => {
    setActiveHint((prev) => {
      if (prev && prev.fen !== currentFen) {
        setHintVisible(false);
        return null;
      }
      return prev;
    });
    onFenChangeRef.current?.();
  }, [currentFen]);

  const hintQuota = useMemo(() => getAiHintQuotaInfo(pointsWallet), [pointsWallet]);
  const hintLimitReached = !escortMode && hintsUsedInGame >= MAX_HINTS_PER_GAME;

  const resetHintsUsed = useCallback(() => {
    setHintsUsedInGame(0);
    setHintVisible(false);
  }, []);

  const dismissHint = useCallback(() => {
    setHintVisible(false);
  }, []);

  const handleHint = async () => {
    if (isHintLoading) return;
    if (endState && !isExploringVariation) return;
    if (isBotThinking || (opponentMode === 'ai' && currentTurn !== humanCamp && !isExploringVariation)) {
      showToast('请等待电脑应手后再使用支招');
      return;
    }
    if (activeHint && activeHint.fen === currentFen) {
      setHintVisible((v) => !v);
      return;
    }
    if (hintLimitReached) {
      showToast(`本局支招已达上限（${MAX_HINTS_PER_GAME}/${MAX_HINTS_PER_GAME}），局后可一键转入拆棋复盘`);
      return;
    }
    const preCheck = handleCanConsumeFeature({
      feature: 'ai_hint',
      isExemptFree: escortMode,
    });
    if (onConsumeFeature && !preCheck.allowed) {
      openPointsInsufficientPrompt({
        feature: 'ai_hint',
        featureLabel: '引擎支招',
        cost: preCheck.cost,
        balance: preCheck.balance,
        onRetry: () => void handleHint(),
      });
      return;
    }
    const targetFen = currentFen;
    setIsHintLoading(true);
    onSetIsEvaluating(true);
    try {
      const res = await engineClient.analyze(targetFen, {
        maxDepth: 0,
        timeLimitMs: 1350,
        multiPv: 2,
        tier: 'hint',
      });

      // 非被将军时做一次极轻量空着探测（45ms），识别对手真实威胁用于原理解释
      let nullMoveThreat: {
        bestMoveIccs: string | null;
        bestMoveNotation: string | null;
        scoreCp: number;
        mateIn?: number | null;
      } | null = null;
      if (!isCampInCheck(currentBoard, currentTurn)) {
        const fenParts = targetFen.split(' ');
        if (fenParts.length >= 2) {
          const flippedTurnFen = [
            fenParts[0],
            fenParts[1] === 'w' ? 'b' : 'w',
            ...fenParts.slice(2),
          ].join(' ');
          try {
            const threatEval = await engineClient.analyze(flippedTurnFen, {
              maxDepth: 3,
              timeLimitMs: 45,
              multiPv: 1,
              tier: 'realtime',
            });
            nullMoveThreat = {
              bestMoveIccs: threatEval.bestMoveIccs,
              bestMoveNotation: threatEval.bestMoveNotation,
              scoreCp: threatEval.scoreCp,
              mateIn: threatEval.mateIn,
            };
          } catch {
            // 空着探测失败不影响主支招
          }
        }
      }

      if (latestFenRef.current !== targetFen) return;

      if (onConsumeFeature) {
        const ok = onConsumeFeature({
          feature: 'ai_hint',
          isExemptFree: escortMode,
          exemptReason: '护航首战支招免扣积分',
        });
        if (!ok) {
          openPointsInsufficientPrompt({
            feature: 'ai_hint',
            featureLabel: '引擎支招',
            cost: preCheck.cost,
            balance: preCheck.balance,
            onRetry: () => void handleHint(),
          });
          return;
        }
      }
      if (!escortMode) {
        setHintsUsedInGame((c) => c + 1);
      }

      const explanation = explainBestMove({
        fen: targetFen,
        evaluation: res,
        nullMoveThreat,
      });

      if (analysisEnabled) {
        onSetEvaluation(res);
      }
      const threatIsSerious = Boolean(
        nullMoveThreat?.bestMoveIccs &&
          (nullMoveThreat.mateIn != null ||
            (currentTurn === 'red'
              ? res.scoreCp - nullMoveThreat.scoreCp >= 180
              : nullMoveThreat.scoreCp - res.scoreCp >= 180))
      );

      setActiveHint({
        fen: targetFen,
        evaluation: res,
        explanation,
        threatMoveIccs: nullMoveThreat?.bestMoveIccs ?? null,
        threatMoveNotation: nullMoveThreat?.bestMoveNotation ?? null,
        threatIsSerious,
      });
      setHintVisible(true);
      if (preCheck.willSpendPoints && preCheck.cost > 0) {
        showToast(
          res.bestMoveNotation
            ? `已消耗 ${preCheck.cost} 积分 · 推荐 ${res.bestMoveNotation}`
            : `已消耗 ${preCheck.cost} 积分`
        );
      } else if (res.bestMoveNotation && !explanation) {
        showToast(`引擎推荐：${res.bestMoveNotation}`);
      }
    } catch {
      showToast('支招计算超时，请稍后重试');
    } finally {
      setIsHintLoading(false);
      onSetIsEvaluating(false);
    }
  };

  return {
    activeHint,
    setActiveHint,
    hintVisible,
    setHintVisible,
    isHintLoading,
    dismissHint,
    hintsUsedInGame,
    hintQuota,
    hintLimitReached,
    resetHintsUsed,
    handleHint,
  };
}
