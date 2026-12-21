import { B_CANNON, B_PAWN, R_CANNON, R_PAWN, sameSide } from "./engineBoard";

export const PIECE_VALUES = [0, 10000, 130, 130, 420, 920, 460, 75];

// 红方视角 PST (10行 x 9列，row 0 为黑方底线，row 9 为红方底线)
const PST_PAWN_RED = [
  [ 9,  9,  9, 11, 13, 11,  9,  9,  9],
  [19, 24, 34, 42, 44, 42, 34, 24, 19],
  [19, 24, 32, 37, 37, 37, 32, 24, 19],
  [19, 23, 27, 29, 30, 29, 27, 23, 19],
  [14, 18, 20, 27, 29, 27, 20, 18, 14],
  [ 7,  0, 13,  0, 16,  0, 13,  0,  7],
  [ 7,  0,  7,  0, 15,  0,  7,  0,  7],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
];

const PST_HORSE_RED = [
  [ 4,  8, 16, 12,  4, 12, 16,  8,  4],
  [ 4, 10, 28, 16,  8, 16, 28, 10,  4],
  [12, 14, 16, 20, 18, 20, 16, 14, 12],
  [ 8, 24, 18, 24, 20, 24, 18, 24,  8],
  [12, 16, 14, 26, 24, 26, 14, 16, 12],
  [ 8, 12, 18, 16, 20, 16, 18, 12,  8],
  [ 4, 10, 16, 14, 12, 14, 16, 10,  4],
  [ 4,  8, 16, 12, 14, 12, 16,  8,  4],
  [ 0,  4,  8,  8,  4,  8,  8,  4,  0],
  [ 0, -4,  0,  0,  0,  0,  0, -4,  0],
];

const PST_ROOK_RED = [
  [14, 14, 12, 18, 16, 18, 12, 14, 14],
  [16, 20, 18, 24, 26, 24, 18, 20, 16],
  [12, 12, 12, 18, 18, 18, 12, 12, 12],
  [12, 18, 16, 22, 22, 22, 16, 18, 12],
  [12, 14, 12, 18, 18, 18, 12, 14, 12],
  [12, 16, 14, 20, 20, 20, 14, 16, 12],
  [ 6, 10,  8, 14, 14, 14,  8, 10,  6],
  [ 4,  8,  6, 14, 12, 14,  6,  8,  4],
  [ 8,  4,  8, 16,  8, 16,  8,  4,  8],
  [-2, 10,  6, 14, 12, 14,  6, 10, -2],
];

const PST_CANNON_RED = [
  [ 6,  4,  0,-10,-12,-10,  0,  4,  6],
  [ 2,  2,  0, -4,-14, -4,  0,  2,  2],
  [ 2,  2,  0,-10, -8,-10,  0,  2,  2],
  [ 0,  0, -2,  4, 10,  4, -2,  0,  0],
  [ 0,  0,  0,  2,  8,  2,  0,  0,  0],
  [-2,  0,  4,  2,  6,  2,  4,  0, -2],
  [ 0,  0,  0,  2,  4,  2,  0,  0,  0],
  [ 4,  0,  8,  6, 14,  6,  8,  0,  4],
  [ 0,  2,  4,  6,  6,  6,  4,  2,  0],
  [ 0,  0,  2,  6,  6,  6,  2,  0,  0],
];

// Precomputed 1D piece+PST value tables for Red (side > 0) and Black (side < 0) across 90 squares
const RED_SQUARE_VALUE: Int16Array[] = Array.from({ length: 8 }, () => new Int16Array(90));
const BLACK_SQUARE_VALUE: Int16Array[] = Array.from({ length: 8 }, () => new Int16Array(90));

for (let absP = 1; absP <= 7; absP++) {
  const baseVal = PIECE_VALUES[absP];
  const pstTable =
    absP === 4
      ? PST_HORSE_RED
      : absP === 5
      ? PST_ROOK_RED
      : absP === 6
      ? PST_CANNON_RED
      : absP === 7
      ? PST_PAWN_RED
      : null;

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const idx = r * 9 + c;
      RED_SQUARE_VALUE[absP][idx] = baseVal + (pstTable ? pstTable[r][c] : 0);
      BLACK_SQUARE_VALUE[absP][idx] = baseVal + (pstTable ? pstTable[9 - r][c] : 0);
    }
  }
}

export function evaluateBoard(board: Int8Array, side: number): number {
  let redScore = 0;
  let blackScore = 0;
  let redAdvisors = 0;
  let blackAdvisors = 0;
  let redElephants = 0;
  let blackElephants = 0;
  let redRooks = 0;
  let blackRooks = 0;
  let redHorses = 0;
  let blackHorses = 0;
  let redCannons = 0;
  let blackCannons = 0;
  let totalNonKingPieces = 0;
  let redKingSq = 85;
  let blackKingSq = 4;

  for (let i = 0; i < 90; i++) {
    const p = board[i];
    if (p === 0) continue;
    if (p > 0) {
      redScore += RED_SQUARE_VALUE[p][i];
      if (p === 1) redKingSq = i;
      else {
        totalNonKingPieces++;
        if (p === 2) redAdvisors++;
        else if (p === 3) redElephants++;
        else if (p === 4) redHorses++;
        else if (p === 5) redRooks++;
        else if (p === 6) redCannons++;
      }
    } else {
      const absP = -p;
      blackScore += BLACK_SQUARE_VALUE[absP][i];
      if (absP === 1) blackKingSq = i;
      else {
        totalNonKingPieces++;
        if (absP === 2) blackAdvisors++;
        else if (absP === 3) blackElephants++;
        else if (absP === 4) blackHorses++;
        else if (absP === 5) blackRooks++;
        else if (absP === 6) blackCannons++;
      }
    }
  }

  // Phase taper: 24 in full opening, 0 in pure king+pawn endgame
  const rawPhase =
    (redRooks + blackRooks) * 4 +
    (redHorses + blackHorses) * 2 +
    (redCannons + blackCannons) * 2;
  const phase = rawPhase > 24 ? 24 : rawPhase;
  const endgameWeight = 24 - phase; // 0 (opening) .. 24 (deep endgame)

  // 1. 士相全联防加成 & 残缺士相受车炮威慑惩罚（缺士怕双车，缺相畏火炮）
  if (redAdvisors === 2 && redElephants === 2) redScore += 28;
  if (blackAdvisors === 2 && blackElephants === 2) blackScore += 28;

  if (redAdvisors < 2 && blackRooks > 0) {
    blackScore += (2 - redAdvisors) * blackRooks * 22;
  }
  if (blackAdvisors < 2 && redRooks > 0) {
    redScore += (2 - blackAdvisors) * redRooks * 22;
  }
  if (redElephants < 2 && blackCannons > 0) {
    blackScore += (2 - redElephants) * blackCannons * 16;
  }
  if (blackElephants < 2 && redCannons > 0) {
    redScore += (2 - blackElephants) * redCannons * 16;
  }

  // 2. 马炮中残局消长（马随子减而灵，炮随子少而衰；无架孤炮大幅折减）
  if (endgameWeight >= 8) {
    const horseBonus = ((endgameWeight * 32) / 24) | 0;
    const cannonPenalty = ((endgameWeight * 26) / 24) | 0;
    redScore += redHorses * horseBonus - redCannons * cannonPenalty;
    blackScore += blackHorses * horseBonus - blackCannons * cannonPenalty;

    if (totalNonKingPieces <= 3) {
      redScore -= redCannons * 46;
      blackScore -= blackCannons * 46;
    }
  }

  // 3. 残局过河高兵逼宫与老帅占中助战
  if (endgameWeight >= 10) {
    const bkRow = (blackKingSq / 9) | 0;
    const bkCol = blackKingSq % 9;
    const rkRow = (redKingSq / 9) | 0;
    const rkCol = redKingSq % 9;

    // 老帅占中路控制肋道加分
    if (rkCol === 4) redScore += 10;
    if (bkCol === 4) blackScore += 10;

    // 扫描过河兵卒与敌将曼哈顿距离（越逼近九宫核心分值越高，但沉底老兵略减）
    for (let i = 0; i < 90; i++) {
      const p = board[i];
      if (p === R_PAWN) {
        const pr = (i / 9) | 0;
        if (pr <= 4) {
          const pc = i % 9;
          const dist = Math.abs(pr - bkRow) + Math.abs(pc - bkCol);
          if (pr === 0) redScore -= 14; // 底兵无进退锐气
          else redScore += Math.max(0, 6 - dist) * 7;
        }
      } else if (p === B_PAWN) {
        const pr = (i / 9) | 0;
        if (pr >= 5) {
          const pc = i % 9;
          const dist = Math.abs(pr - rkRow) + Math.abs(pc - rkCol);
          if (pr === 9) blackScore -= 14;
          else blackScore += Math.max(0, 6 - dist) * 7;
        }
      }
    }
  } else {
    // 开中局中炮镇中加成
    if (board[7 * 9 + 4] === R_CANNON) redScore += 18;
    if (board[2 * 9 + 4] === B_CANNON) blackScore += 18;
  }

  const raw = redScore - blackScore;
  return side === 1 ? raw : -raw;
}

export function hasMajorPieces(board: Int8Array, side: number): boolean {
  for (let i = 0; i < 90; i++) {
    const p = board[i];
    if (p === 0 || !sameSide(p, side)) continue;
    const absP = p < 0 ? -p : p;
    if (absP === 4 || absP === 5 || absP === 6) return true;
  }
  return false;
}

export function scoreToWinRateRed(scoreCpRed: number): number {
  if (scoreCpRed > 20000) return 100;
  if (scoreCpRed < -20000) return 0;
  const pct = 100 / (1 + Math.exp(-scoreCpRed / 330));
  return Math.max(1, Math.min(99, Math.round(pct)));
}
