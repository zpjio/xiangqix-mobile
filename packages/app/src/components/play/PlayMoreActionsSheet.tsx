import React from 'react';
import {
  ArrowUpDown,
  BookMarked,
  BookOpen,
  Star,
  Copy,
  Flag,
  Handshake,
  ImageDown,
  ListOrdered,
  Pause,
  Play,
  Radar,
  RotateCcw,
  Settings,
  X,
} from 'lucide-react';
import type { GameEndState, PlayOpponentMode } from '@xiangqix/core';
import { BottomSheetModal } from '../ui';
import { handleOpenStudioShortcut, setSettingsOpen } from '@/store/appStore';
import { setStudioReturnTab } from '@/store/navUiStore';

export interface PlayMoreActionsSheetProps {
  open: boolean;
  onClose: () => void;
  isRatedExam: boolean;
  endState: GameEndState | null;
  radarEnabled: boolean;
  onToggleRadar: () => void;
  onTransferToStudy?: () => void;
  movesLength: number;
  onOpenMoveSheet: () => void;
  onToggleFlip: () => void;
  isStarred?: boolean;
  onSaveToArchive: () => void;
  onCopyNotation: () => void;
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
 * 通用「更多对局操作」抽屉：按功能分组收拢低频动作，评测局与自由切磋自适应。
 */
export const PlayMoreActionsSheet: React.FC<PlayMoreActionsSheetProps> = ({
  open,
  onClose,
  isRatedExam,
  endState,
  radarEnabled,
  onToggleRadar,
  onTransferToStudy,
  movesLength,
  onOpenMoveSheet,
  onToggleFlip,
  isStarred = false,
  onSaveToArchive,
  onCopyNotation,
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
  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title={examInProgress ? '正式评测菜单' : '更多对局操作'}
      subtitle={examInProgress ? '棋谱查看、视角与评测控制' : '辅助开关、棋谱视角与对局控制'}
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
              onClick={onToggleRadar}
              className={`w-full min-h-[44px] px-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                radarEnabled ? 'xq-btn-engine-on' : 'xq-btn-secondary'
              }`}
            >
              <span className="flex items-center gap-2">
                <Radar className="w-4 h-4 shrink-0" />
                <span>丢子受攻预警</span>
              </span>
              <span className="text-xs opacity-85">{radarEnabled ? '已开启' : '已关闭'}</span>
            </button>
            {onTransferToStudy && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onTransferToStudy();
                }}
                className="w-full min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" style={{ color: 'var(--xq-accent-gold)' }} />
                <span>转入拆棋复盘（{movesLength} 手）</span>
              </button>
            )}
          </div>
        )}

        {/* 分组 2：棋谱与视角 */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold xq-text-muted">棋谱与视角</div>
          <div className="grid grid-cols-2 gap-2">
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
                onSaveToArchive();
                onClose();
              }}
              className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Star
                className="w-4 h-4 shrink-0"
                fill={isStarred ? 'currentColor' : 'none'}
                style={isStarred ? { color: 'var(--xq-accent-gold)' } : undefined}
              />
              <span>{isStarred ? '已收藏' : '收藏本局'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onCopyNotation();
              }}
              className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-4 h-4 shrink-0" />
              <span>复制棋谱</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                setStudioReturnTab('play');
                handleOpenStudioShortcut('archive');
              }}
              className="col-span-2 min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <BookMarked className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
              <span>最近对局与棋谱库</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                setSettingsOpen(true);
              }}
              className="col-span-2 min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>音效与外观设置</span>
            </button>
            {movesLength > 0 && (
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

        {/* 分组 3：对局控制 */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold xq-text-muted">对局控制</div>
          <div className="grid grid-cols-2 gap-2">
            {hasClock && clockRunning && !endState && (
              <button
                type="button"
                onClick={() => {
                  onToggleClockPause();
                  onClose();
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                {clockPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                <span>{clockPaused ? '恢复棋钟计时' : '暂停棋钟计时'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={!!endState}
              onClick={() => {
                onClose();
                onOfferDraw();
              }}
              className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Handshake className="w-4 h-4 shrink-0" />
              <span>{opponentMode === 'ai' ? '提和' : '双方议和'}</span>
            </button>
            <button
              type="button"
              disabled={!!endState}
              onClick={() => {
                onClose();
                onResign();
              }}
              className="min-h-[44px] px-3 rounded-xl xq-btn-secondary text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Flag className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-eval-red)' }} />
              <span>认输</span>
            </button>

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
                <span>退出正式评测，切回自由切磋</span>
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
