/**
 * Xiangqi Kit 完整 React 入口（含离线字体样式、双引擎棋盘组件、useXiangqiGame Hook 及跨端光栅工具）
 * 若您的项目为非 React（Vue / Svelte / 小程序 / Node SSR），请改引 `./core` 或 `./raster` 子入口。
 */
import './styles/xiangqi-kit.css';

export * from './core';
export * from './raster';

export { XiangqiBoard } from './components/XiangqiBoard';
export type { XiangqiBoardProps } from './components/XiangqiBoard';

export { XiangqiCanvasBoard } from './components/XiangqiCanvasBoard';
export type { XiangqiCanvasBoardProps } from './components/XiangqiCanvasBoard';

export { XiangqiPiece } from './components/XiangqiPiece';
export type { XiangqiPieceProps } from './components/XiangqiPiece';

export { useXiangqiGame } from './hooks/useXiangqiGame';
export type { UseXiangqiGameOptions, UseXiangqiGameResult } from './hooks/useXiangqiGame';

/** Mobile weapp font bootstrap (WOFF2 via loadFontFace) — H5 uses xiangqi-kit.css @font-face. */
export { ensureCraftFontsLoaded } from './loadCraftFonts';
