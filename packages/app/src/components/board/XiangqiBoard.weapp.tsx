import React from 'react';
import { XiangqiBoardAtlas } from './XiangqiBoardAtlas.weapp';
import type { XiangqiBoardProps } from './XiangqiBoard.types';

export type {
  BoardArrow,
  BoardMoveEffect,
  SealStampInfo,
  XiangqiBoardProps,
} from './XiangqiBoard.types';

/** Weapp: prebaked sRGB atlas + Canvas 2D only. */
export const XiangqiBoard: React.FC<XiangqiBoardProps> = (props) => <XiangqiBoardAtlas {...props} />;
