import React from 'react';
import {
  ArrowUpDown,
  Award,
  Star,
  FlipHorizontal,
  MessageSquarePlus,
  Monitor,
  PenTool,
  RotateCcw,
  Settings,
  Sparkles,
  Swords,
} from 'lucide-react';
import { setActiveTab, setSettingsOpen } from '@/store/appStore';
import { setStudioReturnTab } from '@/store/navUiStore';
import { BottomSheetModal } from '../ui';

export interface OpeningMoreToolsSheetProps {
  open: boolean;
  onClose: () => void;
  onDesktopHandoff: () => void;
  canRunReview: boolean;
  isReviewing: boolean;
  hasReviewed?: boolean;
  reviewCostSubLabel?: string;
  onRunReview: () => void;
  onMirrorStudy: () => void;
  onFlipBoard: () => void;
  onSendToPlay: () => void;
  hasActiveMove: boolean;
  hasActiveMoveComment: boolean;
  onEditComment: () => void;
  isStarred?: boolean;
  onSaveToFavorites?: () => void;
  canReset?: boolean;
  onResetStandard: () => void;
  canExportKillPoster: boolean;
  exportingKillPoster: boolean;
  onExportKillPoster: () => void;
}

/**
 * 通用拆棋工具抽屉：按「棋盘与对局 / 收藏与批注 / 分析与导出」分组承载辅助工具。
 */
export const OpeningMoreToolsSheet: React.FC<OpeningMoreToolsSheetProps> = ({
  open,
  onClose,
  onDesktopHandoff,
  canRunReview,
  isReviewing,
  hasReviewed = false,
  reviewCostSubLabel,
  onRunReview,
  onMirrorStudy,
  onFlipBoard,
  onSendToPlay,
  hasActiveMove,
  hasActiveMoveComment,
  onEditComment,
  isStarred = false,
  onSaveToFavorites,
  canReset = true,
  onResetStandard,
  canExportKillPoster,
  exportingKillPoster,
  onExportKillPoster,
}) => {
  const bind = (action: () => void) => () => {
    onClose();
    action();
  };
  const handleOpenStudio = () => {
    setStudioReturnTab('opening');
    setActiveTab('studio');
  };
  const actionClass =
    'min-h-[44px] px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-40';

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="拆棋复盘工具"
      subtitle="棋盘视角、收藏批注与深度分析"
      closeLabel="关闭更多操作"
      maxWidthClass="sm:max-w-md"
    >
      <div className="flex flex-col gap-4">
        {/* 分组 1：棋盘与对局 */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold xq-text-muted">棋盘与对局</div>
          <div className="grid grid-cols-2 gap-2">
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
              <Swords className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
              <span>从此步人机对弈</span>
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
              disabled={!canReset}
              onClick={bind(onResetStandard)}
              className={`${actionClass} ${!canReset ? 'xq-btn-disabled' : 'xq-btn-secondary'} font-medium`}
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>清空重摆</span>
            </button>
            <button
              type="button"
              onClick={bind(handleOpenStudio)}
              className={`${actionClass} col-span-2 xq-btn-secondary font-medium`}
            >
              <PenTool className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
              <span>摆盘编辑 / 拍照导入</span>
            </button>
          </div>
        </div>

        {/* 分组 2：收藏与批注 */}
        {(onSaveToFavorites || hasActiveMove) && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold xq-text-muted">收藏与批注</div>
            <div className="grid grid-cols-2 gap-2">
              {onSaveToFavorites && (
                <button
                  type="button"
                  onClick={bind(onSaveToFavorites)}
                  className={`${actionClass} ${!hasActiveMove ? 'col-span-2' : ''} xq-btn-secondary font-medium`}
                >
                  <Star
                    className="w-4 h-4 shrink-0"
                    fill={isStarred ? 'currentColor' : 'none'}
                    style={isStarred ? { color: 'var(--xq-accent-gold)' } : undefined}
                  />
                  <span>{isStarred ? '已收藏' : '收藏本局'}</span>
                </button>
              )}
              {hasActiveMove && (
                <button
                  type="button"
                  onClick={bind(onEditComment)}
                  className={`${actionClass} ${!onSaveToFavorites ? 'col-span-2' : ''} xq-btn-secondary font-medium`}
                >
                  <MessageSquarePlus className="w-4 h-4 shrink-0" />
                  <span>{hasActiveMoveComment ? '编辑本手批注' : '添加本手批注'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* 分组 3：分析与导出 */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold xq-text-muted">分析与导出</div>
          <div className="grid grid-cols-2 gap-2">
            {!hasReviewed && (
              <button
                type="button"
                disabled={!canRunReview || isReviewing}
                onClick={bind(onRunReview)}
                className={`${actionClass} ${
                  !canRunReview || isReviewing
                    ? 'xq-btn-disabled font-medium'
                    : 'xq-btn-secondary font-semibold'
                }`}
              >
                <Sparkles
                  className="w-4 h-4 shrink-0"
                  style={canRunReview && !isReviewing ? { color: 'var(--xq-accent-gold)' } : undefined}
                />
                <span>
                  {isReviewing
                    ? '正在分析…'
                    : canRunReview
                    ? `全盘分析 · ${reviewCostSubLabel || '本局已解锁'}`
                    : '全盘分析'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={bind(onDesktopHandoff)}
              className={`${actionClass} ${hasReviewed ? 'col-span-2' : ''} xq-btn-secondary font-medium`}
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span>电脑续拆</span>
            </button>
            <button
              type="button"
              onClick={bind(() => setSettingsOpen(true))}
              className={`${actionClass} col-span-2 xq-btn-secondary font-medium`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>音效与外观设置</span>
            </button>
            {canExportKillPoster && (
              <button
                type="button"
                disabled={exportingKillPoster}
                onClick={bind(onExportKillPoster)}
                className={`${actionClass} col-span-2 xq-btn-secondary font-medium disabled:opacity-45`}
              >
                <Award className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-eval-red)' }} />
                <span>{exportingKillPoster ? '生成杀招图中…' : '保存杀招图'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </BottomSheetModal>
  );
};
