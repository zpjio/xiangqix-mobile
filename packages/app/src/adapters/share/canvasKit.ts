import Taro from '@tarojs/taro';
import QRCode from 'qrcode';
import {
  blobToDataUrl,
  detectPlatformEnvironment,
  openPosterPreviewModal,
} from '../platformBridge';
import { buildShareLandingUrl, createShareSnapshot } from '../backendApi';
import { STATIC_WEAPP_SUN_CODE_DATA_URL } from './weappSunCodeAsset';

export function createCanvasCompat(width: number, height: number): HTMLCanvasElement {
  if (process.env.TARO_ENV === 'weapp' || typeof document === 'undefined') {
    return Taro.createOffscreenCanvas({ type: '2d', width, height }) as unknown as HTMLCanvasElement;
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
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
    sunCodeUrl = STATIC_WEAPP_QR_URL || STATIC_WEAPP_SUN_CODE_DATA_URL;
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
function materializeWeappDataUrlForCanvas(dataUrl: string, slotName = 'wxacode_latest'): string | null {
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
    const filePath = `${dir}/${slotName}.${ext}`;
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
      ? materializeWeappDataUrlForCanvas(src, 'wxacode_latest') || src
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
  if (isWeapp && opts.qrImageDataUrl !== STATIC_WEAPP_SUN_CODE_DATA_URL) {
    candidates.push(STATIC_WEAPP_SUN_CODE_DATA_URL);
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

function writeWeappPosterTempFile(
  dataUrl: string,
  filename: string,
  useFixedName = false
): string | undefined {
  if (process.env.TARO_ENV !== 'weapp') return undefined;
  try {
    const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
    const fsm = Taro.getFileSystemManager();
    const dir = `${Taro.env.USER_DATA_PATH}/posters`;
    try {
      fsm.mkdirSync(dir, true);
    } catch {
      // 目录已存在
    }
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const filePath = useFixedName ? `${dir}/${safeName}` : `${dir}/${Date.now()}_${safeName}`;
    fsm.writeFileSync(filePath, base64, 'base64');
    return filePath;
  } catch {
    return undefined;
  }
}

function canvasToDataUrlCompat(canvas: HTMLCanvasElement): string {
  const toDataURL = (canvas as unknown as { toDataURL?: (type?: string, quality?: number) => string }).toDataURL;
  if (typeof toDataURL !== 'function') {
    throw new Error('当前环境不支持离屏画布导出');
  }
  try {
    const png = toDataURL.call(canvas, 'image/png');
    if (typeof png === 'string' && png.startsWith('data:image/')) {
      return png;
    }
  } catch (err) {
    console.warn('[canvasKit] toDataURL(image/png) failed, falling back to jpeg:', err);
  }
  try {
    const jpeg = toDataURL.call(canvas, 'image/jpeg', 0.92);
    if (typeof jpeg === 'string' && jpeg.startsWith('data:image/')) {
      return jpeg;
    }
  } catch (err) {
    console.warn('[canvasKit] toDataURL(image/jpeg) failed:', err);
  }
  throw new Error('海报图片导出失败');
}

/** 仅导出离屏画布为小程序本地临时文件路径（用于转发卡片封面 imageUrl，覆写固定文件名不占存储） */
export function exportCanvasToWeappTempFile(
  canvas: HTMLCanvasElement,
  fixedFilename: string
): string | undefined {
  if (process.env.TARO_ENV !== 'weapp') return undefined;
  try {
    const dataUrl = canvasToDataUrlCompat(canvas);
    return writeWeappPosterTempFile(dataUrl, fixedFilename, true);
  } catch (err) {
    console.warn('[canvasKit] exportCanvasToWeappTempFile failed:', err);
    return undefined;
  }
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


export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** 绘制象棋X 官方玄黑描金徽标（与 assets/logo.png 视觉一致：玄黑底 + 暗金格纹 + 鎏金圆环 + 宣白「象」字 + 右下朱砂点印） */
export function drawXiangqiXLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  ctx.save();
  const radius = Math.round(size * 0.22);
  roundRectPath(ctx, x, y, size, size, radius);
  ctx.clip();

  // 玄黑底色
  const bgGrad = ctx.createLinearGradient(x, y, x + size, y + size);
  bgGrad.addColorStop(0, '#1B1712');
  bgGrad.addColorStop(1, '#100D0A');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(x, y, size, size);

  // 暗金棋盘格纹
  ctx.strokeStyle = 'rgba(209, 165, 82, 0.18)';
  ctx.lineWidth = Math.max(1, size * 0.018);
  const step = size / 4;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x + step * i, y);
    ctx.lineTo(x + step * i, y + size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y + step * i);
    ctx.lineTo(x + size, y + step * i);
    ctx.stroke();
  }

  // 鎏金外圆环
  const cx = x + size / 2;
  const cy = y + size / 2;
  const ringR = size * 0.34;
  const goldGrad = ctx.createLinearGradient(x, y, x + size, y + size);
  goldGrad.addColorStop(0, '#E8C574');
  goldGrad.addColorStop(0.5, '#C9963D');
  goldGrad.addColorStop(1, '#F0D184');

  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.fillStyle = '#15120E';
  ctx.fill();
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = Math.max(2, size * 0.055);
  ctx.stroke();

  // 内细金圈
  ctx.beginPath();
  ctx.arc(cx, cy, ringR * 0.84, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(218, 178, 98, 0.45)';
  ctx.lineWidth = Math.max(1, size * 0.016);
  ctx.stroke();

  // 宣白「象」字
  ctx.fillStyle = '#F5EFE2';
  ctx.font = `bold ${Math.round(size * 0.46)}px "Noto Serif SC", "Songti SC", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('象', cx, cy + size * 0.02);

  // 右下朱砂小方印点缀
  const dotSize = Math.max(6, Math.round(size * 0.16));
  const dx = x + size - dotSize - Math.round(size * 0.12);
  const dy = y + size - dotSize - Math.round(size * 0.12);
  roundRectPath(ctx, dx, dy, dotSize, dotSize, Math.max(2, Math.round(dotSize * 0.25)));
  ctx.fillStyle = '#C43B2E';
  ctx.fill();
  ctx.strokeStyle = '#15120E';
  ctx.lineWidth = Math.max(1, size * 0.025);
  ctx.stroke();

  ctx.restore();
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

function measureCanvasTextWidthSafe(ctx: CanvasRenderingContext2D, text: string): number {
  if (!text) return 0;
  try {
    if (typeof ctx.measureText === 'function') {
      const measured = ctx.measureText(text)?.width;
      if (typeof measured === 'number' && Number.isFinite(measured) && measured > 0) {
        return measured;
      }
    }
  } catch {
    // 微信小程序部分基础库 OffscreenCanvas.measureText 可能异常，降级为字号估算
  }
  const fontMatch = /(\d+(?:\.\d+)?)px/.exec(String(ctx.font || ''));
  const fontSize = fontMatch ? Number(fontMatch[1]) : 18;
  let est = 0;
  for (const ch of text) {
    est += /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch) ? fontSize : fontSize * 0.56;
  }
  return est;
}

export function drawWrappedCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const safeText = String(text ?? '');
  if (!safeText) return y;
  let line = '';
  let curY = y;
  for (const ch of safeText) {
    const testLine = line + ch;
    if (measureCanvasTextWidthSafe(ctx, testLine) > maxWidth && line.length > 0) {
      ctx.fillText(line, x, curY);
      line = ch;
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}
