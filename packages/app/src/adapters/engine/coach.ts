import {
  detectTacticalMotifs,
  GamePhase,
  MoveQuality,
  parseFen,
} from '@xiangqix/core';
import type { EngineBackendKind } from '@xiangqix/core/engine';

export interface WorkerAnalysisRaw {
  fen: string;
  depth: number;
  nodes: number;
  timeMs: number;
  scoreCp: number;
  winRateRed: number;
  bestMoveIccs: string | null;
  threatMoveIccs: string | null;
  pvs: { rank: number; scoreCp: number; winRateRed: number; movesIccs: string[] }[];
  mateIn?: number | null;
  engineBackend?: EngineBackendKind;
}

export function classifyGamePhase(fen: string, ply: number): GamePhase {
  if (ply <= 16) return 'opening';
  const { pieces } = parseFen(fen);
  const majorAttackers = pieces.filter(
    (p) => p.type === 'rook' || p.type === 'horse' || p.type === 'cannon'
  ).length;
  if (majorAttackers <= 5 || ply >= 56) return 'endgame';
  return 'middlegame';
}

export function buildCoachComment(params: {
  prevFen: string;
  playedIccs: string;
  bestMoveIccs?: string | null;
  quality: MoveQuality;
  loss: number;
  beforeSide: number;
  afterSide: number;
  isCheck: boolean;
  hasCaptured: boolean;
  phase: GamePhase;
  bestNot?: string;
  notation: string;
}): string {
  const {
    prevFen,
    playedIccs,
    bestMoveIccs,
    quality,
    loss,
    beforeSide,
    afterSide,
    isCheck,
    hasCaptured,
    phase,
    bestNot,
    notation,
  } = params;
  const phaseZh = phase === 'opening' ? '开局' : phase === 'middlegame' ? '中局' : '残局';
  const bestLabel = bestNot ? `「${bestNot}」` : '引擎首选';

  const playedMotifs = detectTacticalMotifs(prevFen, playedIccs);
  const missedMotifs =
    bestMoveIccs && bestMoveIccs !== playedIccs ? detectTacticalMotifs(prevFen, bestMoveIccs) : [];

  if (quality === 'brilliant') {
    if (playedMotifs.length > 0) {
      return `${phaseZh}妙手「${playedMotifs[0].name}」！走出「${notation}」${playedMotifs[0].summary}。`;
    }
    if (afterSide >= 15000) return `${phaseZh}杀招果断，走出「${notation}」直取胜势！`;
    if (isCheck) return `精妙将击！借照将先手压制对方阵型，步调紧凑。`;
    if (hasCaptured) return `犀利弃换夺势，把握住${phaseZh}核心咽喉要点。`;
    return `${phaseZh}思路精准，走法与深度算路首选完全契合。`;
  }
  if (quality === 'good') {
    if (playedMotifs.length > 0) {
      return `${phaseZh}走出「${playedMotifs[0].name}」好棋，${playedMotifs[0].summary}。`;
    }
    return `${phaseZh}着法稳健有力，有效巩固子力协调与空间先手。`;
  }
  if (quality === 'neutral') {
    return `${phaseZh}平稳过渡，基本维持盘面均衡态势。`;
  }
  if (quality === 'inaccuracy') {
    if (missedMotifs.length > 0) {
      return `略显缓手（约损 ${(Math.max(30, loss) / 100).toFixed(1)} 兵），错过了${bestLabel}的「${missedMotifs[0].name}」先手。`;
    }
    return `略显缓手（约损 ${(Math.max(30, loss) / 100).toFixed(1)} 兵），若改走${bestLabel}可更积极争先。`;
  }
  if (quality === 'mistake') {
    if (missedMotifs.length > 0) {
      return `${phaseZh}失着（损 ${(loss / 100).toFixed(1)} 兵）！此处正着${bestLabel}可施展「${missedMotifs[0].name}」：${missedMotifs[0].summary}。`;
    }
    return `${phaseZh}失着，出让约 ${(loss / 100).toFixed(1)} 兵先手；改走${bestLabel}可保持主动或化解威胁。`;
  }

  if (beforeSide >= 18000 && afterSide < 18000) {
    if (missedMotifs.length > 0) {
      return `错失「${missedMotifs[0].name}」速胜良机！此处走${bestLabel}即可一锤定音。`;
    }
    return `错失速胜/绝杀良机！此处走${bestLabel}即可一锤定音。`;
  }
  if (beforeSide > -300 && afterSide <= -2200) {
    return `严重失算送出绝杀危局，必须改走${bestLabel}力挽狂澜。`;
  }
  if (missedMotifs.length > 0) {
    return `大漏着（损 ${(loss / 100).toFixed(1)} 兵）！漏看${bestLabel}「${missedMotifs[0].name}」手段，导致盘面急转直下。`;
  }
  if (loss >= 700) {
    return `大漏着！此步导致重子受攻或白丢主力（损 ${(loss / 100).toFixed(1)} 兵），正着应走${bestLabel}。`;
  }
  return `关键转折漏着（亏损 ${(loss / 100).toFixed(1)} 兵），推荐${bestLabel}稳住局势。`;
}
