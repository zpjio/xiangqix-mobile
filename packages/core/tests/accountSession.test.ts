import { describe, expect, it } from 'vitest';
import { getPlatformAdapter, setPlatformAdapter } from '../src/adapter/PlatformAdapter';
import {
  buildLocalArchiveDigest,
  isValidEmailAddress,
  isValidEmailOtpCode,
  mapAppleAuthErrorCode,
  mapDeleteAccountErrorCode,
  mapEmailAuthErrorCode,
  maskIdentifier,
} from '../src/state/accountSession';
import { loadActiveMatchDraft, saveActiveMatchDraft } from '../src/state/liveMatchDraft';
import { clearLocalProgress, createFreshDefaultProgress, saveProgress } from '../src/state/storage';

describe('accountSession email auth helpers', () => {
  it('validates email addresses with trimming', () => {
    expect(isValidEmailAddress('player@example.com')).toBe(true);
    expect(isValidEmailAddress('  chess.user+1@sub.xiangqix.com  ')).toBe(true);
    expect(isValidEmailAddress('')).toBe(false);
    expect(isValidEmailAddress('playerexample.com')).toBe(false);
    expect(isValidEmailAddress('player@example')).toBe(false);
    expect(isValidEmailAddress('player @example.com')).toBe(false);
  });

  it('validates 4 to 8 digit email OTP codes', () => {
    expect(isValidEmailOtpCode('1234')).toBe(true);
    expect(isValidEmailOtpCode('123456')).toBe(true);
    expect(isValidEmailOtpCode(' 12345678 ')).toBe(true);
    expect(isValidEmailOtpCode('123')).toBe(false);
    expect(isValidEmailOtpCode('123456789')).toBe(false);
    expect(isValidEmailOtpCode('12ab56')).toBe(false);
  });

  it('maps known email auth error codes and HTTP 429 fallback', () => {
    expect(mapEmailAuthErrorCode('otp_invalid')).toBe('验证码不正确，请核对邮件中的数字');
    expect(mapEmailAuthErrorCode('INVALID_OTP')).toBe('验证码不正确，请核对邮件中的数字');
    expect(mapEmailAuthErrorCode('otp_expired_or_missing')).toBe('验证码已过期或不存在，请重新获取');
    expect(mapEmailAuthErrorCode('otp_expired')).toBe('验证码已过期或不存在，请重新获取');
    expect(mapEmailAuthErrorCode('rate_limited')).toBe('发送或尝试过于频繁，请稍后再试');
    expect(mapEmailAuthErrorCode('otp_cooldown')).toBe('发送或尝试过于频繁，请稍后再试');
    expect(mapEmailAuthErrorCode('too_many_requests')).toBe('发送或尝试过于频繁，请稍后再试');
    expect(mapEmailAuthErrorCode('invalid_email')).toBe('请输入有效的邮箱地址');
    expect(mapEmailAuthErrorCode('email_login_disabled')).toBe(
      '当前服务器暂未开放邮箱登录，请稍后再试或切换同步网关'
    );
    expect(mapEmailAuthErrorCode('email_not_bound')).toBe(
      '该邮箱尚未关联云端账号，请核对邮箱地址或先在微信小程序绑定该邮箱'
    );
    expect(mapEmailAuthErrorCode('user_not_found')).toBe(
      '该邮箱尚未关联云端账号，请核对邮箱地址或先在微信小程序绑定该邮箱'
    );
    expect(mapEmailAuthErrorCode('email_already_bound')).toBe(
      '该邮箱已绑定其他账号，请更换邮箱或直接使用该邮箱登录'
    );
    expect(mapEmailAuthErrorCode('identity_conflict')).toBe(
      '该邮箱已绑定其他账号，请更换邮箱或直接使用该邮箱登录'
    );
    expect(mapEmailAuthErrorCode('unknown_code', 429)).toBe('发送或尝试过于频繁，请稍后再试');
    expect(mapEmailAuthErrorCode('unknown_code', 500)).toBeNull();
  });

  it('masks email identifiers consistently', () => {
    expect(maskIdentifier('email', 'zhangsan@example.com')).toBe('zha***@example.com');
    expect(maskIdentifier('email', 'ab@example.com')).toBe('ab***@example.com');
    expect(maskIdentifier('email', '')).toBe('chess***@xiangqix.app');
  });

  it('masks apple identifiers and maps Apple auth error codes', () => {
    expect(maskIdentifier('apple', '')).toBe('Apple 账号登录');
    expect(maskIdentifier('apple', 'player@icloud.com')).toBe('pla***@icloud.com');
    expect(mapAppleAuthErrorCode('apple_login_disabled')).toBe(
      '当前服务器暂未开放 Apple 一键登录，请使用邮箱登录或稍后再试'
    );
    expect(mapAppleAuthErrorCode('apple_token_reused')).toBe('Apple 授权凭证已过期，请重新授权登录');
    expect(mapAppleAuthErrorCode('apple_already_bound')).toBe(
      '该 Apple ID 已绑定其他象棋X账号，请直接用 Apple 登录或更换账号'
    );
    expect(mapAppleAuthErrorCode('unknown_apple_err', 429)).toBe('当前操作过于频繁，请稍后再试');
    expect(mapAppleAuthErrorCode('unknown_apple_err', 500)).toBeNull();
  });

  it('maps account deletion error codes and status codes', () => {
    expect(mapDeleteAccountErrorCode(undefined, 404)).toBe(
      '当前同步网关暂未启用自助注销接口（DELETE /v1/me），请待服务端升级后再试'
    );
    expect(mapDeleteAccountErrorCode(undefined, 405)).toBe(
      '当前同步网关暂未启用自助注销接口（DELETE /v1/me），请待服务端升级后再试'
    );
    expect(mapDeleteAccountErrorCode('session_revoked')).toBe(
      '当前登录状态已失效，请重新登录后再执行注销'
    );
    expect(mapDeleteAccountErrorCode('unknown_err', 401)).toBe(
      '当前登录状态已失效，请重新登录后再执行注销'
    );
    expect(mapDeleteAccountErrorCode('rate_limited')).toBe('操作过于频繁，请稍后再试');
    expect(mapDeleteAccountErrorCode(undefined, 429)).toBe('操作过于频繁，请稍后再试');
    expect(mapDeleteAccountErrorCode('account_disabled')).toBe(
      '该账号当前状态异常，请联系客服协助处理'
    );
    expect(mapDeleteAccountErrorCode('active_subscription_blocked')).toBe(
      '当前账号存在未取消的订阅，请先取消订阅后再尝试注销'
    );
    expect(mapDeleteAccountErrorCode('internal_error', 500)).toBeNull();
  });

  it('creates independent fresh default progress instances', () => {
    const first = createFreshDefaultProgress();
    const second = createFreshDefaultProgress();
    first.savedGames.push({
      id: 'g1',
      title: '测试棋谱',
      pgnText: '',
      baseFen: '',
      movesIccs: [],
      redName: '红方',
      blackName: '黑方',
      createdAt: 1,
      source: 'study',
    });
    first.styleProfile.axes.aggression = 99;
    expect(second.savedGames).toEqual([]);
    expect(second.styleProfile.axes.aggression).toBe(54);
  });

  it('clears persisted progress and active match draft via clearLocalProgress', () => {
    const prevAdapter = getPlatformAdapter();
    const store = new Map<string, string>();
    setPlatformAdapter({
      platform: 'web',
      storage: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => {
          store.set(k, v);
        },
        removeItem: (k) => {
          store.delete(k);
        },
      },
      triggerHaptic: () => {},
      playMoveAudio: () => {},
      speakMoveNotation: () => {},
      getSystemSafeInsets: () => ({
        statusBarTopPx: 0,
        capsuleRightInsetPx: 0,
        safeBottomPx: 0,
        windowWidth: 375,
        windowHeight: 812,
        isLowEndDevice: false,
      }),
      setClipboardText: async () => false,
      saveCanvasImageToAlbum: async () => false,
    });

    try {
      const progress = createFreshDefaultProgress();
      progress.puzzleStreakBest = 12;
      saveProgress(progress);
      saveActiveMatchDraft({
        opponentMode: 'ai',
        humanCamp: 'red',
        handicap: 'none',
        difficulty: 'am-3',
        clockPreset: 'rapid-10-5',
        escortMode: false,
        isPromotionTrial: false,
        baseFen: 'start',
        movesIccs: ['h2e2'],
        redName: '红方',
        blackName: '黑方',
        redClockMs: 600000,
        blackClockMs: 600000,
        updatedAt: Date.now(),
      });

      expect(store.has('xiangqix_mobile_progress_v1')).toBe(true);
      expect(store.has('xiangqix_live_match_draft_v1')).toBe(true);

      const reset = clearLocalProgress();
      expect(store.has('xiangqix_mobile_progress_v1')).toBe(false);
      expect(store.has('xiangqix_live_match_draft_v1')).toBe(false);
      expect(loadActiveMatchDraft()).toBeNull();
      expect(reset.puzzleStreakBest).toBe(0);
    } finally {
      if (prevAdapter) setPlatformAdapter(prevAdapter);
    }
  });

  it('aggregates tactics, endgames, anti-trap and legacy puzzles in buildLocalArchiveDigest', () => {
    const progress = createFreshDefaultProgress();
    progress.masteredTactics = { t1: { solvedAt: 1, attempts: 1 }, t2: { solvedAt: 2, attempts: 1 } };
    progress.endgameClears = { e1: { bestSteps: 3, clearedAt: 1 } };
    progress.antiTrapClears = { a1: { clearedAt: 1, rounds: 3 } };
    progress.mistakeBook = [
      {
        id: 'm-due',
        title: '待巩固',
        fen: 'start',
        camp: 'red',
        ply: 8,
        badMoveIccs: 'h2e2',
        badMoveNotation: '炮二平五',
        bestMoveIccs: 'b0c2',
        bestMoveNotation: '马二进三',
        lossCp: 320,
        createdAt: 1000,
        solved: false,
      },
      {
        id: 'm-archived',
        title: '已掌握',
        fen: 'start',
        camp: 'red',
        ply: 12,
        badMoveIccs: 'h2e2',
        badMoveNotation: '炮二平五',
        bestMoveIccs: 'b0c2',
        bestMoveNotation: '马二进三',
        lossCp: 240,
        createdAt: 1000,
        solved: true,
        reviewBox: 3,
        nextReviewAt: Date.now() + 86_400_000 * 30,
      },
    ];
    const digest = buildLocalArchiveDigest(progress);
    expect(digest.solvedPuzzlesCount).toBe(4);
    expect(digest.mistakeCount).toBe(2);
    expect(digest.dueMistakeCount).toBe(1);
  });
});
