import React from 'react';
import { BoardMaterial, BoardMatrix, FoulWarningInfo, Piece, PieceCraftStyle } from '@xiangqix/core';
import { XiangqiBoardCanvas } from './XiangqiBoardCanvas';

export interface BoardArrow {
  iccs: string;
  color: string;
  label?: string;
  dashed?: boolean;
}

export interface BoardMoveEffect {
  id: number;
  row: number;
  col: number;
  isCapture: boolean;
  isCheck: boolean;
  capturedPiece?: Piece | null;
  calloutText?: string;
}

export interface SealStampInfo {
  text: string;
  tone: 'red' | 'black' | 'draw';
  variant?: 'standard' | 'mate';
  subtitle?: string;
  defeatedKingPos?: { row: number; col: number } | null;
  lethalMovePos?: { row: number; col: number } | null;
}

export interface XiangqiBoardProps {
  board: BoardMatrix;
  flipped: boolean;
  craftStyle: PieceCraftStyle;
  boardMaterial?: BoardMaterial;
  showCoordinates: boolean;
  selectedSquare: { row: number; col: number } | null;
  legalTargets: { toRow: number; toCol: number }[];
  lastMove: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null;
  hintSquare?: { row: number; col: number } | null;
  arrows?: BoardArrow[];
  dustBurst?: { id: number; row: number; col: number; isCapture: boolean } | null;
  moveEffect?: BoardMoveEffect | null;
  inkEffectsEnabled?: boolean;
  inCheckCamp?: 'red' | 'black' | null;
  sandboxActive?: boolean;
  foulWarningTargets?: Map<string, FoulWarningInfo>;
  pendingConfirmTarget?: { row: number; col: number } | null;
  sealStamp?: SealStampInfo | null;
  onDismissSeal?: () => void;
  setupMode?: boolean;
  setupAllowedTargets?: Set<string>;
  canDragPiece?: (piece: Piece) => boolean;
  getLegalTargetsForDrag?: (row: number, col: number) => { toRow: number; toCol: number }[];
  onDropMove?: (fromRow: number, fromCol: number, toRow: number, toCol: number) => void;
  onIllegalDrop?: (fromRow: number, fromCol: number, toRow: number, toCol: number) => void;
  onSquareClick: (row: number, col: number) => void;
  radarThreatSquares?: { row: number; col: number; reason: string; severity: 'high' | 'medium' }[];
  radarUnsafeTargets?: Map<string, { reason: string }>;
  radarCaptureTargets?: Map<string, 'free' | 'good' | 'trade' | 'risky'>;
  blockedHintSquare?: { row: number; col: number; blockerPos?: { row: number; col: number }; label: string } | null;
  blindfoldMode?: 'none' | 'hide-pieces';
  onSwipeStep?: (dir: 'prev' | 'next') => void;
  renderer?: 'auto' | 'svg' | 'canvas2d';
}

function shouldUseCanvasInH5(renderer: 'auto' | 'svg' | 'canvas2d'): boolean {
  if (renderer === 'canvas2d') return true;
  if (renderer === 'svg') return false;
  if (typeof window !== 'undefined') {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('renderer') === 'canvas' || sp.get('renderer') === 'canvas2d') {
      return true;
    }
  }
  return false;
}

export const XiangqiBoard: React.FC<XiangqiBoardProps> = (props) => {
  // 编译期死代码消除：微信小程序构建 (TARO_ENV=weapp) 仅保留双层 Canvas 2D 棋盘，剔除 SVG 组件以压缩主包体积
  if (process.env.TARO_ENV === 'weapp') {
    return <XiangqiBoardCanvas {...props} />;
  } else {
    if (shouldUseCanvasInH5(props.renderer || 'auto')) {
      return <XiangqiBoardCanvas {...props} />;
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { XiangqiBoardSvg } = require('./XiangqiBoardSvg') as typeof import('./XiangqiBoardSvg');
    return <XiangqiBoardSvg {...props} />;
  }
};
