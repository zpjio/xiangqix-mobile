import { describe, expect, it } from 'vitest';
import { evaluateSmartMoveRisk } from '../src/radar/tacticalRadar';
import { BoardMatrix, coordsToIccs, createEmptyBoard, getAllLegalMoves, parseFen, STANDARD_FEN } from '../src/rules/xiangqiRules';
import { Camp, PieceType } from '../src/types/xiangqi';

let seq = 0;

function place(board: BoardMatrix, camp: Camp, type: PieceType, row: number, col: number) {
  board[row][col] = { id: `${camp}-${type}-${seq++}`, camp, type, row, col };
}

describe('智能分层防误触 evaluateSmartMoveRisk', () => {
  it('常规小兵推进不拦截', () => {
    const { board, turn } = parseFen(STANDARD_FEN);
    expect(evaluateSmartMoveRisk(board, turn, 6, 0, 5, 0)).toBeNull();
  });

  it('无根大车落进敌方火力网且净亏 >= 350 时按 major-hang 拦截', () => {
    const board = createEmptyBoard();
    place(board, 'red', 'general', 9, 4);
    place(board, 'red', 'rook', 9, 0);
    place(board, 'black', 'general', 0, 3);
    place(board, 'black', 'rook', 0, 0);

    const risk = evaluateSmartMoveRisk(board, 'red', 9, 0, 5, 0);
    expect(risk).not.toBeNull();
    expect(risk?.riskKind).toBe('major-hang');
    expect(risk?.intendedArrowIccs).toBe(coordsToIccs(9, 0, 5, 0));
    expect(risk?.threatArrowIccs).toBe(coordsToIccs(0, 0, 5, 0));
    expect(risk?.safeSuggestions.length).toBeLessThanOrEqual(2);
  });

  it('走完后对手可一步绝杀时按 king-danger 拦截', () => {
    const board = createEmptyBoard();
    place(board, 'red', 'general', 9, 4);
    place(board, 'red', 'pawn', 6, 0);
    place(board, 'black', 'general', 1, 3);
    // 双车错：一车封住九宫顶线，另一车随时贴底绝杀
    place(board, 'black', 'rook', 8, 0);
    place(board, 'black', 'rook', 8, 8);

    const risk = evaluateSmartMoveRisk(board, 'red', 6, 0, 5, 0);
    expect(risk).not.toBeNull();
    expect(risk?.riskKind).toBe('king-danger');
    expect(risk?.headline).toContain('将帅');
    expect(risk?.threatArrowIccs).toBeTruthy();
  });

  it('sharp 教练人格使用更口语的提示文案', () => {
    const board = createEmptyBoard();
    place(board, 'red', 'general', 9, 4);
    place(board, 'red', 'rook', 9, 0);
    place(board, 'black', 'general', 0, 3);
    place(board, 'black', 'rook', 0, 0);

    const classic = evaluateSmartMoveRisk(board, 'red', 9, 0, 5, 0);
    const sharp = evaluateSmartMoveRisk(board, 'red', 9, 0, 5, 0, 'sharp');
    expect(classic?.headline).not.toBe(sharp?.headline);
    expect(sharp?.headline).toContain('手滑');
  });

  it('非法起点（空点或非本方棋子）直接放行', () => {
    const { board, turn } = parseFen(STANDARD_FEN);
    expect(evaluateSmartMoveRisk(board, turn, 4, 4, 3, 4)).toBeNull();
    expect(evaluateSmartMoveRisk(board, turn, 0, 0, 1, 0)).toBeNull();
  });

  it('全盘仅剩唯一合法着法时不再提示换一步', () => {
    const forcedBoard = createEmptyBoard();
    place(forcedBoard, 'red', 'general', 9, 4);
    place(forcedBoard, 'black', 'general', 0, 3);
    // 黑炮(9,1)隔黑兵(9,2)沿底线照将，黑兵同时控制(9,3)，红帅仅能上移至(8,4)
    place(forcedBoard, 'black', 'cannon', 9, 1);
    place(forcedBoard, 'black', 'pawn', 9, 2);

    expect(getAllLegalMoves(forcedBoard, 'red')).toHaveLength(1);
    expect(evaluateSmartMoveRisk(forcedBoard, 'red', 9, 4, 8, 4)).toBeNull();
  });
});
