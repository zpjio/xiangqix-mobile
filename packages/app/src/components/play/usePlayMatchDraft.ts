import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveMatchDraft,
  clearActiveMatchDraft,
  GameEndState,
  loadActiveMatchDraft,
  saveActiveMatchDraft,
} from '@xiangqix/core';

export const MIN_RESUME_DRAFT_PLIES = 4;

export interface UsePlayMatchDraftParams {
  endState: GameEndState | null;
  movesLength: number;
  payload: Omit<ActiveMatchDraft, 'updatedAt'>;
}

export function usePlayMatchDraft({
  endState,
  movesLength,
  payload,
}: UsePlayMatchDraftParams) {
  const [resumeDraft, setResumeDraft] = useState<ActiveMatchDraft | null>(() => {
    const draft = loadActiveMatchDraft();
    if (!draft) return null;
    // 少于 4 手（不足 2 回合）多为随手试走，静默清理避免弹窗打扰
    if (draft.movesIccs.length < MIN_RESUME_DRAFT_PLIES) {
      clearActiveMatchDraft();
      return null;
    }
    return draft;
  });

  const draftStateRef = useRef<{
    active: boolean;
    payload: Omit<ActiveMatchDraft, 'updatedAt'>;
  }>({
    active: false,
    payload,
  });

  draftStateRef.current = {
    active: !endState && movesLength > 0,
    payload,
  };

  useEffect(() => {
    if (endState) {
      clearActiveMatchDraft();
      setResumeDraft(null);
      return;
    }
    if (movesLength === 0) return;
    setResumeDraft(null);
    const timer = window.setTimeout(() => {
      if (draftStateRef.current.active) {
        saveActiveMatchDraft({
          ...draftStateRef.current.payload,
          updatedAt: Date.now(),
        });
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [
    payload.opponentMode,
    payload.humanCamp,
    payload.handicap,
    payload.difficulty,
    payload.clockPreset,
    payload.escortMode,
    payload.isPromotionTrial,
    payload.isRatedExam,
    payload.baseFen,
    movesLength,
    payload.redName,
    payload.blackName,
    endState,
  ]);

  useEffect(() => {
    const flushDraft = () => {
      if (draftStateRef.current.active) {
        saveActiveMatchDraft({
          ...draftStateRef.current.payload,
          updatedAt: Date.now(),
        });
      }
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') flushDraft();
    };
    const hasWin = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    const hasDoc = typeof document !== 'undefined' && typeof document.addEventListener === 'function';
    if (hasWin) {
      window.addEventListener('pagehide', flushDraft);
    }
    if (hasDoc) {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      if (hasWin) {
        window.removeEventListener('pagehide', flushDraft);
      }
      if (hasDoc) {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, []);

  const handleDiscardDraft = useCallback(() => {
    clearActiveMatchDraft();
    setResumeDraft(null);
  }, []);

  return {
    resumeDraft,
    setResumeDraft,
    handleDiscardDraft,
  };
}
