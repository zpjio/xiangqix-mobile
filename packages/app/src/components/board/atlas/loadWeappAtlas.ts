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

function createImageOn(canvas: HTMLCanvasElement | null): WxImage {
  const createImage = (canvas as unknown as { createImage?: () => WxImage } | null)?.createImage;
  if (typeof createImage === 'function') {
    return createImage.call(canvas);
  }
  return (Taro.createOffscreenCanvas({ type: '2d', width: 1, height: 1 }) as unknown as {
    createImage: () => WxImage;
  }).createImage();
}

function decodeImageSrc(canvas: HTMLCanvasElement | null, src: string): Promise<WxImage> {
  return new Promise((resolve, reject) => {
    const img = createImageOn(canvas);
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load atlas image: ${src}`));
    img.src = src;
  });
}

function readPackageImageAsDataUri(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      const fsm = Taro.getFileSystemManager?.();
      if (!fsm || typeof fsm.readFile !== 'function') {
        reject(new Error('FileSystemManager unavailable'));
        return;
      }
      // 微信包内路径 readFile 支持相对包根路径（不带前导 '/'）
      const relPath = src.replace(/^\/+/, '');
      fsm.readFile({
        filePath: relPath,
        encoding: 'base64',
        success: (res) => {
          const b64 = typeof res.data === 'string' ? res.data : '';
          if (!b64) {
            reject(new Error(`Empty atlas base64: ${relPath}`));
            return;
          }
          resolve(`data:image/png;base64,${b64}`);
        },
        fail: (err) => {
          reject(new Error(err?.errMsg || `readFile failed: ${relPath}`));
        },
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

async function loadImage(canvas: HTMLCanvasElement | null, src: string): Promise<WxImage> {
  try {
    return await decodeImageSrc(canvas, src);
  } catch {
    // 体验版覆盖更新后 iOS 微信偶发原生路径缓存失配导致 img.src 报 onerror；
    // 回退用 FileSystemManager 直接读取当前包内 PNG 字节转 data URI 解码，绕过旧路径缓存。
    const dataUri = await readPackageImageAsDataUri(src);
    return decodeImageSrc(canvas, dataUri);
  }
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
    // 三份分包同名图集字节完全一致，去 packageRoot 实现跨分包 100% 命中
    cacheKey: atlasBundleDirName(resolvedKey),
  };
}

function releaseAtlasCanvases(bundle: RuntimeAtlasSource | undefined): void {
  if (!bundle) return;
  for (const sheet of [bundle.boardCanvas, bundle.piecesCanvas, bundle.fxCanvas]) {
    try {
      if (sheet && typeof sheet.width === 'number') {
        sheet.width = 0;
        sheet.height = 0;
      }
    } catch {
      // ignore read-only or already-disposed canvas
    }
  }
}

/** 清理全部内存离屏图集缓存（用于版本热更新、重进或加载失败强制重试） */
export function clearWeappAtlasCache(): void {
  for (const bundle of syncCache.values()) {
    releaseAtlasCanvases(bundle);
  }
  cache.clear();
  syncCache.clear();
}

function touchCacheEntry(cacheKey: string, task: Promise<RuntimeAtlasSource>): void {
  cache.delete(cacheKey);
  cache.set(cacheKey, task);
  while (cache.size > MAX_ATLAS_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (!oldest) break;
    cache.delete(oldest);
    const evicted = syncCache.get(oldest);
    syncCache.delete(oldest);
    releaseAtlasCanvases(evicted);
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

  let task!: Promise<RuntimeAtlasSource>;
  task = (async () => {
    const manifest = getPackagedAtlasManifest(resolvedKey);
    if (!manifest) {
      throw new Error(`No packaged atlas for ${atlasBundleDirName(resolvedKey)}`);
    }
    const baseUrl = atlasBundleBaseUrl(resolvedKey, packageRoot);
    const boardUrl = `${baseUrl}${manifest.sheets.board.filename}`;
    const piecesUrl = `${baseUrl}${manifest.sheets.pieces.filename}`;
    const sharedFxUrl = `/assets/atlases/shared/${manifest.sheets.fx.filename}`;
    const fallbackFxUrl = `${baseUrl}${manifest.sheets.fx.filename}`;
    const [boardCanvas, piecesCanvas, fxCanvas] = await Promise.all([
      imageToCanvas(hostCanvas, boardUrl),
      imageToCanvas(hostCanvas, piecesUrl),
      imageToCanvas(hostCanvas, sharedFxUrl).catch(() => imageToCanvas(hostCanvas, fallbackFxUrl)),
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
    if (cache.get(cacheKey) === task) {
      syncCache.set(cacheKey, bundle);
    }
    return bundle;
  })().catch((err) => {
    cache.delete(cacheKey);
    syncCache.delete(cacheKey);
    throw err;
  });

  touchCacheEntry(cacheKey, task);
  return task;
}

/** 在页面 onLoad 或组件挂载瞬间并行启动离屏图集解码，与 SelectorQuery / 首屏渲染重叠 */
export function preloadWeappAtlas(key: AtlasBundleKey): void {
  if (getCachedWeappAtlas(key)) return;
  void loadWeappPrebakedAtlas(key, null).catch(() => {});
}

export function getWeappBoardPreviewUrl(key: AtlasBundleKey): string | null {
  const packageRoot = currentWeappPackageRoot();
  const resolvedKey = resolvePackagedAtlasKey({ ...key, scale: key.scale ?? 1 });
  const manifest = getPackagedAtlasManifest(resolvedKey);
  if (!manifest) return null;
  const baseUrl = atlasBundleBaseUrl(resolvedKey, packageRoot);
  return `${baseUrl}${manifest.sheets.board.filename}`;
}
