import { useSyncExternalStore } from 'react';
import type { MobileTab } from '@xiangqix/core';

export interface NavUiState {
  /** 是否处于底栏右下角「我的」一级主 Tab 视图 */
  mineTabActive: boolean;
  /** 从复盘/我的进入二级「摆盘编辑」页时的返回目标 */
  studioReturnTab: MobileTab | 'mine' | null;
}

let navUiState: NavUiState = {
  mineTabActive: false,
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
  if (navUiState.mineTabActive === active) return;
  navUiState = { ...navUiState, mineTabActive: active };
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
