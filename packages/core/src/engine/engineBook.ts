import { EMPTY, computeHash, parseFenFast, sameSide } from "./engineBoard";

const STANDARD_BOOK_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const BOOK_LINES: string[][] = [
  // 中炮对屏风马主流变化
  ['b2e2', 'h9g7', 'b0c2', 'c9e7', 'a0b0', 'b9c7', 'c3c4', 'g6g5', 'h0g2', 'a9b9'],
  ['b2e2', 'h9g7', 'b0c2', 'i9h9', 'a0b0', 'b9c7', 'c3c4', 'h7i7', 'b0b6', 'g6g5'],
  ['b2e2', 'h9g7', 'b0c2', 'b9c7', 'h0g2', 'i9h9', 'g3g4', 'c6c5', 'h2h6', 'h7i7'],
  ['b2e2', 'h9g7', 'b0c2', 'i9h9', 'a0b0', 'b9c7', 'c3c4', 'c6c5', 'b0b6', 'c9e7'],
  ['b2e2', 'h9g7', 'b0c2', 'i9h9', 'a0b0', 'c6c5', 'h0g2', 'b9c7', 'h2i2', 'a9b9'],
  ['b2e2', 'b9c7', 'b0c2', 'h9g7', 'a0b0', 'd9e8', 'h0g2', 'a9b9'],
  // 中炮对反宫马 / 单提马 / 飞象 / 龟背炮
  ['b2e2', 'b7f7', 'b0c2', 'b9c7', 'h0g2', 'h9g7', 'i0h0', 'a9b9'],
  ['b2e2', 'b9c7', 'b0c2', 'h7f7', 'h0g2', 'h9g7', 'g3g4', 'd9e8'],
  ['b2e2', 'h9g7', 'b0c2', 'b9a7', 'a0b0', 'a9b9', 'h0g2', 'd9e8'],
  ['b2e2', 'c9e7', 'h0g2', 'h9g7', 'i0h0', 'b9c7', 'b0c2', 'a9b9'],
  ['b2e2', 'b9c7', 'b0c2', 'h9g7', 'h0g2', 'h7h9', 'i0h0', 'a9b9'],
  ['b2e2', 'b7d7', 'b0c2', 'h9g7', 'a0b0', 'b9c7'],
  // 顺手炮与列手炮
  ['b2e2', 'b7e7', 'b0c2', 'b9c7', 'a0b0', 'a9b9', 'h0g2', 'h9g7'],
  ['b2e2', 'b7e7', 'b0c2', 'h9g7', 'a0b0', 'i9h9', 'b0b4', 'b9c7'],
  ['b2e2', 'h7e7', 'b0c2', 'h9g7', 'a0b0', 'i9h9', 'h0g2', 'b9c7'],
  // 仙人指路系列
  ['c3c4', 'h7c7', 'b0c2', 'h9g7', 'c0e2', 'i9h9', 'h0g2', 'b9a7'],
  ['c3c4', 'g6g5', 'b2c2', 'h9g7', 'h0g2', 'b9c7', 'i0h0', 'c9e7'],
  ['c3c4', 'c9e7', 'b2e2', 'h9g7', 'h0g2', 'b9c7'],
  ['c3c4', 'h9g7', 'b2e2', 'b9c7', 'b0c2', 'd9e8'],
  // 飞相局系列
  ['c0e2', 'b7e7', 'b0c2', 'h9g7', 'h0g2', 'i9h9', 'i0h0', 'b9c7'],
  ['c0e2', 'h7e7', 'h0g2', 'h9g7', 'b0c2', 'b9c7', 'i0h0', 'a9b9'],
  ['c0e2', 'c6c5', 'b0c2', 'b9c7', 'h0g2', 'h9g7', 'g3g4', 'd9e8'],
  ['c0e2', 'h9g7', 'b0c2', 'g6g5', 'h2f2', 'b9c7'],
  // 起马局 / 过宫炮 / 仕角炮
  ['h0g2', 'c6c5', 'g3g4', 'h9g7', 'b0c2', 'b9c7', 'a0b0', 'd9e8'],
  ['h0g2', 'h9g7', 'b2e2', 'b9c7', 'b0c2', 'i9h9'],
  ['b2f2', 'h9g7', 'b0c2', 'b7e7', 'h0g2', 'b9c7', 'a0b0', 'i9h9'],
  ['b2f2', 'h7e7', 'h0g2', 'h9g7', 'i0h0', 'b9c7', 'b0c2', 'a9b9'],
  ['b2d2', 'h9g7', 'h0g2', 'c6c5', 'b0c2', 'b9c7', 'i0h0', 'a9b9'],
];

function mirrorBookIccs(iccs: string): string {
  const files = 'abcdefghi';
  const f1 = files[8 - files.indexOf(iccs[0])];
  const f2 = files[8 - files.indexOf(iccs[2])];
  return `${f1}${iccs[1]}${f2}${iccs[3]}`;
}

interface BookEntry {
  moves: string[];
  ply: number;
}

export const BOOK_MAP = new Map<string, BookEntry>();

function initOpeningBook() {
  const files = 'abcdefghi';
  const registerLine = (line: string[]) => {
    const { board, side: startSide } = parseFenFast(STANDARD_BOOK_FEN);
    let curSide = startSide;
    for (let ply = 0; ply < line.length; ply++) {
      const iccs = line[ply];
      const fc = files.indexOf(iccs[0]);
      const fr = 9 - Number(iccs[1]);
      const tc = files.indexOf(iccs[2]);
      const tr = 9 - Number(iccs[3]);
      if (fc < 0 || tc < 0 || fr < 0 || fr > 9 || tr < 0 || tr > 9) break;
      const fromIdx = fr * 9 + fc;
      const toIdx = tr * 9 + tc;
      if (!sameSide(board[fromIdx], curSide)) break;

      const [hi, lo] = computeHash(board, curSide);
      const key = `${hi}:${lo}`;
      const existing = BOOK_MAP.get(key);
      if (!existing) {
        BOOK_MAP.set(key, { moves: [iccs], ply });
      } else {
        if (!existing.moves.includes(iccs)) existing.moves.push(iccs);
        existing.ply = Math.min(existing.ply, ply);
      }

      board[toIdx] = board[fromIdx];
      board[fromIdx] = EMPTY;
      curSide = -curSide;
    }
  };

  for (const line of BOOK_LINES) {
    registerLine(line);
    registerLine(line.map(mirrorBookIccs));
  }
}

initOpeningBook();
