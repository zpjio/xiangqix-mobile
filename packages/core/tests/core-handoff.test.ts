import { describe, expect, it, vi } from 'vitest';
import {
  applyMoveOnBoard,
  createDefaultPointsWallet,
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
  isBoardMaterialUnlocked,
  isCampInCheck,
  isPieceCraftUnlocked,
  isThemeUnlocked,
  mergeProgressBackup,
  parseBranchedPgn,
  parseFen,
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

  it('4. 多端存档深度合并与积分幂等性', () => {
    let walletA = createDefaultPointsWallet(false);
    walletA = grantIdempotentReward(walletA, {
      action: 'daily_puzzle',
      title: '每日一局破关',
      amount: 20,
      idempotencyKey: 'daily_puzzle:2026-11-19',
      dailyTaskId: 'daily_puzzle',
    }).nextWallet;

    let walletB = createDefaultPointsWallet(false);
    walletB = grantIdempotentReward(walletB, {
      action: 'daily_puzzle',
      title: '每日一局破关',
      amount: 20,
      idempotencyKey: 'daily_puzzle:2026-11-19',
      dailyTaskId: 'daily_puzzle',
    }).nextWallet;
    walletB = grantIdempotentReward(walletB, {
      action: 'daily_play',
      title: '每日对弈完赛',
      amount: 15,
      idempotencyKey: 'daily_play:2026-11-19',
      dailyTaskId: 'daily_play',
    }).nextWallet;

    const progressA = {
      ...DEFAULT_PROGRESS,
      solvedPuzzles: { p1: { bestMoves: 5, solvedAt: 100 } },
      pointsWallet: walletA,
    };
    const progressB = {
      ...DEFAULT_PROGRESS,
      solvedPuzzles: { p1: { bestMoves: 3, solvedAt: 200 }, p2: { bestMoves: 4, solvedAt: 300 } },
      pointsWallet: walletB,
    };
    const merged = mergeProgressBackup(progressA, progressB);
    expect(merged.solvedPuzzles.p1.bestMoves).toBe(3);
    expect(merged.solvedPuzzles.p2).toBeDefined();
    expect(merged.pointsWallet?.balance).toBe(walletB.balance);
  });

  it('5. 战术雷达、器物荣誉解锁与纯 JS Base64URL 跨端分享互通', () => {
    const start = parseFen(STANDARD_FEN);
    const redRightCannonMoves = getLegalMovesForSquare(start.board, 7, 7);
    const radar = analyzeBoardTactics(start.board, 'red', { row: 7, col: 7 }, redRightCannonMoves);
    expect(radar.captureTargets.size).toBeGreaterThan(0);

    const starterWallet = createDefaultPointsWallet(true);
    expect(isBoardMaterialUnlocked('boxwood', starterWallet)).toBe(true);
    expect(isThemeUnlocked('imperial-lacquer', starterWallet)).toBe(false);
    expect(isThemeUnlocked('xuan-rosewood', starterWallet)).toBe(true);
    const sanitized = sanitizeUnlockedPreferences(
      { ...DEFAULT_PREFS, themeId: 'song-celadon' },
      starterWallet
    );
    expect(sanitized.themeId).toBe('xuan-rosewood');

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
});
