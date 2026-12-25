import React, { useEffect } from 'react';
import {
  Star,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copy,
} from 'lucide-react';
import { ActiveMatchDraft, MoveRecord, SandboxBranch } from '@xiangqix/core';
import { decrementOpenModalCount, incrementOpenModalCount } from '@/store/appStore';
import { BottomSheetModal } from '../ui';
import { PlayMoveList } from './PlayMoveList';

export interface PlayPendingConfirm {
  title: string;
  detail: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export interface PlayOverlaysProps {
  mobileSheetOpen: boolean;
  onCloseMobileSheet: () => void;
  moves: MoveRecord[];
  activePly: number;
  guidedActive: boolean;
  sandboxBranch: SandboxBranch | null;
  canTransferToStudy: boolean;
  onTransferToStudyClick: () => void;
  isStarred?: boolean;
  onSaveToArchive: () => void;
  onCopyNotation?: () => void;
  onStepPrev: () => void;
  onStepNext: () => void;
  onSelectMovePlyMobile: (ply: number) => void;
  resumeDraft: ActiveMatchDraft | null;
  showResumeModal: boolean;
  onDiscardDraft: () => void;
  onResumeDraft: () => void;
  pendingConfirm: PlayPendingConfirm | null;
  onClosePendingConfirm: () => void;
}

export const PlayOverlays: React.FC<PlayOverlaysProps> = ({
  mobileSheetOpen,
  onCloseMobileSheet,
  moves,
  activePly,
  guidedActive,
  sandboxBranch,
  canTransferToStudy,
  onTransferToStudyClick,
  isStarred = false,
  onSaveToArchive,
  onCopyNotation,
  onStepPrev,
  onStepNext,
  onSelectMovePlyMobile,
  resumeDraft,
  showResumeModal,
  onDiscardDraft,
  onResumeDraft,
  pendingConfirm,
  onClosePendingConfirm,
}) => {
  const resumeModalVisible = Boolean(showResumeModal && resumeDraft);

  useEffect(() => {
    if (!resumeModalVisible) return;
    incrementOpenModalCount();
    return () => {
      decrementOpenModalCount();
    };
  }, [resumeModalVisible]);

  return (
    <>
      {/* 移动端上拉抽屉：着法棋谱与步进回看 */}
      <BottomSheetModal
        open={mobileSheetOpen}
        onClose={onCloseMobileSheet}
        title="着法棋谱记录"
        subtitle={`第 ${activePly}/${moves.length} 手`}
        closeLabel="关闭抽屉"
        maxWidthClass="sm:max-w-md"
        headerExtra={
          <div className="flex items-center gap-1.5">
            {canTransferToStudy && (
              <button
                type="button"
                onClick={onTransferToStudyClick}
                className="min-h-[38px] px-2.5 rounded-lg xq-btn-primary text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>拆棋复盘</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSaveToArchive}
              className="min-h-[38px] px-2.5 rounded-lg xq-btn-secondary text-xs flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Star
                className="w-3.5 h-3.5"
                fill={isStarred ? 'currentColor' : 'none'}
                style={isStarred ? { color: 'var(--xq-accent-gold)' } : undefined}
              />
              <span>{isStarred ? '已收藏' : '收藏'}</span>
            </button>
            {onCopyNotation && (
              <button
                type="button"
                disabled={moves.length === 0}
                onClick={onCopyNotation}
                className="min-h-[38px] px-2.5 rounded-lg xq-btn-secondary text-xs flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>复制</span>
              </button>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          {moves.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={guidedActive || (sandboxBranch ? sandboxBranch.activePly === 0 : activePly === 0)}
                onClick={onStepPrev}
                className={`min-h-[42px] rounded-xl text-xs font-medium flex items-center justify-center gap-1 ${
                  guidedActive || (sandboxBranch ? sandboxBranch.activePly === 0 : activePly === 0)
                    ? 'xq-btn-disabled'
                    : 'xq-btn-secondary cursor-pointer'
                }`}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>上一步</span>
              </button>
              <button
                type="button"
                disabled={
                  guidedActive ||
                  (sandboxBranch
                    ? sandboxBranch.activePly >= sandboxBranch.moves.length
                    : activePly >= moves.length)
                }
                onClick={onStepNext}
                className={`min-h-[42px] rounded-xl text-xs font-medium flex items-center justify-center gap-1 ${
                  guidedActive ||
                  (sandboxBranch
                    ? sandboxBranch.activePly >= sandboxBranch.moves.length
                    : activePly >= moves.length)
                    ? 'xq-btn-disabled'
                    : 'xq-btn-secondary cursor-pointer'
                }`}
              >
                <span>下一步</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
          {moves.length === 0 ? (
            <div className="py-8 text-center text-xs xq-text-muted">
              当前尚未落子，走子后可在此回看每一回合着法，或一键送入「拆棋复盘」深度审局。
            </div>
          ) : (
            <div
              className="max-h-[46vh] overflow-y-auto rounded-xl border p-2.5 xq-surface flex flex-col gap-1"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <PlayMoveList
                moves={moves}
                activePly={activePly}
                variant="mobile"
                onSelectPly={onSelectMovePlyMobile}
              />
            </div>
          )}
        </div>
      </BottomSheetModal>

      {/* 未完结对局居中确认弹窗（>=4 手触发，避免误走覆盖残局且不挤压首屏） */}
      {showResumeModal && resumeDraft && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="检测到未完结对局"
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{
            zIndex: 'var(--xq-z-sheet)',
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            boxSizing: 'border-box',
            ...(process.env.TARO_ENV === 'weapp'
              ? { paddingTop: 'calc(var(--xq-status-bar-top, 0px) + 52px)' }
              : {}),
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl xq-card border p-5 flex flex-col gap-4 shadow-2xl"
            style={{ borderColor: 'var(--xq-accent-gold)' }}
          >
            <div className="flex flex-col gap-1.5">
              <div className="text-base font-serif-sc font-bold xq-text-primary">
                检测到未完结对局
              </div>
              <div className="text-xs xq-text-secondary leading-relaxed">
                {resumeDraft.redName} 对 {resumeDraft.blackName} · 已进行至第{' '}
                <span className="font-mono-tabular font-semibold xq-text-primary">
                  {resumeDraft.movesIccs.length}
                </span>{' '}
                手，是否继续上次对局？
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onDiscardDraft}
                className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                开启新局
              </button>
              <button
                type="button"
                onClick={onResumeDraft}
                className="min-h-[44px] px-3 rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                继续对局
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 防误触确认弹窗 */}
      <BottomSheetModal
        open={!!pendingConfirm}
        onClose={onClosePendingConfirm}
        title={pendingConfirm?.title ?? ''}
        closeLabel="取消并关闭"
        maxWidthClass="sm:max-w-sm"
        alignMobileCenter
      >
        {pendingConfirm && (
          <div className="flex flex-col gap-4">
            <p className="text-xs xq-text-secondary leading-relaxed">{pendingConfirm.detail}</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onClosePendingConfirm}
                className="min-h-[44px] rounded-xl xq-btn-secondary text-xs font-medium cursor-pointer"
              >
                保留当前对局
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = pendingConfirm.onConfirm;
                  onClosePendingConfirm();
                  fn();
                }}
                className="min-h-[44px] rounded-xl xq-btn-primary text-xs font-semibold cursor-pointer"
              >
                {pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>
    </>
  );
};
