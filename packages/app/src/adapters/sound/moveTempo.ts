export type MoveTempoMode = 'immersive' | 'standard' | 'fast';

const TEMPO_STORAGE_KEY = 'xq_move_tempo';

const TEMPO_MULTIPLIER: Record<MoveTempoMode, number> = {
  immersive: 1.32,
  standard: 1.0,
  fast: 0.48,
};

let lastFlightMs = 210;

export function getMoveTempoMode(): MoveTempoMode {
  if (typeof window === 'undefined') return 'standard';
  try {
    const raw = window.localStorage.getItem(TEMPO_STORAGE_KEY);
    if (raw === 'immersive' || raw === 'standard' || raw === 'fast') return raw;
  } catch {
    // ignore storage errors
  }
  return 'standard';
}

export function setMoveTempoMode(mode: MoveTempoMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TEMPO_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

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
  const mult = TEMPO_MULTIPLIER[getMoveTempoMode()];
  const base = Math.min(295, Math.max(175, 165 + gridDist * 20));
  return Math.round((base + (isCapture ? 16 : 0)) * mult);
}

export function setLastMoveFlightMs(ms: number): void {
  lastFlightMs = Math.max(0, Math.round(ms));
}

export function getTouchdownDelayMs(): number {
  if (process.env.TARO_ENV === 'weapp' || isReducedMotionPreferred()) return 0;
  const mult = TEMPO_MULTIPLIER[getMoveTempoMode()];
  const fallback = Math.round(168 * mult);
  const aligned = lastFlightMs > 0 ? Math.max(0, lastFlightMs - 26) : fallback;
  return Math.min(340, Math.max(0, aligned));
}
