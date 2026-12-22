import { describe, expect, it, vi } from 'vitest';
import {
  applyMoveOnBoard,
  DEFAULT_PREFS,
  DEFAULT_PROGRESS,
  diagnoseBlockedMove,
  encodeDesktopShareToken,
  encodeDuelToken,
  evaluateBoardEndState,
  extractDuelFromTextOrUrl,
  formatChineseMove,
  getLegalMovesForSquare,
  grantIdempotentReward,
  isCampInCheck,
  isThemeUnlocked,
  mergeProgressBackup,
  normalizeAppTheme,
  normalizePointsWallet,
  parseBranchedPgn,
  parseFen,
  performDailyCheckIn,
  POINTS_CONFIG,
  restoreStudyBranchesFromPgn,
  sanitizeUnlockedPreferences,
  serializeFen,
  serializeStudyBranchesToPgn,
  STANDARD_FEN,
  analyzeBoardTactics,
} from '../src';
import {
  handleEngineWorkerMessage,
  searchPosition,
  type EngineWorkerInboundMessage,
  type EngineWorkerOutboundMessage,
} from '../src/engine/xiangqiEngineCore';

describe('@xiangqix/core handoff suites (0 DOM dependencies)', () => {
  it('1. 象棋规则、纵线记谱、FEN 往返与蹩马腿坐标诊断', () => {
    const start = parseFen(STANDARD_FEN);
    expect(start.turn).toBe('red');
    const redRightCannonMoves = getLegalMovesForSquare(start.board, 7, 7);
    expect(redRightCannonMoves.some((m) => m.toRow === 7 && m.toCol === 4)).toBe(true);
    expect(formatChineseMove(start.board, 7, 7, 7, 4)).toBe('炮二平五');

    const afterCannon = applyMoveOnBoard(start.board, 7, 7, 7, 4);
    const fenAfterCannon = serializeFen(afterCannon.nextBoard, 'black', 0, 1);
    expect(fenAfterCannon).toContain(' b ');

    const blockedFen = '4k4/9/9/9/9/9/9/4P4/4N4/4K4 w - - 0 1';
    const blockedPos = parseFen(blockedFen);
    const horseDiag = diagnoseBlockedMove(blockedPos.board, 8, 4, 6, 3);
    expect(horseDiag).not.toBeNull();
    expect(horseDiag?.label).toContain('蹩马腿');
    expect(horseDiag?.blockerPos).toEqual({ row: 7, col: 4 });
  });

  it('2. 对面笑一步绝杀与将军判定', () => {
    const mateFen = '3k5/9/3K5/9/9/9/9/9/9/R8 w - - 0 1';
    const matePos = parseFen(mateFen);
    const afterRookMate = applyMoveOnBoard(matePos.board, 9, 0, 0, 0);
    expect(isCampInCheck(afterRookMate.nextBoard, 'black')).toBe(true);
    const endState = evaluateBoardEndState(afterRookMate.nextBoard, 'black', 0);
    expect(endState?.winner).toBe('red');
    expect(endState?.reason).toBe('checkmate');
  });

  it('3. 多分支 PGN + 中文批注往返，以及桌面端 xq_pgn ICCS + {%eval} 兼容', () => {
    const pgnOut = serializeStudyBranchesToPgn({
      title: '中炮对屏风马与顺炮研究',
      redName: '红方',
      blackName: '黑方',
      baseFen: STANDARD_FEN,
      branches: [
        {
          id: 'main',
          label: '主变',
          forkPly: 0,
          moves: [
            { ply: 1, camp: 'red', iccs: 'h2e2', notation: '炮二平五', comment: '当头炮正着' },
            { ply: 2, camp: 'black', iccs: 'h9g7', notation: '马8进7', comment: '屏风马应手' },
          ],
        },
        {
          id: 'var-1',
          label: '变1 · 顺炮',
          forkPly: 1,
          moves: [
            { ply: 1, camp: 'red', iccs: 'h2e2', notation: '炮二平五' },
            { ply: 2, camp: 'black', iccs: 'h7e7', notation: '炮8平5', comment: '顺炮横车对直车' },
          ],
        },
      ],
    });
    const parsedTree = parseBranchedPgn(pgnOut);
    expect(parsedTree.totalBranches).toBe(1);
    const restored = restoreStudyBranchesFromPgn(pgnOut);
    expect(restored?.branches.length).toBe(2);
    expect(restored?.branches[0].moves[0].comment).toBe('当头炮正着');
    expect(restored?.branches[1].moves[1].comment).toBe('顺炮横车对直车');

    // 桌面端 xq_pgn ICCS + {%eval} 导出格式兼容
    const desktopPgn = `[Game "Chinese Chess"]\n[Format "ICCS"]\n[Result "*"]\n\n1. h2e2 {%eval +0.35} {精妙中炮} h9g7 {%eval -0.10} *`;
    const desktopParsed = parseBranchedPgn(desktopPgn);
    expect(desktopParsed.error).toBeUndefined();
    expect(desktopParsed.mainLineIds.length).toBe(2);
    const firstNode = desktopParsed.nodes[desktopParsed.mainLineIds[0]];
    expect(firstNode.iccs).toBe('h2e2');
    expect(firstNode.notation).toBe('炮二平五');
    expect(firstNode.evalCp).toBe(35);
    expect(firstNode.comment).toBe('精妙中炮');
  });

  it('4. 多端存档深度合并（段位与错题本）', () => {
    const progressA: typeof DEFAULT_PROGRESS = {
      ...DEFAULT_PROGRESS,
      mistakeBook: [
        {
          id: 'm1',
          title: '开局漏算',
          fen: STANDARD_FEN,
          camp: 'red',
          ply: 18,
          badMoveIccs: 'h0g2',
          badMoveNotation: '马八进七',
          bestMoveIccs: 'h2e2',
          bestMoveNotation: '炮二平五',
          lossCp: 280,
          createdAt: 100,
          solved: false,
          reviewBox: 0,
          nextReviewAt: 0,
        },
      ],
      rankProfile: { ...DEFAULT_PROGRESS.rankProfile, rankedGames: 2, elo: 1100 },
    };
    const progressB: typeof DEFAULT_PROGRESS = {
      ...DEFAULT_PROGRESS,
      mistakeBook: [
        {
          id: 'm1',
          title: '开局漏算',
          fen: STANDARD_FEN,
          camp: 'red',
          ply: 18,
          badMoveIccs: 'h0g2',
          badMoveNotation: '马八进七',
          bestMoveIccs: 'h2e2',
          bestMoveNotation: '炮二平五',
          lossCp: 280,
          createdAt: 100,
          solved: true,
          reviewBox: 2,
          nextReviewAt: 9999,
        },
        {
          id: 'm2',
          title: '中局疏防',
          fen: STANDARD_FEN,
          camp: 'red',
          ply: 31,
          badMoveIccs: 'e9e8',
          badMoveNotation: '帅五平四',
          bestMoveIccs: 'h2e2',
          bestMoveNotation: '炮二平五',
          lossCp: 180,
          createdAt: 200,
          solved: false,
          reviewBox: 0,
          nextReviewAt: 0,
        },
      ],
      rankProfile: { ...DEFAULT_PROGRESS.rankProfile, rankedGames: 5, elo: 1200 },
    };
    const merged = mergeProgressBackup(progressA, progressB);
    expect(merged.rankProfile.rankedGames).toBe(5);
    expect(merged.mistakeBook.find((m) => m.id === 'm1')?.reviewBox).toBe(2);
    expect(merged.mistakeBook.find((m) => m.id === 'm2')).toBeDefined();
  });

  it('5. 战术雷达、考工套系全解锁与纯 JS Base64URL 跨端分享互通', () => {
    const start = parseFen(STANDARD_FEN);
    const redRightCannonMoves = getLegalMovesForSquare(start.board, 7, 7);
    const radar = analyzeBoardTactics(start.board, 'red', { row: 7, col: 7 }, redRightCannonMoves);
    expect(radar.captureTargets.size).toBeGreaterThan(0);

    expect(isThemeUnlocked('imperial-lacquer')).toBe(true);
    expect(isThemeUnlocked('song-celadon')).toBe(true);
    const sanitized = sanitizeUnlockedPreferences({ ...DEFAULT_PREFS, themeId: 'song-celadon' });
    expect(sanitized.themeId).toBe('song-celadon');

    // 中文 title UTF-8 Base64URL 往返 (不依赖浏览器 btoa/atob)
    const desktopToken = encodeDesktopShareToken({
      fen: STANDARD_FEN,
      movesIccs: ['h2e2', 'h9g7'],
      currentPly: 2,
      title: '中炮屏风马·桌面分享',
      redName: '松风',
      blackName: '棋圣',
    });
    const decodedDesktop = extractDuelFromTextOrUrl(`https://xiangqix.com/#share=${desktopToken}`);
    expect(decodedDesktop?.title).toBe('中炮屏风马·桌面分享');
    expect(decodedDesktop?.movesIccs).toEqual(['h2e2', 'h9g7']);
    expect(decodedDesktop?.fromDesktopShare).toBe(true);

    const mobileToken = encodeDuelToken({
      fen: STANDARD_FEN,
      movesIccs: ['h2e2'],
      title: '当头炮挑战',
      mode: 'mystery',
    });
    const decodedMobile = extractDuelFromTextOrUrl(`口令 ${mobileToken}`);
    expect(decodedMobile?.title).toBe('当头炮挑战');
    expect(decodedMobile?.mode).toBe('mystery');
  });

  it('6. 纯 TS 搜索引擎核心能正常分析与算步', () => {
    const res = searchPosition(STANDARD_FEN, { maxDepth: 2, timeLimitMs: 150, multiPv: 2 });
    expect(res.bestMoveIccs).toBeTruthy();
    expect(res.pvs.length).toBeGreaterThanOrEqual(1);
    expect(res.nodes).toBeGreaterThan(0);
  });

  it('7. Worker 握手探针返回 pong 且携带原始 requestId', () => {
    const replies: EngineWorkerOutboundMessage[] = [];
    const msg: EngineWorkerInboundMessage = { type: 'ping', requestId: 42 };
    handleEngineWorkerMessage(msg, (payload) => replies.push(payload));
    expect(replies).toEqual([{ type: 'pong', requestId: 42 }]);
  });

  it('8. performance 缺失/恒定时搜索仍能按挂钟收敛，不会死循环', () => {
    // 复现微信小程序 Worker：全局 performance 未定义，或 performance.now() 恒定
    vi.stubGlobal('performance', { now: () => 1 });
    try {
      const t0 = Date.now();
      const res = searchPosition(STANDARD_FEN, { maxDepth: 6, timeLimitMs: 120, multiPv: 1 });
      expect(Date.now() - t0).toBeLessThan(3000);
      expect(res.bestMoveIccs).toBeTruthy();
      expect(res.nodes).toBeGreaterThan(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('9. 每日签到幂等性、连签累计与积分奖励入账', () => {
    const initial = normalizePointsWallet(undefined, false, '2026-11-26');
    const first = performDailyCheckIn(initial, '2026-11-26');
    expect(first.alreadyCheckedIn).toBe(false);
    expect(first.awarded).toBe(POINTS_CONFIG.CHECKIN_CYCLE_REWARDS[0]);
    expect(first.consecutiveDays).toBe(1);
    expect(first.nextWallet.balance).toBe(initial.balance + POINTS_CONFIG.CHECKIN_CYCLE_REWARDS[0]);

    // 同一天重复签到幂等拦截
    const duplicate = performDailyCheckIn(first.nextWallet, '2026-11-26');
    expect(duplicate.alreadyCheckedIn).toBe(true);
    expect(duplicate.awarded).toBe(0);
    expect(duplicate.nextWallet.balance).toBe(first.nextWallet.balance);

    // 次日连续签到累计天数
    const nextDay = performDailyCheckIn(first.nextWallet, '2026-11-27');
    expect(nextDay.alreadyCheckedIn).toBe(false);
    expect(nextDay.consecutiveDays).toBe(2);
    expect(nextDay.nextWallet.balance).toBe(first.nextWallet.balance + POINTS_CONFIG.CHECKIN_CYCLE_REWARDS[1]);

    // 里程碑/任务幂等积分入账
    const reward = grantIdempotentReward(nextDay.nextWallet, {
      action: 'daily_play',
      title: '每日对弈完赛任务',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play,
      idempotencyKey: 'daily_play:2026-11-27',
    });
    expect(reward.granted).toBe(true);
    expect(reward.nextWallet.balance).toBe(nextDay.nextWallet.balance + POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play);
    expect(reward.nextWallet.ledger[0]?.action).toBe('daily_play');

    const rewardDup = grantIdempotentReward(reward.nextWallet, {
      action: 'daily_play',
      title: '每日对弈完赛任务',
      amount: POINTS_CONFIG.DAILY_TASK_REWARDS.daily_play,
      idempotencyKey: 'daily_play:2026-11-27',
    });
    expect(rewardDup.granted).toBe(false);
    expect(rewardDup.nextWallet.balance).toBe(reward.nextWallet.balance);
  });

  it('10. 明暗主题兼容迁移：eyecare → light，未知值回退默认', () => {
    expect(normalizeAppTheme('eyecare')).toBe('light');
    expect(normalizeAppTheme('light')).toBe('light');
    expect(normalizeAppTheme('dark')).toBe('dark');
    expect(normalizeAppTheme('unknown')).toBe(DEFAULT_PREFS.theme);
  });
});
