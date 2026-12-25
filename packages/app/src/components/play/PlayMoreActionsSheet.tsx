import React from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Flag,
  Handshake,
  ImageDown,
  ListOrdered,
  Pause,
  Play,
  Radar,
  RotateCcw,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { GameEndState, PlayOpponentMode } from '@xiangqix/core';
import { BottomSheetModal } from '../ui';
import { setSettingsOpen } from '@/store/appStore';

export interface PlayMoreActionsSheetProps {
  open: boolean;
  onClose: () => void;
  isRatedExam: boolean;
  endState: GameEndState | null;
  blunderGuardActive: boolean;
  onToggleBlunderGuard: () => void;
  radarEnabled: boolean;
  onToggleRadar: () => void;
  onTransferToStudy?: () => void;
  movesLength: number;
  onOpenMoveSheet: () => void;
  onToggleFlip: () => void;
  isExportingReport: boolean;
  onExportReport: () => void;
  hasClock: boolean;
  clockRunning: boolean;
  clockPaused: boolean;
  onToggleClockPause: () => void;
  opponentMode: PlayOpponentMode;
  onOfferDraw: () => void;
  onResign: () => void;
  onExitRatedExam: () => void;
  onRestartGame: () => void;
}

/**
 * 通用「对局菜单」抽屉：按功能分组精简高频与低频动作，评测局与自由切磋自适应。
 */
export const PlayMoreActionsSheet: React.FC<PlayMoreActionsSheetProps> = ({
  open,
  onClose,
  isRatedExam,
  endState,
  blunderGuardActive,
  onToggleBlunderGuard,
  radarEnabled,
  onToggleRadar,
  onTransferToStudy,
  movesLength,
  onOpenMoveSheet,
  onToggleFlip,
  isExportingReport,
  onExportReport,
  hasClock,
  clockRunning,
  clockPaused,
  onToggleClockPause,
  opponentMode,
  onOfferDraw,
  onResign,
  onExitRatedExam,
  onRestartGame,
}) => {
  const examInProgress = isRatedExam && !endState;
  const canReview = Boolean(onTransferToStudy) && movesLength >= 2;

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title={examInProgress ? '评测菜单' : '对局菜单'}
      closeLabel="关闭操作菜单"
      maxWidthClass="sm:max-w-md"
    >
      <div className="flex flex-col gap-4">
        {/* 分组 1：对局辅助（自由切磋可见） */}
        {!isRatedExam && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold xq-text-muted">对局辅助</div>
            <button
              type="button"
              aria-pressed={blunderGuardActive}
              onClick={onToggleBlunderGuard}
              className={`w-full min-h-[52px] px-3.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 cursor-pointer ${
                blunderGuardActive ? 'xq-btn-engine-on' : 'xq-btn-secondary'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold leading-snug">送吃防误触</span>
                  <span className="text-xs opacity-75 leading-tight truncate">大子白送或被杀时提醒</span>
                </span>
              </span>
              <span className="text-xs font-medium opacity-85 shrink-0">
                {blunderGuardActive ? '已开启' : '已关闭'}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={radarEnabled}
              onClick={onToggleRadar}
              className={`w-full min-h-[52px] px-3.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 cursor-pointer ${
                radarEnabled ? 'xq-btn-engine-on' : 'xq-btn-secondary'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Radar className="w-4 h-4 shrink-0" />
                <span className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold leading-snug">盘面威胁雷达</span>
                  <span className="text-xs opacity-75 leading-tight truncate">高亮受攻棋子与危险落点</span>
                </span>
              </span>
              <span className="text-xs font-medium opacity-85 shrink-0">
                {radarEnabled ? '已开启' : '已关闭'}
              </span>
            </button>
          </div>
        )}

        {/* 分组 2：常用操作 */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold xq-text-muted">常用操作</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onToggleFlip();
                onClose();
              }}
              className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowUpDown className="w-4 h-4 shrink-0" />
              <span>翻转棋盘</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMoveSheet();
              }}
              className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ListOrdered className="w-4 h-4 shrink-0" />
              <span>{movesLength > 0 ? `查看棋谱 (${movesLength})` : '查看棋谱'}</span>
            </button>
            {onTransferToStudy && (
              <button
                type="button"
                disabled={!canReview}
                onClick={() => {
                  onClose();
                  onTransferToStudy();
                }}
                className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <BookOpen className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
                <span>去复盘</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                setSettingsOpen(true);
              }}
              className={`${
                onTransferToStudy ? '' : 'col-span-2'
              } min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>全局设置</span>
            </button>
            {Boolean(endState) && movesLength > 0 && (
              <button
                type="button"
                disabled={isExportingReport}
                onClick={() => {
                  onClose();
                  onExportReport();
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <ImageDown className="w-4 h-4 shrink-0" />
                <span>{isExportingReport ? '生成中…' : '保存复盘长图'}</span>
              </button>
            )}
          </div>
        </div>

        {/* 分组 3：本局控制 */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold xq-text-muted">本局控制</div>
          <div className="grid grid-cols-2 gap-2">
            {!endState && (
              <>
                {hasClock && clockRunning && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleClockPause();
                      onClose();
                    }}
                    className="col-span-2 min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {clockPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    <span>{clockPaused ? '继续计时' : '暂停计时'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOfferDraw();
                  }}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Handshake className="w-4 h-4 shrink-0" />
                  <span>{opponentMode === 'ai' ? '提和' : '双方议和'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onResign();
                  }}
                  className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Flag className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-eval-red)' }} />
                  <span>认输</span>
                </button>
              </>
            )}

            {examInProgress ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onExitRatedExam();
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>退出评测</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRestartGame();
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-xl xq-btn-primary text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>重开新局</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </BottomSheetModal>
  );
};
