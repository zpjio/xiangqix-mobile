import type { FontScheme, XiangqiThemeId } from '@xiangqix/core';
import type { CrossPlatformAtlasManifest, PrebakedAtlasInput } from '@/xiangqi-kit/raster';

export interface AtlasBundleKey {
  themeId: XiangqiThemeId;
  fontScheme: FontScheme;
  useTraditionalChar: boolean;
  showCoordinates: boolean;
  scale?: 1 | 1.5 | 2 | 3;
}

/**
 * Directory name written by scripts/bake-atlas-from-craft.mjs
 * NOTE: WeChat forbids dirs that look like `__name__` — never use `__` separators.
 */
export function atlasBundleDirName(key: AtlasBundleKey): string {
  const scale = key.scale ?? 2;
  return [
    key.themeId,
    key.fontScheme,
    key.useTraditionalChar ? 't' : 's',
    key.showCoordinates ? 'coords' : 'plain',
    `x${scale}`,
  ].join('--');
}

/**
 * Static URL for a prebaked atlas bundle.
 * H5: served from /atlases/... (copied to dist/h5)
 * weapp: /{subpackage}/assets/atlases/...
 */
export function atlasBundleBaseUrl(key: AtlasBundleKey, packageRoot?: string): string {
  const dir = atlasBundleDirName(key);
  if (packageRoot) return `/${packageRoot}/assets/atlases/${dir}/`;
  return `/atlases/${dir}/`;
}

export function atlasPrebakedInput(
  key: AtlasBundleKey,
  packageRoot?: string,
): PrebakedAtlasInput {
  const baseUrl = atlasBundleBaseUrl(key, packageRoot);
  return {
    manifest: `${baseUrl}xiangqi-atlas-manifest.json`,
    baseUrl,
  };
}

export function currentWeappPackageRoot(): string {
  try {
    // Lazy require avoids circular import with board entry during H5 SSR-ish builds.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const taroMod = require('@tarojs/taro') as { default?: typeof import('@tarojs/taro'); getCurrentPages?: () => Array<{ route?: string }> };
    const TaroApi = taroMod.default ?? taroMod;
    const pages = TaroApi.getCurrentPages?.() as Array<{ route?: string }> | undefined;
    const route = pages?.[pages.length - 1]?.route || '';
    const root = route.split('/')[0] || '';
    if (root === 'packagePlay' || root === 'packageOpening' || root === 'packageStudio') {
      return root;
    }
  } catch {
    /* ignore */
  }
  return 'packagePlay';
}

export type { CrossPlatformAtlasManifest };
