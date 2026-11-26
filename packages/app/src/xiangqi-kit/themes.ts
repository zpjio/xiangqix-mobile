import { FontScheme, XiangqiThemeConfig, XiangqiThemeId } from './types';

export const DEFAULT_XIANGQI_THEME_ID: XiangqiThemeId = 'xuan-rosewood';

/**
 * 三套固定搭配的东方雅集套系（棋盘材质 + 棋子胎骨阴刻一一对应）
 */
export const XIANGQI_THEMES: Record<XiangqiThemeId, XiangqiThemeConfig> = {
  'xuan-rosewood': {
    id: 'xuan-rosewood',
    name: '熟宣紫檀',
    boardLabel: '陈年熟宣 · 小叶紫檀框',
    pieceLabel: '黄杨朱砂 · 乌木泥金',
    description: '陈年熟宣护眼盘面配小叶紫檀重框，搭黄杨朱砂与乌木填金棋子，温润耐看。',
    craftStyle: 'boxwood-ebony',
    board: {
      surfaceStart: '#E6D2B0',
      surfaceMid: '#DBC299',
      surfaceEnd: '#C8AA7A',
      inkLine: '#2B221C',
      riverText: '#3A2B21',
      sealRed: '#9E2A2B',
      coordText: '#2B221C',
      frameClass: 'xq-frame-rosewood border-[#543828]',
      cornerClass: 'border-[#D4AF37]/50',
      lastMoveFromStroke: '#9E2A2B',
      lastMoveToStroke: '#B82929',
      lastMoveTrailStroke: '#9E2A2B',
    },
    piece: {
      redSurfaceClass: 'xq-piece-boxwood-red',
      blackSurfaceClass: 'xq-piece-ebony-black',
      redCharClass: 'xq-char-red',
      blackCharClass: 'xq-char-gold',
      redRingColor: '#9E2A2B',
      blackRingColor: '#D4AF37',
      redRimHighlight: 'rgba(255,250,240,0.52)',
      blackRimHighlight: 'rgba(255,255,255,0.16)',
    },
    preview: {
      boardSwatch: '#DBC299',
      frameSwatch: '#2C1E18',
      redPieceSwatch: '#DFC196',
      blackPieceSwatch: '#1F1B18',
    },
  },
  'imperial-lacquer': {
    id: 'imperial-lacquer',
    name: '宫廷大漆',
    boardLabel: '黑漆推光 · 赤金描线',
    pieceLabel: '双乌木胎 · 银朱泥金',
    description: '暗夜黑漆推光盘面配赤金格线，搭红黑双乌木阴刻填金棋子，沉稳高贵。',
    craftStyle: 'ebony-gilt',
    board: {
      surfaceStart: '#251715',
      surfaceMid: '#1A100E',
      surfaceEnd: '#110908',
      inkLine: '#C8A252',
      riverText: '#D4AF37',
      sealRed: '#B83227',
      coordText: '#D4AF37',
      frameClass: 'xq-frame-lacquer border-[#6E5225]',
      cornerClass: 'border-[#D4AF37]/65',
      lastMoveFromStroke: '#D4AF37',
      lastMoveToStroke: '#F2CA52',
      lastMoveTrailStroke: '#E5B84B',
    },
    piece: {
      redSurfaceClass: 'xq-piece-ebony-red',
      blackSurfaceClass: 'xq-piece-ebony-black',
      redCharClass: 'xq-char-crimson',
      blackCharClass: 'xq-char-gold',
      redRingColor: '#E05342',
      blackRingColor: '#D4AF37',
      redRimHighlight: 'rgba(255,200,180,0.2)',
      blackRimHighlight: 'rgba(255,255,255,0.16)',
    },
    preview: {
      boardSwatch: '#1A100E',
      frameSwatch: '#6E5225',
      redPieceSwatch: '#441815',
      blackPieceSwatch: '#181412',
    },
  },
  'song-celadon': {
    id: 'song-celadon',
    name: '宋韵汝窑',
    boardLabel: '天青冰裂 · 雅致松烟',
    pieceLabel: '羊脂白玉 · 朱墨入骨',
    description: '天青汝窑青瓷盘面配松烟墨线，搭温润羊脂白玉籽料棋子，清雅朗润。',
    craftStyle: 'mutton-jade',
    board: {
      surfaceStart: '#DCE3DC',
      surfaceMid: '#CBD5CC',
      surfaceEnd: '#B5C3B7',
      inkLine: '#243028',
      riverText: '#2C3B31',
      sealRed: '#9E2A2B',
      coordText: '#243028',
      frameClass: 'xq-frame-celadon border-[#425247]',
      cornerClass: 'border-[#A7B8AC]/55',
      lastMoveFromStroke: '#9E2A2B',
      lastMoveToStroke: '#B52B2B',
      lastMoveTrailStroke: '#9E2A2B',
    },
    piece: {
      redSurfaceClass: 'xq-piece-jade-red',
      blackSurfaceClass: 'xq-piece-jade-black',
      redCharClass: 'xq-char-red',
      blackCharClass: 'xq-char-ink',
      redRingColor: '#A62626',
      blackRingColor: '#292524',
      redRimHighlight: 'rgba(255,255,255,0.72)',
      blackRimHighlight: 'rgba(255,255,255,0.72)',
    },
    preview: {
      boardSwatch: '#CBD5CC',
      frameSwatch: '#27332B',
      redPieceSwatch: '#F2ECE1',
      blackPieceSwatch: '#DDD4C5',
    },
  },
};

export const XIANGQI_THEME_LIST: XiangqiThemeConfig[] = [
  XIANGQI_THEMES['xuan-rosewood'],
  XIANGQI_THEMES['imperial-lacquer'],
  XIANGQI_THEMES['song-celadon'],
];

export const FONT_SCHEMES: { id: FontScheme; name: string; desc: string }[] = [
  { id: 'kaiti-serif', name: '颜楷宋骨', desc: '端庄雄浑 · 极佳易读' },
  { id: 'calligraphy-brush', name: '行楷飞白', desc: '毛笔顿挫 · 气韵生动' },
  { id: 'seal-script', name: '古印草意', desc: '金石写意 · 狂草风骨' },
];

export function getXiangqiTheme(themeId: XiangqiThemeId): XiangqiThemeConfig {
  return XIANGQI_THEMES[themeId] || XIANGQI_THEMES[DEFAULT_XIANGQI_THEME_ID];
}
