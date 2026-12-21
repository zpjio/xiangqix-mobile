import { Camp, CoachPersona, MoveRecord, Piece } from '../types/xiangqi';
import {
  BoardMatrix,
  findGeneral,
  isCampInCheck,
} from '../rules/xiangqiRules';
import type { CoachCommentary } from './tacticalOverlay';
import {
  PIECE_DISPLAY_NAME,
  canPiecePseudoAttack,
  getAttackersOnSquare,
  getPieceTacticalValue,
} from './tacticalOverlay';

/**
 * 统计落子方这一步在落子后同时攻击了敌方多少个有价值子力（用于识别「捉双」）
 */
function countForkTargets(boardAfter: BoardMatrix, camp: Camp, toRow: number, toCol: number): Piece[] {
  const moving = boardAfter[toRow][toCol];
  if (!moving) return [];
  const enemy: Camp = camp === 'red' ? 'black' : 'red';
  const myVal = getPieceTacticalValue(moving);
  const targets: Piece[] = [];

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const t = boardAfter[r][c];
      if (!t || t.camp !== enemy || t.type === 'general') continue;
      if (!canPiecePseudoAttack(boardAfter, toRow, toCol, moving, r, c)) continue;
      const tVal = getPieceTacticalValue(t);
      const defenders = getAttackersOnSquare(boardAfter, r, c, enemy);
      if (defenders.length === 0 || tVal > myVal) {
        targets.push(t);
      }
    }
  }
  return targets;
}

/**
 * 检查是否形成马后炮或重炮杀势
 */
function detectSpecialTactic(boardAfter: BoardMatrix, camp: Camp, toRow: number, toCol: number): string | null {
  const moving = boardAfter[toRow][toCol];
  if (!moving) return null;
  const enemy: Camp = camp === 'red' ? 'black' : 'red';
  const enemyKing = findGeneral(boardAfter, enemy);
  if (!enemyKing) return null;

  if (moving.type === 'cannon' && isCampInCheck(boardAfter, enemy)) {
    const dr = enemyKing.row - toRow;
    const dc = enemyKing.col - toCol;
    if (dr === 0 || dc === 0) {
      const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
      const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;
      let r = toRow + stepR;
      let c = toCol + stepC;
      let screenPiece: Piece | null = null;
      let screenCount = 0;
      while (r !== enemyKing.row || c !== enemyKing.col) {
        const mid = boardAfter[r][c];
        if (mid) {
          screenCount++;
          screenPiece = mid;
        }
        r += stepR;
        c += stepC;
      }
      if (screenCount === 1 && screenPiece && screenPiece.camp === camp) {
        if (screenPiece.type === 'horse') return '马后炮';
        if (screenPiece.type === 'cannon') return '重炮将军';
      }
    }
  }
  return null;
}

/**
 * 本地规则 + 拟人双语态白话教练生成器（<5ms）
 */
export function generateCoachComment(params: {
  boardBefore: BoardMatrix;
  boardAfter: BoardMatrix;
  move: MoveRecord;
  humanCamp: Camp;
  isAiMode: boolean;
  persona: CoachPersona;
  deltaCp?: number;
  isMate?: boolean;
}): CoachCommentary | null {
  const { boardBefore, boardAfter, move, humanCamp, isAiMode, persona, deltaCp, isMate } = params;
  if (persona === 'off') return null;

  const isSharp = persona === 'sharp';
  const isHumanMove = !isAiMode || move.camp === humanCamp;
  const camp = move.camp;
  const enemy: Camp = camp === 'red' ? 'black' : 'red';
  const movingPiece = boardAfter[move.toRow][move.toCol];

  // 1. 绝杀时刻
  if (isMate) {
    return {
      id: Date.now(),
      tag: '绝杀定音',
      tone: 'praise',
      headline: isHumanMove
        ? isSharp
          ? '漂亮！一剑封喉直接送对面回老家！'
          : '妙手绝杀，棋局已然尘埃落定。'
        : isSharp
        ? '完蛋，防线被彻底打穿了，下把稳着点！'
        : '对手杀势已成，不妨复盘查看关键转折点。',
      detail: `${move.notation} 锁定胜局，敌方老将无路可逃。`,
    };
  }

  // 2. 非人类落子：只点评高危动作或精彩压迫，避免每步抢话
  if (!isHumanMove) {
    if (move.isCheck) {
      return {
        id: Date.now(),
        tag: '防线警报',
        tone: 'warn',
        headline: isSharp ? '对面直接叫将了！快保护好老帅！' : '敌方施以将军，须优先解围应将。',
        detail: `对手走出 ${move.notation}，当前只能垫子、吃掉进攻子或躲避老帅。`,
      };
    }
    const oppForks = countForkTargets(boardAfter, camp, move.toRow, move.toCol);
    if (oppForks.length >= 2) {
      return {
        id: Date.now(),
        tag: '捉双危机',
        tone: 'warn',
        headline: isSharp
          ? `小心！对面一招${PIECE_DISPLAY_NAME[movingPiece?.type ?? 'rook']}同时盯上你俩大子了！`
          : `注意防范：敌方 ${move.notation} 形成双吃威胁。`,
        detail: `先救价值更高的 ${PIECE_DISPLAY_NAME[oppForks[0].type]}，或者反击将军抢先手！`,
      };
    }
    return null;
  }

  // 3. 人类落子：检测特殊杀招 / 捉双 / 送子 / 白吃 / 引擎大幅波动
  const specialTactic = detectSpecialTactic(boardAfter, camp, move.toRow, move.toCol);
  if (specialTactic) {
    return {
      id: Date.now(),
      tag: specialTactic,
      tone: 'praise',
      headline: isSharp
        ? `哇塞，${specialTactic}都给你摆出来了，对面头皮要发麻了！`
        : `经典「${specialTactic}」出手，攻势如潮。`,
      detail: `${move.notation} 利用精妙配合直接威胁九宫。`,
    };
  }

  // 检查是否送子（落子后被更低价值或无根白吃）
  if (movingPiece && movingPiece.type !== 'general') {
    const myVal = getPieceTacticalValue(movingPiece);
    const capturedVal = move.captured ? getPieceTacticalValue(move.captured) : 0;
    const attackers = getAttackersOnSquare(boardAfter, move.toRow, move.toCol, enemy);
    const defenders = getAttackersOnSquare(boardAfter, move.toRow, move.toCol, camp);

    if (attackers.length > 0) {
      const minAtk = attackers[0];
      if ((defenders.length === 0 && myVal - capturedVal >= 350) || (minAtk.value + 100 < myVal && myVal - minAtk.value - capturedVal >= 250)) {
        return {
          id: Date.now(),
          tag: '白送大子',
          tone: 'blunder',
          headline: isSharp
            ? `喂！这步把${PIECE_DISPLAY_NAME[movingPiece.type]}直接快递送到对面嘴边啦！`
            : `此手稍嫌冒险，${PIECE_DISPLAY_NAME[movingPiece.type]}恐遭白吃之虞。`,
          detail: `对手的${PIECE_DISPLAY_NAME[minAtk.piece.type]}正盯着这个位置，建议悔棋或下次开启「丢子预警」避坑。`,
        };
      }
    }
  }

  // 检查捉双
  const forks = countForkTargets(boardAfter, camp, move.toRow, move.toCol);
  if (forks.length >= 2) {
    return {
      id: Date.now(),
      tag: '一箭双雕',
      tone: 'praise',
      headline: isSharp
        ? `老六打法上线！一手同时瞄着对面 ${PIECE_DISPLAY_NAME[forks[0].type]} 和 ${PIECE_DISPLAY_NAME[forks[1].type]}，他顾头不顾尾！`
        : `妙着「捉双」，${move.notation} 一手兼攻双子，对手顾此失彼。`,
      detail: `对面最多只能保住其中一颗棋子，下回合稳赚子力。`,
    };
  }

  // 检查白吃高价值棋子
  if (move.captured) {
    const capVal = getPieceTacticalValue(move.captured);
    const defendersOfCaptured = getAttackersOnSquare(boardAfter, move.toRow, move.toCol, enemy);
    if (capVal >= 400 && defendersOfCaptured.length === 0) {
      return {
        id: Date.now(),
        tag: '精准狩猎',
        tone: 'praise',
        headline: isSharp
          ? `白嫖一个${PIECE_DISPLAY_NAME[move.captured.type]}！对面估计拍大腿了。`
          : `敏锐捕捉战机，净得敌方${PIECE_DISPLAY_NAME[move.captured.type]}。`,
        detail: `${move.notation} 白吃对方无根大子，优势扩大！`,
      };
    }
  }

  // 检查是否刚把危险棋子救出火海
  if (movingPiece && movingPiece.type !== 'general') {
    const oldAttackers = getAttackersOnSquare(boardBefore, move.fromRow, move.fromCol, enemy);
    const oldDefenders = getAttackersOnSquare(boardBefore, move.fromRow, move.fromCol, camp);
    const newAttackers = getAttackersOnSquare(boardAfter, move.toRow, move.toCol, enemy);
    const wasThreatened =
      oldAttackers.length > 0 &&
      (oldDefenders.length === 0 || oldAttackers[0].value + 50 < getPieceTacticalValue(movingPiece));
    if (wasThreatened && newAttackers.length === 0 && getPieceTacticalValue(movingPiece) >= 400) {
      return {
        id: Date.now(),
        tag: '化险为夷',
        tone: 'info',
        headline: isSharp
          ? `反应挺快嘛，及时把${PIECE_DISPLAY_NAME[movingPiece.type]}从鬼门关拉回来了。`
          : `审时度势，及时将${PIECE_DISPLAY_NAME[movingPiece.type]}撤离险境。`,
        detail: `保住主力大子比盲目对攻更重要，稳住阵脚！`,
      };
    }
  }

  if (move.isCheck) {
    return {
      id: Date.now(),
      tag: '主动将军',
      tone: 'praise',
      headline: isSharp
        ? `一声“将军”气势拉满！看看对面怎么拆招。`
        : `亮剑将军，牵制敌军阵型。`,
      detail: `${move.notation} 迫使对方必须优先应付老将安危。`,
    };
  }

  // 引擎评估大跌提示
  if (deltaCp !== undefined && deltaCp < -220) {
    return {
      id: Date.now(),
      tag: '局面转折',
      tone: 'warn',
      headline: isSharp
        ? `哎呀，这步走完胜率往下掉了一截，是不是漏看啥杀招了？`
        : `此着略显仓促，局势稍有让先。`,
      detail: `可点击「支招」查看引擎推荐的更优思路。`,
    };
  }

  // 常规开局/中局鼓励（克制节奏）
  if (move.ply <= 6) {
    const sharpLines = [
      '开局出子很利索，记住：先动车马炮，别光推边缘小兵！',
      '节奏不错，争取先把大车和双马都开出来干活。',
      '阵型舒展，中路稳住才有底气抢先手。',
    ];
    const classicLines = [
      '开局布阵井然，正合“先出大子、稳固中宫”之道。',
      '落子沉稳，两翼子力正蓄势待发。',
      '步调从容，待机而动乃弈棋上策。',
    ];
    const idx = move.ply % sharpLines.length;
    return {
      id: Date.now(),
      tag: '开局布阵',
      tone: 'info',
      headline: isSharp ? sharpLines[idx] : classicLines[idx],
      detail: `${move.notation} 已落定。`,
    };
  }

  return null;
}
