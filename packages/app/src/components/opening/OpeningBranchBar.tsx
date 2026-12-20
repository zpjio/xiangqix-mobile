import React from 'react';
import { GitBranch, Trash2 } from 'lucide-react';
import type { MoveRecord } from '@xiangqix/core';

export interface OpeningBranchInfo {
  id: string;
  label: string;
  moves: MoveRecord[];
}

export interface OpeningBranchBarProps {
  branches: OpeningBranchInfo[];
  activeBranchId: string;
  onSelectBranch: (id: string, movesLength: number) => void;
  onBackToMain: () => void;
  onPromoteCurrent: () => void;
  onDeleteCurrent: () => void;
}

/**
 * 多分支变着树切换栏：首行分支横滑，非主变时次行提供回主变 / 升为主变 / 删分支。
 */
export const OpeningBranchBar: React.FC<OpeningBranchBarProps> = ({
  branches,
  activeBranchId,
  onSelectBranch,
  onBackToMain,
  onPromoteCurrent,
  onDeleteCurrent,
}) => {
  if (branches.length <= 1) return null;
  return (
    <div
      className="xq-board-stage px-3 py-2 rounded-xl xq-card flex flex-col gap-2"
      style={{ borderColor: 'var(--xq-accent-gold)' }}
    >
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
        <GitBranch className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />
        {branches.map((b) => {
          const isActive = b.id === activeBranchId;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelectBranch(b.id, b.moves.length)}
              className={`min-h-[40px] sm:min-h-[36px] px-2.5 rounded-lg text-xs font-serif-sc whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isActive ? 'xq-option-selected font-semibold' : 'xq-surface xq-text-secondary'
              }`}
            >
              {b.label} ({b.moves.length})
            </button>
          );
        })}
      </div>
      {activeBranchId !== 'main' && (
        <div
          className="pt-1.5 border-t grid grid-cols-3 gap-2"
          style={{ borderColor: 'var(--xq-border-subtle)' }}
        >
          <button
            type="button"
            onClick={onBackToMain}
            className="min-h-[34px] px-2.5 rounded-lg xq-btn-secondary text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            回主变
          </button>
          <button
            type="button"
            onClick={onPromoteCurrent}
            className="min-h-[34px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            升为主变
          </button>
          <button
            type="button"
            onClick={onDeleteCurrent}
            aria-label="删除当前分支"
            className="min-h-[34px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
            style={{ color: 'var(--xq-eval-red)' }}
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>删分支</span>
          </button>
        </div>
      )}
    </div>
  );
};
