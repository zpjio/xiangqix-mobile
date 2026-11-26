import {
  BestMoveCandidate,
  Camp,
  CombatEffectType,
  DeepAnalysisSummary,
  EvaluationSnapshot,
  MoveRecord,
  Piece,
  PieceType,
  Position,
} from '../types';

export const PIECE_LABELS: Record<
  Camp,
  Record<PieceType, { traditional: string; simplified: string; roleDesc: string }>
> = {
  red: {
    general: { traditional: '帥', simplified: '帅', roleDesc: '九宫统帅 · 直行一格' },
    advisor: { traditional: '仕', simplified: '仕', roleDesc: '贴身护卫 · 九宫斜行' },
    elephant: { traditional: '相', simplified: '相', roleDesc: '飞相巡河 · 田字塞眼' },
    horse: { traditional: '傌', simplified: '马', roleDesc: '八面威风 · 日字蹩腿' },
    chariot: { traditional: '俥', simplified: '车', roleDesc: '纵横驰骋 · 一往无前' },
    cannon: { traditional: '炮', simplified: '炮', roleDesc: '隔山打牛 · 翻山越岭' },
    soldier: { traditional: '兵', simplified: '兵', roleDesc: '勇往直前 · 过河横行' },
  },
  black: {
    general: { traditional: '將', simplified: '将', roleDesc: '北境统帅 · 坐镇中军' },
    advisor: { traditional: '士', simplified: '士', roleDesc: '内廷谋士 · 九宫斜行' },
    elephant: { traditional: '象', simplified: '象', roleDesc: '飞象护营 · 不过楚河' },
    horse: { traditional: '馬', simplified: '马', roleDesc: '铁骑突袭 · 日字蹩腿' },
    chariot: { traditional: '車', simplified: '车', roleDesc: '长驱直入 · 纵横九路' },
    cannon: { traditional: '砲', simplified: '炮', roleDesc: '垒石发石 · 隔子击杀' },
    soldier: { traditional: '卒', simplified: '卒', roleDesc: '寸步不退 · 渡河横行' },
  },
};

export const RED_ROAD_NUMERALS = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
export const BLACK_ROAD_NUMERALS = ['１', '２', '３', '４', '５', '６', '７', '８', '９'];

export function createInitialPieces(): Piece[] {
  return [
    // Black camp (top, rows 0-4)
    { id: 'b-chariot-1', type: 'chariot', camp: 'black', row: 0, col: 0 },
    { id: 'b-horse-1', type: 'horse', camp: 'black', row: 0, col: 1 },
    { id: 'b-elephant-1', type: 'elephant', camp: 'black', row: 0, col: 2 },
    { id: 'b-advisor-1', type: 'advisor', camp: 'black', row: 0, col: 3 },
    { id: 'b-general', type: 'general', camp: 'black', row: 0, col: 4 },
    { id: 'b-advisor-2', type: 'advisor', camp: 'black', row: 0, col: 5 },
    { id: 'b-elephant-2', type: 'elephant', camp: 'black', row: 0, col: 6 },
    { id: 'b-horse-2', type: 'horse', camp: 'black', row: 0, col: 7 },
    { id: 'b-chariot-2', type: 'chariot', camp: 'black', row: 0, col: 8 },
    { id: 'b-cannon-1', type: 'cannon', camp: 'black', row: 2, col: 1 },
    { id: 'b-cannon-2', type: 'cannon', camp: 'black', row: 2, col: 7 },
    { id: 'b-soldier-1', type: 'soldier', camp: 'black', row: 3, col: 0 },
    { id: 'b-soldier-2', type: 'soldier', camp: 'black', row: 3, col: 2 },
    { id: 'b-soldier-3', type: 'soldier', camp: 'black', row: 3, col: 4 },
    { id: 'b-soldier-4', type: 'soldier', camp: 'black', row: 3, col: 6 },
    { id: 'b-soldier-5', type: 'soldier', camp: 'black', row: 3, col: 8 },

    // Red camp (bottom, rows 5-9)
    { id: 'r-soldier-1', type: 'soldier', camp: 'red', row: 6, col: 0 },
    { id: 'r-soldier-2', type: 'soldier', camp: 'red', row: 6, col: 2 },
    { id: 'r-soldier-3', type: 'soldier', camp: 'red', row: 6, col: 4 },
    { id: 'r-soldier-4', type: 'soldier', camp: 'red', row: 6, col: 6 },
    { id: 'r-soldier-5', type: 'soldier', camp: 'red', row: 6, col: 8 },
    { id: 'r-cannon-1', type: 'cannon', camp: 'red', row: 7, col: 1 },
    { id: 'r-cannon-2', type: 'cannon', camp: 'red', row: 7, col: 7 },
    { id: 'r-chariot-1', type: 'chariot', camp: 'red', row: 9, col: 0 },
    { id: 'r-horse-1', type: 'horse', camp: 'red', row: 9, col: 1 },
    { id: 'r-elephant-1', type: 'elephant', camp: 'red', row: 9, col: 2 },
    { id: 'r-advisor-1', type: 'advisor', camp: 'red', row: 9, col: 3 },
    { id: 'r-general', type: 'general', camp: 'red', row: 9, col: 4 },
    { id: 'r-advisor-2', type: 'advisor', camp: 'red', row: 9, col: 5 },
    { id: 'r-elephant-2', type: 'elephant', camp: 'red', row: 9, col: 6 },
    { id: 'r-horse-2', type: 'horse', camp: 'red', row: 9, col: 7 },
    { id: 'r-chariot-2', type: 'chariot', camp: 'red', row: 9, col: 8 },
  ];
}

export const CLASSICAL_PRESETS: {
  id: string;
  name: string;
  subtitle: string;
  pieces: () => Piece[];
}[] = [
  {
    id: 'standard',
    name: '全盘整阵 · 初始阵列',
    subtitle: '三十二子严阵以待，九路十线全貌呈现',
    pieces: createInitialPieces,
  },
  {
    id: 'dangtoupao',
    name: '橘中秘 · 当头炮对屏风马',
    subtitle: '中路突破与双马护中的经典中盘对峙',
    pieces: () => {
      const base = createInitialPieces();
      return base.map((p) => {
        if (p.id === 'r-cannon-2') return { ...p, row: 7, col: 4 };
        if (p.id === 'b-horse-2') return { ...p, row: 2, col: 6 };
        if (p.id === 'r-horse-2') return { ...p, row: 7, col: 6 };
        if (p.id === 'b-horse-1') return { ...p, row: 2, col: 2 };
        if (p.id === 'r-chariot-2') return { ...p, row: 9, col: 7 };
        if (p.id === 'b-chariot-1') return { ...p, row: 0, col: 1 };
        if (p.id === 'r-soldier-4') return { ...p, row: 5, col: 6 };
        if (p.id === 'b-soldier-4') return { ...p, row: 4, col: 6 };
        return p;
      });
    },
  },
  {
    id: 'qixing',
    name: '古谱残局 · 七星聚会',
    subtitle: '清代四大名局之首，红黑双方各七子凌厉杀阵',
    pieces: () => [
      { id: 'b-general', type: 'general', camp: 'black', row: 0, col: 5 },
      { id: 'b-elephant-2', type: 'elephant', camp: 'black', row: 2, col: 4 },
      { id: 'b-chariot-1', type: 'chariot', camp: 'black', row: 4, col: 3 },
      { id: 'b-soldier-1', type: 'soldier', camp: 'black', row: 5, col: 1 },
      { id: 'b-soldier-2', type: 'soldier', camp: 'black', row: 7, col: 4 },
      { id: 'b-soldier-3', type: 'soldier', camp: 'black', row: 8, col: 4 },
      { id: 'b-soldier-4', type: 'soldier', camp: 'black', row: 8, col: 5 },

      { id: 'r-general', type: 'general', camp: 'red', row: 9, col: 4 },
      { id: 'r-chariot-1', type: 'chariot', camp: 'red', row: 1, col: 7 },
      { id: 'r-chariot-2', type: 'chariot', camp: 'red', row: 4, col: 8 },
      { id: 'r-cannon-1', type: 'cannon', camp: 'red', row: 9, col: 8 },
      { id: 'r-soldier-1', type: 'soldier', camp: 'red', row: 1, col: 3 },
      { id: 'r-soldier-2', type: 'soldier', camp: 'red', row: 1, col: 4 },
      { id: 'r-soldier-3', type: 'soldier', camp: 'red', row: 3, col: 8 },
    ],
  },
];

export function getPieceAt(pieces: Piece[], row: number, col: number): Piece | undefined {
  return pieces.find((p) => p.row === row && p.col === col);
}

function isInsidePalace(camp: Camp, row: number, col: number): boolean {
  if (col < 3 || col > 5) return false;
  if (camp === 'black') return row >= 0 && row <= 2;
  return row >= 7 && row <= 9;
}

function countObstaclesBetween(
  pieces: Piece[],
  r1: number,
  c1: number,
  r2: number,
  c2: number
): number {
  let count = 0;
  if (r1 === r2) {
    const minC = Math.min(c1, c2);
    const maxC = Math.max(c1, c2);
    for (let c = minC + 1; c < maxC; c++) {
      if (getPieceAt(pieces, r1, c)) count++;
    }
  } else if (c1 === c2) {
    const minR = Math.min(r1, r2);
    const maxR = Math.max(r1, r2);
    for (let r = minR + 1; r < maxR; r++) {
      if (getPieceAt(pieces, r, c1)) count++;
    }
  }
  return count;
}

export function getLegalMovesForPiece(piece: Piece, pieces: Piece[]): Position[] {
  const moves: Position[] = [];
  const { row, col, camp, type } = piece;

  const tryAdd = (r: number, c: number) => {
    if (r < 0 || r > 9 || c < 0 || c > 8) return;
    const target = getPieceAt(pieces, r, c);
    if (!target || target.camp !== camp) {
      moves.push({ row: r, col: c });
    }
  };

  switch (type) {
    case 'general': {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        const nr = row + dr;
        const nc = col + dc;
        if (isInsidePalace(camp, nr, nc)) {
          tryAdd(nr, nc);
        }
      }
      const enemyGeneral = pieces.find((p) => p.type === 'general' && p.camp !== camp);
      if (enemyGeneral && enemyGeneral.col === col) {
        if (countObstaclesBetween(pieces, row, col, enemyGeneral.row, enemyGeneral.col) === 0) {
          moves.push({ row: enemyGeneral.row, col: enemyGeneral.col });
        }
      }
      break;
    }

    case 'advisor': {
      const dirs = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];
      for (const [dr, dc] of dirs) {
        const nr = row + dr;
        const nc = col + dc;
        if (isInsidePalace(camp, nr, nc)) {
          tryAdd(nr, nc);
        }
      }
      break;
    }

    case 'elephant': {
      const dirs = [
        [-2, -2],
        [-2, 2],
        [2, -2],
        [2, 2],
      ];
      for (const [dr, dc] of dirs) {
        const nr = row + dr;
        const nc = col + dc;
        if (camp === 'black' && nr > 4) continue;
        if (camp === 'red' && nr < 5) continue;
        const eyeR = row + dr / 2;
        const eyeC = col + dc / 2;
        if (!getPieceAt(pieces, eyeR, eyeC)) {
          tryAdd(nr, nc);
        }
      }
      break;
    }

    case 'horse': {
      const jumps = [
        { dr: -2, dc: -1, legR: -1, legC: 0 },
        { dr: -2, dc: 1, legR: -1, legC: 0 },
        { dr: 2, dc: -1, legR: 1, legC: 0 },
        { dr: 2, dc: 1, legR: 1, legC: 0 },
        { dr: -1, dc: -2, legR: 0, legC: -1 },
        { dr: 1, dc: -2, legR: 0, legC: -1 },
        { dr: -1, dc: 2, legR: 0, legC: 1 },
        { dr: 1, dc: 2, legR: 0, legC: 1 },
      ];
      for (const j of jumps) {
        const legPiece = getPieceAt(pieces, row + j.legR, col + j.legC);
        if (!legPiece) {
          tryAdd(row + j.dr, col + j.dc);
        }
      }
      break;
    }

    case 'chariot': {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        let nr = row + dr;
        let nc = col + dc;
        while (nr >= 0 && nr <= 9 && nc >= 0 && nc <= 8) {
          const target = getPieceAt(pieces, nr, nc);
          if (!target) {
            moves.push({ row: nr, col: nc });
          } else {
            if (target.camp !== camp) {
              moves.push({ row: nr, col: nc });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'cannon': {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        let nr = row + dr;
        let nc = col + dc;
        let jumped = false;
        while (nr >= 0 && nr <= 9 && nc >= 0 && nc <= 8) {
          const target = getPieceAt(pieces, nr, nc);
          if (!jumped) {
            if (!target) {
              moves.push({ row: nr, col: nc });
            } else {
              jumped = true;
            }
          } else {
            if (target) {
              if (target.camp !== camp) {
                moves.push({ row: nr, col: nc });
              }
              break;
            }
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'soldier': {
      const forward = camp === 'red' ? -1 : 1;
      tryAdd(row + forward, col);
      const crossedRiver = camp === 'red' ? row <= 4 : row >= 5;
      if (crossedRiver) {
        tryAdd(row, col - 1);
        tryAdd(row, col + 1);
      }
      break;
    }
  }

  return moves;
}

export function formatChineseNotation(piece: Piece, from: Position, to: Position): string {
  const char = PIECE_LABELS[piece.camp][piece.type].traditional;
  const numerals = piece.camp === 'red' ? RED_ROAD_NUMERALS : BLACK_ROAD_NUMERALS;
  const stepNumerals =
    piece.camp === 'red'
      ? ['一', '二', '三', '四', '五', '六', '七', '八', '九']
      : BLACK_ROAD_NUMERALS;

  const startColStr = numerals[from.col];
  const endColStr = numerals[to.col];

  if (from.row === to.row) {
    return `${char}${startColStr}平${endColStr}`;
  }

  const isForward = piece.camp === 'red' ? to.row < from.row : to.row > from.row;
  const action = isForward ? '進' : '退';

  if (piece.type === 'horse' || piece.type === 'elephant' || piece.type === 'advisor') {
    return `${char}${startColStr}${action}${endColStr}`;
  }

  const distance = Math.abs(to.row - from.row);
  return `${char}${startColStr}${action}${stepNumerals[distance - 1] || distance}`;
}

const BASE_PIECE_VALUE: Record<PieceType, number> = {
  general: 0,
  chariot: 900,
  cannon: 450,
  horse: 400,
  advisor: 200,
  elephant: 200,
  soldier: 100,
};

function computeSinglePieceScore(piece: Piece): number {
  const { type, camp, row, col } = piece;
  let score = BASE_PIECE_VALUE[type];

  const depth = camp === 'red' ? 9 - row : row;
  const crossedRiver = depth >= 5;
  const centerColDist = Math.abs(col - 4);

  switch (type) {
    case 'chariot': {
      if (depth > 0 || (col !== 0 && col !== 8)) score += 35;
      if (col === 3 || col === 5) score += 40;
      if (depth === 4 || depth === 5) score += 35;
      if (depth >= 6) score += 65;
      break;
    }
    case 'cannon': {
      if (col === 4) score += 55;
      if (depth >= 7) score += 45;
      break;
    }
    case 'horse': {
      if (depth >= 2 && (col === 2 || col === 6)) score += 38;
      if (crossedRiver) score += 55 - centerColDist * 6;
      if (depth >= 7 && (col === 2 || col === 3 || col === 5 || col === 6)) {
        score += 75;
      }
      break;
    }
    case 'soldier': {
      if (crossedRiver) {
        score += 110;
        if (depth >= 6 && depth <= 8 && centerColDist <= 1) {
          score += 80;
        } else {
          score += (4 - centerColDist) * 15;
        }
      } else if (depth === 4 && (col === 2 || col === 4 || col === 6)) {
        score += 25;
      }
      break;
    }
    case 'advisor':
    case 'elephant': {
      if (col === 4) score += 20;
      break;
    }
    case 'general': {
      if (depth === 0 && col === 4) score += 15;
      break;
    }
  }

  return score;
}

export function evaluateBoardPosition(
  pieces: Piece[],
  step = 0,
  moveNotation = '初始整阵'
): EvaluationSnapshot {
  let redPower = 20;
  let blackPower = 0;

  let redAdvisors = 0;
  let redElephants = 0;
  let blackAdvisors = 0;
  let blackElephants = 0;

  for (const p of pieces) {
    const val = computeSinglePieceScore(p);
    if (p.camp === 'red') {
      redPower += val;
      if (p.type === 'advisor') redAdvisors++;
      if (p.type === 'elephant') redElephants++;
    } else {
      blackPower += val;
      if (p.type === 'advisor') blackAdvisors++;
      if (p.type === 'elephant') blackElephants++;
    }
  }

  if (redAdvisors === 2 && redElephants === 2) redPower += 45;
  if (blackAdvisors === 2 && blackElephants === 2) blackPower += 45;

  const netScore = Math.round(redPower - blackPower);
  const rawProb = 1 / (1 + Math.exp(-netScore / 380));
  const redWinRate = Math.max(5, Math.min(95, Math.round(rawProb * 100)));

  let summary = '两军均势 · 楚汉相持';
  if (netScore > 450) {
    summary = '红方胜势 · 兵临城下';
  } else if (netScore > 140) {
    summary = '红方占优 · 攻势凌厉';
  } else if (netScore > 45) {
    summary = '红方小优 · 先手得势';
  } else if (netScore < -450) {
    summary = '黑方胜势 · 铁骑压境';
  } else if (netScore < -140) {
    summary = '黑方占优 · 反客为主';
  } else if (netScore < -45) {
    summary = '黑方小优 · 阵脚稳固';
  }

  return {
    step,
    moveNotation,
    netScore,
    redWinRate,
    redPower: Math.round(redPower),
    blackPower: Math.round(blackPower),
    summary,
  };
}

export function getPresetInitialEvaluations(
  presetId: string,
  currentPieces: Piece[]
): EvaluationSnapshot[] {
  const currentEval = evaluateBoardPosition(currentPieces, 0, '当前盘面');

  if (presetId === 'dangtoupao') {
    return [
      { step: 0, moveNotation: '开局整阵', netScore: 20, redWinRate: 51, redPower: 4085, blackPower: 4065, summary: '两军均势 · 严阵以待' },
      { step: 1, moveNotation: '炮二平五', netScore: 75, redWinRate: 55, redPower: 4140, blackPower: 4065, summary: '红方小优 · 当头炮镇中' },
      { step: 2, moveNotation: '馬８進７', netScore: 38, redWinRate: 52, redPower: 4140, blackPower: 4102, summary: '两军均势 · 跃马护中卒' },
      { step: 3, moveNotation: '傌二進三', netScore: 82, redWinRate: 55, redPower: 4184, blackPower: 4102, summary: '红方小优 · 正马出击' },
      { step: 4, moveNotation: '馬２進３', netScore: 44, redWinRate: 53, redPower: 4184, blackPower: 4140, summary: '屏风双马 · 阵脚稳固' },
      { ...currentEval, step: 5, moveNotation: '中盘对峙' },
    ];
  }

  if (presetId === 'qixing') {
    return [
      { step: 0, moveNotation: '残局初形', netScore: -160, redWinRate: 40, redPower: 2540, blackPower: 2700, summary: '黑卒锁宫 · 杀机四伏' },
      { step: 1, moveNotation: '双车逼宫', netScore: 95, redWinRate: 56, redPower: 2680, blackPower: 2585, summary: '红车联攻 · 绝境逢生' },
      { ...currentEval, step: 2, moveNotation: '七星聚会' },
    ];
  }

  return [{ ...currentEval, step: 0, moveNotation: '开局整阵' }];
}

function buildMoveRecordsFromCoords(
  initialPieces: Piece[],
  coordSteps: { from: Position; to: Position }[]
): MoveRecord[] {
  let current = initialPieces.map((p) => ({ ...p }));
  const records: MoveRecord[] = [];

  for (const step of coordSteps) {
    const movingPiece = getPieceAt(current, step.from.row, step.from.col);
    if (!movingPiece) continue;
    const targetPiece = getPieceAt(current, step.to.row, step.to.col);
    const notation = formatChineseNotation(movingPiece, step.from, step.to);

    records.push({
      piece: { ...movingPiece },
      from: { ...step.from },
      to: { ...step.to },
      captured: targetPiece ? { ...targetPiece } : undefined,
      notation,
    });

    current = current
      .filter((p) => !(p.row === step.to.row && p.col === step.to.col))
      .map((p) =>
        p.id === movingPiece.id ? { ...p, row: step.to.row, col: step.to.col } : p
      );
  }

  return records;
}

export function generatePresetDemoMoves(presetId: string): MoveRecord[] {
  const preset = CLASSICAL_PRESETS.find((p) => p.id === presetId) || CLASSICAL_PRESETS[0];
  const basePieces = preset.pieces();

  if (presetId === 'dangtoupao') {
    return buildMoveRecordsFromCoords(basePieces, [
      { from: { row: 9, col: 7 }, to: { row: 5, col: 7 } },
      { from: { row: 2, col: 7 }, to: { row: 2, col: 4 } },
      { from: { row: 5, col: 6 }, to: { row: 4, col: 6 } },
      { from: { row: 2, col: 1 }, to: { row: 4, col: 1 } },
      { from: { row: 5, col: 7 }, to: { row: 5, col: 3 } },
      { from: { row: 0, col: 1 }, to: { row: 4, col: 1 } },
    ]);
  }

  if (presetId === 'qixing') {
    return buildMoveRecordsFromCoords(basePieces, [
      { from: { row: 9, col: 8 }, to: { row: 0, col: 8 } },
      { from: { row: 2, col: 4 }, to: { row: 0, col: 6 } },
      { from: { row: 4, col: 8 }, to: { row: 0, col: 8 } },
      { from: { row: 4, col: 3 }, to: { row: 4, col: 4 } },
      { from: { row: 1, col: 7 }, to: { row: 1, col: 5 } },
    ]);
  }

  return buildMoveRecordsFromCoords(basePieces, [
    { from: { row: 7, col: 7 }, to: { row: 7, col: 4 } },
    { from: { row: 0, col: 7 }, to: { row: 2, col: 6 } },
    { from: { row: 9, col: 7 }, to: { row: 7, col: 6 } },
    { from: { row: 0, col: 8 }, to: { row: 0, col: 7 } },
    { from: { row: 9, col: 8 }, to: { row: 9, col: 7 } },
    { from: { row: 0, col: 1 }, to: { row: 2, col: 2 } },
    { from: { row: 6, col: 2 }, to: { row: 5, col: 2 } },
    { from: { row: 3, col: 2 }, to: { row: 4, col: 2 } },
    { from: { row: 9, col: 7 }, to: { row: 3, col: 7 } },
    { from: { row: 2, col: 1 }, to: { row: 2, col: 0 } },
  ]);
}

export function reconstructBoardAtStep(
  initialPieces: Piece[],
  allMoves: MoveRecord[],
  targetStep: number
): {
  pieces: Piece[];
  capturedByRed: Piece[];
  capturedByBlack: Piece[];
  turn: Camp;
  lastMove: MoveRecord | null;
  evaluations: EvaluationSnapshot[];
} {
  const clampedStep = Math.max(0, Math.min(targetStep, allMoves.length));
  let currentPieces = initialPieces.map((p) => ({ ...p }));
  const capturedByRed: Piece[] = [];
  const capturedByBlack: Piece[] = [];
  const evaluations: EvaluationSnapshot[] = [
    evaluateBoardPosition(currentPieces, 0, '初阵整列'),
  ];

  for (let i = 0; i < clampedStep; i++) {
    const move = allMoves[i];
    if (move.captured) {
      if (move.piece.camp === 'red') {
        capturedByRed.push(move.captured);
      } else {
        capturedByBlack.push(move.captured);
      }
    }

    currentPieces = currentPieces
      .filter((p) => !(p.row === move.to.row && p.col === move.to.col))
      .map((p) =>
        p.id === move.piece.id ? { ...p, row: move.to.row, col: move.to.col } : p
      );

    evaluations.push(evaluateBoardPosition(currentPieces, i + 1, move.notation));
  }

  const lastMove = clampedStep > 0 ? allMoves[clampedStep - 1] : null;
  const turn: Camp = lastMove ? (lastMove.piece.camp === 'red' ? 'black' : 'red') : 'red';

  return {
    pieces: currentPieces,
    capturedByRed,
    capturedByBlack,
    turn,
    lastMove,
    evaluations,
  };
}

export function serializeBoardForAI(pieces: Piece[]): string {
  const redPieces = pieces
    .filter((p) => p.camp === 'red')
    .map(
      (p) =>
        `${PIECE_LABELS.red[p.type].traditional}(${RED_ROAD_NUMERALS[p.col]}路,行${p.row})`
    )
    .join('、');
  const blackPieces = pieces
    .filter((p) => p.camp === 'black')
    .map(
      (p) =>
        `${PIECE_LABELS.black[p.type].traditional}(${BLACK_ROAD_NUMERALS[p.col]}路,行${p.row})`
    )
    .join('、');

  return `红方在场(${pieces.filter((p) => p.camp === 'red').length}子)：${redPieces}\n黑方在场(${pieces.filter((p) => p.camp === 'black').length}子)：${blackPieces}`;
}

export function findBestMoveCandidate(pieces: Piece[], turn: Camp): BestMoveCandidate | null {
  const baseEval = evaluateBoardPosition(pieces, 0, '');
  const activePieces = pieces.filter((p) => p.camp === turn);

  let bestCandidate: BestMoveCandidate | null = null;
  let bestNetForTurn = -Infinity;

  for (const piece of activePieces) {
    const legalMoves = getLegalMovesForPiece(piece, pieces);
    for (const to of legalMoves) {
      const targetPiece = getPieceAt(pieces, to.row, to.col);
      const nextPieces = pieces
        .filter((p) => !(p.row === to.row && p.col === to.col))
        .map((p) => (p.id === piece.id ? { ...p, row: to.row, col: to.col } : p));

      const nextEval = evaluateBoardPosition(nextPieces, 1, '');
      const rawNet = turn === 'red' ? nextEval.netScore : -nextEval.netScore;
      const baseNet = turn === 'red' ? baseEval.netScore : -baseEval.netScore;
      let scoreDelta = rawNet - baseNet;

      let reason = '调运子力，呼应左右两翼阵势';
      if (targetPiece) {
        const capName = PIECE_LABELS[targetPiece.camp][targetPiece.type].traditional;
        scoreDelta += 45;
        reason = `果断击杀敌方「${capName}」，扩大子力与先手优势`;
      } else if (piece.type === 'cannon' && to.col === 4 && piece.col !== 4) {
        scoreDelta += 42;
        reason = '架设当头中炮，直指中路腹地威慑九宫';
      } else if (piece.type === 'horse' && (to.col === 2 || to.col === 6)) {
        scoreDelta += 32;
        reason = '跃马正位构成屏风之势，护卫中路兼顾出车';
      } else if (
        piece.type === 'chariot' &&
        (piece.col === 0 || piece.col === 8) &&
        (to.col === 1 || to.col === 7 || to.col === 3 || to.col === 5)
      ) {
        scoreDelta += 38;
        reason = '亮车抢占要道通途，迅速贯通纵横火力';
      } else if (piece.type === 'chariot' && Math.abs(to.row - piece.row) >= 3) {
        scoreDelta += 28;
        reason = '长车巡河压境，封锁敌方子力出路';
      } else if (piece.type === 'soldier') {
        const crossed = turn === 'red' ? to.row <= 4 : to.row >= 5;
        if (crossed) {
          scoreDelta += 26;
          reason = '兵卒渡河逼近九宫，配合大子撕开防线';
        } else if (to.col === 2 || to.col === 6 || to.col === 4) {
          scoreDelta += 18;
          reason = '挺进三七路或中路先锋，活通本方马路';
        }
      }

      const totalVal = rawNet + scoreDelta * 0.4;
      if (totalVal > bestNetForTurn) {
        bestNetForTurn = totalVal;
        bestCandidate = {
          piece,
          from: { row: piece.row, col: piece.col },
          to,
          captured: targetPiece,
          notation: formatChineseNotation(piece, { row: piece.row, col: piece.col }, to),
          scoreDelta: Math.round(scoreDelta),
          reason,
        };
      }
    }
  }

  return bestCandidate;
}

export function generateLocalDeepAnalysis(
  pieces: Piece[],
  turn: Camp,
  currentEval?: EvaluationSnapshot
): DeepAnalysisSummary {
  const evalSnap = currentEval || evaluateBoardPosition(pieces, 0, '当前盘面');

  const redCenterCannon = pieces.some((p) => p.camp === 'red' && p.type === 'cannon' && p.col === 4);
  const blackCenterCannon = pieces.some((p) => p.camp === 'black' && p.type === 'cannon' && p.col === 4);
  const redActiveChariots = pieces.filter(
    (p) => p.camp === 'red' && p.type === 'chariot' && (p.row < 9 || (p.col !== 0 && p.col !== 8))
  ).length;
  const blackActiveChariots = pieces.filter(
    (p) => p.camp === 'black' && p.type === 'chariot' && (p.row > 0 || (p.col !== 0 && p.col !== 8))
  ).length;
  const redScreenHorses = pieces.filter(
    (p) => p.camp === 'red' && p.type === 'horse' && p.row <= 7 && (p.col === 2 || p.col === 6)
  ).length;
  const blackScreenHorses = pieces.filter(
    (p) => p.camp === 'black' && p.type === 'horse' && p.row >= 2 && (p.col === 2 || p.col === 6)
  ).length;
  const redCrossedSoldiers = pieces.filter((p) => p.camp === 'red' && p.type === 'soldier' && p.row <= 4).length;
  const blackCrossedSoldiers = pieces.filter((p) => p.camp === 'black' && p.type === 'soldier' && p.row >= 5).length;

  let redPoint = '三军整肃，车马待发';
  if (redCenterCannon && redActiveChariots >= 1) {
    redPoint = '当头炮镇中路，车马联攻凌厉';
  } else if (redCenterCannon) {
    redPoint = '红方中炮占优，中路攻势成形';
  } else if (redCrossedSoldiers >= 2) {
    redPoint = '过河兵逼近九宫，前线压迫感强';
  } else if (redActiveChariots >= 1 || redScreenHorses >= 1) {
    redPoint = '红方车马舒展，肋道控制稳健';
  }

  let blackPoint = '阵脚严密，伺机反击';
  if (blackScreenHorses >= 2) {
    blackPoint = '屏风双马护中，车马呼应灵活';
  } else if (blackCenterCannon) {
    blackPoint = '黑架中炮对攻，中路火力针锋相对';
  } else if (blackCrossedSoldiers >= 2) {
    blackPoint = '黑卒渡河锁喉，北军杀机暗藏';
  } else if (blackActiveChariots >= 1 || blackScreenHorses >= 1) {
    blackPoint = '黑方车马灵活，右翼机动充沛';
  }

  let commentary = '';
  if (
    Math.abs(evalSnap.netScore) <= 40 &&
    pieces.length === 32 &&
    !redCenterCannon &&
    !blackCenterCannon
  ) {
    commentary = '两军初阵严整，楚河汉界剑拔弩张；红方握先手之利，宜架中炮或飞相抢占先机。';
  } else if (evalSnap.netScore > 160) {
    commentary = `红方子力与阵位明显占优（${redPoint}），黑方宜稳固士象防线并寻机兑子解围。`;
  } else if (evalSnap.netScore < -160) {
    commentary = `黑方反客为主占据主动（${blackPoint}），红方需谨防中路与底线冷着。`;
  } else {
    commentary = `${redPoint}，${blackPoint}；当前楚汉均势相持，得先者胜。`;
  }

  const candidate = findBestMoveCandidate(pieces, turn);

  return {
    commentary,
    redPoint,
    blackPoint,
    bestMove: candidate ? candidate.notation : turn === 'red' ? '炮二平五' : '馬８進７',
    bestMoveReason: candidate ? candidate.reason : '抢占中路制高点，通联双车要道',
    source: 'local-engine',
  };
}

/**
 * 只读检测指定阵营的统帅（帥/將）当前是否处于对方火力攻击之下（将军态势）
 * 仅用于视觉与音效触发，不干预自由走子规则
 */
export function isCampInCheck(pieces: Piece[], targetCamp: Camp): boolean {
  const general = pieces.find((p) => p.camp === targetCamp && p.type === 'general');
  if (!general) return false;
  const enemyCamp: Camp = targetCamp === 'red' ? 'black' : 'red';
  const attackers = pieces.filter((p) => p.camp === enemyCamp);
  for (const attacker of attackers) {
    const moves = getLegalMovesForPiece(attacker, pieces);
    if (moves.some((m) => m.row === general.row && m.col === general.col)) {
      return true;
    }
  }
  return false;
}

/**
 * 轻量只读战局事件识别（用于自动触发吃子 / 将军 / 绝杀特效与古风音效）
 */
export function detectCombatEvent(
  piecesAfterMove: Piece[],
  moverCamp: Camp,
  captured?: Piece
): { type: CombatEffectType; target?: Position } | null {
  const enemyCamp: Camp = moverCamp === 'red' ? 'black' : 'red';
  const enemyGeneral = piecesAfterMove.find((p) => p.camp === enemyCamp && p.type === 'general');

  // 1. 直接斩将/无帅 -> 绝杀
  if (captured?.type === 'general' || !enemyGeneral) {
    return {
      type: 'checkmate',
      target: captured ? { row: captured.row, col: captured.col } : undefined,
    };
  }

  // 2. 敌方帅/将处于将军状态 -> 进一步只读判断是否无解绝杀
  if (isCampInCheck(piecesAfterMove, enemyCamp)) {
    const defenders = piecesAfterMove.filter((p) => p.camp === enemyCamp);
    let hasEscape = false;

    outer: for (const defender of defenders) {
      const candidateMoves = getLegalMovesForPiece(defender, piecesAfterMove);
      for (const to of candidateMoves) {
        const simulated = piecesAfterMove
          .filter((p) => !(p.row === to.row && p.col === to.col))
          .map((p) => (p.id === defender.id ? { ...p, row: to.row, col: to.col } : p));
        if (!isCampInCheck(simulated, enemyCamp)) {
          hasEscape = true;
          break outer;
        }
      }
    }

    return {
      type: hasEscape ? 'check' : 'checkmate',
      target: { row: enemyGeneral.row, col: enemyGeneral.col },
    };
  }

  // 3. 普通吃子
  if (captured) {
    return {
      type: 'capture',
      target: { row: captured.row, col: captured.col },
    };
  }

  return null;
}

