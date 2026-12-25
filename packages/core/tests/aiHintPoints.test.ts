import { describe, expect, it } from 'vitest';
import { getLocalDateKey } from '../src/data/dailyPuzzles';
import {
  POINTS_CONFIG,
  consumeAiHintPoints,
  consumeFeaturePoints,
  createDefaultPointsWallet,
  getAiHintQuotaInfo,
  getFeatureQuotaInfo,
  grantIdempotentReward,
  normalizePointsWallet,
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
    expect(r1.remainingFreeQuota).toBe(POINTS_CONFIG.DAILY_FREE_QUOTAS.ai_hint - 1);
    expect(r1.nextWallet.balance).toBe(wallet.balance);

    const r2 = consumeAiHintPoints(r1.nextWallet, {}, day);
    expect(r2.allowed).toBe(true);
    expect(r2.usedFreeQuota).toBe(true);
    expect(r2.remainingFreeQuota).toBe(POINTS_CONFIG.DAILY_FREE_QUOTAS.ai_hint - 2);
    expect(r2.nextWallet.balance).toBe(wallet.balance);
  });

  it('免费额度用尽后扣除积分并写入消费流水', () => {
    const wallet = createDefaultPointsWallet(true);
    const day = '2026-12-20';
    let cur = wallet;
    for (let i = 0; i < POINTS_CONFIG.DAILY_FREE_QUOTAS.ai_hint; i += 1) {
      cur = consumeAiHintPoints(cur, {}, day).nextWallet;
    }
    const r3 = consumeAiHintPoints(cur, { customTitle: '实战支招测试' }, day);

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
      // 避免归一化时自动补发迎新礼包，确保余额固定为低于单次成本
      welcomeClaimed: true,
      balance: POINTS_CONFIG.FEATURE_COSTS.ai_hint - 1,
      dailyQuota: {
        dateKey: '2026-12-20',
        hintUsed: POINTS_CONFIG.DAILY_FREE_QUOTAS.ai_hint,
        reviewUsed: 0,
        puzzleHintUsed: 0,
      },
    };
    const res = consumeAiHintPoints(wallet, {}, '2026-12-20');
    expect(res.allowed).toBe(false);
    expect(res.reason).toBe('insufficient_points');
    expect(res.nextWallet.balance).toBe(POINTS_CONFIG.FEATURE_COSTS.ai_hint - 1);
    expect(res.nextWallet.dailyQuota.hintUsed).toBe(POINTS_CONFIG.DAILY_FREE_QUOTAS.ai_hint);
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

describe('通用积分消费（局后复盘 game_review 与残局提示 puzzle_hint）', () => {
  it('局后复盘每日首次免费，同局 gameFingerprint 重复复盘免扣额度与积分', () => {
    const wallet = createDefaultPointsWallet(true);
    const day = '2026-12-20';
    const fp = 'game-fp-001';

    const info0 = getFeatureQuotaInfo(wallet, 'game_review', day);
    expect(info0.freeRemaining).toBe(POINTS_CONFIG.DAILY_FREE_QUOTAS.game_review);
    expect(info0.cost).toBe(POINTS_CONFIG.FEATURE_COSTS.game_review);

    const r1 = consumeFeaturePoints(wallet, { feature: 'game_review', gameFingerprint: fp }, day);
    expect(r1.allowed).toBe(true);
    expect(r1.usedFreeQuota).toBe(true);
    expect(r1.cost).toBe(0);
    expect(r1.remainingFreeQuota).toBe(POINTS_CONFIG.DAILY_FREE_QUOTAS.game_review - 1);
    expect(r1.nextWallet.reviewedGameKeys).toContain(fp);
    expect(r1.nextWallet.balance).toBe(wallet.balance);

    // 同一对局再次复盘直接放行，不扣积分
    const r2 = consumeFeaturePoints(r1.nextWallet, { feature: 'game_review', gameFingerprint: fp }, day);
    expect(r2.allowed).toBe(true);
    expect(r2.alreadyUnlocked).toBe(true);
    expect(r2.cost).toBe(0);
    expect(r2.nextWallet.balance).toBe(wallet.balance);
  });

  it('局后复盘免费额度用尽后新对局扣积分，余额不足时拒绝', () => {
    const wallet = createDefaultPointsWallet(true);
    const day = '2026-12-20';
    let cur = wallet;
    for (let i = 0; i < POINTS_CONFIG.DAILY_FREE_QUOTAS.game_review; i += 1) {
      cur = consumeFeaturePoints(cur, { feature: 'game_review', gameFingerprint: `fp-free-${i}` }, day).nextWallet;
    }
    const r2 = consumeFeaturePoints(
      cur,
      { feature: 'game_review', gameFingerprint: 'fp-paid', customTitle: '全盘深度复盘' },
      day
    );

    expect(r2.allowed).toBe(true);
    expect(r2.usedFreeQuota).toBe(false);
    expect(r2.cost).toBe(POINTS_CONFIG.FEATURE_COSTS.game_review);
    expect(r2.nextWallet.balance).toBe(wallet.balance - POINTS_CONFIG.FEATURE_COSTS.game_review);
    expect(r2.nextWallet.ledger[0]?.action).toBe('game_review');
    expect(r2.nextWallet.ledger[0]?.amount).toBe(-POINTS_CONFIG.FEATURE_COSTS.game_review);

    const poorBalance = POINTS_CONFIG.FEATURE_COSTS.game_review - 1;
    const poorWallet = {
      ...r2.nextWallet,
      welcomeClaimed: true,
      balance: poorBalance,
    };
    const r3 = consumeFeaturePoints(poorWallet, { feature: 'game_review', gameFingerprint: 'fp-c' }, day);
    expect(r3.allowed).toBe(false);
    expect(r3.reason).toBe('insufficient_points');
    expect(r3.nextWallet.balance).toBe(poorBalance);
  });

  it('残局提示免费额度用尽后扣除积分并记入流水', () => {
    const wallet = createDefaultPointsWallet(true);
    const day = '2026-12-20';
    let cur = wallet;
    for (let i = 0; i < POINTS_CONFIG.DAILY_FREE_QUOTAS.puzzle_hint; i += 1) {
      const free = consumeFeaturePoints(cur, { feature: 'puzzle_hint' }, day);
      expect(free.usedFreeQuota).toBe(true);
      cur = free.nextWallet;
    }
    const r3 = consumeFeaturePoints(cur, { feature: 'puzzle_hint' }, day);

    expect(r3.allowed).toBe(true);
    expect(r3.usedFreeQuota).toBe(false);
    expect(r3.cost).toBe(POINTS_CONFIG.FEATURE_COSTS.puzzle_hint);
    expect(r3.nextWallet.balance).toBe(wallet.balance - POINTS_CONFIG.FEATURE_COSTS.puzzle_hint);
    expect(r3.nextWallet.ledger[0]?.action).toBe('puzzle_hint');
  });

  it('Pro 会员（isExemptFree）超出每日免费额度后仍全功能免积分放行且不改动余额', () => {
    const day = '2026-12-20';
    const exhaustedWallet = {
      ...createDefaultPointsWallet(false),
      welcomeClaimed: true,
      balance: 0,
      dailyQuota: {
        dateKey: day,
        hintUsed: POINTS_CONFIG.DAILY_FREE_QUOTAS.ai_hint + 5,
        reviewUsed: POINTS_CONFIG.DAILY_FREE_QUOTAS.game_review + 5,
        puzzleHintUsed: POINTS_CONFIG.DAILY_FREE_QUOTAS.puzzle_hint + 5,
      },
    };

    for (const feature of ['ai_hint', 'game_review', 'puzzle_hint'] as const) {
      const res = consumeFeaturePoints(
        exhaustedWallet,
        { feature, gameFingerprint: `fp-pro-${feature}`, isExemptFree: true },
        day
      );
      expect(res.allowed).toBe(true);
      expect(res.cost).toBe(0);
      expect(res.nextWallet.balance).toBe(0);
    }
  });
});

describe('每日赚分任务与 dailyTasksClaimed 跨天清理', () => {
  it('三条每日任务（对弈/残局/错题）按日发奖且同日重复触发幂等拦截', () => {
    const today = getLocalDateKey();
    const initial = createDefaultPointsWallet(true);

    const play1 = grantIdempotentReward(initial, {
      action: 'daily_play',
      title: '今日对弈一局',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play,
      idempotencyKey: `daily_play:${today}:game-1`,
      dailyTaskId: 'daily_play',
    });
    expect(play1.granted).toBe(true);
    expect(play1.amount).toBe(POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play);
    expect(play1.nextWallet.dailyTasksClaimed[`${today}:daily_play`]).toBe(true);

    // 换用不同 idempotencyKey 但同一 dailyTaskId，同日仍应拦截
    const play2 = grantIdempotentReward(play1.nextWallet, {
      action: 'daily_play',
      title: '今日对弈第二局',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play,
      idempotencyKey: `daily_play:${today}:game-2`,
      dailyTaskId: 'daily_play',
    });
    expect(play2.granted).toBe(false);
    expect(play2.amount).toBe(0);
    expect(play2.nextWallet.balance).toBe(play1.nextWallet.balance);

    const puzzle1 = grantIdempotentReward(play1.nextWallet, {
      action: 'daily_puzzle',
      title: '完成今日残局/杀法',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_puzzle,
      idempotencyKey: `daily_puzzle:${today}:p-1`,
      dailyTaskId: 'daily_puzzle',
    });
    expect(puzzle1.granted).toBe(true);
    expect(puzzle1.amount).toBe(POINTS_CONFIG.DAILY_TASK_REWARDS.daily_puzzle);
    expect(puzzle1.nextWallet.dailyTasksClaimed[`${today}:daily_puzzle`]).toBe(true);

    const puzzleDup = grantIdempotentReward(puzzle1.nextWallet, {
      action: 'daily_puzzle',
      title: '再次完成今日残局/杀法',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_puzzle,
      idempotencyKey: `daily_puzzle:${today}:p-2`,
      dailyTaskId: 'daily_puzzle',
    });
    expect(puzzleDup.granted).toBe(false);
    expect(puzzleDup.amount).toBe(0);

    const mistake1 = grantIdempotentReward(puzzle1.nextWallet, {
      action: 'daily_mistake',
      title: '复盘今日错题',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_mistake,
      idempotencyKey: `daily_mistake:${today}:m-1`,
      dailyTaskId: 'daily_mistake',
    });
    expect(mistake1.granted).toBe(true);
    expect(mistake1.amount).toBe(POINTS_CONFIG.DAILY_TASK_REWARDS.daily_mistake);
    expect(mistake1.nextWallet.dailyTasksClaimed[`${today}:daily_mistake`]).toBe(true);

    // 相同 idempotencyKey 再次触发也应拦截
    const mistakeSameKey = grantIdempotentReward(mistake1.nextWallet, {
      action: 'daily_mistake',
      title: '复盘今日错题',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_mistake,
      idempotencyKey: `daily_mistake:${today}:m-1`,
      dailyTaskId: 'daily_mistake',
    });
    expect(mistakeSameKey.granted).toBe(false);
    expect(mistakeSameKey.amount).toBe(0);

    const expectedTotal =
      initial.balance +
      POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play +
      POINTS_CONFIG.DAILY_TASK_REWARDS.daily_puzzle +
      POINTS_CONFIG.DAILY_TASK_REWARDS.daily_mistake;
    expect(mistake1.nextWallet.balance).toBe(expectedTotal);
  });

  it('normalizePointsWallet 跨天时自动清理旧日期 dailyTasksClaimed 键并保留当日键', () => {
    const wallet = {
      ...createDefaultPointsWallet(true),
      dailyTasksClaimed: {
        '2026-12-19:daily_play': true,
        '2026-12-19:daily_puzzle': true,
        '2026-12-20:daily_mistake': true,
      },
    };

    const sameDay = normalizePointsWallet(wallet, false, '2026-12-20');
    expect(sameDay.dailyTasksClaimed).toEqual({
      '2026-12-20:daily_mistake': true,
    });

    const nextDay = normalizePointsWallet(wallet, false, '2026-12-21');
    expect(nextDay.dailyTasksClaimed).toEqual({});
  });
});
