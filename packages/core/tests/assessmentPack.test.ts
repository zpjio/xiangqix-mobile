import { describe, expect, it } from 'vitest';
import {
  calibrateQuickAssessmentResult,
  QUICK_ASSESSMENT_QUESTION_POOL,
  QUICK_ASSESSMENT_QUESTIONS,
  selectQuickAssessmentQuestions,
} from '../src/data/assessmentPack';
import { XIANGQI_RANK_TIERS } from '../src/data/rankSystem';
import {
  applyMoveOnBoard,
  coordsToIccs,
  getAllLegalMoves,
  iccsToCoords,
  isCampInCheck,
  parseFen,
} from '../src/rules/xiangqiRules';

function isCheckmate(board: ReturnType<typeof parseFen>['board'], oppCamp: 'red' | 'black'): boolean {
  return isCampInCheck(board, oppCamp) && getAllLegalMoves(board, oppCamp).length === 0;
}

describe('assessmentPack quick assessment integrity & calibration', () => {
  it('all 5 questions have valid rank labels, legal bestMoveIccs, and no unintended faster checkmate', () => {
    const validRankNames = new Set(XIANGQI_RANK_TIERS.map((t) => t.name));

    expect(QUICK_ASSESSMENT_QUESTION_POOL.length).toBe(15);
    for (const q of QUICK_ASSESSMENT_QUESTION_POOL) {
      expect(validRankNames.has(q.difficultyLabel)).toBe(true);
      const parsed = parseFen(q.fen);
      const legalMoves = getAllLegalMoves(parsed.board, q.camp);
      const bestCoords = iccsToCoords(q.bestMoveIccs);
      expect(bestCoords).not.toBeNull();

      const bestIsLegal = legalMoves.some(
        (m) =>
          m.fromRow === bestCoords!.fromRow &&
          m.fromCol === bestCoords!.fromCol &&
          m.toRow === bestCoords!.toRow &&
          m.toCol === bestCoords!.toCol
      );
      expect(bestIsLegal).toBe(true);

      const oppCamp = q.camp === 'red' ? 'black' : 'red';
      const mateInOneMoves = legalMoves
        .filter((m) => {
          const nb = applyMoveOnBoard(parsed.board, m.fromRow, m.fromCol, m.toRow, m.toCol).nextBoard;
          return isCheckmate(nb, oppCamp);
        })
        .map((m) => coordsToIccs(m.fromRow, m.fromCol, m.toRow, m.toCol));

      if (q.index === 1 || q.index === 2) {
        expect(mateInOneMoves).toEqual([q.bestMoveIccs]);
      } else if (q.index === 4 || q.index === 5) {
        expect(mateInOneMoves).toEqual([]);
        const nb = applyMoveOnBoard(
          parsed.board,
          bestCoords!.fromRow,
          bestCoords!.fromCol,
          bestCoords!.toRow,
          bestCoords!.toCol
        ).nextBoard;
        const oppReplies = getAllLegalMoves(nb, oppCamp);
        expect(oppReplies.length).toBeGreaterThan(0);
        for (const reply of oppReplies) {
          const afterReply = applyMoveOnBoard(nb, reply.fromRow, reply.fromCol, reply.toRow, reply.toCol).nextBoard;
          const myNextMoves = getAllLegalMoves(afterReply, q.camp);
          const hasMate = myNextMoves.some((m) =>
            isCheckmate(applyMoveOnBoard(afterReply, m.fromRow, m.fromCol, m.toRow, m.toCol).nextBoard, oppCamp)
          );
          expect(hasMate).toBe(true);
        }
      }
    }
  });

  it('calibrates ELO across 760~1620 (业余1级~业余7级) and halves weight when hints are used', () => {
    const zero = calibrateQuickAssessmentResult(
      QUICK_ASSESSMENT_QUESTIONS.map((q) => ({ questionId: q.id, correct: false }))
    );
    expect(zero.calibratedElo).toBe(760);
    expect(zero.rankName).toBe('业余1级');

    const perfect = calibrateQuickAssessmentResult(
      QUICK_ASSESSMENT_QUESTIONS.map((q) => ({ questionId: q.id, correct: true, usedHint: false }))
    );
    expect(perfect.calibratedElo).toBe(1620);
    expect(perfect.rankName).toBe('业余7级');
    expect(perfect.phaseBreakdown).toEqual({
      opening: { total: 1, correct: 1 },
      middlegame: { total: 3, correct: 3 },
      endgame: { total: 1, correct: 1 },
    });

    const allHinted = calibrateQuickAssessmentResult(
      QUICK_ASSESSMENT_QUESTIONS.map((q) => ({ questionId: q.id, correct: true, usedHint: true }))
    );
    expect(allHinted.correctCount).toBe(5);
    expect(allHinted.calibratedElo).toBe(1190);
    expect(allHinted.rankName).toBe('业余4级');
  });

  it('samples 5 tiered questions avoiding previous ids and calibrates consistently', () => {
    const first = selectQuickAssessmentQuestions();
    expect(first.map((q) => q.index)).toEqual([1, 2, 3, 4, 5]);
    const second = selectQuickAssessmentQuestions(first.map((q) => q.id));
    expect(second.map((q) => q.index)).toEqual([1, 2, 3, 4, 5]);
    for (let i = 0; i < 5; i++) {
      expect(second[i].id).not.toBe(first[i].id);
    }
    const perfect = calibrateQuickAssessmentResult(
      second.map((q) => ({ questionId: q.id, correct: true, usedHint: false })),
      second
    );
    expect(perfect.calibratedElo).toBe(1620);
    expect(perfect.rankName).toBe('业余7级');
  });
});
