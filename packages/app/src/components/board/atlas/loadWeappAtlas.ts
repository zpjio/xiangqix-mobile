import Taro from '@tarojs/taro';
import type { RuntimeAtlasSource } from '@/xiangqi-kit/raster/deterministicBaker';
import { createOffscreenCanvas } from './offscreen';
import { getPackagedAtlasManifest, resolvePackagedAtlasKey } from './atlasRegistry';
import {
  atlasBundleBaseUrl,
  atlasBundleDirName,
  AtlasBundleKey,
  currentWeappPackageRoot,
} from './resolveAtlasBundle';

type WxImage = {
  src: string;
  width: number;
  height: number;
  onload: ((this: WxImage, ev?: unknown) => unknown) | null;
  onerror: ((this: WxImage, ev?: unknown) => unknown) | null;
};

function loadImage(canvas: HTMLCanvasElement | null, src: string): Promise<WxImage> {
  return new Promise((resolve, reject) => {
    const createImage = (canvas as unknown as { createImage?: () => WxImage } | null)?.createImage;
    const img =
      typeof createImage === 'function'
        ? createImage.call(canvas)
        : (Taro.createOffscreenCanvas({ type: '2d', width: 1, height: 1 }) as unknown as {
            createImage: () => WxImage;
          }).createImage();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load atlas image: ${src}`));
    img.src = src;
  });
}

async function imageToCanvas(hostCanvas: HTMLCanvasElement | null, src: string): Promise<HTMLCanvasElement> {
  const hasHostCreateImage =
    typeof (hostCanvas as unknown as { createImage?: () => WxImage } | null)?.createImage === 'function';
  const targetCanvas = createOffscreenCanvas(1, 1);
  const img = await loadImage(hasHostCreateImage ? hostCanvas : targetCanvas, src);
  const w = Math.max(1, img.width || 1);
  const h = Math.max(1, img.height || 1);
  targetCanvas.width = w;
  targetCanvas.height = h;
  const ctx = targetCanvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('Unable to create offscreen canvas for atlas sheet');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img as unknown as CanvasImageSource, 0, 0, w, h);
  return targetCanvas;
}

const MAX_ATLAS_CACHE_ENTRIES = 2;
const cache = new Map<string, Promise<RuntimeAtlasSource>>();
const syncCache = new Map<string, RuntimeAtlasSource>();

function resolveCacheKey(key: AtlasBundleKey): {
  packageRoot: string;
  resolvedKey: ReturnType<typeof resolvePackagedAtlasKey>;
  cacheKey: string;
} {
  const packageRoot = currentWeappPackageRoot();
  const resolvedKey = resolvePackagedAtlasKey({ ...key, scale: key.scale ?? 1 });
  return {
    packageRoot,
    resolvedKey,
    cacheKey: `${packageRoot}:${atlasBundleDirName(resolvedKey)}`,
  };
}

function touchCacheEntry(cacheKey: string, task: Promise<RuntimeAtlasSource>): void {
  cache.delete(cacheKey);
  cache.set(cacheKey, task);
  while (cache.size > MAX_ATLAS_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (!oldest) break;
    cache.delete(oldest);
    syncCache.delete(oldest);
  }
}

/** 同步读取已解码完毕的图集，避免切入棋盘页时多绕一轮微任务导致闪空底板 */
export function getCachedWeappAtlas(key: AtlasBundleKey): RuntimeAtlasSource | null {
  const { cacheKey } = resolveCacheKey(key);
  return syncCache.get(cacheKey) ?? null;
}

/**
 * Weapp prebaked atlas loader — same PNG bytes as H5 `loadPrebakedAtlas`,
 * but uses type=2d `createImage` + offscreen canvases (no DOM Image).
 * Resolves closest packaged variant when exact font/charset combo is absent.
 */
export function loadWeappPrebakedAtlas(
  key: AtlasBundleKey,
  hostCanvas: HTMLCanvasElement | null = null,
): Promise<RuntimeAtlasSource> {
  const { packageRoot, resolvedKey, cacheKey } = resolveCacheKey(key);
  const hit = cache.get(cacheKey);
  if (hit) {
    touchCacheEntry(cacheKey, hit);
    return hit;
  }

  const task = (async () => {
    const manifest = getPackagedAtlasManifest(resolvedKey);
    if (!manifest) {
      throw new Error(`No packaged atlas for ${atlasBundleDirName(resolvedKey)}`);
    }
    const baseUrl = atlasBundleBaseUrl(resolvedKey, packageRoot);
    const boardUrl = `${baseUrl}${manifest.sheets.board.filename}`;
    const piecesUrl = `${baseUrl}${manifest.sheets.pieces.filename}`;
    const fxUrl = `${baseUrl}${manifest.sheets.fx.filename}`;
    const [boardCanvas, piecesCanvas, fxCanvas] = await Promise.all([
      imageToCanvas(hostCanvas, boardUrl),
      imageToCanvas(hostCanvas, piecesUrl),
      imageToCanvas(hostCanvas, fxUrl),
    ]);
    const bundle: RuntimeAtlasSource = {
      options: {
        themeId: manifest.themeId,
        fontScheme: manifest.fontScheme,
        useTraditionalChar: manifest.useTraditionalChar,
        showCoordinates: manifest.showCoordinates,
        scale: manifest.scale,
      },
      boardCanvas,
      piecesCanvas,
      fxCanvas,
      manifest,
    };
    syncCache.set(cacheKey, bundle);
    return bundle;
  })().catch((err) => {
    cache.delete(cacheKey);
    syncCache.delete(cacheKey);
    throw err;
  });

  touchCacheEntry(cacheKey, task);
  return task;
}

/** 首页空闲期无 Canvas 预解码当前主题图集，进入棋盘页零等待 */
export function preloadWeappPrebakedAtlas(key: AtlasBundleKey): void {
  if (process.env.TARO_ENV !== 'weapp') return;
  if (typeof Taro.createOffscreenCanvas !== 'function') return;
  void loadWeappPrebakedAtlas(key, null).catch(() => {
    // 预热失败静默忽略，真正进棋盘时仍会正常加载
  });
}

export function clearWeappAtlasCache() {
  cache.clear();
  syncCache.clear();
}

export function getWeappBoardPreviewUrl(key: AtlasBundleKey): string | null {
  const packageRoot = currentWeappPackageRoot();
  const resolvedKey = resolvePackagedAtlasKey({ ...key, scale: key.scale ?? 1 });
  const manifest = getPackagedAtlasManifest(resolvedKey);
  if (!manifest) return null;
  const baseUrl = atlasBundleBaseUrl(resolvedKey, packageRoot);
  return `${baseUrl}${manifest.sheets.board.filename}`;
}
