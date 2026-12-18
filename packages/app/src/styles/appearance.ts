import type { ThemeMode, XiangqiThemeId } from '@xiangqix/core';

/**
 * 象棋X 移动端「套系 × 明暗」色彩架构
 *
 * 设计原则（Design Spec v2）：
 *   1. 「套系定色相、明暗定亮度」—— 页面画布与强调色随棋具套系自动配套，
 *      用户只需选「明暗（暗色 / 日间）」和「棋具套系（熟宣紫檀 / 宫廷大漆 / 宋韵汝窑）」。
 *   2. 历史 `eyecare` 主题归一化为 `light`（日间本身即护眼低眩光茶案纸色），避免明暗选项冗余。
 *   3. 全部通过根容器单类 `.xq-theme-{mode}` + `.xq-palette-{mode}-{suite}` 驱动 CSS 变量，
 *      与小程序 WXSS 100% 兼容。
 */

export type AppearanceMode = 'dark' | 'light';

export const APPEARANCE_MODES: ReadonlyArray<{
  id: AppearanceMode;
  label: string;
  desc: string;
}> = [
  { id: 'dark', label: '暗色', desc: '柔光暗案' },
  { id: 'light', label: '日间', desc: '低眩光茶案' },
];

export function resolveMode(theme: ThemeMode | string | undefined): AppearanceMode {
  return theme === 'light' || theme === 'eyecare' ? 'light' : 'dark';
}

export function resolveSuite(suite: XiangqiThemeId | string | undefined): XiangqiThemeId {
  if (suite === 'imperial-lacquer' || suite === 'song-celadon') return suite;
  return 'xuan-rosewood';
}

export function getPaletteKey(theme: ThemeMode | string | undefined, suite: XiangqiThemeId | string | undefined): string {
  return `${resolveMode(theme)}-${resolveSuite(suite)}`;
}

export function getAppearanceClasses(theme: ThemeMode | string | undefined, suite: XiangqiThemeId | string | undefined): string {
  const mode = resolveMode(theme);
  const s = resolveSuite(suite);
  return `xq-theme-${mode} xq-palette-${mode}-${s}`;
}

/**
 * 与 app.css 中 6 套色板完全同步，用于：
 *   - 设置页「明暗 / 棋具套系」缩略色板预览
 *   - H5 meta[name="theme-color"] 与原生状态栏底色同步
 *   - index.html 首屏防闪屏脚本需保持相同 canvas 色值
 */
export const PALETTE_SWATCHES: Record<string, { canvas: string; surface: string; accent: string }> = {
  'light-xuan-rosewood': { canvas: '#DFD4C0', surface: '#F2EBE0', accent: '#8A5A1C' },
  'dark-xuan-rosewood': { canvas: '#15110E', surface: '#27201A', accent: '#D8B26C' },
  'light-imperial-lacquer': { canvas: '#DDD6CA', surface: '#F0EBE2', accent: '#7C5B1D' },
  'dark-imperial-lacquer': { canvas: '#0F0A09', surface: '#211816', accent: '#D9B05C' },
  'light-song-celadon': { canvas: '#D4DDD5', surface: '#EAF0EB', accent: '#23555E' },
  'dark-song-celadon': { canvas: '#0E1312', surface: '#1C2423', accent: '#7FB3B5' },
};

export function getPaletteSwatch(theme: ThemeMode | string | undefined, suite: XiangqiThemeId | string | undefined) {
  return PALETTE_SWATCHES[getPaletteKey(theme, suite)] || PALETTE_SWATCHES['dark-xuan-rosewood'];
}
