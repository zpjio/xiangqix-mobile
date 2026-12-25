import type { BoardMatrix, FoulWarningInfo, FontScheme, Piece, XiangqiThemeId } from '@xiangqix/core';

export interface BoardArrow {
  iccs: string;
  color: string;
  label?: string;
  dashed?: boolean;
  /** 是否在起手棋子外圈叠加柔光定位环 */
  showOriginRing?: boolean;
  /** 视觉权重：主推 primary 更醒目，备选 secondary 偏细更克制 */
  weight?: 'primary' | 'secondary';
  /** 玩家改选其他棋子时降低支招箭头存在感 */
  dimmed?: boolean;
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
  themeId?: XiangqiThemeId;
  fontScheme?: FontScheme;
  showCoordinates: boolean;
  selectedSquare: { row: number; col: number } | null;
  legalTargets: { toRow: number; toCol: number }[];
  lastMove: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null;
  hintSquare?: { row: number; col: number } | null;
  arrows?: BoardArrow[];
  dustBurst?: { id: number; row: number; col: number; isCapture: boolean } | null;
  moveEffect?: BoardMoveEffect | null;
  inkEffectsEnabled?: boolean;
  /** Prototype effect density. Atlas/Craft keep the verified renderer and ignore this hint. */
  effectsLevel?: 'off' | 'light' | 'reduced' | 'full';
  soundEnabled?: boolean;
  useTraditionalChar?: boolean;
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
  /** Prototype craft props. Weapp atlas keys off themeId. */
  craftStyle?: string;
  boardMaterial?: string;
  radarThreatSquares?: { row: number; col: number; reason: string; severity: 'high' | 'medium' }[];
  radarUnsafeTargets?: Map<string, { reason: string }>;
  radarCaptureTargets?: Map<string, 'free' | 'good' | 'trade' | 'risky'>;
  blockedHintSquare?: {
    row: number;
    col: number;
    blockerPos?: { row: number; col: number };
    label: string;
  } | null;
  blindfoldMode?: 'none' | 'hide-pieces';
  onSwipeStep?: (dir: 'prev' | 'next') => void;
  /** @deprecated Prefer env-based layered rendering. */
  renderer?: 'auto' | 'svg' | 'canvas2d';
}
