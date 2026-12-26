import { Position } from '../types';
import {
  BOARD_OFFSET_X,
  BOARD_STEP,
  BOARD_VIEW_W,
  getBoardLogicalHeight,
  getBoardOffsetY,
} from './boardMetrics';
import type {
  CrossPlatformAtlasManifest,
  RuntimeAtlasSource,
} from './deterministicBaker';

export interface PrebakedAtlasInput {
  /** 已解析的 manifest 对象或指向 xiangqi-atlas-manifest.json 的 URL */
  manifest: CrossPlatformAtlasManifest | string;
  /** 指向已烘焙底盘 PNG 的 URL（可选；省略时按 baseUrl + manifest.sheets.board.filename 拼接） */
  boardUrl?: string;
  /** 指向已烘焙十四子图集 PNG 的 URL */
  piecesUrl?: string;
  /** 指向已烘焙战局特效图集 PNG 的 URL */
  fxUrl?: string;
  /** 静态资产所在目录前缀（如 "/xiangqi-assets/assets/"） */
  baseUrl?: string;
  /** 跨域图片加载策略，默认 "anonymous" */
  crossOrigin?: '' | 'anonymous' | 'use-credentials';
}

function resolveAssetUrl(baseUrl: string | undefined, filename: string): string {
  if (!baseUrl) return filename;
  return baseUrl.endsWith('/') ? `${baseUrl}${filename}` : `${baseUrl}/${filename}`;
}

function loadImageToSrgbCanvas(
  url: string,
  crossOrigin: '' | 'anonymous' | 'use-credentials'
): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = crossOrigin;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      // 离屏图集画布仅作为 drawImage() 纹理源使用，绝不调用 getImageData()；
      // 禁用 willReadFrequently 以保持 GPU 显存纹理驻留，避免每帧 CPU→GPU 回传掉帧。
      const ctx =
        canvas.getContext('2d', { colorSpace: 'srgb' }) ||
        canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Unable to acquire 2D context for prebaked atlas'));
        return;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0);
      resolve(canvas);
    };
    img.onerror = () => reject(new Error(`Failed to load prebaked atlas image: ${url}`));
    img.src = url;
  });
}

/**
 * 生产环境「单点烘焙、全端直载」加载器：
 * 直接加载由 XiangqiX 导出的三张 sRGB 无损 PNG 与 manifest.json，
 * 运行时零字体下载、零离屏烘焙开销，确保全六端逐像素 100% 一致。
 */
export async function loadPrebakedAtlas(input: PrebakedAtlasInput): Promise<RuntimeAtlasSource> {
  const crossOrigin = input.crossOrigin ?? 'anonymous';
  const manifest: CrossPlatformAtlasManifest =
    typeof input.manifest === 'string'
      ? await fetch(input.manifest).then((res) => {
          if (!res.ok) throw new Error(`Failed to fetch manifest: ${res.status}`);
          return res.json() as Promise<CrossPlatformAtlasManifest>;
        })
      : input.manifest;

  const boardUrl = input.boardUrl || resolveAssetUrl(input.baseUrl, manifest.sheets.board.filename);
  const piecesUrl =
    input.piecesUrl || resolveAssetUrl(input.baseUrl, manifest.sheets.pieces.filename);
  const fxUrl = input.fxUrl || resolveAssetUrl(input.baseUrl, manifest.sheets.fx.filename);

  const [boardCanvas, piecesCanvas, fxCanvas] = await Promise.all([
    loadImageToSrgbCanvas(boardUrl, crossOrigin),
    loadImageToSrgbCanvas(piecesUrl, crossOrigin),
    loadImageToSrgbCanvas(fxUrl, crossOrigin),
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
  };
}

/**
 * 框架无关的 90 交叉点精准命中换算工具（供 React / Vue / Vanilla H5 / 小程序通用）
 */
export function hitTestBoardIntersection(
  localX: number,
  localY: number,
  containerWidth: number,
  containerHeight: number,
  showCoordinates = true,
  hitRadiusRatio = 0.56
): Position | null {
  if (containerWidth <= 0 || containerHeight <= 0) return null;
  const viewH = getBoardLogicalHeight(showCoordinates);
  const offsetY = getBoardOffsetY(showCoordinates);

  const logicalX = (localX / containerWidth) * BOARD_VIEW_W;
  const logicalY = (localY / containerHeight) * viewH;

  const col = Math.round((logicalX - BOARD_OFFSET_X) / BOARD_STEP);
  const row = Math.round((logicalY - offsetY) / BOARD_STEP);

  if (row < 0 || row > 9 || col < 0 || col > 8) return null;

  const centerX = BOARD_OFFSET_X + col * BOARD_STEP;
  const centerY = offsetY + row * BOARD_STEP;
  const dist = Math.hypot(logicalX - centerX, logicalY - centerY);
  return dist <= BOARD_STEP * hitRadiusRatio ? { row, col } : null;
}

/**
 * Windows 125%/150% 分数倍 DPI 与 macOS Retina 物理像素整数锁步工具
 */
export function snapCanvasToDevicePixels(
  canvas: HTMLCanvasElement,
  cssWidth: number,
  showCoordinates = true
): { physicalWidth: number; physicalHeight: number; cssHeight: number; dpr: number } {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const viewH = getBoardLogicalHeight(showCoordinates);
  const aspect = BOARD_VIEW_W / viewH;
  const physicalWidth = Math.max(1, Math.round(cssWidth * dpr));
  const physicalHeight = Math.max(1, Math.round(physicalWidth / aspect));
  const snappedCssWidth = physicalWidth / dpr;
  const cssHeight = physicalHeight / dpr;

  canvas.width = physicalWidth;
  canvas.height = physicalHeight;
  canvas.style.width = `${snappedCssWidth}px`;
  canvas.style.height = `${cssHeight}px`;

  return { physicalWidth, physicalHeight, cssHeight, dpr };
}
