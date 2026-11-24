/**
 * 棋盘 / 棋子渲染单一真相源（H5 SVG 与微信双层 Canvas 共用）。
 * 数值对齐 implementation_plan：95% 占格、单圈弦纹、粗楷 63% 字心、极窄木框与嵌入坐标槽。
 */

/** 棋子直径 / 格宽 */
export const PIECE_DIAMETER_RATIO = 0.95;
/** 棋子半径 / 格宽 */
export const PIECE_RADIUS_RATIO = PIECE_DIAMETER_RATIO / 2;

/** 单圈外弦相对棋子半径（viewBox r=45.5 / 50） */
export const RING_RADIUS_RATIO = 0.91;
/** 外缘倒角高光相对半径（r=48.2 / 50） */
export const BEVEL_RADIUS_RATIO = 0.964;
/** 将/帅最外尊位双缘（r=47.8 / 50） */
export const GENERAL_RIM_RADIUS_RATIO = 0.956;
/** 黑方四象断口弦纹半径略外推 */
export const BLACK_RING_RADIUS_RATIO = 0.916;

/** 汉字视觉直径占比（字号 ≈ 直径 * 0.63 = 半径 * 1.26） */
export const GLYPH_SIZE_RATIO = 0.63;
export const GLYPH_RADIUS_FACTOR = GLYPH_SIZE_RATIO * 2;

/** 光学描边相对半径；深底浅字略降 10% 防发黏 */
export const GLYPH_STROKE_RATIO = 0.048;
export const GLYPH_STROKE_DARK_RATIO = GLYPH_STROKE_RATIO * 0.9;

/** SVG viewBox 字号（viewBox 100，直径 100 → 63） */
export const SVG_GLYPH_FONT_SIZE = 63;
export const SVG_GLYPH_STROKE = 2.4;

/** 移动端 / 桌面端极窄紫檀木框（坐标刻在盘面，不再扩木槽） */
export const FRAME_PAD_MOBILE_PX = 3;
export const FRAME_PAD_DESKTOP_PX = 7;

/** 窄屏判定（与现有 fill / Tailwind sm 对齐） */
export const BOARD_MOBILE_MAX_WIDTH = 640;

/** 选中提子：上提比例（相对直径，负值向上）、放大 */
export const LIFT_RATIO = -0.14;
export const SELECT_SCALE = 1.1;
export const DRAG_SCALE = 1.16;
/** 悬停呼吸振幅（px）与周期 */
export const FLOAT_AMPLITUDE_PX = 1.5;
export const FLOAT_PERIOD_MS = 1600;
/** 落盘回弹时长 */
export const DROP_SETTLE_MS = 140;
/** 提子弹性过渡 */
export const LIFT_EASE = 'cubic-bezier(0.22, 1.35, 0.36, 1)';
export const LIFT_MS = 160;

/** 离地投影相对棋子：右下偏移与扩散（选中提子） */
export const CAST_SHADOW_DX_RATIO = 0.05;
export const CAST_SHADOW_DY_RATIO = 0.2;
export const CAST_SHADOW_SCALE = 1.04;
export const CAST_SHADOW_ALPHA = 0.38;

/** 静止棋子接触影（JJ 风格贴盘椭圆；居中下压，避免右侧露影） */
export const CONTACT_SHADOW_DX_RATIO = 0;
export const CONTACT_SHADOW_DY_RATIO = 0.13;
export const CONTACT_SHADOW_RX_RATIO = 0.92;
export const CONTACT_SHADOW_RY_RATIO = 0.36;
export const CONTACT_SHADOW_ALPHA = 0.4;

/**
 * 纵线坐标阴刻：落在顶/底「半格边距」内，自外缘向内的比例（越小越靠盘缘，不落在棋盘格内）。
 * SVG 顶/底半格 = 50（viewBox 1000）；Canvas 半格 = cellH/2。
 */
export const COORD_MARGIN_FROM_OUTER = 0.34;
/** SVG viewBox 顶/底坐标基线 */
export const SVG_COORD_TOP_Y = 50 * COORD_MARGIN_FROM_OUTER;
export const SVG_COORD_BOTTOM_Y = 1000 - 50 * COORD_MARGIN_FROM_OUTER;

/** 浮雕顶亮 / 底暗相对半径 */
export const BEVEL_HIGHLIGHT_RATIO = 0.97;
export const BEVEL_BOTTOM_SHADE_RATIO = 0.92;

/** 上一步高亮 */
export const LAST_MOVE_RING_WIDTH_RATIO = 0.07;
export const LAST_MOVE_GLOW_ALPHA = 0.28;
export const LAST_MOVE_FROM_PAD_RATIO = 0.6;
export const LAST_MOVE_FROM_PAD_ALPHA = 0.22;
export const LAST_MOVE_CORNER_ARM_RATIO = 0.42;
export const LAST_MOVE_CORNER_HALF_RATIO = 1.12;

/** 盘面网格线宽（相对逻辑） */
export const GRID_LINE_WIDTH_SVG = 2.1;
export const GRID_LINE_WIDTH_CANVAS = 1.35;

/** 粗楷字体栈（0 KB 包体，系统楷体优先） */
export const PIECE_GLYPH_FONT_STACK =
  '"Kaiti SC", "STKaiti", "BiauKai", "KaiTi", "DFKai-SB", "Noto Serif SC", "Songti SC", serif';

/** SVG 静止棋子占盘宽比：格宽 100/900 ≈ 11.111%，×0.95 ≈ 10.556% */
export const SVG_PIECE_WIDTH_PCT = (100 / 900) * PIECE_DIAMETER_RATIO * 100;
/** 拖拽幽灵略放大（再 × DRAG_SCALE / SELECT 视觉由 transform 承担，宽度取静止档） */
export const SVG_DRAG_WIDTH_PCT = SVG_PIECE_WIDTH_PCT * (DRAG_SCALE / SELECT_SCALE);

export interface FramePads {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** 左右对称时的水平框厚 */
  x: number;
}

export function isBoardMobileWidth(windowWidth: number): boolean {
  return windowWidth < BOARD_MOBILE_MAX_WIDTH;
}

/** 解析极窄紫檀木框厚度（逻辑像素）；坐标刻在盘面，不随开关改变框厚 */
export function resolveFramePads(_showCoordinates: boolean, isMobile: boolean): FramePads {
  const x = isMobile ? FRAME_PAD_MOBILE_PX : FRAME_PAD_DESKTOP_PX;
  return { left: x, right: x, top: x, bottom: x, x };
}

export interface BoardGeometryMetrics {
  width: number;
  height: number;
  frame: FramePads;
  innerW: number;
  innerH: number;
  cellW: number;
  cellH: number;
  ox: number;
  oy: number;
  pieceRadius: number;
  fill: boolean;
}

/** 由外框总宽高推导九路十线几何 */
export function computeBoardGeometry(
  width: number,
  height: number,
  showCoordinates: boolean,
  fill: boolean
): BoardGeometryMetrics {
  const frame = resolveFramePads(showCoordinates, fill || width < BOARD_MOBILE_MAX_WIDTH);
  const innerW = Math.max(1, width - frame.left - frame.right);
  const innerH = Math.max(1, height - frame.top - frame.bottom);
  const cellW = innerW / 9;
  const cellH = innerH / 10;
  const pieceRadius = Math.min(cellW, cellH) * PIECE_RADIUS_RATIO;
  return {
    width,
    height,
    frame,
    innerW,
    innerH,
    cellW,
    cellH,
    ox: frame.left + cellW / 2,
    oy: frame.top + cellH / 2,
    pieceRadius,
    fill,
  };
}

/** 选中态上提像素（负值 = 向上） */
export function selectLiftPx(pieceDiameter: number): number {
  return pieceDiameter * LIFT_RATIO;
}

/** 离地投影椭圆参数 */
export function castShadowOffset(pieceRadius: number): { dx: number; dy: number; rx: number; ry: number } {
  return {
    dx: pieceRadius * 2 * CAST_SHADOW_DX_RATIO,
    dy: pieceRadius * 2 * CAST_SHADOW_DY_RATIO,
    rx: pieceRadius * CAST_SHADOW_SCALE,
    ry: pieceRadius * CAST_SHADOW_SCALE * 0.55,
  };
}

/** 静止棋子贴盘接触影 */
export function contactShadowOffset(pieceRadius: number): { dx: number; dy: number; rx: number; ry: number } {
  return {
    dx: pieceRadius * 2 * CONTACT_SHADOW_DX_RATIO,
    dy: pieceRadius * 2 * CONTACT_SHADOW_DY_RATIO,
    rx: pieceRadius * CONTACT_SHADOW_RX_RATIO,
    ry: pieceRadius * CONTACT_SHADOW_RY_RATIO,
  };
}

export function glyphFontCss(sizePx: number, weight = 700): string {
  return `${weight} ${Math.round(sizePx)}px ${PIECE_GLYPH_FONT_STACK}`;
}

export function glyphStrokeWidth(pieceRadius: number, darkGlyph: boolean): number {
  return Math.max(0.6, pieceRadius * (darkGlyph ? GLYPH_STROKE_DARK_RATIO : GLYPH_STROKE_RATIO));
}
