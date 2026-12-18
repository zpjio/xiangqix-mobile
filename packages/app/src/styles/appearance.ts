import type { AppTheme, XiangqiThemeId } from '@xiangqix/core';

/**
 * 外观单一事实来源（Design Spec v2 · 套系定色相，明暗定亮度）
 *
 * palette = `${mode}-${suite}`，与 app.css 中的 `.xq-palette-*` / `html[data-palette]` 一一对应。
 * 本文件只承载 TS 侧必须知道的少量色值（状态栏/回弹区底色、设置页色卡）；
 * 完整令牌在 app.css。index.html 首屏引导脚本内联了 canvas 色值，修改时需同步。
 */

export type PaletteKey = `${AppTheme}-${XiangqiThemeId}`;

export interface PaletteSwatch {
  /** 页面底色（60%） */
  canvas: string;
  /** 卡片/浮层（30%） */
  surface: string;
  /** 强调色（10%） */
  accent: string;
}

/** 与 app.css 6 套色板同步；日间色板已下沉明度，避免背景亮于棋盘。 */
export const PALETTE_SWATCHES: Record<PaletteKey, PaletteSwatch> = {
  'light-xuan-rosewood': { canvas: '#DFD4C0', surface: '#F2EBE0', accent: '#8A5A1C' },
  'dark-xuan-rosewood': { canvas: '#15110E', surface: '#27201A', accent: '#D8B26C' },
  'light-imperial-lacquer': { canvas: '#DDD6CA', surface: '#F0EBE2', accent: '#7C5B1D' },
  'dark-imperial-lacquer': { canvas: '#0F0A09', surface: '#211816', accent: '#D9B05C' },
  'light-song-celadon': { canvas: '#D4DDD5', surface: '#EAF0EB', accent: '#23555E' },
  'dark-song-celadon': { canvas: '#0E1312', surface: '#1C2423', accent: '#7FB3B5' },
};

export const APPEARANCE_MODES: { id: AppTheme; label: string; desc: string }[] = [
  { id: 'dark', label: '暗色', desc: '柔光暗案' },
  { id: 'light', label: '日间', desc: '低眩光茶案' },
];

const SUITES: readonly XiangqiThemeId[] = ['xuan-rosewood', 'imperial-lacquer', 'song-celadon'];

export function resolveSuite(suite?: string | null): XiangqiThemeId {
  return (SUITES as readonly string[]).includes(suite || '') ? (suite as XiangqiThemeId) : 'xuan-rosewood';
}

export function resolveMode(theme?: string | null): AppTheme {
  return theme === 'dark' ? 'dark' : 'light';
}

export function getPaletteKey(theme?: string | null, suite?: string | null): PaletteKey {
  return `${resolveMode(theme)}-${resolveSuite(suite)}`;
}

export function getPaletteSwatch(theme?: string | null, suite?: string | null): PaletteSwatch {
  return PALETTE_SWATCHES[getPaletteKey(theme, suite)];
}

/** 根容器类名：明暗语义层 + 套系配色层（均为单类选择器，兼容 WXSS）。 */
export function getAppearanceClassName(theme?: string | null, suite?: string | null): string {
  const mode = resolveMode(theme);
  return `xq-theme-${mode} xq-palette-${getPaletteKey(mode, suite)}${mode === 'dark' ? ' dark' : ''}`;
}
