import { describe, expect, it } from 'vitest';
import { getLocalDateKey } from '../src';
import { getLocalDateKey as getLocalDateKeyLegacy } from '../src/data/dailyPuzzles';

describe('getLocalDateKey', () => {
  it('formats YYYY-MM-DD with zero-padded month and day', () => {
    expect(getLocalDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(getLocalDateKey(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('keeps legacy dailyPuzzles re-export identical to core root export', () => {
    const sample = new Date(2026, 6, 9);
    expect(getLocalDateKeyLegacy(sample)).toBe(getLocalDateKey(sample));
  });

  it('defaults to today in YYYY-MM-DD format', () => {
    expect(getLocalDateKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
