/**
 * Xiangqi Kit 无头核心入口（零 React、零 CSS、零 DOM 副作用）
 * 适用于 Node.js / SSR / Next.js 服务端 / Vue / Svelte / 微信小程序逻辑层 / Web Worker 复用。
 */

export {
  DEFAULT_XIANGQI_THEME_ID,
  FONT_SCHEMES,
  XIANGQI_THEMES,
  XIANGQI_THEME_LIST,
  getXiangqiTheme,
} from './themes';

export {
  BLACK_ROAD_NUMERALS,
  CLASSICAL_PRESETS,
  PIECE_LABELS,
  RED_ROAD_NUMERALS,
  createInitialPieces,
  detectCombatEvent,
  evaluateBoardPosition,
  findBestMoveCandidate,
  formatChineseNotation,
  generateLocalDeepAnalysis,
  generatePresetDemoMoves,
  getLegalMovesForPiece,
  getPieceAt,
  getPresetInitialEvaluations,
  isCampInCheck,
  reconstructBoardAtStep,
  serializeBoardForAI,
} from './engine/rules';

export { playCombatSound, playPieceLiftSound, playWoodClackSound } from './engine/acoustics';

export type {
  BestMoveCandidate,
  Camp,
  CombatEffect,
  CombatEffectType,
  DeepAnalysisSummary,
  EvaluationSnapshot,
  FontScheme,
  ImpactEffect,
  MoveRecord,
  Piece,
  PieceCraftStyle,
  PieceType,
  Position,
  SavedBoardSnapshot,
  WoodAcousticReport,
  WoodClackOptions,
  WoodSoundVariant,
  XiangqiThemeConfig,
  XiangqiThemeId,
} from './types';
