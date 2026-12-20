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
/**
 * 与 app.css 严格同步的双主题色卡（暗色 + 护眼）；界面统一收敛为双模式，棋具套系仅决定盘面材质纹理。
 */
export const PALETTE_SWATCHES: Record<PaletteKey, PaletteSwatch> = {
  'light-xuan-rosewood': { canvas: '#DDD3BF', surface: '#F1E9DC', accent: '#7A4F17' },
  'dark-xuan-rosewood': { canvas: '#15110E', surface: '#26201B', accent: '#D4AA61' },
  'light-imperial-lacquer': { canvas: '#DDD3BF', surface: '#F1E9DC', accent: '#7A4F17' },
  'dark-imperial-lacquer': { canvas: '#15110E', surface: '#26201B', accent: '#D4AA61' },
  'light-song-celadon': { canvas: '#DDD3BF', surface: '#F1E9DC', accent: '#7A4F17' },
  'dark-song-celadon': { canvas: '#15110E', surface: '#26201B', accent: '#D4AA61' },
};

export const APPEARANCE_MODES: { id: AppTheme; label: string; desc: string }[] = [
  { id: 'dark', label: '暗色', desc: '深木柔光 · 夜间沉浸' },
  { id: 'light', label: '护眼', desc: '低蓝光熟宣 · 久看舒目' },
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
