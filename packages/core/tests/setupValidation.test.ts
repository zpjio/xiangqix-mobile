import { describe, expect, it } from 'vitest';
import { parseFen, STANDARD_FEN, validateSetupPosition } from '../src/rules/xiangqiRules';

describe('validateSetupPosition', () => {
  it('accepts standard initial position', () => {
    const { board } = parseFen(STANDARD_FEN);
    const res = validateSetupPosition(board, 'red');
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects position missing a king', () => {
    const { board } = parseFen('4k4/9/9/9/9/9/9/9/9/9 w - - 0 1');
    const res = validateSetupPosition(board, 'red');
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('rejects facing kings on the same file with no piece between them', () => {
    const { board } = parseFen('4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1');
    const res = validateSetupPosition(board, 'red');
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('rejects position where the non-moving side is already in check', () => {
    // Red rook at e8 directly checks black king at e9, while it is red to move
    const { board } = parseFen('4k4/4R4/9/9/9/9/9/9/9/3K5 w - - 0 1');
    const res = validateSetupPosition(board, 'red');
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('accepts kings-only board when generals are on different files', () => {
    const { board } = parseFen('3k5/9/9/9/9/9/9/9/9/4K4 w - - 0 1');
    const res = validateSetupPosition(board, 'red');
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects piece counts exceeding xiangqi limits', () => {
    // 3 red rooks
    const { board } = parseFen('3k5/9/9/9/9/9/9/9/R1R5R/4K4 w - - 0 1');
    const res = validateSetupPosition(board, 'red');
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('超出上限'))).toBe(true);
  });

  it('rejects piece placed on an illegal square', () => {
    // Red elephant across the river at row 0, col 0
    const { board } = parseFen('B2k5/9/9/9/9/9/9/9/9/4K4 w - - 0 1');
    const res = validateSetupPosition(board, 'red');
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });
});
