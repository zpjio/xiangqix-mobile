export type Camp = 'red' | 'black';

export type PieceType =
  | 'general'  // 帅 / 将
  | 'advisor'  // 仕 / 士
  | 'elephant' // 相 / 象
  | 'horse'    // 傌 / 馬
  | 'chariot'  // 俥 / 車
  | 'cannon'   // 炮 / 砲
  | 'soldier'; // 兵 / 卒

export interface Piece {
  id: string;
  type: PieceType;
  camp: Camp;
  row: number; // 0 to 9 (0 is top/Black, 9 is bottom/Red)
  col: number; // 0 to 8 (9 vertical lines)
}

export interface Position {
  row: number;
  col: number;
}

export interface MoveRecord {
  piece: Piece;
  from: Position;
  to: Position;
  captured?: Piece;
  notation: string; // 传统中文纵线记谱，如 "炮二平五"
}

/** 捆绑后的三套经典棋盘与棋子雅集套系 */
export type XiangqiThemeId = 'xuan-rosewood' | 'imperial-lacquer' | 'song-celadon';

/** 内部绑定的棋子工艺材质类型 */
export type PieceCraftStyle = 'boxwood-ebony' | 'ebony-gilt' | 'mutton-jade';

/** 独立可选的离线书法字体方案 */
export type FontScheme = 'kaiti-serif' | 'calligraphy-brush' | 'seal-script';

export interface XiangqiThemeConfig {
  id: XiangqiThemeId;
  name: string;
  boardLabel: string;
  pieceLabel: string;
  description: string;
  craftStyle: PieceCraftStyle;
  board: {
    surfaceStart: string;
    surfaceMid: string;
    surfaceEnd: string;
    inkLine: string;
    riverText: string;
    sealRed: string;
    coordText: string;
    frameClass: string;
    cornerClass: string;
    lastMoveFromStroke: string;
    lastMoveToStroke: string;
    lastMoveTrailStroke: string;
  };
  piece: {
    redSurfaceClass: string;
    blackSurfaceClass: string;
    redCharClass: string;
    blackCharClass: string;
    redRingColor: string;
    blackRingColor: string;
    redRimHighlight: string;
    blackRimHighlight: string;
  };
  preview: {
    boardSwatch: string;
    frameSwatch: string;
    redPieceSwatch: string;
    blackPieceSwatch: string;
  };
}

export interface ImpactEffect {
  id: number;
  row: number;
  col: number;
  camp: Camp;
  isCapture: boolean;
}

export type CombatEffectType = 'capture' | 'check' | 'checkmate';

export interface CombatEffect {
  id: number;
  type: CombatEffectType;
  camp: Camp;
  target?: Position;
  subtitle?: string;
}

export interface EvaluationSnapshot {
  step: number;
  moveNotation: string;
  netScore: number;   // 正值为红方优势，负值为黑方优势
  redWinRate: number; // 红方优势占比 (5..95%)
  redPower: number;   // 红方子力与位置总分
  blackPower: number; // 黑方子力与位置总分
  summary: string;    // 局势评语
}

export interface SavedBoardSnapshot {
  id: string;
  title: string;
  createdAt: string;
  presetId: string;
  pieces: Piece[];
  currentStep: number;
  recordedMoves: MoveRecord[];
  turn: Camp;
  capturedByRed: Piece[];
  capturedByBlack: Piece[];
  evaluations: EvaluationSnapshot[];
}

export interface DeepAnalysisSummary {
  commentary: string;
  redPoint: string;
  blackPoint: string;
  bestMove: string;
  bestMoveReason: string;
  source: 'local-engine' | 'gemini-ai';
}

export interface BestMoveCandidate {
  piece: Piece;
  from: Position;
  to: Position;
  captured?: Piece;
  notation: string;
  scoreDelta: number;
  reason: string;
}

export type WoodSoundVariant = 'zitan-dense' | 'boxwood-warm' | 'huali-crisp' | 'ebony-deep';

export interface WoodClackOptions {
  isCapture?: boolean;
  row?: number;
  col?: number;
  variant?: WoodSoundVariant;
}

export interface WoodAcousticReport {
  variantName: string;
  zoneLabel: string;
  baseFreqHz: number;
  decayMs: number;
}
