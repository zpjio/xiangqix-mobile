/**
 * Fallback when Taro platform suffix is absent (tests / tsc).
 * Runtime resolution:
 * - XiangqiBoard.h5.tsx → SVG/DOM craft host
 * - XiangqiBoard.weapp.tsx → prebaked atlas Canvas 2D
 */
export type {
  BoardArrow,
  BoardMoveEffect,
  SealStampInfo,
  XiangqiBoardProps,
} from './XiangqiBoard.types';

export { XiangqiBoardCraft as XiangqiBoard } from './XiangqiBoardCraft';
