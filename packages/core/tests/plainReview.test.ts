import { describe, expect, it } from 'vitest';
import { synthesizePlainReviewSummary } from '../src/radar/tacticalRadar';
import { MoveQuality, MoveRecord } from '../src/types/xiangqi';

function move(patch: Partial<MoveRecord>): MoveRecord {
  return {
    id: 'm1',
    ply: 12,
    camp: 'red',
    fromRow: 7,
    fromCol: 1,
    toRow: 7,
    toCol: 4,
    iccs: 'h2e2',
    notation: '炮八平五',
    captured: null,
    isCheck: false,
    fenAfter: '',
    ...patch,
  };
}

describe('白话失误拆解 synthesizePlainReviewSummary', () => {
  it('妙手判定为逆转妙手（翠玉色，不显示兵损）', () => {
    const d = synthesizePlainReviewSummary(move({ quality: 'brilliant', deltaCp: 260 }));
    expect(d.category).toBe('逆转妙手');
    expect(d.tone).toBe('jade');
    expect(d.pawnLossText).toBeNull();
  });

  it('漏杀识别优先于兵损档位', () => {
    const d = synthesizePlainReviewSummary(
      move({ quality: 'blunder', deltaCp: 400, evalAfter: 9000 })
    );
    expect(d.category).toBe('漏杀失机');
    expect(d.pawnLossText).toBe('杀机');
    expect(d.tone).toBe('crimson');
  });

  it('大漏按分差分档：失子险着 / 严重缓手', () => {
    expect(synthesizePlainReviewSummary(move({ quality: 'blunder', deltaCp: 420 })).category).toBe(
      '失子险着'
    );
    expect(synthesizePlainReviewSummary(move({ quality: 'blunder', deltaCp: 180 })).category).toBe(
      '严重缓手'
    );
  });

  it('疑着按分差分档：阵型受损 / 丢先缓手', () => {
    expect(synthesizePlainReviewSummary(move({ quality: 'mistake', deltaCp: 300 })).category).toBe(
      '阵型受损'
    );
    expect(synthesizePlainReviewSummary(move({ quality: 'mistake', deltaCp: 90 })).category).toBe(
      '丢先缓手'
    );
  });

  it('兵损仅在 >= 0.4 兵时展示', () => {
    expect(synthesizePlainReviewSummary(move({ quality: 'mistake', deltaCp: 39 })).pawnLossText).toBeNull();
    expect(
      synthesizePlainReviewSummary(move({ quality: 'mistake', deltaCp: 45 })).pawnLossText
    ).toBe('-0.5 兵');
  });

  it('正着与中性着法给出稳健结论', () => {
    const good = synthesizePlainReviewSummary(move({ quality: 'good' as MoveQuality }));
    const neutral = synthesizePlainReviewSummary(move({ quality: 'neutral' as MoveQuality }));
    expect(good.category).toBe('精准正着');
    expect(good.tone).toBe('jade');
    expect(neutral.category).toBe('稳健过渡');
    expect(neutral.tone).toBe('muted');
  });

  it('有教练评语时优先采用评语作为白话结论', () => {
    const d = synthesizePlainReviewSummary(
      move({ quality: 'blunder', deltaCp: 400, coachComment: '此着让出先手' })
    );
    expect(d.summary).toBe('此着让出先手');
  });
});
