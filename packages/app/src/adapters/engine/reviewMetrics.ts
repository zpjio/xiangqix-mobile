import {
  Camp,
  MistakePuzzleItem,
  MoveRecord,
} from '@xiangqix/core';

export function computePhaseAccuracy(moves: MoveRecord[], camp?: Camp): {
  opening: number | null;
  middlegame: number | null;
  endgame: number | null;
} {
  const reviewed = moves.filter((m) => m.quality !== undefined && (!camp || m.camp === camp));
  const calc = (list: MoveRecord[]) => {
    if (list.length === 0) return null;
    const avgLoss =
      list.reduce((acc, m) => acc + Math.min(350, Math.max(0, -(m.deltaCp ?? 0))), 0) / list.length;
    return Math.max(25, Math.min(99, Math.round(100 - avgLoss * 0.22)));
  };
  return {
    opening: calc(reviewed.filter((m) => (m.phase || (m.ply <= 16 ? 'opening' : 'middlegame')) === 'opening')),
    middlegame: calc(reviewed.filter((m) => (m.phase || 'middlegame') === 'middlegame')),
    endgame: calc(reviewed.filter((m) => m.phase === 'endgame')),
  };
}

export function extractMistakeCandidates(
  baseFen: string,
  moves: MoveRecord[],
  gameTitle: string,
  focusCamp?: Camp
): MistakePuzzleItem[] {
  const items: MistakePuzzleItem[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (focusCamp && m.camp !== focusCamp) continue;
    if (m.quality !== 'mistake' && m.quality !== 'blunder') continue;
    if (!m.bestMoveIccs || m.bestMoveIccs === m.iccs) continue;
    const prevFen = i === 0 ? baseFen : moves[i - 1].fenAfter;
    items.push({
      id: `err-${prevFen.split(' ')[0].slice(0, 18)}-${m.ply}-${m.iccs}`,
      title: `${gameTitle} · 第${m.ply}手`,
      createdAt: Date.now(),
      fen: prevFen,
      camp: m.camp,
      ply: m.ply,
      badMoveIccs: m.iccs,
      badMoveNotation: m.notation,
      bestMoveIccs: m.bestMoveIccs,
      bestMoveNotation: m.bestMoveNotation || m.bestMoveIccs,
      lossCp: Math.max(150, -(m.deltaCp ?? 0)),
      coachComment: m.coachComment,
      solved: false,
    });
  }
  return items;
}
