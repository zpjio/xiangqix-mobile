import { Camp, ChessStyleAxes, ChessStyleProfile, MoveRecord } from '../types/xiangqi';

export interface MbtiQuizOption {
  id: string;
  label: string;
  subtext: string;
  delta: Partial<ChessStyleAxes>;
}

export interface MbtiQuizScenario {
  id: string;
  question: string;
  sceneHint: string;
  options: MbtiQuizOption[];
}

export interface ChessMbtiArchetype {
  code: string; // e.g. ATRF
  title: string;
  pieceChar: string;
  classicEcho: string;
  badge: string;
  tagline: string;
  verse: string;
  description: string;
  strength: string;
  blindspot: string;
  nemesis: string;
  soulmate: string;
}

export const MBTI_QUIZ_SCENARIOS: MbtiQuizScenario[] = [
  {
    id: 'q1-opening',
    question: '开局第 1 手，你更习惯怎么亮招？',
    sceneHint: '先手落子见气度',
    options: [
      {
        id: 'q1-a',
        label: '架当头炮，中路正面抢攻',
        subtext: '先声夺人，先把气势占住',
        delta: { aggression: 18, tactical: 8 },
      },
      {
        id: 'q1-b',
        label: '飞相或挺兵探路，先看对方招法',
        subtext: '后发制人，稳字当头',
        delta: { aggression: -18, tactical: -8 },
      },
    ],
  },
  {
    id: 'q2-trade',
    question: '你的大马被对方小卒盯住，但另一侧可直逼老将，你选？',
    sceneHint: '取舍之间见胆色',
    options: [
      {
        id: 'q2-a',
        label: '弃马不顾，直接抢攻入局',
        subtext: '弃子争先，以杀止杀',
        delta: { aggression: 14, risk: 20, tactical: 10 },
      },
      {
        id: 'q2-b',
        label: '先退马保子，稳住阵脚再算账',
        subtext: '留得实子，从容图之',
        delta: { aggression: -12, risk: -18, tactical: -6 },
      },
    ],
  },
  {
    id: 'q3-pace',
    question: '面对复杂的中局局面，你通常会怎么落子？',
    sceneHint: '直觉快棋 vs 沉心深算',
    options: [
      {
        id: 'q3-a',
        label: '看准大方向，三两秒果断落子',
        subtext: '棋感敏锐，以快打慢',
        delta: { pace: 22, risk: 8 },
      },
      {
        id: 'q3-b',
        label: '把对方后续两三步应对算清再走',
        subtext: '谋定后动，落子无悔',
        delta: { pace: -22, risk: -10 },
      },
    ],
  },
  {
    id: 'q4-plan',
    question: '下棋时最让你畅快的瞬间是？',
    sceneHint: '偏爱杀招还是控局',
    options: [
      {
        id: 'q4-a',
        label: '抓住破绽，“捉双”或“马后炮”一击得手',
        subtext: '剑走偏锋，专取寸隙',
        delta: { tactical: 20, risk: 6 },
      },
      {
        id: 'q4-b',
        label: '阵型滴水不漏，把对手步步逼到无子可走',
        subtext: '运筹帷幄，全局掌控',
        delta: { tactical: -20, risk: -8 },
      },
    ],
  },
  {
    id: 'q5-behind',
    question: '不慎丢了一颗大子落入下风，你会怎么应战？',
    sceneHint: '逆境棋风见韧性',
    options: [
      {
        id: 'q5-a',
        label: '全军压上把局面搅乱，险中求胜',
        subtext: '置之死地，敢搏一线生机',
        delta: { risk: 20, aggression: 12 },
      },
      {
        id: 'q5-b',
        label: '补齐士象稳固防线，耐心静待对手犯错',
        subtext: '沉心周旋，伺机反制',
        delta: { risk: -18, aggression: -12 },
      },
    ],
  },
];

const ARCHETYPE_MAP: Record<string, ChessMbtiArchetype> = {
  ATRF: {
    code: 'ATRF',
    title: '烈风奇袭客',
    pieceChar: '炮',
    classicEcho: '气韵近于《橘中秘》· 中炮急攻流',
    badge: '猛攻 · 杀伐 · 奇袭 · 闪电',
    tagline: '落子如风，敢以孤军直捣黄龙',
    verse: '其疾如风，侵略如火，落子惊雷',
    description: '棋盘上信奉以攻代守，节奏明快凌厉，常借弃子抢先手，在对手阵脚未稳时一举破局。',
    strength: '中局爆发力极强，常以冷门弃子抢攻打乱稳健型对手的节奏。',
    blindspot: '出子偏快时偶有顾此失彼，收放之间宜多留意后防士象。',
    nemesis: 'DSCM · 不动明王',
    soulmate: 'ATCM · 玉面算师',
  },
  ATRM: {
    code: 'ATRM',
    title: '破军重炮手',
    pieceChar: '车',
    classicEcho: '气韵近于《适情雅趣》· 弃子破阵流',
    badge: '猛攻 · 杀伐 · 奇袭 · 深思',
    tagline: '谋定而后动，一击必中的重装杀手',
    verse: '静观其变，蓄势千钧，一炮破千军',
    description: '落子前沉心深算，一旦看准杀机便毫不迟疑，弃子强攻气势如虹，专破铜墙铁壁。',
    strength: '深算之后的雷霆一击极具压迫感，中盘强杀成局率极高。',
    blindspot: '执着于华丽入局时，偶会错过简明兑子取胜的稳妥路径。',
    nemesis: 'DSCF · 禅意守门人',
    soulmate: 'ASCF · 清风布局师',
  },
  ATCF: {
    code: 'ATCF',
    title: '快剑寻隙客',
    pieceChar: '马',
    classicEcho: '气韵近于《百局象棋谱》· 灵动快杀流',
    badge: '猛攻 · 杀伐 · 精密 · 闪电',
    tagline: '眼疾手快，专取寸隙的战术利刃',
    verse: '剑出无声，寸隙必争，快刃斩乱麻',
    description: '手速轻快却少有漏着，善在电光石火间敏锐捕捉破绽，以捉双、抽车等精巧手段滚大优势。',
    strength: '快棋局中的天生好手，乱战里依然能保持极高的算子精度。',
    blindspot: '遇上步步紧逼的长盘拉锯残局时，容易在耐心消耗中急于求成。',
    nemesis: 'DSRM · 磐石诡士',
    soulmate: 'DTRF · 诡道伏兵',
  },
  ATCM: {
    code: 'ATCM',
    title: '玉面算师',
    pieceChar: '帅',
    classicEcho: '气韵近于《橘中秘》· 精密入局流',
    badge: '猛攻 · 杀伐 · 精密 · 深思',
    tagline: '从容落子，步步紧逼的清雅杀手',
    verse: '胸有成竹，纤毫不爽，谈笑定乾坤',
    description: '攻势凌厉而章法严密，每一手进击都经由细密推演，往往在不动声色间封死对手退路。',
    strength: '攻守兼备且准确度高，极少在进攻途中留给对手反扑缝隙。',
    blindspot: '面对全无章法的野路子乱战时，前盘偶需多费几分心神适应。',
    nemesis: 'ASRM · 破阵狂生',
    soulmate: 'ATRF · 烈风奇袭客',
  },
  ASRF: {
    code: 'ASRF',
    title: '铁骑先锋',
    pieceChar: '车',
    classicEcho: '气韵近于《自出洞来无敌手》· 渡河强推流',
    badge: '猛攻 · 阵地 · 奇袭 · 闪电',
    tagline: '大军压境，以势迫人的快节奏统帅',
    verse: '铁骑渡河，长驱直入，势如破竹',
    description: '惯于快步推进、全军过河，不急于一时硬杀，而是凭子力联动的浩荡声势压迫对手喘不过气。',
    strength: '全局推进感极强，擅长车马炮协同抢占河口与肋道要冲。',
    blindspot: '过河过急时偶有前后脱节，后方底线与士象容易顾此失彼。',
    nemesis: 'DTCM · 冷面狙击客',
    soulmate: 'DSCM · 不动明王',
  },
  ASRM: {
    code: 'ASRM',
    title: '破阵狂生',
    pieceChar: '车',
    classicEcho: '气韵近于《韬略元机》· 重兵破阵流',
    badge: '猛攻 · 阵地 · 奇袭 · 深思',
    tagline: '厚积薄发，以重兵硬撼防线的将才',
    verse: '重兵合围，胆气过人，破阵见真章',
    description: '先从容布下厚重威慑之势，算准时机再骤然发难强行突破，自带慢热却惊人的中盘爆发力。',
    strength: '大局观与胆色兼备，常在中局相持阶段强行撕开决定性缺口。',
    blindspot: '构思较深、用时偏慢，在限时快棋中需留意读秒节奏。',
    nemesis: 'ATCF · 快剑寻隙客',
    soulmate: 'ATCM · 玉面算师',
  },
  ASCF: {
    code: 'ASCF',
    title: '清风布局师',
    pieceChar: '马',
    classicEcho: '气韵近于《事林广记》· 轻灵先手流',
    badge: '猛攻 · 阵地 · 精密 · 闪电',
    tagline: '行云流水，暗藏机锋的节奏大师',
    verse: '行云流水，步步生风，先手入囊中',
    description: '开中局落子轻盈舒展，极少出现无谓错漏，靠一步步细腻的先手积累将胜势稳稳握在掌中。',
    strength: '子力协调度极高，开中局极少陷入被捉双或子力阻塞的窘境。',
    blindspot: '有时偏爱阵型舒展好看，错过了早早直接强袭定局的良机。',
    nemesis: 'DTRM · 藏锋刺客',
    soulmate: 'ATRM · 破军重炮手',
  },
  ASCM: {
    code: 'ASCM',
    title: '经纬谋士',
    pieceChar: '帅',
    classicEcho: '气韵近于《梅花泉》· 经纬运子流',
    badge: '猛攻 · 阵地 · 精密 · 深思',
    tagline: '运筹帷幄，步步为营的古典名家',
    verse: '经纬纵横，运筹帷幄，一子定河山',
    description: '每一步棋皆兼顾大局纵深与精细算路，如在楚河汉界间铺开一幅进退有据的兵法长卷。',
    strength: '棋风均衡少有短板，顺风局稳如磐石，极擅高强度长盘较量。',
    blindspot: '落入劣势时偏重正手周旋，较少剑走偏锋去搏险中求胜。',
    nemesis: 'DTRF · 诡道伏兵',
    soulmate: 'DTCF · 幽谷捕手',
  },
  DTRF: {
    code: 'DTRF',
    title: '诡道伏兵',
    pieceChar: '炮',
    classicEcho: '气韵近于《梅花谱》· 屏风马奇袭流',
    badge: '稳守 · 杀伐 · 奇袭 · 闪电',
    tagline: '敛锋待机，专打防反的灵动奇兵',
    verse: '藏锋于鞘，诱敌深入，反手定胜负',
    description: '初看退守半场似无波澜，实则暗炮冷马处处埋伏，专候对手冒进露怯时闪电反击。',
    strength: '防守反击转换极快，最擅在看似胶着的乱战中骤然翻盘。',
    blindspot: '遇上同样沉得住气的控盘高手时，容易先按捺不住主动求变。',
    nemesis: 'ASCM · 经纬谋士',
    soulmate: 'ATCF · 快剑寻隙客',
  },
  DTRM: {
    code: 'DTRM',
    title: '藏锋刺客',
    pieceChar: '马',
    classicEcho: '气韵近于《心武残篇》· 藏锋反杀流',
    badge: '稳守 · 杀伐 · 奇袭 · 深思',
    tagline: '深藏若虚，一击制敌的沉潜高手',
    verse: '静若处子，动如脱兔，后发先至',
    description: '先将自家营垒扎得滴水不漏，暗中反复推演反击通道，待对手露出破绽便反手致命一击。',
    strength: '逆风韧性极强，即便子力落后也能凭深沉杀算寻得翻盘之机。',
    blindspot: '过于等待完美反击时机，偶会错过顺势接管主动权的窗口。',
    nemesis: 'ASCF · 清风布局师',
    soulmate: 'DSRM · 磐石诡士',
  },
  DTCF: {
    code: 'DTCF',
    title: '幽谷捕手',
    pieceChar: '炮',
    classicEcho: '气韵近于《梅花谱》· 后发制人流',
    badge: '稳守 · 杀伐 · 精密 · 闪电',
    tagline: '冷静敏锐，专擒错漏的快棋名手',
    verse: '波澜不惊，明察秋毫，一网收漏着',
    description: '自身极少轻率送子，敏捷地补齐防线每一处缝隙，耐心等待对手急躁出错后精准收割。',
    strength: '失误率极低，面对爱强攻却不够细心的对手极具克制力。',
    blindspot: '遇到同样滴水不漏的高手时，主动撕开局面的魄力略显保守。',
    nemesis: 'ATRM · 破军重炮手',
    soulmate: 'ASCM · 经纬谋士',
  },
  DTCM: {
    code: 'DTCM',
    title: '冷面狙击客',
    pieceChar: '士',
    classicEcho: '气韵近于《渊深海阔》· 铁壁反制流',
    badge: '稳守 · 杀伐 · 精密 · 深思',
    tagline: '铁壁藏锋，一眼洞穿破绽的算手',
    verse: '铁壁合围，洞若观火，精准破来锋',
    description: '士象周全、阵脚极稳，同时眼光冷峻毒辣，能一眼看透对手攻势背后的虚实并精准反制。',
    strength: '极擅化解激进强攻，转入残局后的精确收割能力尤为出众。',
    blindspot: '前盘偏重守势，偶会把原本简明的优势局面下得过于谨慎。',
    nemesis: 'ASRF · 铁骑先锋',
    soulmate: 'DSCF · 禅意守门人',
  },
  DSRF: {
    code: 'DSRF',
    title: '太极推手',
    pieceChar: '相',
    classicEcho: '气韵近于《崇本堂梅花秘谱》· 柔劲化锋流',
    badge: '稳守 · 阵地 · 奇袭 · 闪电',
    tagline: '以柔克刚，化千钧于无形的巧手',
    verse: '以柔克刚，随势而变，云淡风轻',
    description: '不喜正面硬碰硬，惯以灵巧迅捷的调子化解来势，在盘旋周旋中忽出妙手打乱对手步调。',
    strength: '局面适应力极强，能把对手不知不觉带入自己熟悉的缠斗节奏。',
    blindspot: '行棋过于灵动随意时，偶会在转换间留出意料之外的空档。',
    nemesis: 'ATCM · 玉面算师',
    soulmate: 'DSRM · 磐石诡士',
  },
  DSRM: {
    code: 'DSRM',
    title: '磐石诡士',
    pieceChar: '相',
    classicEcho: '气韵近于《竹香斋象戏谱》· 韧战缠斗流',
    badge: '稳守 · 阵地 · 奇袭 · 深思',
    tagline: '外守如山，内藏暗礁的缠斗宗师',
    verse: '外守如山，内藏机锋，久战显神威',
    description: '善筑牢不可破的防御阵地，再借看似平淡的暗调诱使对手冒进失误，耐力与定力皆属上乘。',
    strength: '残局缠斗与逆风守和能力极强，对手极难从正面轻易击穿。',
    blindspot: '行棋节奏偏慢，往往需要拉长战线方能兑现最终胜果。',
    nemesis: 'ATCF · 快剑寻隙客',
    soulmate: 'DSRF · 太极推手',
  },
  DSCF: {
    code: 'DSCF',
    title: '禅意守门人',
    pieceChar: '仕',
    classicEcho: '气韵近于《无双品梅花谱》· 守拙藏巧流',
    badge: '稳守 · 阵地 · 精密 · 闪电',
    tagline: '心静如水，化繁为简的快棋名宿',
    verse: '心静如水，守拙藏巧，举重若轻',
    description: '纵使大军压境亦能从容布好防线，不贪功、不冒进，以简明高效的防守令对手无功而返。',
    strength: '防线稳固、失误稀少，快棋中面对急攻型棋手胜率颇高。',
    blindspot: '过于求稳时，偶会把本可扩大的优势局势下成平淡和棋。',
    nemesis: 'ATRM · 破军重炮手',
    soulmate: 'DTCM · 冷面狙击客',
  },
  DSCM: {
    code: 'DSCM',
    title: '不动明王',
    pieceChar: '帅',
    classicEcho: '气韵近于《竹香斋象戏谱》· 滴水不漏流',
    badge: '稳守 · 阵地 · 精密 · 深思',
    tagline: '不动如山，滴水不漏的残局宗师',
    verse: '不动如山，滴水不漏，寸土化千钧',
    description: '将防守与控盘臻于化境，士象如山、步步扎实，纵使仅握一兵微优，亦能稳稳磨至终局凯旋。',
    strength: '抗压定力堪称一绝，最擅化解各类急躁凌厉的强攻打法。',
    blindspot: '执着于万无一失时，在必须孤注一掷的逆境中易显迟疑。',
    nemesis: 'ATRF · 烈风奇袭客',
    soulmate: 'ASRF · 铁骑先锋',
  },
};

export function getMbtiCodeFromAxes(axes: ChessStyleAxes): string {
  const c1 = axes.aggression >= 50 ? 'A' : 'D';
  const c2 = axes.tactical >= 50 ? 'T' : 'S';
  const c3 = axes.risk >= 50 ? 'R' : 'C';
  const c4 = axes.pace >= 50 ? 'F' : 'M';
  return `${c1}${c2}${c3}${c4}`;
}

export function getChessMbtiArchetype(profile: ChessStyleProfile): ChessMbtiArchetype {
  const code = getMbtiCodeFromAxes(profile.axes);
  return ARCHETYPE_MAP[code] || ARCHETYPE_MAP.ATCM;
}

export function applyQuizAnswersToProfile(
  prev: ChessStyleProfile,
  selectedOptions: MbtiQuizOption[]
): ChessStyleProfile {
  const base: ChessStyleAxes = {
    aggression: 50,
    tactical: 50,
    risk: 50,
    pace: 50,
  };
  for (const opt of selectedOptions) {
    if (opt.delta.aggression) base.aggression += opt.delta.aggression;
    if (opt.delta.tactical) base.tactical += opt.delta.tactical;
    if (opt.delta.risk) base.risk += opt.delta.risk;
    if (opt.delta.pace) base.pace += opt.delta.pace;
  }

  const clamp = (v: number) => Math.max(8, Math.min(92, Math.round(v)));

  // 如果已经有真实对局样本，做 65% 测试 + 35% 历史习惯平滑融合
  const blend = (qVal: number, oldVal: number) =>
    prev.gamesSampled > 0 ? clamp(qVal * 0.65 + oldVal * 0.35) : clamp(qVal);

  return {
    axes: {
      aggression: blend(base.aggression, prev.axes.aggression),
      tactical: blend(base.tactical, prev.axes.tactical),
      risk: blend(base.risk, prev.axes.risk),
      pace: blend(base.pace, prev.axes.pace),
    },
    gamesSampled: prev.gamesSampled,
    quizCompleted: true,
    updatedAt: Date.now(),
  };
}

/**
 * 每完成一局有效实战对局（个人有效行棋 >= 5 步，对应总计 >= 10 手），
 * 根据真实着法行为平滑演化四维棋风画像，并随采样局数自然衰减单局权重。
 */
export function updateStyleProfileFromGame(
  prev: ChessStyleProfile,
  params: {
    moves: MoveRecord[];
    humanCamp: Camp;
    avgMoveMs: number;
  }
): ChessStyleProfile {
  const myMoves = params.moves.filter((m) => m.camp === params.humanCamp);
  if (myMoves.length < 5) return prev;

  // 1. 进攻倾向 (A vs D)：前进着法比例 + 吃子率 + 将军率
  const forwardMoves = myMoves.filter((m) =>
    params.humanCamp === 'red' ? m.toRow < m.fromRow : m.toRow > m.fromRow
  ).length;
  const checkMoves = myMoves.filter((m) => m.isCheck).length;
  const captureMoves = myMoves.filter((m) => !!m.captured).length;
  const gameAgg = Math.min(
    95,
    Math.max(10, 32 + (forwardMoves / myMoves.length) * 42 + (checkMoves / myMoves.length) * 38 + (captureMoves / myMoves.length) * 20)
  );

  // 2. 杀伐战术度 (T vs S)：将军/吃子密集度
  const tacDensity = (checkMoves * 2.2 + captureMoves * 1.1) / myMoves.length;
  const gameTac = Math.min(94, Math.max(12, 34 + tacDensity * 42));

  // 3. 奇袭冒险度 (R vs C)：深入敌阵比例 + 大波动失误率
  const deepInvasions = myMoves.filter((m) =>
    params.humanCamp === 'red' ? m.toRow <= 3 : m.toRow >= 6
  ).length;
  const reviewedErrs = myMoves.filter((m) => m.quality === 'blunder' || m.quality === 'mistake').length;
  const gameRisk = Math.min(
    92,
    Math.max(12, 34 + (deepInvasions / myMoves.length) * 45 + (reviewedErrs / myMoves.length) * 25)
  );

  // 4. 节奏特征 (F vs M)：平均单步用时 (<4.5s 偏闪电，>12s 偏深思)
  const sec = Math.max(1, params.avgMoveMs / 1000);
  const gamePace = Math.min(94, Math.max(10, Math.round(92 - Math.min(18, sec) * 4.2)));

  // 随已采样有效局数平滑衰减权重：前期快速收敛，后期保持 10% 灵敏度反映近期风格演变
  const weight =
    prev.gamesSampled === 0 && !prev.quizCompleted
      ? 0.55
      : Math.max(0.1, Math.min(0.28, 1 / (prev.gamesSampled + 3)));
  const blend = (oldV: number, newV: number) =>
    Math.max(6, Math.min(94, Math.round(oldV * (1 - weight) + newV * weight)));

  return {
    axes: {
      aggression: blend(prev.axes.aggression, gameAgg),
      tactical: blend(prev.axes.tactical, gameTac),
      risk: blend(prev.axes.risk, gameRisk),
      pace: blend(prev.axes.pace, gamePace),
    },
    gamesSampled: prev.gamesSampled + 1,
    quizCompleted: prev.quizCompleted,
    updatedAt: Date.now(),
  };
}

export function getChessMbtiArchetypeByCode(code?: string | null): ChessMbtiArchetype | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  if (!/^[AD][TS][RC][FM]$/.test(normalized)) return null;
  return ARCHETYPE_MAP[normalized] || null;
}

export interface ChessMbtiCompatibility {
  relation: 'soulmate' | 'nemesis' | 'same' | 'complementary';
  label: string;
  summary: string;
}

export function evaluateChessMbtiCompatibility(
  self: ChessMbtiArchetype,
  other: ChessMbtiArchetype
): ChessMbtiCompatibility {
  if (self.code === other.code) {
    return {
      relation: 'same',
      label: '同道知音',
      summary: `你俩同属「${self.title}」，棋路节奏高度同频，拆棋最容易想到一块去。`,
    };
  }
  if (self.soulmate.startsWith(other.code) || other.soulmate.startsWith(self.code)) {
    return {
      relation: 'soulmate',
      label: '棋逢知音',
      summary: `「${self.title}」与「${other.title}」攻守互补，联手拆局或互练残局相得益彰。`,
    };
  }
  if (self.nemesis.startsWith(other.code) || other.nemesis.startsWith(self.code)) {
    return {
      relation: 'nemesis',
      label: '宿命劲敌',
      summary: `「${self.title}」遇上「${other.title}」棋风天然相克，对弈切磋最见锋芒。`,
    };
  }
  let sharedAxes = 0;
  for (let i = 0; i < 4; i++) {
    if (self.code[i] === other.code[i]) sharedAxes++;
  }
  return {
    relation: 'complementary',
    label: sharedAxes >= 2 ? '棋逢对手' : '风格迥异',
    summary:
      sharedAxes >= 2
        ? `你与「${other.title}」有 ${sharedAxes} 个维度契合，实战切磋最能互相涨棋。`
        : `你与「${other.title}」棋路截然不同，互换视角复盘能照出彼此盲区。`,
  };
}
