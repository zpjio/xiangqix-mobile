import Taro from '@tarojs/taro';

const FONT_FILES: ReadonlyArray<{ family: string; file: string }> = [
  { family: 'XiangqiSerifSubset', file: 'xiangqi-serif-subset.woff2' },
  { family: 'XiangqiCalligraphySubset', file: 'xiangqi-calligraphy-subset.woff2' },
  { family: 'XiangqiCursiveSubset', file: 'xiangqi-cursive-subset.woff2' },
];

let loadPromise: Promise<void> | null = null;

/**
 * Weapp cannot use CSS @font-face for Canvas fillText reliably — load via Taro.loadFontFace.
 * H5 relies on xiangqi-kit.css @font-face instead.
 */
export function ensureCraftFontsLoaded(): Promise<void> {
  if (loadPromise) return loadPromise;

  if (process.env.TARO_ENV !== 'weapp') {
    if (typeof document !== 'undefined' && document.fonts?.load) {
      loadPromise = Promise.all(
        FONT_FILES.map((f) => document.fonts.load(`700 48px "${f.family}"`).catch(() => [])),
      ).then(() => undefined);
      return loadPromise;
    }
    loadPromise = Promise.resolve();
    return loadPromise;
  }

  loadPromise = Promise.all(
    FONT_FILES.map(
      (f) =>
        new Promise<void>((resolve) => {
          // Prefer packaged path under dist/weapp/assets/fonts (copied + css-emitted).
          const sources = [
            `url("/assets/fonts/${f.file}")`,
            `url("/xiangqi-kit/assets/fonts/${f.file}")`,
          ];
          const tryLoad = (i: number) => {
            if (i >= sources.length) {
              resolve();
              return;
            }
            Taro.loadFontFace({
              family: f.family,
              source: sources[i],
              global: true,
              success: () => resolve(),
              fail: () => tryLoad(i + 1),
            });
          };
          tryLoad(0);
        }),
    ),
  ).then(() => undefined);

  return loadPromise;
}
