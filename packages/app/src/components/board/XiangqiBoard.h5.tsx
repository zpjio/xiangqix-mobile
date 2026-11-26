import React from 'react';
import { XiangqiBoardCraft } from './XiangqiBoardCraft';
import type { XiangqiBoardProps } from './XiangqiBoard.types';

export type {
  BoardArrow,
  BoardMoveEffect,
  SealStampInfo,
  XiangqiBoardProps,
} from './XiangqiBoard.types';

/** H5: SVG/DOM design source (craft XiangqiBoard). */
export const XiangqiBoard: React.FC<XiangqiBoardProps> = (props) => <XiangqiBoardCraft {...props} />;
