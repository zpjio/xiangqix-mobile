import React from 'react';
import {
  ArrowUpDown,
  Award,
  Star,
  FlipHorizontal,
  MessageSquarePlus,
  Monitor,
  RotateCcw,
  Sparkles,
  Swords,
} from 'lucide-react';
import { BottomSheetModal } from '../ui';

export interface OpeningMoreToolsSheetProps {
  open: boolean;
  onClose: () => void;
  onDesktopHandoff: () => void;
  canRunReview: boolean;
  isReviewing: boolean;
  onRunReview: () => void;
  onMirrorStudy: () => void;
  onFlipBoard: () => void;
  onSendToPlay: () => void;
  hasActiveMove: boolean;
  hasActiveMoveComment: boolean;
  onEditComment: () => void;
  isStarred?: boolean;
  onSaveToFavorites?: () => void;
  onResetStandard: () => void;
  canExportKillPoster: boolean;
  exportingKillPoster: boolean;
  onExportKillPoster: () => void;
}

/**
 * 通用拆棋工具抽屉：移动与桌面统一承载批注、收藏、续战、电脑续拆与导出。
 */
export const OpeningMoreToolsSheet: React.FC<OpeningMoreToolsSheetProps> = ({
  open,
  onClose,
  onDesktopHandoff,
  canRunReview,
  isReviewing,
  onRunReview,
  onMirrorStudy,
  onFlipBoard,
  onSendToPlay,
  hasActiveMove,
  hasActiveMoveComment,
  onEditComment,
  isStarred = false,
  onSaveToFavorites,
  onResetStandard,
  canExportKillPoster,
  exportingKillPoster,
  onExportKillPoster,
}) => {
  const bind = (action: () => void) => () => {
    onClose();
    action();
  };
  const actionClass =
    'min-h-[48px] px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40';

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="拆棋复盘工具"
      subtitle="批注、收藏、实战衔接与电脑续拆"
      closeLabel="关闭更多操作"
      maxWidthClass="sm:max-w-md"
    >
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={bind(onDesktopHandoff)}
          className={`${actionClass} xq-btn-primary font-semibold`}
        >
          <Monitor className="w-4 h-4 shrink-0" />
          <span>电脑续拆</span>
        </button>

        <button
          type="button"
          disabled={!canRunReview || isReviewing}
          onClick={bind(onRunReview)}
          className={`${actionClass} xq-btn-secondary font-semibold`}
        >
          <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
          <span>{isReviewing ? '正在复盘…' : '全盘引擎复盘'}</span>
        </button>

        <button
          type="button"
          onClick={bind(onMirrorStudy)}
          className={`${actionClass} xq-btn-secondary font-medium`}
        >
          <FlipHorizontal className="w-4 h-4 shrink-0" />
          <span>左右镜像整谱</span>
        </button>

        <button
          type="button"
          onClick={bind(onFlipBoard)}
          className={`${actionClass} xq-btn-secondary font-medium`}
        >
          <ArrowUpDown className="w-4 h-4 shrink-0" />
          <span>上下翻转棋盘</span>
        </button>

        <button
          type="button"
          onClick={bind(onSendToPlay)}
          className={`${actionClass} xq-btn-secondary font-semibold`}
        >
          <Swords className="w-4 h-4 shrink-0" />
          <span>从此手续战 AI</span>
        </button>

        {hasActiveMove && (
          <button
            type="button"
            onClick={bind(onEditComment)}
            className={`${actionClass} xq-btn-secondary font-medium`}
          >
            <MessageSquarePlus className="w-4 h-4 shrink-0" />
            <span>{hasActiveMoveComment ? '编辑本手批注' : '添加本手批注'}</span>
          </button>
        )}

        {onSaveToFavorites && (
          <button
            type="button"
            onClick={bind(onSaveToFavorites)}
            className={`${actionClass} xq-btn-secondary font-medium`}
          >
            <Star
              className="w-4 h-4 shrink-0"
              fill={isStarred ? 'currentColor' : 'none'}
              style={isStarred ? { color: 'var(--xq-accent-gold)' } : undefined}
            />
            <span>{isStarred ? '已收藏' : '收藏至我的收藏'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={bind(onResetStandard)}
          className={`${actionClass} xq-btn-secondary font-medium`}
        >
          <RotateCcw className="w-4 h-4 shrink-0" />
          <span>重置标准开局</span>
        </button>

        {canExportKillPoster && (
          <button
            type="button"
            disabled={exportingKillPoster}
            onClick={bind(onExportKillPoster)}
            className={`${actionClass} col-span-2 xq-btn-secondary font-medium disabled:opacity-45`}
          >
            <Award className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-eval-red)' }} />
            <span>{exportingKillPoster ? '合成三步杀招长图中…' : '导出三步连环杀招长图'}</span>
          </button>
        )}
      </div>
    </BottomSheetModal>
  );
};
