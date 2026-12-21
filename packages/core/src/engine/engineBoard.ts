// 纯 TypeScript 零 DOM 象棋搜索引擎核心 (可用于 Web Worker / 微信小程序 Worker / 主线程异步回退)
// 注意：小程序 Worker 环境可能完全没有 globalThis.performance，也可能提供一个恒定的 performance.now()，
// 因此必须使用 Date.now() 作为绝对可信的挂钟兜底，否则搜索截止时间失效会造成主线程/Worker 死循环。
export const nowMs = (): number => {
  try {
    const perf = (globalThis as unknown as { performance?: { now?: () => number } }).performance;
    if (perf && typeof perf.now === "function") {
      const t = perf.now();
      if (Number.isFinite(t)) return t;
    }
  } catch {
    // globalThis / performance 在部分小程序运行时不可用
  }
  return Date.now();
};

export const EMPTY = 0;
export const R_KING = 1;
export const R_ADVISOR = 2;
export const R_ELEPHANT = 3;
export const R_HORSE = 4;
export const R_ROOK = 5;
export const R_CANNON = 6;
export const R_PAWN = 7;

export const B_KING = -1;
export const B_ADVISOR = -2;
export const B_ELEPHANT = -3;
export const B_HORSE = -4;
export const B_ROOK = -5;
export const B_CANNON = -6;
export const B_PAWN = -7;

// Deterministic PRNG for Zobrist keys
let seed = 0x9e3779b9;
function nextRand32(): number {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed >>> 0;
}

export const ZOBRIST_HI = new Uint32Array(15 * 90);
export const ZOBRIST_LO = new Uint32Array(15 * 90);
for (let i = 0; i < ZOBRIST_HI.length; i++) {
  ZOBRIST_HI[i] = nextRand32();
  ZOBRIST_LO[i] = nextRand32();
}
export const ZOBRIST_TURN_HI = nextRand32();
export const ZOBRIST_TURN_LO = nextRand32();

const FEN_CODE: Record<string, number> = {
  K: R_KING, A: R_ADVISOR, B: R_ELEPHANT, E: R_ELEPHANT, N: R_HORSE, H: R_HORSE, R: R_ROOK, C: R_CANNON, P: R_PAWN,
  k: B_KING, a: B_ADVISOR, b: B_ELEPHANT, e: B_ELEPHANT, n: B_HORSE, h: B_HORSE, r: B_ROOK, c: B_CANNON, p: B_PAWN,
}

export function parseFenFast(fen: string): { board: Int8Array; side: number } {
  const board = new Int8Array(90);
  const parts = fen.trim().split(/\s+/);
  const rows = (parts[0] || '').split('/');
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '9') {
        c += Number(ch);
      } else {
        const code = FEN_CODE[ch];
        if (code !== undefined && c < 9) {
          board[r * 9 + c] = code;
          c++;
        }
      }
    }
  }
  const side = (parts[1] || 'w').toLowerCase() === 'b' ? -1 : 1;
  return { board, side };
}

export function moveToIccs(move: number): string {
  const from = move >> 8;
  const to = move & 0xff;
  const fc = from % 9;
  const fr = (from / 9) | 0;
  const tc = to % 9;
  const tr = (to / 9) | 0;
  const files = 'abcdefghi';
  return `${files[fc]}${9 - fr}${files[tc]}${9 - tr}`;
}

export function computeHash(board: Int8Array, side: number): [number, number] {
  let hi = 0;
  let lo = 0;
  for (let i = 0; i < 90; i++) {
    const p = board[i];
    if (p !== 0) {
      const idx = (p + 7) * 90 + i;
      hi = (hi ^ ZOBRIST_HI[idx]) >>> 0;
      lo = (lo ^ ZOBRIST_LO[idx]) >>> 0;
    }
  }
  if (side === -1) {
    hi = (hi ^ ZOBRIST_TURN_HI) >>> 0;
    lo = (lo ^ ZOBRIST_TURN_LO) >>> 0;
  }
  return [hi, lo];
}

export function sameSide(p: number, side: number): boolean {
  return side === 1 ? p > 0 : p < 0;
}

export function findKingIdx(board: Int8Array, side: number): number {
  const target = side === 1 ? R_KING : B_KING;
  const rStart = side === 1 ? 7 : 0;
  const rEnd = side === 1 ? 9 : 2;
  for (let r = rStart; r <= rEnd; r++) {
    for (let c = 3; c <= 5; c++) {
      if (board[r * 9 + c] === target) return r * 9 + c;
    }
  }
  for (let i = 0; i < 90; i++) {
    if (board[i] === target) return i;
  }
  return -1;
}

const ORTHO_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

const HORSE_CHECKS = [
  [-2, -1, -1, -1],
  [-2, 1, -1, 1],
  [2, -1, 1, -1],
  [2, 1, 1, 1],
  [-1, -2, -1, -1],
  [1, -2, 1, -1],
  [-1, 2, -1, 1],
  [1, 2, 1, 1],
] as const;

const ELEPHANT_DIRS = [
  [-2, -2, -1, -1],
  [-2, 2, -1, 1],
  [2, -2, 1, -1],
  [2, 2, 1, 1],
] as const;

const HORSE_JUMPS = [
  [-2, -1, -1, 0],
  [-2, 1, -1, 0],
  [2, -1, 1, 0],
  [2, 1, 1, 0],
  [-1, -2, 0, -1],
  [1, -2, 0, -1],
  [-1, 2, 0, 1],
  [1, 2, 0, 1],
] as const;

export function isInCheck(board: Int8Array, side: number): boolean {
  const kIdx = findKingIdx(board, side);
  if (kIdx < 0) return true;
  const kr = (kIdx / 9) | 0;
  const kc = kIdx % 9;
  const enemyKing = side === 1 ? B_KING : R_KING;
  const enemyRook = side === 1 ? B_ROOK : R_ROOK;
  const enemyCannon = side === 1 ? B_CANNON : R_CANNON;
  const enemyHorse = side === 1 ? B_HORSE : R_HORSE;
  const enemyPawn = side === 1 ? B_PAWN : R_PAWN;

  // Orthogonal rays (rook, cannon, facing king)
  for (let d = 0; d < 4; d++) {
    const dr = ORTHO_DIRS[d][0];
    const dc = ORTHO_DIRS[d][1];
    let r = kr + dr;
    let c = kc + dc;
    let jumped = false;
    while (r >= 0 && r < 10 && c >= 0 && c < 9) {
      const p = board[r * 9 + c];
      if (p !== 0) {
        if (!jumped) {
          if (p === enemyRook || p === enemyKing) return true;
          jumped = true;
        } else {
          if (p === enemyCannon) return true;
          break;
        }
      }
      r += dr;
      c += dc;
    }
  }

  // Horse attacks (reverse check: horse at (kr+dr, kc+dc), leg at (kr+lr, kc+lc))
  for (let i = 0; i < 8; i++) {
    const hcEntry = HORSE_CHECKS[i];
    const hr = kr + hcEntry[0];
    const hc = kc + hcEntry[1];
    if (hr >= 0 && hr < 10 && hc >= 0 && hc < 9 && board[hr * 9 + hc] === enemyHorse) {
      if (board[(kr + hcEntry[2]) * 9 + (kc + hcEntry[3])] === 0) return true;
    }
  }

  // Pawn attacks
  const forwardEnemyFromKing = side === 1 ? -1 : 1; // Black pawn attacks downward (+1), so from Red king look upward (-1)
  const pr = kr + forwardEnemyFromKing;
  if (pr >= 0 && pr < 10 && board[pr * 9 + kc] === enemyPawn) return true;
  if (kc > 0 && board[kr * 9 + kc - 1] === enemyPawn) return true;
  if (kc < 8 && board[kr * 9 + kc + 1] === enemyPawn) return true;

  return false;
}

export function generatePseudoMoves(board: Int8Array, side: number, capturesOnly: boolean): number[] {
  const moves: number[] = [];
  for (let idx = 0; idx < 90; idx++) {
    const p = board[idx];
    if (p === 0 || !sameSide(p, side)) continue;
    const absP = p < 0 ? -p : p;
    const r = (idx / 9) | 0;
    const c = idx % 9;

    if (absP === 1) {
      // King
      const rMin = side === 1 ? 7 : 0;
      const rMax = side === 1 ? 9 : 2;
      if (r > rMin) {
        const to = (r - 1) * 9 + c;
        const t = board[to];
        if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
      }
      if (r < rMax) {
        const to = (r + 1) * 9 + c;
        const t = board[to];
        if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
      }
      if (c > 3) {
        const to = r * 9 + c - 1;
        const t = board[to];
        if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
      }
      if (c < 5) {
        const to = r * 9 + c + 1;
        const t = board[to];
        if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
      }
    } else if (absP === 2) {
      // Advisor
      const rMin = side === 1 ? 7 : 0;
      const rMax = side === 1 ? 9 : 2;
      if (r > rMin && c > 3) {
        const to = (r - 1) * 9 + c - 1;
        const t = board[to];
        if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
      }
      if (r > rMin && c < 5) {
        const to = (r - 1) * 9 + c + 1;
        const t = board[to];
        if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
      }
      if (r < rMax && c > 3) {
        const to = (r + 1) * 9 + c - 1;
        const t = board[to];
        if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
      }
      if (r < rMax && c < 5) {
        const to = (r + 1) * 9 + c + 1;
        const t = board[to];
        if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
      }
    } else if (absP === 3) {
      // Elephant
      const rMin = side === 1 ? 5 : 0;
      const rMax = side === 1 ? 9 : 4;
      for (let d = 0; d < 4; d++) {
        const ed = ELEPHANT_DIRS[d];
        const nr = r + ed[0];
        const nc = c + ed[1];
        if (nr >= rMin && nr <= rMax && nc >= 0 && nc < 9 && board[(r + ed[2]) * 9 + (c + ed[3])] === 0) {
          const to = nr * 9 + nc;
          const t = board[to];
          if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
        }
      }
    } else if (absP === 4) {
      // Horse
      for (let d = 0; d < 8; d++) {
        const hj = HORSE_JUMPS[d];
        const nr = r + hj[0];
        const nc = c + hj[1];
        if (nr >= 0 && nr < 10 && nc >= 0 && nc < 9 && board[(r + hj[2]) * 9 + (c + hj[3])] === 0) {
          const to = nr * 9 + nc;
          const t = board[to];
          if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
        }
      }
    } else if (absP === 5) {
      // Rook
      for (let d = 0; d < 4; d++) {
        const dr = ORTHO_DIRS[d][0];
        const dc = ORTHO_DIRS[d][1];
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 10 && nc >= 0 && nc < 9) {
          const to = nr * 9 + nc;
          const t = board[to];
          if (t === 0) {
            if (!capturesOnly) moves.push((idx << 8) | to);
          } else {
            if (!sameSide(t, side)) moves.push((idx << 8) | to);
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (absP === 6) {
      // Cannon
      for (let d = 0; d < 4; d++) {
        const dr = ORTHO_DIRS[d][0];
        const dc = ORTHO_DIRS[d][1];
        let nr = r + dr;
        let nc = c + dc;
        let jumped = false;
        while (nr >= 0 && nr < 10 && nc >= 0 && nc < 9) {
          const to = nr * 9 + nc;
          const t = board[to];
          if (!jumped) {
            if (t === 0) {
              if (!capturesOnly) moves.push((idx << 8) | to);
            } else {
              jumped = true;
            }
          } else {
            if (t !== 0) {
              if (!sameSide(t, side)) moves.push((idx << 8) | to);
              break;
            }
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (absP === 7) {
      // Pawn
      const fwd = side === 1 ? -1 : 1;
      const crossed = side === 1 ? r <= 4 : r >= 5;
      const nr = r + fwd;
      if (nr >= 0 && nr < 10) {
        const to = nr * 9 + c;
        const t = board[to];
        if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
      }
      if (crossed) {
        if (c > 0) {
          const to = r * 9 + c - 1;
          const t = board[to];
          if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
        }
        if (c < 8) {
          const to = r * 9 + c + 1;
          const t = board[to];
          if ((t === 0 && !capturesOnly) || (t !== 0 && !sameSide(t, side))) moves.push((idx << 8) | to);
        }
      }
    }
  }
  return moves;
}

export function getLegalMovesFast(board: Int8Array, side: number): number[] {
  const pseudo = generatePseudoMoves(board, side, false);
  const legal: number[] = [];
  for (const m of pseudo) {
    const from = m >> 8;
    const to = m & 0xff;
    const moving = board[from];
    const cap = board[to];
    board[to] = moving;
    board[from] = EMPTY;
    if (!isInCheck(board, side)) {
      legal.push(m);
    }
    board[from] = moving;
    board[to] = cap;
  }
  return legal;
}
