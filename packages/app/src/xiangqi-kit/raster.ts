/**
 * Xiangqi Kit 跨端确定性光栅与图集 SDK 入口（零 React、零 CSS 副作用）
 * 适用于任意 H5 / Vue / Svelte / Vanilla TS / Electron / Tauri 项目引入。
 */

export {
  BAKE_SCALE_OPTIONS,
  BOARD_OFFSET_X,
  BOARD_PIECE_DIAMETER,
  BOARD_STEP,
  BOARD_VIEW_W,
  PIECE_CELL_LOGICAL,
  PIECE_TYPE_ORDER,
  bakeXiangqiAtlasBundle,
  clearAtlasCache,
  evaluateDeterministicCombatFrame,
  getBakeCacheKey,
  getBoardLogicalHeight,
  getBoardOffsetY,
} from './raster/deterministicBaker';
export type {
  BakeOptions,
  BakeScale,
  BakedAtlasBundle,
  CombatFramePose,
  CrossPlatformAtlasManifest,
  IntersectionPixelCoord,
  RuntimeAtlasSource,
  SpriteRect,
} from './raster/deterministicBaker';

export {
  hitTestBoardIntersection,
  loadPrebakedAtlas,
  snapCanvasToDevicePixels,
} from './raster/atlasLoader';
export type { PrebakedAtlasInput } from './raster/atlasLoader';

export { compositeXiangqiFrame } from './raster/atlasCompositor';
export type { CompositeFrameParams } from './raster/atlasCompositor';

export {
  DRIFT_PROFILES,
  computePixelDiffReport,
  renderPlatformDriftComparisonFrame,
} from './raster/driftDiagnostics';
export type {
  PixelDiffReport,
  PlatformDriftProfile,
} from './raster/driftDiagnostics';

export {
  buildCrossPlatformZipBlob,
  generateParitySpecMarkdown,
  generatePlatformAdapters,
} from './raster/platformAdapters';
export type { PlatformAdapterArtifact, TargetPlatformId } from './raster/platformAdapters';

export {
  canvasToSrgbPng,
  createStoreZip,
  injectSrgbChunk,
  sha256Hex,
  triggerBinaryDownload,
  verifySrgbChunk,
} from './raster/pngZipUtils';
