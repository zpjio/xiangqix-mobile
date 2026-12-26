import Taro from '@tarojs/taro';
import type QRCodeType from 'qrcode';
import {
  blobToDataUrl,
  detectPlatformEnvironment,
  openPosterPreviewModal,
} from '../platformBridge';
import { buildShareLandingUrl, createShareSnapshot } from '../backendApi';
import {
  canvasToDataUrlCompat,
  createCanvasCompat,
  drawWrappedCanvasText,
  drawXiangqiXLogo,
  exportCanvasToWeappTempFile,
  roundRectPath,
  writeWeappPosterTempFile,
} from './canvasPrimitives';

export {
  createCanvasCompat,
  drawWrappedCanvasText,
  drawXiangqiXLogo,
  exportCanvasToWeappTempFile,
  roundRectPath,
};

let cachedQrCodeMod: typeof QRCodeType | null = null;

async function loadQrCodeModule(): Promise<typeof QRCodeType> {
  if (cachedQrCodeMod) return cachedQrCodeMod;
  const mod = await import('qrcode');
  cachedQrCodeMod = (mod.default ?? mod) as unknown as typeof QRCodeType;
  return cachedQrCodeMod;
}

async function getWeappStaticSunCodeDataUrl(): Promise<string | null> {
  if (process.env.TARO_ENV !== 'weapp') return null;
  const mod = await import('./weappSunCodeAsset');
  return mod.STATIC_WEAPP_SUN_CODE_DATA_URL;
}

function encodeUtf8Bytes(input: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

function ensureTextEncoderPolyfill(): void {
  const g = globalThis as unknown as {
    TextEncoder?: new () => { encode: (input?: string) => Uint8Array };
  };
  if (typeof g.TextEncoder === 'function') return;
  try {
    g.TextEncoder = class SimpleUtf8TextEncoder {
      encode(input = ''): Uint8Array {
        return encodeUtf8Bytes(String(input));
      }
    };
  } catch {
    // 部分只读全局环境不可挂载时，后续通过 byte segment 兜底
  }
}

async function drawQrToContext(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  dark: string,
  light: string
): Promise<void> {
  ensureTextEncoderPolyfill();
  const QRCode = await loadQrCodeModule();
  let qr: ReturnType<typeof QRCode.create>;
  try {
    qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  } catch {
    qr = QRCode.create([{ data: encodeUtf8Bytes(text), mode: 'byte' }], {
      errorCorrectionLevel: 'M',
    });
  }
  const count = qr.modules.size;
  const quiet = 2;
  const total = count + quiet * 2;
  const cell = size / total;
  ctx.fillStyle = light;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = dark;
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.modules.get(r, c)) {
        ctx.fillRect(x + (c + quiet) * cell, y + (r + quiet) * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

const STATIC_WEAPP_QR_URL = (process.env.TARO_APP_WEAPP_QR_URL || '').trim();

/**
 * 分端解析海报二维码/太阳码资源：
 * - 微信小程序端：优先向服务端申请带参官方小程序太阳码（scene = s_<code>，长按直达本局），
 *   失败时降级至静态小程序码（若已配置），再降级至公网低密度 HTTPS 二维码；
 * - App / H5 端：始终使用公网 HTTPS 二维码（绝不输出 127.0.0.1 等本地地址）。
 */
export interface ResolvedPosterShareCode {
  qrUrl: string;
  sunCodeUrl: string | null;
  shortUrl: string | null;
}

export async function resolvePosterShareCode(
  shareToken?: string,
  fallbackUrl?: string
): Promise<ResolvedPosterShareCode> {
  const isWeapp = process.env.TARO_ENV === 'weapp';
  const safeFallback = (fallbackUrl || '').trim() || 'https://app.xiangqix.com';
  let shortUrl: string | null = null;
  let sunCodeUrl: string | null = null;

  if (shareToken && shareToken.trim()) {
    const snap = await createShareSnapshot(shareToken, isWeapp);
    if (snap?.code) {
      shortUrl = buildShareLandingUrl(snap.code);
    }
    if (
      isWeapp &&
      snap?.wxacodeDataUrl &&
      /^data:image\/(png|jpe?g|webp);base64,/i.test(snap.wxacodeDataUrl)
    ) {
      sunCodeUrl = snap.wxacodeDataUrl;
    }
  }

  if (isWeapp && !sunCodeUrl) {
    sunCodeUrl = STATIC_WEAPP_QR_URL || (await getWeappStaticSunCodeDataUrl());
  }

  return {
    qrUrl: shortUrl || safeFallback,
    sunCodeUrl,
    shortUrl,
  };
}

/**
 * 微信小程序 Canvas 2D / OffscreenCanvas 的 createImage() 在 iOS 与部分基础库上不支持直接赋值 data:image/* base64，
 * 需先落盘到 USER_DATA_PATH 固定临时路径再加载，避免静默触发 onerror 退化为普通二维码。
 */
function hashDataUrlShort(input: string): string {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(input.length / 256));
  for (let i = 0; i < input.length; i += step) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${(h >>> 0).toString(16)}_${input.length}`;
}

function materializeWeappDataUrlForCanvas(dataUrl: string): string | null {
  if (process.env.TARO_ENV !== 'weapp') return null;
  const match = dataUrl.match(/^data:image\/(png|jpe?g|webp);base64,([\s\S]+)$/i);
  if (!match) return null;
  const ext = match[1].toLowerCase() === 'png' ? 'png' : match[1].toLowerCase() === 'webp' ? 'webp' : 'jpg';
  const base64 = match[2];
  try {
    const fsm = Taro.getFileSystemManager();
    const userDataPath = (Taro.env as { USER_DATA_PATH?: string } | undefined)?.USER_DATA_PATH;
    if (!userDataPath || !fsm?.writeFileSync) return null;
    const dir = `${userDataPath}/posters`;
    try {
      fsm.mkdirSync(dir, true);
    } catch {
      // 目录已存在时忽略
    }
    const filePath = `${dir}/wxacode_${hashDataUrlShort(base64)}.${ext}`;
    fsm.writeFileSync(filePath, base64, 'base64');
    return filePath;
  } catch (err) {
    console.warn('[canvasKit] materializeWeappDataUrlForCanvas failed:', err);
    return null;
  }
}

async function loadImageForPosterCanvas(
  canvas: HTMLCanvasElement,
  src: string
): Promise<CanvasImageSource | null> {
  if (!src) return null;
  if (process.env.TARO_ENV === 'weapp') {
    const createImage = (canvas as unknown as {
      createImage?: () => { src: string; onload: (() => void) | null; onerror: (() => void) | null };
    }).createImage;
    if (typeof createImage !== 'function') return null;
    const resolvedSrc = src.startsWith('data:image/')
      ? materializeWeappDataUrlForCanvas(src) || src
      : src;
    return await new Promise<CanvasImageSource | null>((resolve) => {
      const img = createImage.call(canvas);
      const timer = setTimeout(() => resolve(null), 4000);
      img.onload = () => {
        clearTimeout(timer);
        resolve(img as unknown as CanvasImageSource);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = resolvedSrc;
    });
  }
  if (typeof Image === 'undefined') return null;
  return await new Promise<CanvasImageSource | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

export async function drawPosterCodeBox(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  opts: {
    qrUrl: string;
    qrImageDataUrl?: string | null;
    x: number;
    y: number;
    size: number;
    dark: string;
    light: string;
  }
): Promise<boolean> {
  const isWeapp = process.env.TARO_ENV === 'weapp';
  const candidates: string[] = [];
  if (opts.qrImageDataUrl) candidates.push(opts.qrImageDataUrl);
  if (isWeapp) {
    const staticSunCode = await getWeappStaticSunCodeDataUrl();
    if (staticSunCode && opts.qrImageDataUrl !== staticSunCode) {
      candidates.push(staticSunCode);
    }
  }
  for (const candidate of candidates) {
    const img = await loadImageForPosterCanvas(canvas, candidate);
    if (img) {
      // 太阳码为白底圆形，使用纯净柔白圆角底托，避免宣纸底色与白底 JPEG 产生色差方框
      ctx.fillStyle = '#FFFFFF';
      roundRectPath(ctx, opts.x, opts.y, opts.size, opts.size, 16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(45, 40, 33, 0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
      const pad = 6;
      ctx.drawImage(img, opts.x + pad, opts.y + pad, opts.size - pad * 2, opts.size - pad * 2);
      return true;
    }
  }
  try {
    await drawQrToContext(ctx, opts.qrUrl, opts.x, opts.y, opts.size, opts.dark, opts.light);
  } catch (err) {
    console.warn('[canvasKit] drawQrToContext failed:', err);
    ctx.fillStyle = opts.light;
    roundRectPath(ctx, opts.x, opts.y, opts.size, opts.size, 14);
    ctx.fill();
    ctx.strokeStyle = opts.dark;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  return false;
}

/** 跨端生成二维码 DataURL：H5 走 QRCode.toDataURL，小程序走 OffscreenCanvas 避免 document.createElement 报错 */
export async function renderQrDataUrlCrossPlatform(
  text: string,
  size = 240,
  dark = '#2D2821',
  light = '#FAF6EE'
): Promise<string> {
  if (process.env.TARO_ENV !== 'weapp' && typeof document !== 'undefined') {
    const QRCode = await loadQrCodeModule();
    return await QRCode.toDataURL(text, {
      width: size,
      margin: 2,
      color: { dark, light },
    });
  }
  const canvas = createCanvasCompat(size, size);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('无法初始化二维码离屏画布');
  await drawQrToContext(ctx, text, 0, 0, size, dark, light);
  const dataUrl = (canvas as unknown as { toDataURL?: (t?: string) => string }).toDataURL?.('image/png') || '';
  if (!dataUrl.startsWith('data:image/')) {
    throw new Error('二维码图片生成失败');
  }
  return dataUrl;
}

export async function exportCanvasCompat(
  canvas: HTMLCanvasElement,
  filename: string,
  title: string
): Promise<'shared' | 'downloaded'> {
  if (process.env.TARO_ENV === 'weapp' || typeof document === 'undefined' || typeof canvas.toBlob !== 'function') {
    const dataUrl = canvasToDataUrlCompat(canvas);
    const tempFilePath = writeWeappPosterTempFile(dataUrl, filename);
    openPosterPreviewModal({ dataUrl, tempFilePath, filename, title });
    return 'shared';
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('海报生成失败'))), 'image/png');
  });
  return triggerShareOrDownloadBlob(blob, filename, title);
}

export function stripCampSuffix(name: string): string {
  return name.replace(/[（(][红黑][）)]$/u, '').trim() || name.trim();
}


async function triggerShareOrDownloadBlob(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded'> {
  const env = detectPlatformEnvironment();

  // 1. 在微信内置浏览器 / 微信小程序 / 原生 App WebView 中，<a download="blob:..."> 常被拦截，
  //    优先弹出高清 Base64 海报预览层，支持微信原生长按转发好友/保存相册及 Native 相册桥接
  if (env.isWeChat || env.isNativeApp) {
    try {
      const dataUrl = await blobToDataUrl(blob);
      openPosterPreviewModal({ dataUrl, filename, title });
      return 'shared';
    } catch {
      // ignore and continue fallback
    }
  }

  // 2. 支持系统级 Web Share API Level 2 文件分享的现代移动端浏览器
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, files: [file] });
        return 'shared';
      }
    } catch (err) {
      // 用户主动取消分享时不额外报错，但在移动端依然提供长按预览兜底
      if ((err as Error)?.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  // 3. 移动端触屏浏览器同时弹出长按保存预览窗，避免手机浏览器下载目录深藏找不到图
  if (env.isMobileTouch) {
    try {
      const dataUrl = await blobToDataUrl(blob);
      openPosterPreviewModal({ dataUrl, filename, title });
      return 'downloaded';
    } catch {
      // fallback to anchor download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
