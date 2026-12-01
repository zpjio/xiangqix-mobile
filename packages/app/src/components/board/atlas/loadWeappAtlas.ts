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

function loadImage(canvas: HTMLCanvasElement, src: string): Promise<WxImage> {
  return new Promise((resolve, reject) => {
    const createImage = (canvas as unknown as { createImage?: () => WxImage }).createImage;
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

async function imageToCanvas(hostCanvas: HTMLCanvasElement, src: string): Promise<HTMLCanvasElement> {
  const img = await loadImage(hostCanvas, src);
  const w = Math.max(1, img.width || 1);
  const h = Math.max(1, img.height || 1);
  const canvas = createOffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('Unable to create offscreen canvas for atlas sheet');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img as unknown as CanvasImageSource, 0, 0, w, h);
  return canvas;
}

const cache = new Map<string, Promise<RuntimeAtlasSource>>();

/**
 * Weapp prebaked atlas loader — same PNG bytes as H5 `loadPrebakedAtlas`,
 * but uses type=2d `createImage` + offscreen canvases (no DOM Image).
 * Resolves closest packaged variant when exact font/charset combo is absent.
 */
export function loadWeappPrebakedAtlas(
  key: AtlasBundleKey,
  hostCanvas: HTMLCanvasElement,
): Promise<RuntimeAtlasSource> {
  const packageRoot = currentWeappPackageRoot();
  const resolvedKey = resolvePackagedAtlasKey({ ...key, scale: key.scale ?? 1 });
  const cacheKey = `${packageRoot}:${atlasBundleDirName(resolvedKey)}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;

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
    return {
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
    } satisfies RuntimeAtlasSource;
  })().catch((err) => {
    cache.delete(cacheKey);
    throw err;
  });

  cache.set(cacheKey, task);
  return task;
}

export function clearWeappAtlasCache() {
  cache.clear();
}

export function getWeappBoardPreviewUrl(key: AtlasBundleKey): string | null {
  const packageRoot = currentWeappPackageRoot();
  const resolvedKey = resolvePackagedAtlasKey({ ...key, scale: key.scale ?? 1 });
  const manifest = getPackagedAtlasManifest(resolvedKey);
  if (!manifest) return null;
  const baseUrl = atlasBundleBaseUrl(resolvedKey, packageRoot);
  return `${baseUrl}${manifest.sheets.board.filename}`;
}
