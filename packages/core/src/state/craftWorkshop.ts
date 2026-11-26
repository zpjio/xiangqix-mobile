import {
  FontScheme,
  PointsWalletState,
  UserPreferences,
  XiangqiThemeId,
} from '../types/xiangqi';
import { normalizePointsWallet } from './pointsLedger';

export interface CraftThemeOption {
  id: XiangqiThemeId;
  label: string;
  boardLabel: string;
  pieceLabel: string;
  desc: string;
  requiredPoints: number;
  preview: {
    boardSwatch: string;
    frameSwatch: string;
    redPieceSwatch: string;
    blackPieceSwatch: string;
  };
}

export const DEFAULT_XIANGQI_THEME_ID: XiangqiThemeId = 'xuan-rosewood';
export const DEFAULT_FONT_SCHEME: FontScheme = 'kaiti-serif';

export const CRAFT_THEME_OPTIONS: readonly CraftThemeOption[] = [
  {
    id: 'xuan-rosewood',
    label: '熟宣紫檀',
    boardLabel: '陈年熟宣 · 小叶紫檀框',
    pieceLabel: '黄杨朱砂 · 乌木泥金',
    desc: '陈年熟宣护眼盘面配小叶紫檀重框，搭黄杨朱砂与乌木填金棋子，温润耐看。',
    requiredPoints: 0,
    preview: {
      boardSwatch: '#DBC299',
      frameSwatch: '#2C1E18',
      redPieceSwatch: '#DFC196',
      blackPieceSwatch: '#1F1B18',
    },
  },
  {
    id: 'imperial-lacquer',
    label: '宫廷大漆',
    boardLabel: '黑漆推光 · 赤金描线',
    pieceLabel: '双乌木胎 · 银朱泥金',
    desc: '暗夜黑漆推光盘面配赤金格线，搭红黑双乌木阴刻填金棋子，沉稳高贵。',
    requiredPoints: 120,
    preview: {
      boardSwatch: '#1A100E',
      frameSwatch: '#6E5225',
      redPieceSwatch: '#441815',
      blackPieceSwatch: '#181412',
    },
  },
  {
    id: 'song-celadon',
    label: '宋韵汝窑',
    boardLabel: '天青冰裂 · 雅致松烟',
    pieceLabel: '羊脂白玉 · 朱墨入骨',
    desc: '天青汝窑青瓷盘面配松烟墨线，搭温润羊脂白玉籽料棋子，清雅朗润。',
    requiredPoints: 160,
    preview: {
      boardSwatch: '#CBD5CC',
      frameSwatch: '#27332B',
      redPieceSwatch: '#F2ECE1',
      blackPieceSwatch: '#DDD4C5',
    },
  },
] as const;

export const FONT_SCHEME_OPTIONS: ReadonlyArray<{ id: FontScheme; name: string; desc: string }> = [
  { id: 'kaiti-serif', name: '颜楷宋骨', desc: '端庄雄浑 · 极佳易读' },
  { id: 'calligraphy-brush', name: '行楷飞白', desc: '毛笔顿挫 · 气韵生动' },
  { id: 'seal-script', name: '古印草意', desc: '金石写意 · 狂草风骨' },
];

const THEME_SET = new Set<string>(CRAFT_THEME_OPTIONS.map((o) => o.id));
const FONT_SET = new Set<string>(FONT_SCHEME_OPTIONS.map((o) => o.id));

/** Map legacy craft-pro / older craft ids → craft 雅集. */
export function migrateThemeId(value: unknown, fallbackHints?: {
  boardSkin?: unknown;
  pieceSkin?: unknown;
  boardMaterial?: unknown;
  pieceCraft?: unknown;
  themeId?: unknown;
}): XiangqiThemeId {
  const direct = typeof value === 'string' ? value : typeof fallbackHints?.themeId === 'string' ? fallbackHints.themeId : null;
  if (direct && THEME_SET.has(direct)) return direct as XiangqiThemeId;

  const candidates = [
    direct,
    fallbackHints?.pieceCraft,
    fallbackHints?.boardSkin,
    fallbackHints?.boardMaterial,
    fallbackHints?.pieceSkin,
  ];

  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    switch (c) {
      case 'xuan-rosewood':
      case 'boxwood-ebony':
      case 'classic':
      case 'boxwood':
      case 'pine':
      case 'amber':
      case 'xuanpaper':
      case 'nanmu':
      case 'qinghua':
        return 'xuan-rosewood';
      case 'imperial-lacquer':
      case 'ebony-gilt':
      case 'walnut':
      case 'bronze':
        return 'imperial-lacquer';
      case 'song-celadon':
      case 'mutton-jade':
      case 'jade-white':
      case 'jade':
        return 'song-celadon';
      default:
        break;
    }
  }
  return DEFAULT_XIANGQI_THEME_ID;
}

export function migrateFontScheme(value: unknown): FontScheme {
  if (typeof value === 'string' && FONT_SET.has(value)) return value as FontScheme;
  return DEFAULT_FONT_SCHEME;
}

/** @deprecated Prefer migrateThemeId */
export function migrateBoardSkin(value: unknown): XiangqiThemeId {
  return migrateThemeId(value);
}

/** @deprecated Prefer migrateThemeId */
export function migratePieceSkin(value: unknown): XiangqiThemeId {
  return migrateThemeId(value);
}

function getEffectiveHonorPoints(wallet?: PointsWalletState | null): number {
  if (!wallet) return 0;
  if (typeof wallet.totalEarned === 'number' && typeof wallet.balance === 'number') {
    return Math.max(wallet.totalEarned, wallet.balance);
  }
  const normalized = normalizePointsWallet(wallet);
  return Math.max(normalized.totalEarned, normalized.balance);
}

export function isThemeUnlocked(themeId: XiangqiThemeId, wallet?: PointsWalletState | null): boolean {
  const opt = CRAFT_THEME_OPTIONS.find((item) => item.id === themeId);
  if (!opt || opt.requiredPoints <= 0) return true;
  return getEffectiveHonorPoints(wallet) >= opt.requiredPoints;
}

/** @deprecated Prefer isThemeUnlocked */
export function isBoardSkinUnlocked(skin: string, wallet?: PointsWalletState | null): boolean {
  return isThemeUnlocked(migrateThemeId(skin), wallet);
}

/** @deprecated Prefer isThemeUnlocked */
export const isBoardMaterialUnlocked = isBoardSkinUnlocked;

/** @deprecated Prefer isThemeUnlocked */
export function isPieceSkinUnlocked(skin: string, wallet?: PointsWalletState | null): boolean {
  return isThemeUnlocked(migrateThemeId(skin), wallet);
}

/** @deprecated Prefer isThemeUnlocked */
export const isPieceCraftUnlocked = isPieceSkinUnlocked;

export function sanitizeUnlockedPreferences(
  prefs: UserPreferences,
  wallet?: PointsWalletState | null
): UserPreferences {
  const themeId = migrateThemeId(prefs.themeId, {
    themeId: prefs.themeId,
    boardSkin: prefs.boardSkin,
    pieceSkin: prefs.pieceSkin,
    boardMaterial: prefs.boardMaterial,
    pieceCraft: prefs.pieceCraft,
  });
  const fontScheme = migrateFontScheme(prefs.fontScheme);
  const nextTheme: XiangqiThemeId = isThemeUnlocked(themeId, wallet) ? themeId : DEFAULT_XIANGQI_THEME_ID;
  if (nextTheme === prefs.themeId && fontScheme === prefs.fontScheme) {
    return prefs;
  }
  return {
    ...prefs,
    themeId: nextTheme,
    fontScheme,
  };
}
