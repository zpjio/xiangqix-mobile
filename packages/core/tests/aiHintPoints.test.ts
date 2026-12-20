import { describe, expect, it } from 'vitest';
import {
  POINTS_CONFIG,
  consumeAiHintPoints,
  createDefaultPointsWallet,
  getAiHintQuotaInfo,
} from '../src/state/pointsLedger';

describe('AI 支招积分与免费额度扣减', () => {
  it('每日优先消耗免费支招额度，不扣减积分余额', () => {
    const wallet = createDefaultPointsWallet(true);
    const day = '2026-12-20';

    const info0 = getAiHintQuotaInfo(wallet, day);
    expect(info0.freeRemaining).toBe(POINTS_CONFIG.DAILY_FREE_QUOTAS.ai_hint);
    expect(info0.cost).toBe(POINTS_CONFIG.FEATURE_COSTS.ai_hint);

    const r1 = consumeAiHintPoints(wallet, {}, day);
    expect(r1.allowed).toBe(true);
    expect(r1.usedFreeQuota).toBe(true);
    expect(r1.cost).toBe(0);
    expect(r1.remainingFreeQuota).toBe(1);
    expect(r1.nextWallet.balance).toBe(wallet.balance);

    const r2 = consumeAiHintPoints(r1.nextWallet, {}, day);
    expect(r2.allowed).toBe(true);
    expect(r2.usedFreeQuota).toBe(true);
    expect(r2.remainingFreeQuota).toBe(0);
    expect(r2.nextWallet.balance).toBe(wallet.balance);
  });

  it('免费额度用尽后扣除 10 积分并写入消费流水', () => {
    const wallet = createDefaultPointsWallet(true);
    const day = '2026-12-20';
    const r1 = consumeAiHintPoints(wallet, {}, day);
    const r2 = consumeAiHintPoints(r1.nextWallet, {}, day);
    const r3 = consumeAiHintPoints(r2.nextWallet, { customTitle: '实战支招测试' }, day);

    expect(r3.allowed).toBe(true);
    expect(r3.usedFreeQuota).toBe(false);
    expect(r3.cost).toBe(POINTS_CONFIG.FEATURE_COSTS.ai_hint);
    expect(r3.nextWallet.balance).toBe(wallet.balance - POINTS_CONFIG.FEATURE_COSTS.ai_hint);
    expect(r3.nextWallet.totalSpent).toBe(POINTS_CONFIG.FEATURE_COSTS.ai_hint);
    expect(r3.nextWallet.ledger[0]?.type).toBe('spend');
    expect(r3.nextWallet.ledger[0]?.action).toBe('ai_hint');
    expect(r3.nextWallet.ledger[0]?.amount).toBe(-POINTS_CONFIG.FEATURE_COSTS.ai_hint);
  });

  it('免费额度用尽且积分不足时拒绝扣减且不改动钱包', () => {
    const wallet = {
      ...createDefaultPointsWallet(false),
      // 避免归一化时自动补发迎新礼包，确保余额固定为 5
      welcomeClaimed: true,
      balance: 5,
      dailyQuota: { dateKey: '2026-12-20', hintUsed: 2, reviewUsed: 0, puzzleHintUsed: 0 },
    };
    const res = consumeAiHintPoints(wallet, {}, '2026-12-20');
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('insufficient_points');
    expect(res.nextWallet.balance).toBe(5);
    expect(res.nextWallet.dailyQuota.hintUsed).toBe(2);
  });

  it('护航模式免扣不消耗免费额度也不扣积分', () => {
    const wallet = createDefaultPointsWallet(true);
    const res = consumeAiHintPoints(wallet, { isExemptFree: true }, '2026-12-20');
    expect(res.allowed).toBe(true);
    expect(res.usedFreeQuota).toBe(true);
    expect(res.cost).toBe(0);
    expect(res.nextWallet.dailyQuota.hintUsed).toBe(0);
    expect(res.nextWallet.balance).toBe(wallet.balance);
  });

  it('跨天后自动重置每日免费支招额度', () => {
    const wallet = {
      ...createDefaultPointsWallet(false),
      balance: 0,
      dailyQuota: { dateKey: '2026-12-19', hintUsed: 2, reviewUsed: 0, puzzleHintUsed: 0 },
    };
    const info = getAiHintQuotaInfo(wallet, '2026-12-20');
    expect(info.freeRemaining).toBe(POINTS_CONFIG.DAILY_FREE_QUOTAS.ai_hint);
    const res = consumeAiHintPoints(wallet, {}, '2026-12-20');
    expect(res.allowed).toBe(true);
    expect(res.usedFreeQuota).toBe(true);
  });
});
