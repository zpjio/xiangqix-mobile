import { getLocalDateKey } from '../data/dailyPuzzles';
import {
  PointsActionId,
  PointsTransaction,
  PointsWalletState,
} from '../types/xiangqi';

export type QuotaFeatureId = 'ai_hint' | 'game_review' | 'puzzle_hint';

export const POINTS_CONFIG = {
  WELCOME_BONUS: 200,
  DAILY_CHECKIN_REWARD: 15,
  CHECKIN_CYCLE_REWARDS: [15, 20, 25, 30, 35, 40, 60] as const,
  DAILY_FREE_QUOTAS: {
    ai_hint: 5,
    game_review: 3,
    puzzle_hint: 5,
  },
  FEATURE_COSTS: {
    ai_hint: 5,
    game_review: 10,
    puzzle_hint: 3,
  },
  DAILY_TASK_REWARDS: {
    daily_play: 20,
    daily_puzzle: 25,
    daily_mistake: 15,
  },
  MILESTONE_REWARDS: {
    puzzle_star_1: 15,
    puzzle_star_2: 20,
    puzzle_star_3: 30,
    tactic_first: 15,
    endgame_first: 20,
    blindfold_first: 20,
    opening_first: 15,
    club_assignment: 20,
    rank_promotion: 40,
  },
  MAX_LEDGER_ITEMS: 80,
} as const;


function getYesterdayKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateKey(dt);
}

function makeTxId(action: PointsActionId): string {
  return `tx_${action}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function formatGameFingerprint(baseFen: string, movesIccs: string[]): string {
  const raw = `${baseFen.trim()}|${movesIccs.join(',')}`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `g_${(h >>> 0).toString(36)}_${movesIccs.length}`;
}

export function createDefaultPointsWallet(
  grantWelcome = true,
  welcomeTitle = '新棋友迎新礼包（初始启动金）'
): PointsWalletState {
  const today = getLocalDateKey();
  const now = Date.now();
  const welcomeAmount = grantWelcome ? POINTS_CONFIG.WELCOME_BONUS : 0;
  const ledger: PointsTransaction[] = grantWelcome
    ? [
        {
          id: `tx_welcome_${now.toString(36)}`,
          type: 'earn',
          action: 'welcome_bonus',
          title: welcomeTitle,
          amount: welcomeAmount,
          balanceAfter: welcomeAmount,
          createdAt: now,
          idempotencyKey: 'welcome_bonus',
        },
      ]
    : [];

  return {
    balance: welcomeAmount,
    totalEarned: welcomeAmount,
    totalSpent: 0,
    welcomeClaimed: grantWelcome,
    checkIn: {
      lastCheckInDate: null,
      consecutiveDays: 0,
      historyDates: [],
    },
    dailyQuota: {
      dateKey: today,
      hintUsed: 0,
      reviewUsed: 0,
      puzzleHintUsed: 0,
    },
    dailyTasksClaimed: {},
    claimedMilestones: grantWelcome ? ['welcome_bonus'] : [],
    reviewedGameKeys: [],
    ledger,
    syncMeta: {
      version: 1,
      lastSyncedAt: null,
      pendingSync: grantWelcome,
      adapterMode: 'simulated-db',
    },
  };
}

/**
 * 归一化钱包状态：
 * 1) 每日零点切换 dateKey 时自动刷新当日免费额度与每日任务状态
 * 2) 若老用户升级前尚未领取过迎新礼包，自动补发一次迎新礼包（+100）
 */
export function normalizePointsWallet(
  raw: Partial<PointsWalletState> | undefined | null,
  isLegacyUpgrade = false,
  dateKey = getLocalDateKey()
): PointsWalletState {
  const today = dateKey;
  if (!raw || typeof raw !== 'object') {
    return createDefaultPointsWallet(
      true,
      isLegacyUpgrade ? '老棋友升级护航礼（迎新补发）' : '新棋友迎新礼包（初始启动金）'
    );
  }

  const baseBalance = typeof raw.balance === 'number' && Number.isFinite(raw.balance) ? Math.max(0, Math.round(raw.balance)) : 0;
  const baseEarned = typeof raw.totalEarned === 'number' && Number.isFinite(raw.totalEarned) ? Math.max(0, Math.round(raw.totalEarned)) : baseBalance;
  const baseSpent = typeof raw.totalSpent === 'number' && Number.isFinite(raw.totalSpent) ? Math.max(0, Math.round(raw.totalSpent)) : 0;

  const isSameDay = raw.dailyQuota?.dateKey === today;
  const dailyQuota = isSameDay
    ? {
        dateKey: today,
        hintUsed: Math.max(0, Number(raw.dailyQuota?.hintUsed) || 0),
        reviewUsed: Math.max(0, Number(raw.dailyQuota?.reviewUsed) || 0),
        puzzleHintUsed: Math.max(0, Number(raw.dailyQuota?.puzzleHintUsed) || 0),
      }
    : {
        dateKey: today,
        hintUsed: 0,
        reviewUsed: 0,
        puzzleHintUsed: 0,
      };

  // dailyTasksClaimed 键名格式为 `YYYY-MM-DD:taskId`，仅保留当日键防止对象膨胀
  const rawDailyTasks = raw.dailyTasksClaimed || {};
  const dailyTasksClaimed: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(rawDailyTasks)) {
    if (v && k.startsWith(`${today}:`)) {
      dailyTasksClaimed[k] = true;
    }
  }

  const rawCheckIn = raw.checkIn;
  const lastCheckInDate = rawCheckIn?.lastCheckInDate || null;
  const yesterday = getYesterdayKey(today);
  let consecutiveDays = Math.max(0, Math.min(7, Number(rawCheckIn?.consecutiveDays) || 0));
  if (lastCheckInDate && lastCheckInDate !== today && lastCheckInDate !== yesterday) {
    consecutiveDays = 0; // 断签归零
  }

  const historyDates = Array.isArray(rawCheckIn?.historyDates)
    ? Array.from(new Set(rawCheckIn.historyDates.filter((d): d is string => typeof d === 'string'))).slice(-30)
    : [];

  const claimedMilestones = Array.isArray(raw.claimedMilestones)
    ? Array.from(new Set(raw.claimedMilestones.filter((k): k is string => typeof k === 'string')))
    : [];
  const reviewedGameKeys = Array.isArray(raw.reviewedGameKeys)
    ? Array.from(new Set(raw.reviewedGameKeys.filter((k): k is string => typeof k === 'string'))).slice(-60)
    : [];
  const ledger = Array.isArray(raw.ledger)
    ? raw.ledger.filter((t): t is PointsTransaction => Boolean(t && t.id && t.idempotencyKey)).slice(0, POINTS_CONFIG.MAX_LEDGER_ITEMS)
    : [];

  let wallet: PointsWalletState = {
    balance: baseBalance,
    totalEarned: baseEarned,
    totalSpent: baseSpent,
    welcomeClaimed: Boolean(raw.welcomeClaimed || claimedMilestones.includes('welcome_bonus')),
    checkIn: {
      lastCheckInDate,
      consecutiveDays,
      historyDates,
    },
    dailyQuota,
    dailyTasksClaimed,
    claimedMilestones,
    reviewedGameKeys,
    ledger,
    syncMeta: {
      version: Math.max(1, Number(raw.syncMeta?.version) || 1),
      lastSyncedAt: typeof raw.syncMeta?.lastSyncedAt === 'number' ? raw.syncMeta.lastSyncedAt : null,
      pendingSync: Boolean(raw.syncMeta?.pendingSync),
      adapterMode: 'simulated-db',
    },
  };

  if (!wallet.welcomeClaimed) {
    const now = Date.now();
    const bonus = POINTS_CONFIG.WELCOME_BONUS;
    const nextBalance = wallet.balance + bonus;
    const tx: PointsTransaction = {
      id: makeTxId('welcome_bonus'),
      type: 'earn',
      action: 'welcome_bonus',
      title: isLegacyUpgrade ? '老棋友升级护航礼（迎新补发）' : '新棋友迎新礼包（初始启动金）',
      amount: bonus,
      balanceAfter: nextBalance,
      createdAt: now,
      idempotencyKey: 'welcome_bonus',
    };
    wallet = {
      ...wallet,
      balance: nextBalance,
      totalEarned: wallet.totalEarned + bonus,
      welcomeClaimed: true,
      claimedMilestones: ['welcome_bonus', ...wallet.claimedMilestones],
      ledger: [tx, ...wallet.ledger].slice(0, POINTS_CONFIG.MAX_LEDGER_ITEMS),
      syncMeta: {
        ...wallet.syncMeta,
        version: wallet.syncMeta.version + 1,
        pendingSync: true,
      },
    };
  }

  return wallet;
}


export function isCheckedInToday(wallet: PointsWalletState, dateKey = getLocalDateKey()): boolean {
  return wallet.checkIn.lastCheckInDate === dateKey;
}

export function getEffectiveConsecutiveDays(wallet: PointsWalletState, dateKey = getLocalDateKey()): number {
  const { lastCheckInDate, consecutiveDays } = wallet.checkIn;
  if (!lastCheckInDate) return 0;
  if (lastCheckInDate === dateKey || lastCheckInDate === getYesterdayKey(dateKey)) {
    return consecutiveDays;
  }
  return 0;
}

export function getNextCheckInReward(wallet: PointsWalletState, dateKey = getLocalDateKey()): {
  nextCycleDay: number;
  rewardAmount: number;
  alreadyCheckedIn: boolean;
} {
  const already = isCheckedInToday(wallet, dateKey);
  const currentDays = getEffectiveConsecutiveDays(wallet, dateKey);
  const nextCycleDay = already ? Math.max(1, currentDays) : currentDays + 1;
  const cycleIdx = (nextCycleDay - 1) % POINTS_CONFIG.CHECKIN_CYCLE_REWARDS.length;
  return {
    nextCycleDay,
    rewardAmount: POINTS_CONFIG.CHECKIN_CYCLE_REWARDS[cycleIdx],
    alreadyCheckedIn: already,
  };
}

export function performDailyCheckIn(
  rawWallet: PointsWalletState,
  dateKey = getLocalDateKey()
): {
  nextWallet: PointsWalletState;
  awarded: number;
  consecutiveDays: number;
  alreadyCheckedIn: boolean;
  transaction?: PointsTransaction;
} {
  const wallet = normalizePointsWallet(rawWallet, false, dateKey);
  if (wallet.checkIn.lastCheckInDate === dateKey) {
    return {
      nextWallet: wallet,
      awarded: 0,
      consecutiveDays: wallet.checkIn.consecutiveDays,
      alreadyCheckedIn: true,
    };
  }

  const prevEffective = getEffectiveConsecutiveDays(wallet, dateKey);
  const nextDay = prevEffective + 1;
  const cycleIdx = (nextDay - 1) % POINTS_CONFIG.CHECKIN_CYCLE_REWARDS.length;
  const reward = POINTS_CONFIG.CHECKIN_CYCLE_REWARDS[cycleIdx];
  const nextBalance = wallet.balance + reward;
  const now = Date.now();
  const idemKey = `checkin:${dateKey}`;

  if (wallet.claimedMilestones.includes(idemKey)) {
    return {
      nextWallet: wallet,
      awarded: 0,
      consecutiveDays: wallet.checkIn.consecutiveDays,
      alreadyCheckedIn: true,
    };
  }

  const tx: PointsTransaction = {
    id: makeTxId('daily_checkin'),
    type: 'earn',
    action: 'daily_checkin',
    title: nextDay > 1 ? `每日签到（已连签 ${nextDay} 天）` : '每日签到',
    amount: reward,
    balanceAfter: nextBalance,
    createdAt: now,
    idempotencyKey: idemKey,
  };

  const nextWallet: PointsWalletState = {
    ...wallet,
    balance: nextBalance,
    totalEarned: wallet.totalEarned + reward,
    checkIn: {
      lastCheckInDate: dateKey,
      consecutiveDays: nextDay,
      historyDates: Array.from(new Set([...wallet.checkIn.historyDates, dateKey])).slice(-30),
    },
    claimedMilestones: [idemKey, ...wallet.claimedMilestones].slice(0, 300),
    ledger: [tx, ...wallet.ledger].slice(0, POINTS_CONFIG.MAX_LEDGER_ITEMS),
    syncMeta: {
      ...wallet.syncMeta,
      version: wallet.syncMeta.version + 1,
      pendingSync: true,
    },
  };

  return {
    nextWallet,
    awarded: reward,
    consecutiveDays: nextDay,
    alreadyCheckedIn: false,
    transaction: tx,
  };
}

export function grantIdempotentReward(
  rawWallet: PointsWalletState,
  params: {
    action: PointsActionId;
    title: string;
    amount: number;
    idempotencyKey: string;
    dailyTaskId?: 'daily_play' | 'daily_puzzle' | 'daily_mistake';
  }
): {
  nextWallet: PointsWalletState;
  granted: boolean;
  amount: number;
  transaction?: PointsTransaction;
} {
  const wallet = normalizePointsWallet(rawWallet);
  const today = getLocalDateKey();

  if (wallet.claimedMilestones.includes(params.idempotencyKey)) {
    return { nextWallet: wallet, granted: false, amount: 0 };
  }
  if (params.dailyTaskId && wallet.dailyTasksClaimed[`${today}:${params.dailyTaskId}`]) {
    return { nextWallet: wallet, granted: false, amount: 0 };
  }

  const amount = Math.max(0, Math.round(params.amount));
  if (amount <= 0) return { nextWallet: wallet, granted: false, amount: 0 };

  const nextBalance = wallet.balance + amount;
  const tx: PointsTransaction = {
    id: makeTxId(params.action),
    type: 'earn',
    action: params.action,
    title: params.title,
    amount,
    balanceAfter: nextBalance,
    createdAt: Date.now(),
    idempotencyKey: params.idempotencyKey,
  };

  const nextDailyTasks = params.dailyTaskId
    ? { ...wallet.dailyTasksClaimed, [`${today}:${params.dailyTaskId}`]: true }
    : wallet.dailyTasksClaimed;

  const nextWallet: PointsWalletState = {
    ...wallet,
    balance: nextBalance,
    totalEarned: wallet.totalEarned + amount,
    dailyTasksClaimed: nextDailyTasks,
    claimedMilestones: [params.idempotencyKey, ...wallet.claimedMilestones].slice(0, 400),
    ledger: [tx, ...wallet.ledger].slice(0, POINTS_CONFIG.MAX_LEDGER_ITEMS),
    syncMeta: {
      ...wallet.syncMeta,
      version: wallet.syncMeta.version + 1,
      pendingSync: true,
    },
  };

  return {
    nextWallet,
    granted: true,
    amount,
    transaction: tx,
  };
}

export function mergePointsWallets(
  currentRaw: PointsWalletState | undefined,
  incomingRaw: PointsWalletState | undefined
): PointsWalletState {
  const cur = normalizePointsWallet(currentRaw);
  if (!incomingRaw) return cur;
  const inc = normalizePointsWallet(incomingRaw);

  const txMap = new Map<string, PointsTransaction>();
  for (const t of cur.ledger) txMap.set(t.idempotencyKey || t.id, t);
  for (const t of inc.ledger) {
    const key = t.idempotencyKey || t.id;
    if (!txMap.has(key)) txMap.set(key, t);
  }
  const mergedLedger = Array.from(txMap.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, POINTS_CONFIG.MAX_LEDGER_ITEMS);

  const mergedMilestones = Array.from(new Set([...cur.claimedMilestones, ...inc.claimedMilestones])).slice(0, 400);
  const mergedReviewed = Array.from(new Set([...cur.reviewedGameKeys, ...inc.reviewedGameKeys])).slice(-60);
  const mergedHistoryDates = Array.from(new Set([...cur.checkIn.historyDates, ...inc.checkIn.historyDates]))
    .sort()
    .slice(-30);

  const today = getLocalDateKey();
  const mergedDailyTasks: Record<string, boolean> = {};
  for (const [k, v] of Object.entries({ ...cur.dailyTasksClaimed, ...inc.dailyTasksClaimed })) {
    if (v && k.startsWith(`${today}:`)) mergedDailyTasks[k] = true;
  }

  const useIncBalance = inc.totalEarned + inc.totalSpent > cur.totalEarned + cur.totalSpent;
  const baseWallet = useIncBalance ? inc : cur;

  return {
    ...baseWallet,
    welcomeClaimed: cur.welcomeClaimed || inc.welcomeClaimed,
    checkIn: {
      lastCheckInDate: mergedHistoryDates[mergedHistoryDates.length - 1] || baseWallet.checkIn.lastCheckInDate,
      consecutiveDays: Math.max(cur.checkIn.consecutiveDays, inc.checkIn.consecutiveDays),
      historyDates: mergedHistoryDates,
    },
    dailyQuota: {
      dateKey: today,
      hintUsed: Math.max(
        cur.dailyQuota.dateKey === today ? cur.dailyQuota.hintUsed : 0,
        inc.dailyQuota.dateKey === today ? inc.dailyQuota.hintUsed : 0
      ),
      reviewUsed: Math.max(
        cur.dailyQuota.dateKey === today ? cur.dailyQuota.reviewUsed : 0,
        inc.dailyQuota.dateKey === today ? inc.dailyQuota.reviewUsed : 0
      ),
      puzzleHintUsed: Math.max(
        cur.dailyQuota.dateKey === today ? cur.dailyQuota.puzzleHintUsed : 0,
        inc.dailyQuota.dateKey === today ? inc.dailyQuota.puzzleHintUsed : 0
      ),
    },
    dailyTasksClaimed: mergedDailyTasks,
    claimedMilestones: mergedMilestones,
    reviewedGameKeys: mergedReviewed,
    ledger: mergedLedger,
    syncMeta: {
      version: Math.max(cur.syncMeta.version, inc.syncMeta.version) + 1,
      lastSyncedAt: Date.now(),
      pendingSync: false,
      adapterMode: 'simulated-db',
    },
  };
}

const FEATURE_QUOTA_FIELD: Record<QuotaFeatureId, keyof Pick<PointsWalletState['dailyQuota'], 'hintUsed' | 'reviewUsed' | 'puzzleHintUsed'>> = {
  ai_hint: 'hintUsed',
  game_review: 'reviewUsed',
  puzzle_hint: 'puzzleHintUsed',
};

const FEATURE_DEFAULT_TITLE: Record<QuotaFeatureId, string> = {
  ai_hint: '实战对弈 · 引擎支招',
  game_review: '局后复盘 · 全盘分析',
  puzzle_hint: '残局闯关 · 招法提示',
};

const MAX_REVIEWED_GAME_KEYS = 80;

export function getFeatureQuotaInfo(
  rawWallet: Partial<PointsWalletState> | undefined | null,
  feature: QuotaFeatureId,
  dateKey = getLocalDateKey()
): {
  freeRemaining: number;
  freeLimit: number;
  cost: number;
  balance: number;
} {
  const wallet = normalizePointsWallet(rawWallet, false, dateKey);
  const quotaField = FEATURE_QUOTA_FIELD[feature];
  const freeLimit = POINTS_CONFIG.DAILY_FREE_QUOTAS[feature];
  const freeRemaining = Math.max(0, freeLimit - wallet.dailyQuota[quotaField]);
  return {
    freeRemaining,
    freeLimit,
    cost: POINTS_CONFIG.FEATURE_COSTS[feature],
    balance: wallet.balance,
  };
}

export function getAiHintQuotaInfo(
  rawWallet: Partial<PointsWalletState> | undefined | null,
  dateKey = getLocalDateKey()
): {
  freeRemaining: number;
  freeLimit: number;
  cost: number;
  balance: number;
} {
  return getFeatureQuotaInfo(rawWallet, 'ai_hint', dateKey);
}

export function canConsumeFeaturePoints(
  rawWallet: Partial<PointsWalletState> | undefined | null,
  params: {
    feature: QuotaFeatureId;
    gameFingerprint?: string;
    isExemptFree?: boolean;
  },
  dateKey = getLocalDateKey()
): {
  allowed: boolean;
  willSpendPoints: boolean;
  usedFreeQuota: boolean;
  alreadyUnlocked?: boolean;
  cost: number;
  balance: number;
  remainingFreeQuota: number;
} {
  const wallet = normalizePointsWallet(rawWallet, false, dateKey);
  const { feature, gameFingerprint } = params;
  const quotaField = FEATURE_QUOTA_FIELD[feature];
  const freeLimit = POINTS_CONFIG.DAILY_FREE_QUOTAS[feature];
  const cost = POINTS_CONFIG.FEATURE_COSTS[feature];
  const usedCount = wallet.dailyQuota[quotaField];
  const freeRemaining = Math.max(0, freeLimit - usedCount);

  if (params.isExemptFree) {
    return {
      allowed: true,
      willSpendPoints: false,
      usedFreeQuota: true,
      cost: 0,
      balance: wallet.balance,
      remainingFreeQuota: freeRemaining,
    };
  }

  if (feature === 'game_review' && gameFingerprint && wallet.reviewedGameKeys.includes(gameFingerprint)) {
    return {
      allowed: true,
      willSpendPoints: false,
      usedFreeQuota: true,
      alreadyUnlocked: true,
      cost: 0,
      balance: wallet.balance,
      remainingFreeQuota: freeRemaining,
    };
  }

  if (usedCount < freeLimit) {
    return {
      allowed: true,
      willSpendPoints: false,
      usedFreeQuota: true,
      cost: 0,
      balance: wallet.balance,
      remainingFreeQuota: Math.max(0, freeRemaining - 1),
    };
  }

  return {
    allowed: wallet.balance >= cost,
    willSpendPoints: true,
    usedFreeQuota: false,
    cost,
    balance: wallet.balance,
    remainingFreeQuota: 0,
  };
}

export function consumeFeaturePoints(
  rawWallet: Partial<PointsWalletState> | undefined | null,
  params: {
    feature: QuotaFeatureId;
    gameFingerprint?: string;
    isExemptFree?: boolean;
    customTitle?: string;
  },
  dateKey = getLocalDateKey()
): {
  allowed: boolean;
  usedFreeQuota: boolean;
  alreadyUnlocked?: boolean;
  cost: number;
  remainingFreeQuota: number;
  reason?: 'insufficient_points';
  nextWallet: PointsWalletState;
} {
  const wallet = normalizePointsWallet(rawWallet, false, dateKey);
  const { feature, gameFingerprint } = params;
  const quotaField = FEATURE_QUOTA_FIELD[feature];
  const freeLimit = POINTS_CONFIG.DAILY_FREE_QUOTAS[feature];
  const cost = POINTS_CONFIG.FEATURE_COSTS[feature];
  const usedCount = wallet.dailyQuota[quotaField];

  if (params.isExemptFree) {
    return {
      allowed: true,
      usedFreeQuota: true,
      cost: 0,
      remainingFreeQuota: Math.max(0, freeLimit - usedCount),
      nextWallet: wallet,
    };
  }

  if (feature === 'game_review' && gameFingerprint && wallet.reviewedGameKeys.includes(gameFingerprint)) {
    return {
      allowed: true,
      usedFreeQuota: true,
      alreadyUnlocked: true,
      cost: 0,
      remainingFreeQuota: Math.max(0, freeLimit - usedCount),
      nextWallet: wallet,
    };
  }

  const nextReviewedGameKeys =
    feature === 'game_review' && gameFingerprint
      ? [gameFingerprint, ...wallet.reviewedGameKeys.filter((k) => k !== gameFingerprint)].slice(
          0,
          MAX_REVIEWED_GAME_KEYS
        )
      : wallet.reviewedGameKeys;

  const nextUsed = usedCount + 1;
  if (usedCount < freeLimit) {
    const nextWallet: PointsWalletState = {
      ...wallet,
      dailyQuota: {
        ...wallet.dailyQuota,
        [quotaField]: nextUsed,
      },
      reviewedGameKeys: nextReviewedGameKeys,
      syncMeta: {
        ...wallet.syncMeta,
        version: wallet.syncMeta.version + 1,
        pendingSync: true,
      },
    };
    return {
      allowed: true,
      usedFreeQuota: true,
      cost: 0,
      remainingFreeQuota: Math.max(0, freeLimit - nextUsed),
      nextWallet,
    };
  }

  if (wallet.balance < cost) {
    return {
      allowed: false,
      usedFreeQuota: false,
      cost,
      remainingFreeQuota: 0,
      reason: 'insufficient_points',
      nextWallet: wallet,
    };
  }

  const now = Date.now();
  const nextBalance = wallet.balance - cost;
  const tx: PointsTransaction = {
    id: makeTxId(feature),
    type: 'spend',
    action: feature,
    title: params.customTitle || FEATURE_DEFAULT_TITLE[feature],
    amount: -cost,
    balanceAfter: nextBalance,
    createdAt: now,
    idempotencyKey: `${feature}:${dateKey}:${nextUsed}:${now}`,
  };

  const nextWallet: PointsWalletState = {
    ...wallet,
    balance: nextBalance,
    totalSpent: wallet.totalSpent + cost,
    dailyQuota: {
      ...wallet.dailyQuota,
      [quotaField]: nextUsed,
    },
    reviewedGameKeys: nextReviewedGameKeys,
    ledger: [tx, ...wallet.ledger].slice(0, POINTS_CONFIG.MAX_LEDGER_ITEMS),
    syncMeta: {
      ...wallet.syncMeta,
      version: wallet.syncMeta.version + 1,
      pendingSync: true,
    },
  };

  return {
    allowed: true,
    usedFreeQuota: false,
    cost,
    remainingFreeQuota: 0,
    nextWallet,
  };
}

export function consumeAiHintPoints(
  rawWallet: Partial<PointsWalletState> | undefined | null,
  params: {
    isExemptFree?: boolean;
    customTitle?: string;
  } = {},
  dateKey = getLocalDateKey()
): {
  allowed: boolean;
  usedFreeQuota: boolean;
  cost: number;
  remainingFreeQuota: number;
  reason?: 'insufficient_points';
  nextWallet: PointsWalletState;
} {
  const res = consumeFeaturePoints(rawWallet, { feature: 'ai_hint', ...params }, dateKey);
  return {
    allowed: res.allowed,
    usedFreeQuota: res.usedFreeQuota,
    cost: res.cost,
    remainingFreeQuota: res.remainingFreeQuota,
    reason: res.reason,
    nextWallet: res.nextWallet,
  };
}
