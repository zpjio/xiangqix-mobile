const IMMERSIVE_TEMPO_MULT = 1.5;

let lastFlightMs = 360;

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function computeMoveFlightMs(gridDist: number, isCapture = false): number {
  if (process.env.TARO_ENV === 'weapp' || isReducedMotionPreferred()) return 0;
  const base = Math.min(340, Math.max(225, 210 + gridDist * 22));
  return Math.round((base + (isCapture ? 16 : 0)) * IMMERSIVE_TEMPO_MULT);
}

export function setLastMoveFlightMs(ms: number): void {
  lastFlightMs = Math.max(0, Math.round(ms));
}

export function getTouchdownDelayMs(): number {
  if (process.env.TARO_ENV === 'weapp' || isReducedMotionPreferred()) return 0;
  const fallback = Math.round(220 * IMMERSIVE_TEMPO_MULT);
  const aligned = lastFlightMs > 0 ? Math.max(0, lastFlightMs - 26) : fallback;
  return Math.min(520, Math.max(0, aligned));
}
