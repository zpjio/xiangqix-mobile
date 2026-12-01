import { Camp, EngineEvaluation, Piece, PieceType } from '../types/xiangqi';
import {
  applyMoveOnBoard,
  BoardMatrix,
  formatChineseMove,
  getLegalMovesForSquare,
  iccsToCoords,
  isCampInCheck,
  parseFen,
  PIECE_LABELS,
} from '../rules/xiangqiRules';
import { detectTacticalMotifs } from './tacticalMotifs';
import { analyzeBoardTactics } from './tacticalRadar';

export interface NullMoveThreatInfo {
  bestMoveIccs: string | null;
  bestMoveNotation: string | null;
  scoreCp: number;
  mateIn?: number | null;
}

export interface ExplainBestMoveInput {
  fen: string;
  evaluation: EngineEvaluation;
  /** 可选：对翻转行棋方后的局面做空着探测得到的真实敌方威胁 */
  nullMoveThreat?: NullMoveThreatInfo | null;
}

export interface BestMoveExplanation {
  /** 1-2 个核心标签，如 ['强制绝杀'] / ['唯一正着', '净得一车'] */
  tags: string[];
  /** 1-2 句凝练中文原理解说 */
  headline: string;
  /** 次优对比或延伸提示 */
  detail?: string;
  /** 主变中文记谱（最多 6 手） */
  pvNotation: string[];
  /** 主变 ICCS（最多 6 手） */
  pvIccs: string[];
  kind: 'mate' | 'tactic' | 'material-gain' | 'defense' | 'unique' | 'positional';
}

const PIECE_VAL: Record<PieceType, number> = {
  general: 10000,
  rook: 900,
  cannon: 450,
  horse: 420,
  advisor: 200,
  elephant: 200,
  pawn: 120,
};

const PIECE_CN: Record<PieceType, string> = {
  general: '将帅',
  rook: '车',
  cannon: '炮',
  horse: '马',
  advisor: '士',
  elephant: '象',
  pawn: '兵',
};

function sideScore(scoreCpRed: number, camp: Camp): number {
  return camp === 'red' ? scoreCpRed : -scoreCpRed;
}

function summarizeLostPieces(pieces: Piece[]): string {
  if (pieces.length === 0) return '';
  const sorted = [...pieces].sort((a, b) => PIECE_VAL[b.type] - PIECE_VAL[a.type]);
  return PIECE_CN[sorted[0].type];
}

function describePositionalIdea(boardBefore: BoardMatrix, moveIccs: string, camp: Camp): string {
  const coords = iccsToCoords(moveIccs);
  if (!coords) return '出子抢占要道，保持盘面先手';
  const piece = boardBefore[coords.fromRow]?.[coords.fromCol];
  if (!piece) return '出子抢占要道，保持盘面先手';

  const enemyHalf = camp === 'red' ? coords.toRow <= 4 : coords.toRow >= 5;
  const wasEnemyHalf = camp === 'red' ? coords.fromRow <= 4 : coords.fromRow >= 5;
  const isRibCol = coords.toCol === 3 || coords.toCol === 5;
  const isCenterCol = coords.toCol === 4;

  switch (piece.type) {
    case 'rook':
      if (isRibCol) return '平车占肋，控制九宫要道并限制对方士象联动';
      if (enemyHalf && !wasEnemyHalf) return '车过河口压境，争夺兵林线与横线控制权';
      if (coords.fromRow === (camp === 'red' ? 9 : 0) && coords.toRow !== coords.fromRow) {
        return '迅速出车抢占竖线要道，扩大子力机动性';
      }
      return '调车占线，维持主动并策应其他子力配合';
    case 'horse':
      if (enemyHalf && !wasEnemyHalf) return '跃马过河盘旋，控制关键格位并酝酿攻势';
      if (coords.toCol >= 2 && coords.toCol <= 6) return '正马挺进中路，兼顾护兵与后续跃进';
      return '灵活调马避开牵制，改善子力位置';
    case 'cannon':
      if (isCenterCol) return '架中炮瞄准中路，施加持久牵制与中路压力';
      if (enemyHalf) return '进炮封锁对方子力通道，配合车马施压';
      return '调炮寻隙，兼顾防守与暗伏反击线路';
    case 'advisor':
    case 'elephant':
      return '补强士象防线，稳固九宫中路并消除后顾之忧';
    case 'pawn':
      if (enemyHalf && !wasEnemyHalf) return '挺兵过河，拓宽攻势空间并压迫对方阵型';
      if (enemyHalf) return '借过河兵逼近九宫，配合大子形成联动';
      return '挺兵活通马路，改善己方子力伸展空间';
    case 'general':
      return '调整将帅位置，避开对方牵制并配合助攻/解围';
  }
}

function applyIccs(board: BoardMatrix, iccs: string) {
  const c = iccsToCoords(iccs);
  if (!c) return null;
  if (!board[c.fromRow]?.[c.fromCol]) return null;
  return applyMoveOnBoard(board, c.fromRow, c.fromCol, c.toRow, c.toCol);
}

function formatIccs(board: BoardMatrix, iccs: string): string | null {
  const c = iccsToCoords(iccs);
  if (!c) return null;
  if (!board[c.fromRow]?.[c.fromCol]) return null;
  return formatChineseMove(board, c.fromRow, c.fromCol, c.toRow, c.toCol);
}

/**
 * 离线纯算法「最佳招法原理解释器」（0 延迟、DOM-free）。
 * 结合：绝杀检测 + PV 净子力推演 + 战术母题 + 防守解危 + 次优分差对比 + 位置几何特征。
 */
export function explainBestMove(input: ExplainBestMoveInput): BestMoveExplanation | null {
  const { fen, evaluation, nullMoveThreat } = input;
  const pv0 = evaluation.pvs[0];
  const bestIccs = evaluation.bestMoveIccs || pv0?.movesIccs[0] || null;
  if (!bestIccs) return null;

  const { board: boardBefore, turn } = parseFen(fen);
  const coords = iccsToCoords(bestIccs);
  if (!coords) return null;

  const bestNotation =
    evaluation.bestMoveNotation ||
    pv0?.movesNotation[0] ||
    formatIccs(boardBefore, bestIccs) ||
    bestIccs;

  const pvIccs = (pv0?.movesIccs && pv0.movesIccs.length > 0 ? pv0.movesIccs : [bestIccs]).slice(0, 6);
  const pvNotation: string[] = [];
  if (pv0?.movesNotation && pv0.movesNotation.length >= pvIccs.length) {
    pvNotation.push(...pv0.movesNotation.slice(0, 6));
  } else {
    let cur = boardBefore;
    for (const m of pvIccs) {
      const notation = formatIccs(cur, m);
      if (notation) pvNotation.push(notation);
      const next = applyIccs(cur, m);
      if (!next) break;
      cur = next.nextBoard;
    }
  }

  // 1. 沿主变 PV0 推演净子力得失
  let simBoard = boardBefore;
  let simTurn: Camp = turn;
  let myCapturedVal = 0;
  let oppCapturedVal = 0;
  const oppLostPieces: Piece[] = [];
  const myLostPieces: Piece[] = [];
  let firstCaptured: Piece | null = null;
  let checksByMe = 0;

  for (let i = 0; i < pvIccs.length; i++) {
    const step = applyIccs(simBoard, pvIccs[i]);
    if (!step) break;
    if (step.captured) {
      if (i === 0) firstCaptured = step.captured;
      if (simTurn === turn) {
        myCapturedVal += PIECE_VAL[step.captured.type];
        oppLostPieces.push(step.captured);
      } else {
        oppCapturedVal += PIECE_VAL[step.captured.type];
        myLostPieces.push(step.captured);
      }
    }
    const oppCamp: Camp = simTurn === 'red' ? 'black' : 'red';
    if (simTurn === turn && isCampInCheck(step.nextBoard, oppCamp)) {
      checksByMe++;
    }
    simBoard = step.nextBoard;
    simTurn = oppCamp;
  }

  const netMaterialGain = myCapturedVal - oppCapturedVal;
  const firstStep = applyIccs(boardBefore, bestIccs);
  const boardAfter = firstStep?.nextBoard || boardBefore;
  const movedPiece = boardBefore[coords.fromRow]?.[coords.fromCol];
  const motifs = detectTacticalMotifs(fen, bestIccs);
  const topMotif = motifs[0] || null;

  // 2. 次优对比（唯一正着判定）
  const pv1 = evaluation.pvs[1];
  const score0Side = sideScore(pv0 ? pv0.scoreCp : evaluation.scoreCp, turn);
  const score1Side = pv1 ? sideScore(pv1.scoreCp, turn) : null;
  const gapToSecond = score1Side !== null ? score0Side - score1Side : 0;
  const isUnique = pv1 != null && gapToSecond >= 150;

  let altDetail: string | undefined;
  if (isUnique && pv1) {
    const altMove = pv1.movesNotation[0] || pv1.movesIccs[0];
    const altReply = pv1.movesNotation[1];
    if (altMove && altReply) {
      altDetail = `若改走「${altMove}」，对方可「${altReply}」反击，优势将缩水约 ${(gapToSecond / 100).toFixed(1)} 兵`;
    } else if (altMove) {
      altDetail = `次优着「${altMove}」明显逊色（相差约 ${(gapToSecond / 100).toFixed(1)} 兵）`;
    }
  }

  // 3. 优先级 1：绝杀 / 逼杀
  if (evaluation.mateIn != null && evaluation.mateIn > 0 && score0Side > 0) {
    const tags = ['强制绝杀'];
    if (topMotif) tags.push(topMotif.name);
    const motifText = topMotif ? `，借「${topMotif.name}」直取九宫` : '';
    return {
      tags: tags.slice(0, 2),
      headline: `「${bestNotation}」形成 ${evaluation.mateIn} 步强制绝杀${motifText}，对手无解。`,
      detail: altDetail,
      pvNotation,
      pvIccs,
      kind: 'mate',
    };
  }

  // 4. 优先级 2：战术母题 + 得子 / 攻杀
  if (topMotif) {
    const tags = [topMotif.name];
    if (netMaterialGain >= 280) {
      const gainedName = summarizeLostPieces(oppLostPieces);
      if (gainedName) tags.push(`净得${gainedName}`);
    } else if (isUnique) {
      tags.push('唯一正着');
    }
    const materialSuffix =
      netMaterialGain >= 280
        ? `，后续变化可净赚子力（约 +${(netMaterialGain / 100).toFixed(1)} 兵）`
        : checksByMe >= 2
          ? '，连将夺势令对方疲于应命'
          : '';
    return {
      tags: tags.slice(0, 2),
      headline: `「${bestNotation}」${topMotif.summary}${materialSuffix}。`,
      detail: altDetail,
      pvNotation,
      pvIccs,
      kind: 'tactic',
    };
  }

  // 5. 优先级 3：PV 推演显著净得子力
  if (netMaterialGain >= 280 && oppLostPieces.length > 0) {
    const gainedName = summarizeLostPieces(oppLostPieces);
    const tags = [gainedName ? `净得${gainedName}` : '战术得子'];
    if (isUnique) tags.push('唯一正着');
    const isDelayedGain = !firstCaptured || PIECE_VAL[firstCaptured.type] < netMaterialGain - 120;
    const headline = isDelayedGain
      ? `「${bestNotation}」看似平缓实则暗藏先手，沿主变强制推进后可净得${gainedName || '大子'}（约 +${(netMaterialGain / 100).toFixed(1)} 兵）。`
      : `「${bestNotation}」果断得子，兑子清算后净赚${gainedName || '子力'}（约 +${(netMaterialGain / 100).toFixed(1)} 兵）。`;
    return {
      tags: tags.slice(0, 2),
      headline,
      detail: altDetail,
      pvNotation,
      pvIccs,
      kind: 'material-gain',
    };
  }

  // 6. 优先级 4：防守解围 / 化解杀招或保子
  const inCheckBefore = isCampInCheck(boardBefore, turn);
  if (inCheckBefore) {
    const tags = ['稳健应将'];
    if (isUnique) tags.push('唯一解着');
    return {
      tags,
      headline: `「${bestNotation}」妥善化解当前将军并保住阵型，避免被对方连续借将夺势。`,
      detail: altDetail,
      pvNotation,
      pvIccs,
      kind: 'defense',
    };
  }

  // 检查是否化解了对方空着威胁或拯救受攻大子
  const threatIccs = nullMoveThreat?.bestMoveIccs || evaluation.threatMoveIccs;
  const threatNotation = nullMoveThreat?.bestMoveNotation || evaluation.threatMoveNotation;
  if (threatIccs && threatNotation) {
    const threatCoords = iccsToCoords(threatIccs);
    const oppCamp: Camp = turn === 'red' ? 'black' : 'red';
    let threatResolved = false;
    if (threatCoords) {
      const oppPieceAfter = boardAfter[threatCoords.fromRow]?.[threatCoords.fromCol];
      if (!oppPieceAfter || oppPieceAfter.camp !== oppCamp) {
        threatResolved = true;
      } else {
        const oppLegalAfter = getLegalMovesForSquare(boardAfter, threatCoords.fromRow, threatCoords.fromCol);
        const stillLegal = oppLegalAfter.some(
          (sq) => sq.toRow === threatCoords.toRow && sq.toCol === threatCoords.toCol
        );
        if (!stillLegal) threatResolved = true;
      }
    }
    const threatIsFatal = nullMoveThreat?.mateIn != null && nullMoveThreat.mateIn > 0;
    if (threatResolved || threatIsFatal) {
      const tags = [threatIsFatal ? '化解杀危' : '先手防患'];
      if (isUnique) tags.push('唯一正着');
      return {
        tags: tags.slice(0, 2),
        headline: `「${bestNotation}」精准化解对方「${threatNotation}」的${threatIsFatal ? '杀棋威胁' : '凶悍进攻'}，稳住局面。`,
        detail: altDetail,
        pvNotation,
        pvIccs,
        kind: 'defense',
      };
    }
  }

  // 检查是否拯救了己方受攻大子
  const radarBefore = analyzeBoardTactics(boardBefore, turn, null, []);
  const wasThreatened = radarBefore.threatenedSquares.some(
    (t) => t.row === coords.fromRow && t.col === coords.fromCol && PIECE_VAL[t.piece.type] >= 400
  );
  if (wasThreatened && movedPiece) {
    const radarAfter = analyzeBoardTactics(boardAfter, turn, null, []);
    const stillThreatened = radarAfter.threatenedSquares.some(
      (t) => t.row === coords.toRow && t.col === coords.toCol
    );
    if (!stillThreatened) {
      const pieceLabel = PIECE_LABELS[movedPiece.camp][movedPiece.type];
      const tags = ['先手脱险'];
      if (isUnique) tags.push('唯一正着');
      return {
        tags,
        headline: `「${bestNotation}」及时将受攻的「${pieceLabel}」移至安全要位，化解丢子危机并保持反击余地。`,
        detail: altDetail,
        pvNotation,
        pvIccs,
        kind: 'defense',
      };
    }
  }

  // 7. 优先级 5：唯一正着（高分差）
  if (isUnique) {
    const posIdea = describePositionalIdea(boardBefore, bestIccs, turn);
    return {
      tags: ['唯一正着'],
      headline: `「${bestNotation}」为当前局面关键正着，${posIdea}。`,
      detail: altDetail,
      pvNotation,
      pvIccs,
      kind: 'unique',
    };
  }

  // 8. 优先级 6：位置性战略优选
  const posIdea = describePositionalIdea(boardBefore, bestIccs, turn);
  const stanceTag =
    score0Side >= 180
      ? '扩优推进'
      : score0Side <= -180
        ? '顽强守势'
        : '先手优选';
  return {
    tags: [stanceTag],
    headline: `「${bestNotation}」${posIdea}。`,
    detail:
      pvNotation.length >= 2
        ? `推荐主变：${pvNotation.slice(0, 4).join(' → ')}`
        : undefined,
    pvNotation,
    pvIccs,
    kind: 'positional',
  };
}
