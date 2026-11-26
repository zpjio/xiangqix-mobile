import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS } from '../src/state/storage';
import { PIECE_GLYPHS, PIECE_LABELS, resolvePieceGlyph } from '../src/rules/xiangqiRules';
import { Camp, PieceType } from '../src/types/xiangqi';

const CAMPS: Camp[] = ['red', 'black'];
const TYPES: PieceType[] = ['general', 'advisor', 'elephant', 'horse', 'rook', 'cannon', 'pawn'];

describe('棋子铭文简繁', () => {
  it('默认偏好为繁体（对齐 xiangqix-craft）', () => {
    expect(DEFAULT_PREFS.useTraditionalChar).toBe(true);
  });

  it('简体覆盖关键差异字：帅/将、马、车、炮', () => {
    expect(resolvePieceGlyph('red', 'general', false)).toBe('帅');
    expect(resolvePieceGlyph('black', 'general', false)).toBe('将');
    expect(resolvePieceGlyph('red', 'horse', false)).toBe('马');
    expect(resolvePieceGlyph('black', 'horse', false)).toBe('马');
    expect(resolvePieceGlyph('red', 'rook', false)).toBe('车');
    expect(resolvePieceGlyph('black', 'rook', false)).toBe('车');
    expect(resolvePieceGlyph('black', 'cannon', false)).toBe('炮');
  });

  it('繁体保留传统字形', () => {
    expect(resolvePieceGlyph('red', 'general', true)).toBe('帥');
    expect(resolvePieceGlyph('red', 'horse', true)).toBe('傌');
    expect(resolvePieceGlyph('red', 'rook', true)).toBe('俥');
    expect(resolvePieceGlyph('black', 'horse', true)).toBe('馬');
    expect(resolvePieceGlyph('black', 'rook', true)).toBe('車');
    expect(resolvePieceGlyph('black', 'cannon', true)).toBe('砲');
  });

  it('每个兵种都返回单字，且繁体与 PIECE_LABELS 一致', () => {
    for (const camp of CAMPS) {
      for (const type of TYPES) {
        const trad = resolvePieceGlyph(camp, type, true);
        const simp = resolvePieceGlyph(camp, type, false);
        expect(trad).toHaveLength(1);
        expect(simp).toHaveLength(1);
        expect(trad).toBe(PIECE_LABELS[camp][type]);
        expect(trad).toBe(PIECE_GLYPHS[camp][type].traditional);
      }
    }
  });
});
