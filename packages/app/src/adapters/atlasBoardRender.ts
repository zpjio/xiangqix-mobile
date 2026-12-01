import Taro from '@tarojs/taro';
import type { BoardMatrix, FontScheme, XiangqiThemeId } from '@xiangqix/core';
import {
  BOARD_VIEW_W,
  compositeXiangqiFrame,
  getBoardLogicalHeight,
  loadPrebakedAtlas,
  type RuntimeAtlasSource,
} from '@/xiangqi-kit/raster';
import { boardToCraftPieces, flipCoord, resolveCraftLastMove } from '@/components/board/atlas/bridgeBoardProps';
import { atlasPrebakedInput, type AtlasBundleKey } from '@/components/board/atlas/resolveAtlasBundle';
import { resolvePackagedAtlasKey } from '@/components/board/atlas/atlasRegistry';
import { loadWeappPrebakedAtlas } from '@/components/board/atlas/loadWeappAtlas';
import { createOffscreenCanvas } from '@/components/board/atlas/offscreen';

const atlasCache = new Map<string, Promise<RuntimeAtlasSource>>();

function shareAtlasKey(
  themeId: XiangqiThemeId,
  useTraditionalChar: boolean,
  fontScheme: FontScheme = 'kaiti-serif',
): AtlasBundleKey {
  return {
    themeId,
    fontScheme,
    useTraditionalChar,
    showCoordinates: true,
    scale: 1,
  };
}

function createHostCanvas(): HTMLCanvasElement {
  if (process.env.TARO_ENV === 'weapp' || typeof document === 'undefined') {
    return Taro.createOffscreenCanvas({ type: '2d', width: 8, height: 8 }) as unknown as HTMLCanvasElement;
  }
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 8;
  return c;
}

/**
 * Load the packaged sRGB atlas used by weapp + share/GIF posters (craft spec §4).
 */
export function loadShareAtlasBundle(
  themeId: XiangqiThemeId,
  useTraditionalChar = true,
  fontScheme: FontScheme = 'kaiti-serif',
): Promise<RuntimeAtlasSource> {
  const key = shareAtlasKey(themeId, useTraditionalChar, fontScheme);
  const cacheKey = `${key.themeId}:${key.fontScheme}:${key.useTraditionalChar}:${key.scale}`;
  const hit = atlasCache.get(cacheKey);
  if (hit) return hit;

  const task = (async () => {
    const host = createHostCanvas();
    if (process.env.TARO_ENV === 'weapp') {
      return loadWeappPrebakedAtlas(key, host);
    }
    const resolved = resolvePackagedAtlasKey(key);
    return loadPrebakedAtlas(atlasPrebakedInput(resolved));
  })().catch((err) => {
    atlasCache.delete(cacheKey);
    throw err;
  });

  atlasCache.set(cacheKey, task);
  return task;
}

export function compositeAtlasBoardCanvas(
  bundle: RuntimeAtlasSource,
  board: BoardMatrix,
  flipped: boolean,
  lastMove: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null = null,
): HTMLCanvasElement {
  const pieces = boardToCraftPieces(board, flipped, false);
  const craftLast = resolveCraftLastMove(lastMove, pieces, flipped);
  const w = bundle.boardCanvas.width;
  const h = bundle.boardCanvas.height;
  const canvas = createOffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('Unable to composite atlas board');
  compositeXiangqiFrame(ctx, {
    bundle,
    pieces,
    lastMove: craftLast,
    nowMs: 0,
    impactStartMs: 0,
    combatStartMs: 0,
  });
  return canvas;
}

/**
 * Blit a pixel-locked atlas board into a destination rect (contain fit, centered).
 */
export function drawAtlasBoardInRect(
  ctx: CanvasRenderingContext2D,
  bundle: RuntimeAtlasSource,
  board: BoardMatrix,
  flipped: boolean,
  dest: { x: number; y: number; w: number; h: number },
  lastMove: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null = null,
): void {
  const boardCanvas = compositeAtlasBoardCanvas(bundle, board, flipped, lastMove);
  const srcW = boardCanvas.width;
  const srcH = boardCanvas.height;
  const scale = Math.min(dest.w / srcW, dest.h / srcH);
  const drawW = Math.round(srcW * scale);
  const drawH = Math.round(srcH * scale);
  const dx = Math.round(dest.x + (dest.w - drawW) / 2);
  const dy = Math.round(dest.y + (dest.h - drawH) / 2);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(boardCanvas, dx, dy, drawW, drawH);
}

export function atlasBoardAspect(): number {
  return BOARD_VIEW_W / getBoardLogicalHeight(true);
}

export { flipCoord };
