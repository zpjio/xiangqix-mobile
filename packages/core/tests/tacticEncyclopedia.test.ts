import { describe, expect, it } from 'vitest';
import { ANTI_TRAP_SCENARIOS, QUICK_ASSESSMENT_QUESTIONS } from '../src/data/assessmentPack';
import { BLINDFOLD_DRILLS } from '../src/data/blindfoldDrills';
import { ENDGAME_THEORY_LIST } from '../src/data/endgameTheory';
import { ONBOARDING_LESSONS } from '../src/data/onboardingLessons';
import { TACTIC_ENCYCLOPEDIA } from '../src/data/tacticEncyclopedia';
import {
  applyMoveOnBoard,
  coordsToIccs,
  getAllLegalMoves,
  iccsToCoords,
  isCampInCheck,
  parseFen,
  validateSetupPosition,
} from '../src/rules/xiangqiRules';

function isCheckmate(board: ReturnType<typeof parseFen>['board'], oppCamp: 'red' | 'black'): boolean {
  return isCampInCheck(board, oppCamp) && getAllLegalMoves(board, oppCamp).length === 0;
}

describe('training puzzle banks integrity (tactics, blindfold, endgame, anti-trap, quick-assessment, onboarding)', () => {
  it('all training and assessment banks contain strictly legal Xiangqi setup positions', () => {
    const entries: Array<{ id: string; fen: string }> = [
      ...TACTIC_ENCYCLOPEDIA.map((item) => ({ id: item.id, fen: item.fen })),
      ...QUICK_ASSESSMENT_QUESTIONS.map((item) => ({ id: item.id, fen: item.fen })),
      ...ANTI_TRAP_SCENARIOS.map((item) => ({ id: item.id, fen: item.fen })),
      ...BLINDFOLD_DRILLS.map((item) => ({ id: item.id, fen: item.baseFen })),
      ...ENDGAME_THEORY_LIST.map((item) => ({ id: item.id, fen: item.fen })),
      ...ONBOARDING_LESSONS.map((item) => ({ id: item.id, fen: item.fen })),
    ];

    for (const entry of entries) {
      const parsed = parseFen(entry.fen);
      expect(parsed.error, `${entry.id} parseFen error`).toBeUndefined();
      const check = validateSetupPosition(parsed.board, parsed.turn);
      expect(check.errors, `${entry.id} illegal setup position: ${entry.fen}`).toEqual([]);
      expect(check.valid, `${entry.id} must be a legal Xiangqi position`).toBe(true);
    }
  });

  it('all 12 tactics have legal forced mate lines and no unintended faster checkmate', () => {
    for (const item of TACTIC_ENCYCLOPEDIA) {
      const parsed = parseFen(item.fen);
      let board = parsed.board;
      let turn: 'red' | 'black' = parsed.turn;
      const opp: 'red' | 'black' = turn === 'red' ? 'black' : 'red';

      const mateInOne = getAllLegalMoves(board, turn)
        .filter((m) =>
          isCheckmate(applyMoveOnBoard(board, m.fromRow, m.fromCol, m.toRow, m.toCol).nextBoard, opp)
        )
        .map((m) => coordsToIccs(m.fromRow, m.fromCol, m.toRow, m.toCol));

      if (item.solutionIccs.length === 1) {
        expect(mateInOne, `${item.id} should have unique mate-in-1`).toEqual(item.solutionIccs);
      } else {
        expect(mateInOne, `${item.id} should not have a faster mate-in-1`).toEqual([]);
      }

      for (let i = 0; i < item.solutionIccs.length; i++) {
        const mv = item.solutionIccs[i];
        const coords = iccsToCoords(mv);
        expect(coords, `${item.id} step ${i} coords`).not.toBeNull();
        const legal = getAllLegalMoves(board, turn);
        const found = legal.some(
          (m) =>
            m.fromRow === coords!.fromRow &&
            m.fromCol === coords!.fromCol &&
            m.toRow === coords!.toRow &&
            m.toCol === coords!.toCol
        );
        expect(found, `${item.id} step ${i} (${mv}) must be legal`).toBe(true);
        if (i % 2 === 1) {
          expect(legal.length, `${item.id} opponent reply at step ${i} should be forced`).toBe(1);
        }
        board = applyMoveOnBoard(
          board,
          coords!.fromRow,
          coords!.fromCol,
          coords!.toRow,
          coords!.toCol
        ).nextBoard;
        turn = turn === 'red' ? 'black' : 'red';
      }

      expect(isCheckmate(board, turn), `${item.id} must end in checkmate`).toBe(true);
    }
  });

  it('all blindfold drills have legal sequences, valid target coords, and clean full-blind lines', () => {
    for (const drill of BLINDFOLD_DRILLS) {
      const parsed = parseFen(drill.baseFen);
      let board = parsed.board;
      let turn: 'red' | 'black' = parsed.turn;

      for (const mv of drill.sequenceIccs) {
        const coords = iccsToCoords(mv);
        expect(coords).not.toBeNull();
        const legal = getAllLegalMoves(board, turn);
        expect(
          legal.some(
            (m) =>
              m.fromRow === coords!.fromRow &&
              m.fromCol === coords!.fromCol &&
              m.toRow === coords!.toRow &&
              m.toCol === coords!.toCol
          ),
          `${drill.id} sequence move ${mv} must be legal`
        ).toBe(true);
        board = applyMoveOnBoard(
          board,
          coords!.fromRow,
          coords!.fromCol,
          coords!.toRow,
          coords!.toCol
        ).nextBoard;
        turn = turn === 'red' ? 'black' : 'red';
      }

      if (drill.mode === 'read-target' && drill.expectedTargetCoord) {
        const piece = board[drill.expectedTargetCoord.row]?.[drill.expectedTargetCoord.col];
        expect(piece, `${drill.id} target square must contain a piece`).not.toBeNull();
      }

      if (drill.mode === 'full-blind' && drill.solutionIccs) {
        const opp: 'red' | 'black' = turn === 'red' ? 'black' : 'red';
        const mateInOne = getAllLegalMoves(board, turn)
          .filter((m) =>
            isCheckmate(applyMoveOnBoard(board, m.fromRow, m.fromCol, m.toRow, m.toCol).nextBoard, opp)
          )
          .map((m) => coordsToIccs(m.fromRow, m.fromCol, m.toRow, m.toCol));
        if (drill.solutionIccs.length === 1) {
          expect(mateInOne).toEqual(drill.solutionIccs);
        } else {
          expect(mateInOne).toEqual([]);
        }
      }
    }
  });

  it('all endgame theories and anti-trap scenarios have legal reference moves', () => {
    for (const end of ENDGAME_THEORY_LIST) {
      const parsed = parseFen(end.fen);
      const coords = iccsToCoords(end.openingHintIccs!);
      expect(coords).not.toBeNull();
      const legal = getAllLegalMoves(parsed.board, parsed.turn);
      expect(
        legal.some(
          (m) =>
            m.fromRow === coords!.fromRow &&
            m.fromCol === coords!.fromCol &&
            m.toRow === coords!.toRow &&
            m.toCol === coords!.toCol
        ),
        `${end.id} openingHintIccs ${end.openingHintIccs} must be legal`
      ).toBe(true);
    }

    for (const trap of ANTI_TRAP_SCENARIOS) {
      const parsed = parseFen(trap.fen);
      const legal = getAllLegalMoves(parsed.board, trap.camp);
      for (const mv of [trap.bestMoveIccs, trap.badMoveIccs]) {
        const coords = iccsToCoords(mv);
        expect(coords).not.toBeNull();
        expect(
          legal.some(
            (m) =>
              m.fromRow === coords!.fromRow &&
              m.fromCol === coords!.fromCol &&
              m.toRow === coords!.toRow &&
              m.toCol === coords!.toCol
          ),
          `${trap.id} move ${mv} must be legal`
        ).toBe(true);
      }
    }
  });
});
