import { useSyncExternalStore } from 'react';
import type { MobileTab } from '@xiangqix/core';

export interface NavUiState {
  /** 是否处于底栏右下角「我的」一级主 Tab 视图 */
  mineTabActive: boolean;
  /** 是否处于「我的」二级子页（棋力档案 / 消息 / 云同步 / 安全与帮助） */
  mineSubPaneActive: boolean;
  /** 从复盘/我的进入二级「摆盘编辑」页时的返回目标 */
  studioReturnTab: MobileTab | 'mine' | null;
}

let navUiState: NavUiState = {
  mineTabActive: false,
  mineSubPaneActive: false,
  studioReturnTab: null,
};

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getNavUiState(): NavUiState {
  return navUiState;
}

export function setMineTabActive(active: boolean): void {
  const nextSubPane = active ? navUiState.mineSubPaneActive : false;
  if (navUiState.mineTabActive === active && navUiState.mineSubPaneActive === nextSubPane) return;
  navUiState = { ...navUiState, mineTabActive: active, mineSubPaneActive: nextSubPane };
  emit();
}

export function setMineSubPaneActive(active: boolean): void {
  if (navUiState.mineSubPaneActive === active) return;
  navUiState = { ...navUiState, mineSubPaneActive: active };
  emit();
}

export function setStudioReturnTab(target: MobileTab | 'mine' | null): void {
  if (navUiState.studioReturnTab === target) return;
  navUiState = { ...navUiState, studioReturnTab: target };
  emit();
}

export function useNavUiState(): NavUiState {
  return useSyncExternalStore(
    (onStoreChange) => {
      listeners.add(onStoreChange);
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    getNavUiState,
    getNavUiState
  );
}
