import { triggerCrossPlatformHaptic } from '../platformBridge';

let lastSelectHapticAt = 0;

export function triggerHapticFeedback(
  kind: 'select' | 'move' | 'capture' | 'check' | 'mate' | 'invalid',
  enabled = true
) {
  if (!enabled) return;
  if (kind === 'select') {
    const now = Date.now();
    if (now - lastSelectHapticAt < 80) return;
    lastSelectHapticAt = now;
  }
  triggerCrossPlatformHaptic(kind);
}
