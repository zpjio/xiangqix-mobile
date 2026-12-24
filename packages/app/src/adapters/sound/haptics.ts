import { triggerCrossPlatformHaptic } from '../platformBridge';
import { getTouchdownDelayMs } from './moveTempo';

let lastSelectHapticAt = 0;
let pendingMoveHapticTimer: ReturnType<typeof setTimeout> | null = null;

export function triggerHapticFeedback(
  kind: 'select' | 'move' | 'capture' | 'check' | 'mate' | 'invalid',
  enabled = true,
  delayMs?: number
) {
  if (!enabled) return;
  if (kind === 'select') {
    const now = Date.now();
    if (now - lastSelectHapticAt < 80) return;
    lastSelectHapticAt = now;
    triggerCrossPlatformHaptic(kind);
    return;
  }
  if (kind === 'invalid') {
    triggerCrossPlatformHaptic(kind);
    return;
  }
  // 走子/吃子/将军/绝杀触感对齐到棋子落木帧；连点快棋时自动取消未触发的旧震动
  const resolvedDelay = delayMs ?? getTouchdownDelayMs();
  if (pendingMoveHapticTimer !== null) {
    clearTimeout(pendingMoveHapticTimer);
    pendingMoveHapticTimer = null;
  }
  if (resolvedDelay <= 0 || typeof setTimeout === 'undefined') {
    triggerCrossPlatformHaptic(kind);
    return;
  }
  pendingMoveHapticTimer = setTimeout(() => {
    pendingMoveHapticTimer = null;
    triggerCrossPlatformHaptic(kind);
  }, resolvedDelay);
}
