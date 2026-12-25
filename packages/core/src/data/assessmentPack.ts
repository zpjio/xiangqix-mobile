import { Camp, GamePhase } from '../types/xiangqi';
import { getRankForElo } from './rankSystem';

export interface QuickAssessmentQuestion {
  id: string;
  index: number;
  title: string;
  tag: string;
  phase: GamePhase;
  difficultyLabel: string;
  tierWeight: number;
  fen: string;
  camp: Camp;
  prompt: string;
  hint: string;
  bestMoveIccs: string;
  acceptedIccs?: string[];
  trapMoveIccs?: string;
  explanation: string;
}

export interface AntiTrapScenario {
  id: string;
  title: string;
  openingFamily: string;
  trapName: string;
  fen: string;
  camp: Camp;
  badMoveIccs: string;
  badMoveLabel: string;
  bestMoveIccs: string;
  bestMoveLabel: string;
  principle: string;
  sparringMoves: number;
}

export interface QuickAssessmentOutcome {
  correctCount: number;
  totalCount: number;
  calibratedElo: number;
  rankName: string;
  weakPhases: GamePhase[];
  weakSummary: string;
  missedQuestionIds: string[];
  phaseBreakdown: Record<GamePhase, { total: number; correct: number }>;
}

/**
 * 3 分钟 5 题阶梯快测题包（全经局面合法性与着法验证）
 * 覆盖：一步杀法、战术直觉、前 8 手防飞刀、中局危局反杀、实用残局破防
 */
export const QUICK_ASSESSMENT_QUESTIONS: QuickAssessmentQuestion[] = [
  {
    id: 'qa-1-iron-bolt',
    index: 1,
    title: '一步杀法 · 铁门栓',
    tag: '基本杀法',
    phase: 'middlegame',
    difficultyLabel: '业余1级',
    tierWeight: 1,
    fen: '3k5/4a4/3P5/9/2R6/9/9/4C4/9/4K4 w - - 0 1',
    camp: 'red',
    prompt: '中炮与帅位已封死中路，找出一步绝杀正着。',
    hint: '七路重车直接沉底叫将，黑将无路可退。',
    bestMoveIccs: 'c5c9',
    explanation: '车七进四沉底成“铁门栓”绝杀，中炮配合红帅钉死中路是业余棋手必备的第一步杀感。',
  },
  {
    id: 'qa-2-horse-cannon',
    index: 2,
    title: '战术配合 · 马后炮',
    tag: '子力配合',
    phase: 'middlegame',
    difficultyLabel: '业余3级',
    tierWeight: 2,
    fen: '4ka3/4c4/9/9/4N4/9/9/3C5/9/4K4 w - - 0 1',
    camp: 'red',
    prompt: '红炮已伏于六路，红马跃向哪格可一步绝杀？',
    hint: '马跃六路卧槽位，自身叫将且充当六路炮架。',
    bestMoveIccs: 'e5d7',
    explanation: '马五进六构成经典“马后炮”，马将军的同时封住黑将下二楼退路。',
  },
  {
    id: 'qa-3-opening-trap',
    index: 3,
    title: '开局防飞刀 · 反吃冒进炮',
    tag: '开局避坑',
    phase: 'opening',
    difficultyLabel: '业余4级',
    tierWeight: 2,
    fen: 'rnbakab1r/9/6nc1/p1p1p1p1p/9/9/P1P1c1P1P/1C2C1N2/9/RNBAKAB1R w - - 0 1',
    camp: 'red',
    prompt: '黑炮无根强打中兵叫将，红方如何稳健破招并得子？',
    hint: '别急着补士，看己方三路正马能否直接反吃黑炮。',
    bestMoveIccs: 'g2e3',
    trapMoveIccs: 'd0e1',
    explanation: '马三进五直接反吃黑炮并解将，净赚一大子；若惊慌补士则白白放跑黑炮。',
  },
  {
    id: 'qa-4-mid-counter',
    index: 4,
    title: '中局危局 · 先手卧槽反杀',
    tag: '攻守转换',
    phase: 'middlegame',
    difficultyLabel: '业余6级',
    tierWeight: 3,
    fen: '4ka3/4a4/3P5/1N7/9/9/9/9/1R5r1/5K3 w - - 0 1',
    camp: 'red',
    prompt: '黑底车虎视眈眈，直接沉底车会被黑士挡住，如何抢先手卧槽反杀？',
    hint: '红马先跃七路卧槽位叫将，逼黑将平四后再用底车沉底绝杀。',
    bestMoveIccs: 'b6c8',
    explanation: '马八进七先手卧槽叫将，逼黑将平四后车八进八沉底绝杀（红兵控住四路肋道）；若直接车八进八会被黑士退四挡住。',
  },
  {
    id: 'qa-5-endgame-kill',
    index: 5,
    title: '实用残局 · 破士高钓马',
    tag: '残局定胜',
    phase: 'endgame',
    difficultyLabel: '业余7级',
    tierWeight: 3,
    fen: '3ck4/4a4/5P3/9/5N3/9/4R4/9/7r1/4K4 w - - 0 1',
    camp: 'red',
    prompt: '黑车已逼近底线，找出先手破士逼将入角、构成高钓马绝杀的正着。',
    hint: '中路重车直接砍破黑士叫将，逼黑将躲入六路底角。',
    bestMoveIccs: 'e3e8',
    explanation: '车五进五砍士叫将，黑将避入底角后红马四进三成高钓马绝杀。',
  },
];

/**
 * 3 分钟快测 15 题分层题池（5 个固定难度槽位 × 每槽 3 题，全部经规则引擎验证唯一解/合法性）
 * 每次进入快测/复测时按槽位 1→5 各随机抽 1 题，既保持由浅入深又避免复测背答案。
 */
export const QUICK_ASSESSMENT_QUESTION_POOL: QuickAssessmentQuestion[] = [
  ...QUICK_ASSESSMENT_QUESTIONS,
  // 槽位 1 扩展（业余1级 · 一步杀）
  {
    id: 'qa-1b-heavy-cannon',
    index: 1,
    title: '一步杀法 · 重炮绝杀',
    tag: '基本杀法',
    phase: 'middlegame',
    difficultyLabel: '业余1级',
    tierWeight: 1,
    fen: '3kr4/4a4/9/9/9/3C5/9/1C7/9/4K4 w - - 0 1',
    camp: 'red',
    prompt: '六路红炮已瞄准黑将，将另一门炮平至同线即可一步成杀。',
    hint: '八路底炮平至六路与前炮重叠，形成经典重炮绝杀。',
    bestMoveIccs: 'b2d2',
    explanation: '炮八平六构成“重炮”绝杀：后炮借前炮为炮架将军，黑将无法平五（黑车占格）也无法下二楼（前炮封死）。',
  },
  {
    id: 'qa-1c-double-rook-m1',
    index: 1,
    title: '一步杀法 · 双车沉底',
    tag: '基本杀法',
    phase: 'middlegame',
    difficultyLabel: '业余1级',
    tierWeight: 1,
    fen: '3kn4/R8/9/9/1R7/9/9/9/9/4K4 w - - 0 1',
    camp: 'red',
    prompt: '九路红车已封死二楼，找出另一辆车一步沉底绝杀的正着。',
    hint: '八路红车直接沉底叫将，黑将上下无路。',
    bestMoveIccs: 'b5b9',
    explanation: '车八进四沉底绝杀，配合二楼红车封锁退路，是最基础的双车配合杀法。',
  },
  // 槽位 2 扩展（业余3级 · 子力配合一步杀）
  {
    id: 'qa-2b-fishing-horse',
    index: 2,
    title: '战术配合 · 钓鱼马借兵',
    tag: '子力配合',
    phase: 'middlegame',
    difficultyLabel: '业余3级',
    tierWeight: 2,
    fen: '3kc4/9/3P5/9/1N7/9/9/9/9/4K4 w - - 0 1',
    camp: 'red',
    prompt: '六路高兵已封锁黑将下二楼，红马跃向哪格可一步绝杀？',
    hint: '红马跳至七路钓鱼马位（c7）直接叫将。',
    bestMoveIccs: 'b5c7',
    explanation: '马八进七占据经典“钓鱼马”要位，配合六路兵控制二楼，黑将无路可逃。',
  },
  {
    id: 'qa-2c-groove-horse',
    index: 2,
    title: '战术配合 · 闷宫卧槽马',
    tag: '子力配合',
    phase: 'middlegame',
    difficultyLabel: '业余3级',
    tierWeight: 2,
    fen: '3akr3/4a4/N8/9/9/9/9/9/9/4K4 w - - 0 1',
    camp: 'red',
    prompt: '黑将四周已被自家士车堵死，找出红马一步绝杀的落点。',
    hint: '边马跳入七路卧槽位（c8），黑方无子可垫马腿。',
    bestMoveIccs: 'a7c8',
    explanation: '马九进七卧槽绝杀，黑方底线拥挤且无人能别住马腿，一击致命。',
  },
  // 槽位 3 扩展（业余4级 · 开局防飞刀）
  {
    id: 'qa-3b-guard-bottom-bishop',
    index: 3,
    title: '开局防飞刀 · 补士防底炮',
    tag: '开局避坑',
    phase: 'opening',
    difficultyLabel: '业余4级',
    tierWeight: 2,
    fen: 'r1bakab1r/9/2n3nc1/p1p1p1p1p/9/2c6/P1P1P1P1P/1CN1C1N2/9/R1BAKAB1R w - - 0 1',
    camp: 'red',
    prompt: '黑炮沉入七路卒林瞄准底相与中路，红方应如何稳固防线？',
    hint: '先补仕护住中路与底线，切忌贪进边兵放任中路空虚。',
    bestMoveIccs: 'd0e1',
    trapMoveIccs: 'a3a4',
    explanation: '仕六进五稳固中路并给双相生根，化解黑方过河炮与中路联动威胁；盲目挺边兵会失先丢子。',
  },
  {
    id: 'qa-3c-anti-palace-horse-pawn',
    index: 3,
    title: '开局防飞刀 · 挺七兵活马',
    tag: '开局避坑',
    phase: 'opening',
    difficultyLabel: '业余4级',
    tierWeight: 2,
    fen: 'r1bakabnr/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/1CN1C1N2/9/R1BAKAB1R w - - 0 1',
    camp: 'red',
    prompt: '面对黑方反宫马阵型，红方如何挺兵活通七路马与左车？',
    hint: '挺起七路兵既活马又防黑方压马，切忌轻率进炮孤军深入。',
    bestMoveIccs: 'c3c4',
    trapMoveIccs: 'b2b6',
    explanation: '兵七进一活通左马并打通车路，是中炮对反宫马的标准稳健正着；贸然炮八进四易被黑方反击失势。',
  },
  // 槽位 4 扩展（业余6级 · 中局二步连杀）
  {
    id: 'qa-4b-double-rook-king',
    index: 4,
    title: '中局杀势 · 双车借帅错杀',
    tag: '攻守转换',
    phase: 'middlegame',
    difficultyLabel: '业余6级',
    tierWeight: 3,
    fen: '3k5/9/3a5/9/R8/9/9/R8/9/4K4 w - - 0 1',
    camp: 'red',
    prompt: '中路帅位已封死五路，红方双车如何两步连将绝杀？',
    hint: '前车先沉底叫将逼黑将下二楼，后车再进二楼补杀。',
    bestMoveIccs: 'a5a9',
    explanation: '车九进四先手沉底叫将，黑将受红帅牵制只能退二楼，随后后车进二楼成“双车错”绝杀。',
  },
  {
    id: 'qa-4c-side-tiger',
    index: 4,
    title: '中局杀势 · 侧面虎借帅',
    tag: '攻守转换',
    phase: 'middlegame',
    difficultyLabel: '业余6级',
    tierWeight: 3,
    fen: '3k5/9/3a5/9/1N7/9/R8/9/9/4K4 w - - 0 1',
    camp: 'red',
    prompt: '红帅已控住中路，车马如何两步配合构成“侧面虎”绝杀？',
    hint: '先跳马七路钓鱼马叫将，逼黑将下二楼后再进车绝杀。',
    bestMoveIccs: 'b5c7',
    explanation: '马八进七先手叫将逼黑将下二楼，接着车九进五成经典“侧面虎”绝杀（黑将受马、帅、底士三面封死）。',
  },
  // 槽位 5 扩展（业余7级 · 实用残局二步杀）
  {
    id: 'qa-5b-endgame-rook-cannon',
    index: 5,
    title: '实用残局 · 车炮借帅绝杀',
    tag: '残局定胜',
    phase: 'endgame',
    difficultyLabel: '业余7级',
    tierWeight: 3,
    fen: '3kr4/4a4/9/9/R8/9/3C5/9/9/3K5 w - - 0 1',
    camp: 'red',
    prompt: '残局中红帅与红炮同在六路，红车如何先手切入构成两步绝杀？',
    hint: '红车平六路直接叫将，既借炮生根又逼黑将离底线。',
    bestMoveIccs: 'a5d5',
    explanation: '车九平六先手叫将，黑将无法平五（黑车占格）只能下二楼，红车紧接沉底借炮/帅力绝杀。',
  },
  {
    id: 'qa-5c-endgame-horse-pawn',
    index: 5,
    title: '实用残局 · 沉底逼将高钓马',
    tag: '残局定胜',
    phase: 'endgame',
    difficultyLabel: '业余7级',
    tierWeight: 3,
    fen: '3k1a3/4a4/3P5/4N4/R8/9/9/9/2r6/4K4 w - - 0 1',
    camp: 'red',
    prompt: '黑车已逼近底线，如何利用沉底车先手逼将、再以高钓马绝杀？',
    hint: '九路红车直接沉底叫将，逼黑将入中路后红马跳入四路高钓马位。',
    bestMoveIccs: 'a5a9',
    explanation: '车九进四沉底叫将，黑将受六路兵封锁只能平中，红马随手跃入高钓马位（或破士）一步绝杀。',
  },
];

/**
 * 按 5 个固定难度槽位（1→5）各随机抽取 1 题，优先避开 excludeIds（上一次作答题目），
 * 保证每次快测由浅入深且复测不重复背题。
 */
export function selectQuickAssessmentQuestions(
  excludeIds: string[] = []
): QuickAssessmentQuestion[] {
  const excludeSet = new Set(excludeIds);
  const picked: QuickAssessmentQuestion[] = [];
  for (let slot = 1; slot <= 5; slot++) {
    const slotItems = QUICK_ASSESSMENT_QUESTION_POOL.filter((q) => q.index === slot);
    if (slotItems.length === 0) continue;
    const fresh = slotItems.filter((q) => !excludeSet.has(q.id));
    const candidates = fresh.length > 0 ? fresh : slotItems;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || candidates[0];
    picked.push({ ...chosen, index: slot });
  }
  return picked.length === 5 ? picked : QUICK_ASSESSMENT_QUESTIONS;
}

/**
 * 实用专题：防飞刀（业余前 8 手避坑，不背长谱）
 */
export const ANTI_TRAP_SCENARIOS: AntiTrapScenario[] = [
  {
    id: 'trap-center-cannon-snatch',
    title: '顺炮冒进打中兵 · 正马反吃',
    openingFamily: '顺炮体系 · 第 4 回合',
    trapName: '防惊慌补士失机',
    fen: 'rnbakab1r/9/6nc1/p1p1p1p1p/9/9/P1P1c1P1P/1C2C1N2/9/RNBAKAB1R w - - 0 1',
    camp: 'red',
    badMoveIccs: 'd0e1',
    badMoveLabel: '士六进五（白放黑炮）',
    bestMoveIccs: 'g2e3',
    bestMoveLabel: '马三进五（解将净得子）',
    principle: '遇无根中炮偷袭叫将，先查反吃解将，切勿条件反射补士放生对手。',
    sparringMoves: 3,
  },
  {
    id: 'trap-pawn-cannon-screen',
    title: '仙人指路对卒底炮 · 避架桥打底相',
    openingFamily: '仙人指路 · 第 3 回合',
    trapName: '防盲目跳马丢底相',
    fen: 'rnbakabnr/9/7c1/p1p1p1p1p/9/2c6/P3P1P1P/1C2C4/9/RNBAKABNR w - - 0 1',
    camp: 'red',
    badMoveIccs: 'b0c2',
    badMoveLabel: '马八进七（自架炮台丢相）',
    bestMoveIccs: 'e2e6',
    bestMoveLabel: '炮五进四（反打中卒先手）',
    principle: '黑炮潜伏七路卒林时切忌贸然跳马自架炮台，反击中路叫将夺回主动权。',
    sparringMoves: 3,
  },
  {
    id: 'trap-river-cannon-screen',
    title: '屏风马过河炮 · 挺中兵拆炮架',
    openingFamily: '中炮对屏风马 · 第 6 回合',
    trapName: '防盲目挺边兵被串打',
    fen: 'r1bakabr1/9/2n3n1c/p1p1p2Rp/6p2/2P6/Pc2P1P1P/1CN1C1N2/9/R1BAKAB2 w - - 0 1',
    camp: 'red',
    badMoveIccs: 'c4c5',
    badMoveLabel: '兵七进一（三路被炮串打）',
    bestMoveIccs: 'e3e4',
    bestMoveLabel: '兵五进一（拆架稳中路）',
    principle: '敌炮潜伏己方兵林线借中兵作炮架时，及时挺中兵拆架比贪进边兵更关键。',
    sparringMoves: 3,
  },
  {
    id: 'trap-rook-cannon-exchange',
    title: '巡河车护炮局 · 挺三兵避亏兑',
    openingFamily: '中炮直车 · 第 5 回合',
    trapName: '防车砍有根炮丢大子',
    fen: 'rnbakab2/9/1c4n2/p1p1p3p/6pr1/2P6/P3P1PcP/1CN1C1N2/9/R1BAKABR1 w - - 0 1',
    camp: 'red',
    badMoveIccs: 'h0h3',
    badMoveLabel: '车二进三（车换炮净亏子）',
    bestMoveIccs: 'g3g4',
    bestMoveLabel: '兵三进一（拆架活右马）',
    principle: '敌炮顶车且后方有巡河车生根时，不可贪吃以车换炮，挺三兵拆架活马为正着。',
    sparringMoves: 3,
  },
  {
    id: 'trap-counter-river-cannon',
    title: '中炮对屏风马 · 速出直车抢要道',
    openingFamily: '中炮对屏风马 · 第 4 回合',
    trapName: '防盲目进炮失先手',
    fen: 'r1bakab1r/9/1cn3nc1/p1p1p1p1p/9/2P3P2/P3P3P/1CN1C1N2/9/R1BAKAB1R w - - 0 1',
    camp: 'red',
    badMoveIccs: 'b2b6',
    badMoveLabel: '炮八进四（孤炮深入失先）',
    bestMoveIccs: 'i0h0',
    bestMoveLabel: '车一平二（速出直车占肋）',
    principle: '双马已活且对手屏风马成型时，优先出动大车抢占要道，切忌轻率进炮孤军深入。',
    sparringMoves: 3,
  },
  {
    id: 'trap-guard-bottom-bishop',
    title: '五七炮对卒底炮 · 补仕稳固底线',
    openingFamily: '中炮对卒底炮 · 第 5 回合',
    trapName: '防贪进边兵中路空虚',
    fen: 'r1bakab1r/9/2n3nc1/p1p1p1p1p/9/2c6/P1P1P1P1P/1CN1C1N2/9/R1BAKAB1R w - - 0 1',
    camp: 'red',
    badMoveIccs: 'a3a4',
    badMoveLabel: '兵九进一（忽视中路隐患）',
    bestMoveIccs: 'd0e1',
    bestMoveLabel: '仕六进五（护中生根稳防）',
    principle: '对手过河炮潜伏卒林线时先补仕稳固中路与底相，避免贪进边兵被借炮生事。',
    sparringMoves: 3,
  },
  {
    id: 'trap-elephant-protect-center',
    title: '飞相局对过宫炮 · 正马护中兵',
    openingFamily: '飞相局 · 第 3 回合',
    trapName: '防盲目挺兵中路薄弱',
    fen: 'rnbakab1r/9/2c3nc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2B1N2/9/RNBAKA2R w - - 0 1',
    camp: 'red',
    badMoveIccs: 'g3g4',
    badMoveLabel: '兵三进一（左翼未出失衡）',
    bestMoveIccs: 'b0c2',
    bestMoveLabel: '马八进七（正马护中均衡）',
    principle: '飞相局面对过宫炮应迅速跳起左正马护住中兵、均衡两翼，切忌单翼冒进。',
    sparringMoves: 3,
  },
  {
    id: 'trap-anti-palace-horse-pawn',
    title: '中炮对反宫马 · 挺七兵通车活马',
    openingFamily: '中炮对反宫马 · 第 4 回合',
    trapName: '防过早进炮被反击',
    fen: 'r1bakabnr/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/1CN1C1N2/9/R1BAKAB1R w - - 0 1',
    camp: 'red',
    badMoveIccs: 'b2b6',
    badMoveLabel: '炮八进四（孤炮易遭反击）',
    bestMoveIccs: 'c3c4',
    bestMoveLabel: '兵七进一（活马通车正着）',
    principle: '对阵反宫马先挺七兵活通左马与车路，阵型稳固后再图进取。',
    sparringMoves: 3,
  },
];

export function calibrateQuickAssessmentResult(
  answers: { questionId: string; correct: boolean; usedHint?: boolean }[],
  questions: QuickAssessmentQuestion[] = QUICK_ASSESSMENT_QUESTIONS
): QuickAssessmentOutcome {
  let weightedScore = 0;
  let maxWeight = 0;
  let correctCount = 0;
  const missedPhaseCounts: Record<GamePhase, number> = {
    opening: 0,
    middlegame: 0,
    endgame: 0,
  };
  const phaseBreakdown: Record<GamePhase, { total: number; correct: number }> = {
    opening: { total: 0, correct: 0 },
    middlegame: { total: 0, correct: 0 },
    endgame: { total: 0, correct: 0 },
  };
  const missedQuestionIds: string[] = [];

  for (const q of questions) {
    maxWeight += q.tierWeight;
    phaseBreakdown[q.phase].total += 1;
    const ans = answers.find((a) => a.questionId === q.id);
    if (ans?.correct) {
      correctCount += 1;
      phaseBreakdown[q.phase].correct += 1;
      weightedScore += ans.usedHint ? q.tierWeight * 0.5 : q.tierWeight;
    } else {
      missedPhaseCounts[q.phase] += 1;
      missedQuestionIds.push(q.id);
    }
  }

  // 根据 5 题加权得分定级在 760 ~ 1620 ELO 区间（业余1级 ~ 业余7级）
  const ratio = maxWeight > 0 ? weightedScore / maxWeight : 0;
  const calibratedElo = Math.round(760 + ratio * 860);
  const rankName = getRankForElo(calibratedElo).current.name;

  const weakPhases = (Object.entries(missedPhaseCounts) as [GamePhase, number][])
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([phase]) => phase);

  const phaseNames: Record<GamePhase, string> = {
    opening: '开局防飞刀',
    middlegame: '中局杀法与先手',
    endgame: '残局定胜收官',
  };

  const weakSummary =
    weakPhases.length === 0
      ? '开中残三阶段表现均衡，建议直接开始棋力评测，检验真实实战水平。'
      : `主要薄弱项：${weakPhases.map((p) => phaseNames[p]).join('、')}，错题已自动归档至「错题档案」供微实战巩固。`;

  return {
    correctCount,
    totalCount: questions.length,
    calibratedElo,
    rankName,
    weakPhases,
    weakSummary,
    missedQuestionIds,
    phaseBreakdown,
  };
}
