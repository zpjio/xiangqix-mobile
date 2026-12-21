import {
  Camp,
  GameEndState,
  MoveRepetitionTag,
  Piece,
  PieceType,
  RepetitionActionType,
} from '../types/xiangqi';
import { BoardMatrix, serializeFen } from './board';
import {
  applyMoveOnBoard,
  getAllLegalMoves,
  generatePseudoMovesForPiece,
  isCampInCheck,
} from './movegen';

const AXF_PIECE_WEIGHTS: Record<PieceType, number> = {
  general: 10000,
  rook: 900,
  cannon: 450,
  horse: 420,
  advisor: 200,
  elephant: 200,
  pawn: 100,
};

function getAxfPieceValue(p: Piece): number {
  if (p.type === 'pawn') {
    const crossed = p.camp === 'red' ? p.row <= 4 : p.row >= 5;
    return crossed ? 200 : 100;
  }
  return AXF_PIECE_WEIGHTS[p.type];
}

function canPieceLegallyAttackSquare(
  board: BoardMatrix,
  attRow: number,
  attCol: number,
  targetRow: number,
  targetCol: number
): boolean {
  const piece = board[attRow][attCol];
  if (!piece) return false;
  const pseudo = generatePseudoMovesForPiece(board, attRow, attCol);
  if (!pseudo.some((m) => m.toRow === targetRow && m.toCol === targetCol)) return false;
  const { nextBoard } = applyMoveOnBoard(board, attRow, attCol, targetRow, targetCol);
  return !isCampInCheck(nextBoard, piece.camp);
}

function isTargetProtectedByCamp(
  boardAfterCapture: BoardMatrix,
  defenderCamp: Camp,
  sqRow: number,
  sqCol: number
): boolean {
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = boardAfterCapture[r][c];
      if (!p || p.camp !== defenderCamp) continue;
      if (canPieceLegallyAttackSquare(boardAfterCapture, r, c, sqRow, sqCol)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * 亚象联（AXF）单步战术性质分类：
 * - 'check': 照将
 * - 'chase': 真捉（排除将帅捉、未过河兵卒捉、同型主动兑子以及无赚受护兑子）
 * - 'idle' : 闲着 / 兑子
 */
export function classifyMoveRepetitionAction(
  boardBefore: BoardMatrix,
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number,
  boardAfter: BoardMatrix
): { action: RepetitionActionType; chasedKeys: string[] } {
  const moving = boardBefore[fromRow][fromCol];
  if (!moving) return { action: 'idle', chasedKeys: [] };

  const oppCamp: Camp = moving.camp === 'red' ? 'black' : 'red';
  if (isCampInCheck(boardAfter, oppCamp)) {
    return { action: 'check', chasedKeys: [] };
  }

  const chasedKeys: string[] = [];

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const att = boardAfter[r][c];
      if (!att || att.camp !== moving.camp) continue;
      // 亚象联规则：将/帅及未过河兵/卒捉子不作“捉”论
      if (att.type === 'general') continue;
      if (att.type === 'pawn') {
        const crossed = att.camp === 'red' ? r <= 4 : r >= 5;
        if (!crossed) continue;
      }

      const isMovedAttacker = r === toRow && c === toCol;
      const targets = generatePseudoMovesForPiece(boardAfter, r, c);

      for (const t of targets) {
        const tgt = boardAfter[t.toRow][t.toCol];
        if (!tgt || tgt.camp !== oppCamp) continue;
        if (tgt.type === 'general') continue;
        // 未过河兵卒不算被真捉
        if (tgt.type === 'pawn') {
          const tgtCrossed = tgt.camp === 'red' ? tgt.row <= 4 : tgt.row >= 5;
          if (!tgtCrossed) continue;
        }

        // 本步走子方刚形成的合法攻击（自身到达或闪击打开路线）
        if (!canPieceLegallyAttackSquare(boardAfter, r, c, t.toRow, t.toCol)) continue;
        if (!isMovedAttacker && canPieceLegallyAttackSquare(boardBefore, r, c, t.toRow, t.toCol)) {
          continue;
        }

        // 若是同兵种主动面对面互吃（如车对车、炮对炮、马对马），属“兑”非“捉”
        if (
          att.type === tgt.type &&
          (att.type === 'rook' || att.type === 'cannon' || att.type === 'horse') &&
          canPieceLegallyAttackSquare(boardAfter, t.toRow, t.toCol, r, c)
        ) {
          continue;
        }

        // 模拟己方吃掉目标后，对方能否合法反吃
        const { nextBoard: afterCap } = applyMoveOnBoard(boardAfter, r, c, t.toRow, t.toCol);
        const protectedTarget = isTargetProtectedByCamp(afterCap, oppCamp, t.toRow, t.toCol);

        if (!protectedTarget) {
          if (!chasedKeys.includes(tgt.id)) chasedKeys.push(tgt.id);
        } else {
          const gain = getAxfPieceValue(tgt) - getAxfPieceValue(att);
          if (gain >= 200) {
            if (!chasedKeys.includes(tgt.id)) chasedKeys.push(tgt.id);
          }
        }
      }
    }
  }

  if (chasedKeys.length > 0) {
    return { action: 'chase', chasedKeys };
  }
  return { action: 'idle', chasedKeys: [] };
}

type SideCycleVerdict = 'perpetual-check' | 'perpetual-chase' | 'perpetual-combined' | 'permitted';

function evaluateSideCycleVerdict(sideTags: MoveRepetitionTag[]): SideCycleVerdict {
  if (sideTags.length === 0) return 'permitted';
  const allCheck = sideTags.every((t) => t.action === 'check');
  if (allCheck) return 'perpetual-check';

  const allChase = sideTags.every((t) => t.action === 'chase');
  if (allChase) {
    // 若循环步中每步皆捉子（允许交替换子或连捉同子），判定为长捉
    return 'perpetual-chase';
  }

  const allCheckOrChase = sideTags.every((t) => t.action === 'check' || t.action === 'chase');
  if (allCheckOrChase) {
    return 'perpetual-combined';
  }

  return 'permitted';
}

const VERDICT_LABEL: Record<Exclude<SideCycleVerdict, 'permitted'>, string> = {
  'perpetual-check': '长将',
  'perpetual-chase': '长捉',
  'perpetual-combined': '一将一捉',
};

export function adjudicateCycleRepetition(tags: MoveRepetitionTag[]): GameEndState | null {
  if (tags.length < 5) return null;
  const last = tags[tags.length - 1];
  const occIndices: number[] = [];
  for (let i = 0; i < tags.length; i++) {
    if (tags[i].posKey === last.posKey) occIndices.push(i);
  }
  if (occIndices.length < 3) return null;

  const firstOccIdx = occIndices[occIndices.length - 3];
  const cycleSlice = tags.slice(firstOccIdx + 1);
  if (cycleSlice.length < 4) return null;

  const redVerdict = evaluateSideCycleVerdict(cycleSlice.filter((t) => t.camp === 'red'));
  const blackVerdict = evaluateSideCycleVerdict(cycleSlice.filter((t) => t.camp === 'black'));

  const redFouls = redVerdict !== 'permitted';
  const blackFouls = blackVerdict !== 'permitted';

  if (redFouls && !blackFouls) {
    return {
      winner: 'black',
      reason: redVerdict,
      label: '黑方胜',
      detail: `红方「${VERDICT_LABEL[redVerdict]}」三次循环违例，依亚象联棋规判负`,
    };
  }
  if (blackFouls && !redFouls) {
    return {
      winner: 'red',
      reason: blackVerdict,
      label: '红方胜',
      detail: `黑方「${VERDICT_LABEL[blackVerdict]}」三次循环违例，依亚象联棋规判负`,
    };
  }
  if (redFouls && blackFouls) {
    return {
      winner: 'draw',
      reason: 'draw-repetition',
      label: '和棋',
      detail: `双方「${VERDICT_LABEL[redVerdict]}对${VERDICT_LABEL[blackVerdict]}」三次循环不变，依规判和`,
    };
  }

  return {
    winner: 'draw',
    reason: 'draw-repetition',
    label: '和棋',
    detail: '双方三次重复同一局面且均无禁止着法，依亚象联棋规不变作和',
  };
}

export interface FoulWarningInfo {
  level: 'warn' | 'loss';
  label: string;
}

export function getPreMoveFoulWarnings(
  board: BoardMatrix,
  turn: Camp,
  historyTags: MoveRepetitionTag[],
  fromRow: number,
  fromCol: number,
  legalTargets: { toRow: number; toCol: number }[]
): Map<string, FoulWarningInfo> {
  const map = new Map<string, FoulWarningInfo>();
  if (historyTags.length < 2 || legalTargets.length === 0) return map;

  const oppTurn: Camp = turn === 'red' ? 'black' : 'red';

  for (const t of legalTargets) {
    const { nextBoard } = applyMoveOnBoard(board, fromRow, fromCol, t.toRow, t.toCol);
    const nextFenBoard = serializeFen(nextBoard, oppTurn, 0, 1).split(' ').slice(0, 2).join(' ');
    const actionInfo = classifyMoveRepetitionAction(board, fromRow, fromCol, t.toRow, t.toCol, nextBoard);
    if (actionInfo.action === 'idle') continue;

    const simTag: MoveRepetitionTag = {
      camp: turn,
      posKey: nextFenBoard,
      action: actionInfo.action,
      chasedKeys: actionInfo.chasedKeys,
    };
    const nextTags = [...historyTags, simTag];
    const verdict = adjudicateCycleRepetition(nextTags);

    if (verdict && verdict.winner === oppTurn) {
      const kind = actionInfo.action === 'check' ? '长将' : '长捉';
      map.set(`${t.toRow},${t.toCol}`, {
        level: 'loss',
        label: `违例判负（${kind}）`,
      });
      continue;
    }

    // 检查是否已达到第 2 次循环同形且存在持续捉/将风险
    const prevIdx = historyTags.findIndex((h) => h.posKey === nextFenBoard);
    if (prevIdx >= 0) {
      const slice = nextTags.slice(prevIdx + 1).filter((x) => x.camp === turn);
      if (slice.length > 0 && slice.every((x) => x.action !== 'idle')) {
        map.set(`${t.toRow},${t.toCol}`, {
          level: 'warn',
          label: actionInfo.action === 'check' ? '连将预警（再重复将判负）' : '连捉预警（再重复将判负）',
        });
      }
    }
  }

  return map;
}

export function hasTurnFoulRisk(
  board: BoardMatrix,
  turn: Camp,
  historyTags: MoveRepetitionTag[]
): FoulWarningInfo | null {
  if (historyTags.length < 3) return null;
  const all = getAllLegalMoves(board, turn);
  let warnHit: FoulWarningInfo | null = null;
  for (const m of all) {
    const res = getPreMoveFoulWarnings(board, turn, historyTags, m.fromRow, m.fromCol, [{ toRow: m.toRow, toCol: m.toCol }]);
    const info = res.get(`${m.toRow},${m.toCol}`);
    if (info) {
      if (info.level === 'loss') return info;
      warnHit = info;
    }
  }
  return warnHit;
}
