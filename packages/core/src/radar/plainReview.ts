import { MoveRecord } from '../types/xiangqi';

export interface PlainReviewDiagnosis {
  category: string;
  tone: 'crimson' | 'amber' | 'jade' | 'muted';
  summary: string;
  pawnLossText: string | null;
}

/**
 * 将引擎分差与着法质量翻译为人类一眼秒懂的白话复盘结论
 */
export function synthesizePlainReviewSummary(move: MoveRecord): PlainReviewDiagnosis {
  const deltaAbs = Math.abs(move.deltaCp ?? 0);
  const pawnLoss = deltaAbs >= 40 ? `${(deltaAbs / 100).toFixed(1)} 兵` : null;
  const bestLabel = move.bestMoveNotation || '';

  if (move.quality === 'brilliant') {
    return {
      category: '逆转妙手',
      tone: 'jade',
      summary: move.coachComment || `「${move.notation}」直击要害，一举扭转局势并抢占主动权。`,
      pawnLossText: null,
    };
  }

  const isMateMissed =
    Math.abs(move.evalAfter ?? 0) >= 8000 ||
    deltaAbs >= 2500 ||
    (move.coachComment ? /绝杀|杀棋|漏杀/.test(move.coachComment) : false);

  if (move.quality === 'blunder') {
    const category = isMateMissed ? '漏杀失机' : deltaAbs >= 380 ? '失子险着' : '严重缓手';
    const fallback = bestLabel
      ? `实战「${move.notation}」${isMateMissed ? '错失致命攻势' : `让出约 ${pawnLoss || '大子'}优势`}，正着「${bestLabel}」可稳守反击。`
      : `实战「${move.notation}」破绽较大，导致局势明显滑坡。`;
    return {
      category,
      tone: 'crimson',
      summary: move.coachComment || fallback,
      pawnLossText: isMateMissed ? '杀机' : pawnLoss ? `-${pawnLoss}` : null,
    };
  }

  if (move.quality === 'mistake') {
    const category = isMateMissed ? '漏杀失机' : deltaAbs >= 280 ? '阵型受损' : '丢先缓手';
    const fallback = bestLabel
      ? `实战「${move.notation}」节奏偏缓，改走「${bestLabel}」更能保持先手与子力配合。`
      : `实战「${move.notation}」略有亏损，让对方获得喘息之机。`;
    return {
      category,
      tone: 'amber',
      summary: move.coachComment || fallback,
      pawnLossText: pawnLoss ? `-${pawnLoss}` : null,
    };
  }

  return {
    category: move.quality === 'good' ? '精准正着' : '稳健过渡',
    tone: move.quality === 'good' ? 'jade' : 'muted',
    summary: move.coachComment || `「${move.notation}」步调稳健，符合局面需求。`,
    pawnLossText: null,
  };
}
