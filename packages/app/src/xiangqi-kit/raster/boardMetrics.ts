import type { CombatEffectType } from '../types';

export const BOARD_STEP = 98;
export const BOARD_OFFSET_X = 54;
export const BOARD_VIEW_W = BOARD_OFFSET_X * 2 + BOARD_STEP * 8; // 892
export const BOARD_PIECE_DIAMETER = 88;
export const PIECE_CELL_LOGICAL = 128; // 含立体外投影留白，确保切片绝不裁切

export function getBoardLogicalHeight(showCoordinates: boolean): number {
  const offsetY = showCoordinates ? 70 : 54;
  return offsetY * 2 + BOARD_STEP * 9;
}

export function getBoardOffsetY(showCoordinates: boolean): number {
  return showCoordinates ? 70 : 54;
}

export interface CombatFramePose {
  frame: number;
  totalFrames: number;
  progress: number;
  scale: number;
  opacity: number;
  offsetY: number;
  rotationDeg: number;
  rippleScale: number;
  rippleOpacity: number;
  shakeX: number;
  shakeY: number;
}

export function evaluateDeterministicCombatFrame(
  type: CombatEffectType,
  frameIndex: number
): CombatFramePose {
  const totalFrames = type === 'checkmate' ? 126 : type === 'check' ? 84 : 56;
  const f = Math.max(0, Math.min(totalFrames, Math.round(frameIndex)));
  const p = f / totalFrames;

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

  let scale = 1;
  let opacity = 1;
  let offsetY = 0;
  let rotationDeg = 0;

  if (type === 'capture') {
    if (p < 0.18) {
      const k = easeOutExpo(p / 0.18);
      opacity = lerp(0, 0.98, k);
      scale = lerp(1.45, 1.0, k);
      offsetY = lerp(-8, -32, k);
      rotationDeg = lerp(-8, -3, k);
    } else if (p < 0.72) {
      const k = (p - 0.18) / 0.54;
      opacity = lerp(0.98, 0.94, k);
      scale = lerp(1.0, 1.02, k);
      offsetY = lerp(-32, -40, k);
      rotationDeg = lerp(-3, -2, k);
    } else {
      const k = (p - 0.72) / 0.28;
      opacity = lerp(0.94, 0, k);
      scale = lerp(1.02, 0.92, k);
      offsetY = lerp(-40, -56, k);
      rotationDeg = lerp(-2, 0, k);
    }
  } else {
    const enterEnd = type === 'checkmate' ? 0.14 : 0.15;
    const holdEnd = type === 'checkmate' ? 0.82 : 0.78;
    const startScale = type === 'checkmate' ? 1.32 : 1.26;
    if (p < enterEnd) {
      const k = easeOutExpo(p / enterEnd);
      opacity = lerp(0, 1, k);
      scale = lerp(startScale, 1, k);
    } else if (p < holdEnd) {
      const k = (p - enterEnd) / (holdEnd - enterEnd);
      opacity = 1;
      scale = lerp(1, type === 'checkmate' ? 1.02 : 1.01, k);
    } else {
      const k = (p - holdEnd) / (1 - holdEnd);
      opacity = lerp(1, 0, k);
      scale = lerp(type === 'checkmate' ? 1.02 : 1.01, 0.96, k);
    }
  }

  // 水墨晕圈前 44 帧扩散消隐
  const rp = Math.min(1, f / 44);
  const rippleScale = lerp(0.45, 2.15, easeOutExpo(rp));
  const rippleOpacity = lerp(0.72, 0, rp);

  // 克制棋盘微震（仅将军/绝杀前 16~20 帧）
  let shakeX = 0;
  let shakeY = 0;
  if (type === 'check' && f <= 15) {
    const sp = f / 15;
    shakeX = Math.round(Math.sin(sp * Math.PI * 4) * 2.5 * (1 - sp) * 10) / 10;
    shakeY = Math.round(Math.cos(sp * Math.PI * 3) * 1.5 * (1 - sp) * 10) / 10;
  } else if (type === 'checkmate' && f <= 20) {
    const sp = f / 20;
    shakeX = Math.round(Math.sin(sp * Math.PI * 5) * 4 * (1 - sp) * 10) / 10;
    shakeY = Math.round(Math.cos(sp * Math.PI * 4) * 2.5 * (1 - sp) * 10) / 10;
  }

  return {
    frame: f,
    totalFrames,
    progress: Math.round(p * 1000) / 1000,
    scale: Math.round(scale * 1000) / 1000,
    opacity: Math.round(opacity * 1000) / 1000,
    offsetY: Math.round(offsetY * 10) / 10,
    rotationDeg: Math.round(rotationDeg * 10) / 10,
    rippleScale: Math.round(rippleScale * 1000) / 1000,
    rippleOpacity: Math.round(rippleOpacity * 1000) / 1000,
    shakeX,
    shakeY,
  };
}
