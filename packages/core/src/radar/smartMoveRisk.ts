import { Camp, CoachPersona } from '../types/xiangqi';
import {
  applyMoveOnBoard,
  BoardMatrix,
  coordsToIccs,
  formatChineseMove,
  getAllLegalMoves,
  getLegalMovesForSquare,
  isCampInCheck,
} from '../rules/xiangqiRules';
import {
  PIECE_DISPLAY_NAME,
  getAttackersOnSquare,
  getPieceTacticalValue,
} from './tacticalOverlay';

export interface SmartMoveRiskResult {
  riskKind: 'major-hang' | 'king-danger';
  headline: string;
  reason: string;
  pieceLabel: string;
  moveNotation: string;
  threatArrowIccs?: string;
  intendedArrowIccs: string;
  safeSuggestions: string[];
}

/**
 * 智能分层防误触评估：
 * 1) 绝杀/险招拦截：走完后对手存在一步直接绝杀，或动帅/将步入险境；
 * 2) 大子送吃拦截：车、马、炮落入敌方合法火力网且净亏 >= 350 分。
 * 常规合法步返回 null，实现零延迟直落。
 */
export function evaluateSmartMoveRisk(
  board: BoardMatrix,
  turn: Camp,
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number,
  coachPersona: CoachPersona = 'off'
): SmartMoveRiskResult | null {
  const piece = board[fromRow]?.[fromCol];
  if (!piece || piece.camp !== turn) return null;

  // 若当前全盘仅剩唯一合法着法（无其他着法可换），不再弹出防误触拦截
  if (getAllLegalMoves(board, turn).length <= 1) return null;

  const enemy: Camp = turn === 'red' ? 'black' : 'red';
  const moveNotation = formatChineseMove(board, fromRow, fromCol, toRow, toCol);
  const intendedArrowIccs = coordsToIccs(fromRow, fromCol, toRow, toCol);
  const { nextBoard, captured } = applyMoveOnBoard(board, fromRow, fromCol, toRow, toCol);

  // 若本步走完直接将死对方，当然无需拦截
  const enemyAllMoves = getAllLegalMoves(nextBoard, enemy);
  if (enemyAllMoves.length === 0) return null;

  // 辅助：为当前棋子挑选最多 2 步更安全的替代走法
  const pickSafeAlternatives = (): string[] => {
    const legals = getLegalMovesForSquare(board, fromRow, fromCol);
    const out: string[] = [];
    for (const m of legals) {
      if (m.toRow === toRow && m.toCol === toCol) continue;
      const sim = applyMoveOnBoard(board, fromRow, fromCol, m.toRow, m.toCol);
      const att = getAttackersOnSquare(sim.nextBoard, m.toRow, m.toCol, enemy);
      const def = getAttackersOnSquare(sim.nextBoard, m.toRow, m.toCol, turn);
      const safeSquare =
        att.length === 0 || (def.length > 0 && att[0].value >= getPieceTacticalValue(piece));
      if (!safeSquare) continue;
      // 避免推荐仍被一步杀的走法
      const oppCheckingMate = getAllLegalMoves(sim.nextBoard, enemy).some((em) => {
        const afterEm = applyMoveOnBoard(
          sim.nextBoard,
          em.fromRow,
          em.fromCol,
          em.toRow,
          em.toCol
        ).nextBoard;
        return isCampInCheck(afterEm, turn) && getAllLegalMoves(afterEm, turn).length === 0;
      });
      if (oppCheckingMate) continue;
      out.push(formatChineseMove(board, fromRow, fromCol, m.toRow, m.toCol));
      if (out.length >= 2) break;
    }
    return out;
  };

  // 1) 将帅险招检测：检查走完后对手是否有一击绝杀
  for (const em of enemyAllMoves) {
    const { nextBoard: afterEnemyCheck } = applyMoveOnBoard(
      nextBoard,
      em.fromRow,
      em.fromCol,
      em.toRow,
      em.toCol
    );
    if (!isCampInCheck(afterEnemyCheck, turn)) continue;
    const myReplies = getAllLegalMoves(afterEnemyCheck, turn);
    if (myReplies.length === 0) {
      const killerPiece = nextBoard[em.fromRow]?.[em.fromCol];
      const killerLabel = killerPiece ? PIECE_DISPLAY_NAME[killerPiece.type] : '敌子';
      const killerNotation = formatChineseMove(
        nextBoard,
        em.fromRow,
        em.fromCol,
        em.toRow,
        em.toCol
      );
      const isSharp = coachPersona === 'sharp';
      return {
        riskKind: 'king-danger',
        headline: isSharp ? '等等，这步走完老将要没命啦！' : '将帅险招：防对手一步绝杀',
        reason: `走「${moveNotation}」后，对手可借${killerLabel}走「${killerNotation}」直接绝杀（盘面红虚线已标出）。`,
        pieceLabel: PIECE_DISPLAY_NAME[piece.type],
        moveNotation,
        threatArrowIccs: coordsToIccs(em.fromRow, em.fromCol, em.toRow, em.toCol),
        intendedArrowIccs,
        safeSuggestions: pickSafeAlternatives(),
      };
    }
  }

  // 若直接动将/帅，且落点会立即遭到敌方照将并只剩 <= 1 步应着，给出险招提示
  if (piece.type === 'general') {
    for (const em of enemyAllMoves) {
      const { nextBoard: afterEnemyCheck } = applyMoveOnBoard(
        nextBoard,
        em.fromRow,
        em.fromCol,
        em.toRow,
        em.toCol
      );
      if (!isCampInCheck(afterEnemyCheck, turn)) continue;
      const myReplies = getAllLegalMoves(afterEnemyCheck, turn);
      if (myReplies.length <= 1) {
        const killerPiece = nextBoard[em.fromRow]?.[em.fromCol];
        const killerLabel = killerPiece ? PIECE_DISPLAY_NAME[killerPiece.type] : '敌子';
        const killerNotation = formatChineseMove(
          nextBoard,
          em.fromRow,
          em.fromCol,
          em.toRow,
          em.toCol
        );
        return {
          riskKind: 'king-danger',
          headline: '将帅险招：出宫恐遭紧逼',
          reason: `走「${moveNotation}」后，对手${killerLabel}「${killerNotation}」照将仅余唯一应手，极易陷入被动。`,
          pieceLabel: PIECE_DISPLAY_NAME[piece.type],
          moveNotation,
          threatArrowIccs: coordsToIccs(em.fromRow, em.fromCol, em.toRow, em.toCol),
          intendedArrowIccs,
          safeSuggestions: pickSafeAlternatives(),
        };
      }
    }
  }

  // 2) 大子白送检测（车、马、炮）
  if (piece.type === 'rook' || piece.type === 'horse' || piece.type === 'cannon') {
    const pseudoAttackers = getAttackersOnSquare(nextBoard, toRow, toCol, enemy);
    // 过滤出真正合法可吃子的敌方攻击者（排除被牵制不能动的伪攻击）
    const legalAttackers = pseudoAttackers.filter((a) =>
      getLegalMovesForSquare(nextBoard, a.row, a.col).some(
        (m) => m.toRow === toRow && m.toCol === toCol
      )
    );
    if (legalAttackers.length > 0) {
      const myVal = getPieceTacticalValue(piece);
      const capVal = captured ? getPieceTacticalValue(captured) : 0;
      const defenders = getAttackersOnSquare(nextBoard, toRow, toCol, turn);
      const primaryAttacker = legalAttackers[0];
      const netLoss =
        defenders.length === 0 ? myVal - capVal : myVal - primaryAttacker.value - capVal;

      if (netLoss >= 350) {
        const myName = PIECE_DISPLAY_NAME[piece.type];
        const attackerName = PIECE_DISPLAY_NAME[primaryAttacker.piece.type];
        const isSharp = coachPersona === 'sharp';
        const headline =
          defenders.length === 0
            ? isSharp
              ? `手滑了吧？这步等于白送${myName}！`
              : `大子送吃提醒：${myName}恐白送`
            : isSharp
              ? `这笔买卖血亏，拿${myName}去换对方${attackerName}？`
              : `子力亏损提醒：${myName}落点吃亏`;

        const reason =
          defenders.length === 0
            ? `走「${moveNotation}」后此格无己方根子保护，对手${attackerName}可直接白吃（红虚线已标出）。`
            : `走「${moveNotation}」落入对手${attackerName}火力，即使兑子也净亏约 ${(netLoss / 100).toFixed(1)} 兵。`;

        return {
          riskKind: 'major-hang',
          headline,
          reason,
          pieceLabel: myName,
          moveNotation,
          threatArrowIccs: coordsToIccs(primaryAttacker.row, primaryAttacker.col, toRow, toCol),
          intendedArrowIccs,
          safeSuggestions: pickSafeAlternatives(),
        };
      }
    }
  }

  return null;
}
