const IMMERSIVE_TEMPO_MULT = 1.0;

let lastFlightMs = 195;
let immediateDropMarkedAt = 0;

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function computeMoveFlightMs(gridDist: number, isCapture = false): number {
  if (isReducedMotionPreferred()) return 0;
  const base = Math.min(235, Math.max(155, 145 + gridDist * 16));
  return Math.round((base + (isCapture ? 14 : 0)) * IMMERSIVE_TEMPO_MULT);
}

export function setLastMoveFlightMs(ms: number): void {
  lastFlightMs = Math.max(0, Math.round(ms));
}

export function markImmediateDropTouchdown(): void {
  immediateDropMarkedAt = Date.now();
  lastFlightMs = 0;
}

export function consumeImmediateDropTouchdown(): boolean {
  if (immediateDropMarkedAt <= 0) return false;
  const fresh = Date.now() - immediateDropMarkedAt < 450;
  immediateDropMarkedAt = 0;
  return fresh;
}

export function getTouchdownDelayMs(): number {
  if (isReducedMotionPreferred()) return 0;
  if (lastFlightMs === 0) return 0;
  const fallback = Math.round(185 * IMMERSIVE_TEMPO_MULT);
  const aligned = lastFlightMs > 0 ? Math.max(0, lastFlightMs - 22) : fallback;
  return Math.min(280, Math.max(0, aligned));
}
