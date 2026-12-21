import Taro from '@tarojs/taro';
import QRCode from 'qrcode';
import {
  XiangqiThemeId,
  BoardMatrix,
  GameEndState,
  MoveRecord,
} from '@xiangqix/core';
import type { RuntimeAtlasSource } from '@/xiangqi-kit/raster';
import { computePhaseAccuracy } from './engineClient';
import {
  blobToDataUrl,
  detectPlatformEnvironment,
  openPosterPreviewModal,
} from './platformBridge';
import { drawAtlasBoardInRect, loadShareAtlasBundle } from './atlasBoardRender';
import { buildShareLandingUrl, createShareSnapshot } from './backendApi';

function createCanvasCompat(width: number, height: number): HTMLCanvasElement {
  if (process.env.TARO_ENV === 'weapp' || typeof document === 'undefined') {
    return Taro.createOffscreenCanvas({ type: '2d', width, height }) as unknown as HTMLCanvasElement;
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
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
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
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
  const safeFallback = (fallbackUrl || '').trim() || 'https://xiangqix.com';
  let shortUrl: string | null = null;
  let sunCodeUrl: string | null = null;

  if (shareToken && shareToken.trim()) {
    const snap = await createShareSnapshot(shareToken, isWeapp);
    if (snap?.code) {
      shortUrl = buildShareLandingUrl(snap.code);
    }
    if (isWeapp && snap?.wxacodeDataUrl && snap.wxacodeDataUrl.startsWith('data:image/png;base64,')) {
      sunCodeUrl = snap.wxacodeDataUrl;
    }
  }

  if (isWeapp && !sunCodeUrl && STATIC_WEAPP_QR_URL) {
    sunCodeUrl = STATIC_WEAPP_QR_URL;
  }

  return {
    qrUrl: shortUrl || safeFallback,
    sunCodeUrl,
    shortUrl,
  };
}

export async function resolveWeappPosterSunCode(shareToken?: string): Promise<string | null> {
  if (process.env.TARO_ENV !== 'weapp') return null;
  const resolved = await resolvePosterShareCode(shareToken);
  return resolved.sunCodeUrl;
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
      img.src = src;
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

async function drawPosterCodeBox(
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
  if (opts.qrImageDataUrl) {
    const img = await loadImageForPosterCanvas(canvas, opts.qrImageDataUrl);
    if (img) {
      ctx.fillStyle = opts.light;
      roundRectPath(ctx, opts.x, opts.y, opts.size, opts.size, 14);
      ctx.fill();
      const pad = 8;
      ctx.drawImage(img, opts.x + pad, opts.y + pad, opts.size - pad * 2, opts.size - pad * 2);
      return true;
    }
  }
  await drawQrToContext(ctx, opts.qrUrl, opts.x, opts.y, opts.size, opts.dark, opts.light);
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

function writeWeappPosterTempFile(dataUrl: string, filename: string): string | undefined {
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
    const filePath = `${dir}/${Date.now()}_${safeName}`;
    fsm.writeFileSync(filePath, base64, 'base64');
    return filePath;
  } catch {
    return undefined;
  }
}

async function exportCanvasCompat(
  canvas: HTMLCanvasElement,
  filename: string,
  title: string
): Promise<'shared' | 'downloaded'> {
  if (process.env.TARO_ENV === 'weapp' || typeof document === 'undefined' || typeof canvas.toBlob !== 'function') {
    const dataUrl = (canvas as unknown as { toDataURL: (t?: string) => string }).toDataURL('image/png');
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      throw new Error('海报图片导出失败');
    }
    const tempFilePath = writeWeappPosterTempFile(dataUrl, filename);
    openPosterPreviewModal({ dataUrl, tempFilePath, filename, title });
    return 'shared';
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('海报生成失败'))), 'image/png');
  });
  return triggerShareOrDownloadBlob(blob, filename, title);
}

export interface ShareCardPayload {
  redName: string;
  blackName: string;
  openingName?: string | null;
  board: BoardMatrix;
  flipped: boolean;
  themeId: XiangqiThemeId;
  moves: MoveRecord[];
  endState: GameEndState | null;
  /** 可选局面分享口令，用于生成战报海报小程序码或短链二维码 */
  shareToken?: string;
  /** 可选备用落地链接 */
  qrUrl?: string;
  /** 棋子铭文使用繁体字，默认简体 */
  useTraditionalChar?: boolean;
}

function stripCampSuffix(name: string): string {
  return name.replace(/[（(][红黑][）)]$/u, '').trim() || name.trim();
}


function roundRectPath(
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
function drawXiangqiXLogo(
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

export async function renderBattleReportCanvas(payload: ShareCardPayload): Promise<HTMLCanvasElement> {
  const W = 900;
  const H = 1510;
  const canvas = createCanvasCompat(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D 导出');

  // 1. 宣纸底色
  ctx.fillStyle = '#EFE8D5';
  ctx.fillRect(0, 0, W, H);

  // 典雅双细线框
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.16)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 24, 24, W - 48, H - 48, 24);
  ctx.stroke();

  // 2. 顶部象棋X 玄黑描金官方徽标 + 标题
  drawXiangqiXLogo(ctx, 52, 50, 60);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 32px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('象棋X · 对局战报', 124, 78, W - 176);

  const dateText = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  ctx.fillStyle = '#6C6254';
  ctx.font = '500 20px "Plus Jakarta Sans", "PingFang SC", sans-serif';
  const redLabel = stripCampSuffix(payload.redName);
  const blackLabel = stripCampSuffix(payload.blackName);
  const subLine = `${redLabel}（红） vs ${blackLabel}（黑）  ·  ${payload.moves.length}手  ·  ${dateText}`;
  ctx.fillText(subLine, 124, 108, W - 176);

  if (payload.openingName) {
    ctx.fillStyle = '#9E681B';
    ctx.font = '600 21px "Noto Serif SC", "PingFang SC", sans-serif';
    ctx.fillText(`布局阵型：${payload.openingName}`, 52, 146, W - 104);
  }

  // 3. 棋盘终局快照 — craft 预烘焙图集合成（与 weapp / 黄金帧同轨）
  const frameX = 152;
  const frameY = 172;
  const frameW = 596;
  const frameH = 656;

  const frameGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
  frameGrad.addColorStop(0, '#4B3224');
  frameGrad.addColorStop(1, '#261710');
  ctx.fillStyle = frameGrad;
  roundRectPath(ctx, frameX, frameY, frameW, frameH, 18);
  ctx.fill();

  const innerX = frameX + 18;
  const innerY = frameY + 18;
  const innerW = frameW - 36;
  const innerH = frameH - 36;
  const atlas = await loadShareAtlasBundle(payload.themeId, payload.useTraditionalChar !== false);
  drawAtlasBoardInRect(
    ctx,
    atlas,
    payload.board,
    payload.flipped,
    { x: innerX, y: innerY, w: innerW, h: innerH },
  );

  // 4. 胜率走势曲线 & 终局裁决
  const panelY = 852;
  ctx.fillStyle = '#F6F1E4';
  roundRectPath(ctx, 52, panelY, W - 104, 175, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 22px "Noto Serif SC", serif';
  const verdictStr = payload.endState ? `${payload.endState.label} · ${payload.endState.detail}` : '对局推演局面战报';
  ctx.fillText(verdictStr, 76, panelY + 38, W - 152);

  // 胜率线
  const gx = 76;
  const gy = panelY + 56;
  const gw = W - 152;
  const gh = 92;
  ctx.fillStyle = 'rgba(45, 40, 33, 0.04)';
  roundRectPath(ctx, gx, gy, gw, gh, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.15)';
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(gx, gy + gh / 2);
  ctx.lineTo(gx + gw, gy + gh / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  const ratedMoves = payload.moves.filter((m) => typeof m.winRateRed === 'number');
  const totalRounds = Math.ceil(payload.moves.length / 2);
  const capturesCount = payload.moves.filter((m) => Boolean(m.captured)).length;
  const checksCount = payload.moves.filter((m) => Boolean(m.isCheck)).length;

  if (ratedMoves.length > 0) {
    const pts = [50, ...ratedMoves.map((m) => m.winRateRed as number)];
    ctx.strokeStyle = '#9E2623';
    ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach((wr, idx) => {
      const px = gx + (idx / Math.max(1, pts.length - 1)) * gw;
      const py = gy + gh - (wr / 100) * gh;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  } else {
    ctx.fillStyle = '#534A3D';
    ctx.font = '600 20px "Noto Serif SC", serif';
    ctx.fillText(
      `对局速览：共 ${totalRounds} 回合（${payload.moves.length} 手） · 兑子 ${capturesCount} 次 · 照将 ${checksCount} 次`,
      gx + 18,
      gy + 42,
      gw - 36
    );
    ctx.fillStyle = '#756A5A';
    ctx.font = '500 16px "PingFang SC", sans-serif';
    ctx.fillText('进入「复盘本局」完成全盘分析后，战报将自动绘入完整胜率曲线与三阶段精准度', gx + 18, gy + 72, gw - 36);
  }

  // 5. 精准度三阶段统计卡片（无复盘数据时展示实战回合与交锋统计）
  const accY = 1048;
  const reviewed = payload.moves.filter((m) => m.quality !== undefined);
  const calcOverall = (camp: 'red' | 'black') => {
    const list = reviewed.filter((m) => m.camp === camp);
    if (list.length === 0) return null;
    const avgLoss = list.reduce((acc, m) => acc + Math.min(350, Math.max(0, -(m.deltaCp ?? 0))), 0) / list.length;
    return Math.max(25, Math.min(99, Math.round(100 - avgLoss * 0.22)));
  };
  const redAcc = calcOverall('red');
  const blackAcc = calcOverall('black');
  const phases = computePhaseAccuracy(payload.moves);

  const boxW = (W - 104 - 24) / 2;
  ctx.fillStyle = '#F6F1E4';
  roundRectPath(ctx, 52, accY, boxW, 130, 16);
  ctx.fill();
  roundRectPath(ctx, 52 + boxW + 24, accY, boxW, 130, 16);
  ctx.fill();

  const rightX = 52 + boxW + 24 + 24;
  if (reviewed.length > 0) {
    ctx.fillStyle = '#756A5A';
    ctx.font = '500 19px "PingFang SC", sans-serif';
    ctx.fillText('红方 / 黑方整局精准度', 76, accY + 38);
    ctx.fillStyle = '#9E2623';
    ctx.font = 'bold 34px "JetBrains Mono", monospace';
    ctx.fillText(redAcc !== null ? `${redAcc}%` : '--', 76, accY + 86);
    ctx.fillStyle = '#2D2821';
    ctx.fillText(blackAcc !== null ? `/  ${blackAcc}%` : '/  --', 172, accY + 86);

    ctx.fillStyle = '#756A5A';
    ctx.font = '500 19px "PingFang SC", sans-serif';
    ctx.fillText('开局 · 中局 · 残局精准度', rightX, accY + 38);
    ctx.fillStyle = '#2D2821';
    ctx.font = 'bold 26px "JetBrains Mono", monospace';
    const pStr = `${phases.opening ?? '--'}%  ·  ${phases.middlegame ?? '--'}%  ·  ${phases.endgame ?? '--'}%`;
    ctx.fillText(pStr, rightX, accY + 86);
  } else {
    ctx.fillStyle = '#756A5A';
    ctx.font = '500 19px "PingFang SC", sans-serif';
    ctx.fillText('本局交锋统计', 76, accY + 38);
    ctx.fillStyle = '#2D2821';
    ctx.font = 'bold 28px "JetBrains Mono", monospace';
    ctx.fillText(`${totalRounds} 回合 · ${capturesCount} 吃子`, 76, accY + 86, boxW - 48);

    ctx.fillStyle = '#756A5A';
    ctx.font = '500 19px "PingFang SC", sans-serif';
    ctx.fillText('攻防节奏', rightX, accY + 38);
    ctx.fillStyle = '#9E2623';
    ctx.font = 'bold 28px "JetBrains Mono", monospace';
    ctx.fillText(`${checksCount} 次照将`, rightX, accY + 86, boxW - 48);
  }

  // 底部扫码/小程序码复盘卡
  const footY = 1234;
  ctx.fillStyle = '#F6F1E4';
  roundRectPath(ctx, 52, footY, W - 104, 214, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const resolvedCode = await resolvePosterShareCode(payload.shareToken, payload.qrUrl);
  const usedSunCode = await drawPosterCodeBox(canvas, ctx, {
    qrUrl: resolvedCode.qrUrl,
    qrImageDataUrl: resolvedCode.sunCodeUrl,
    x: 78,
    y: footY + 24,
    size: 166,
    dark: '#2D2821',
    light: '#FAF6EE',
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 25px "Noto Serif SC", serif';
  ctx.fillText(
    usedSunCode ? '微信长按小程序码 · 复盘本局' : '扫码查看本局 · 立即复盘拆招',
    274,
    footY + 76,
    W - 320
  );

  ctx.fillStyle = '#584F42';
  ctx.font = '500 18px "PingFang SC", sans-serif';
  ctx.fillText(
    payload.shareToken ? '免登录查看终局棋盘与复盘拆招' : '中国象棋对弈、复盘与专项训练',
    274,
    footY + 118,
    W - 320
  );

  ctx.fillStyle = '#9A6316';
  ctx.font = '600 17px "Noto Serif SC", serif';
  ctx.fillText('象棋X · 中国象棋', 274, footY + 162);

  return canvas;
}

export async function generateBattleReportPng(payload: ShareCardPayload): Promise<{ blob: Blob; filename: string }> {
  const canvas = await renderBattleReportCanvas(payload);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('战报图片生成失败'));
    }, 'image/png');
  });

  const stamp = new Date().toISOString().slice(0, 10);
  return { blob, filename: `xiangqix-report-${stamp}.png` };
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

export async function shareOrDownloadReport(payload: ShareCardPayload): Promise<'shared' | 'downloaded'> {
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `xiangqix-report-${stamp}.png`;
  const title = `${payload.redName} vs ${payload.blackName} · 象棋X战报`;
  const canvas = await renderBattleReportCanvas(payload);
  return exportCanvasCompat(canvas, filename, title);
}

async function drawMiniBoardForPoster(
  ctx: CanvasRenderingContext2D,
  board: BoardMatrix,
  flipped: boolean,
  themeId: XiangqiThemeId,
  frameX: number,
  frameY: number,
  frameW: number,
  frameH: number,
  useTraditionalChar = false,
  atlas?: RuntimeAtlasSource,
) {
  const frameGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
  frameGrad.addColorStop(0, '#4B3224');
  frameGrad.addColorStop(1, '#261710');
  ctx.fillStyle = frameGrad;
  roundRectPath(ctx, frameX, frameY, frameW, frameH, 18);
  ctx.fill();

  const innerX = frameX + 16;
  const innerY = frameY + 16;
  const innerW = frameW - 32;
  const innerH = frameH - 32;
  const bundle = atlas ?? (await loadShareAtlasBundle(themeId, useTraditionalChar));
  drawAtlasBoardInRect(ctx, bundle, board, flipped, { x: innerX, y: innerY, w: innerW, h: innerH });
}

export async function shareOrDownloadDuelPoster(params: {
  title: string;
  subtitle: string;
  board: BoardMatrix;
  flipped: boolean;
  themeId: XiangqiThemeId;
  qrUrl: string;
  shareToken?: string;
  qrImageDataUrl?: string | null;
  rankLabel?: string;
  mystery?: boolean;
  hintIdea?: string;
  useTraditionalChar?: boolean;
}): Promise<'shared' | 'downloaded'> {
  const W = 820;
  const H = 1160;
  const canvas = createCanvasCompat(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('不支持海报导出');

  ctx.fillStyle = '#EFE8D5';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = params.mystery ? 'rgba(158, 38, 35, 0.28)' : 'rgba(45, 40, 33, 0.16)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 22, 22, W - 44, H - 44, 24);
  ctx.stroke();

  // 朱砂章
  ctx.fillStyle = '#9E2623';
  roundRectPath(ctx, 50, 50, 52, 52, 12);
  ctx.fill();
  ctx.fillStyle = '#FAF6EE';
  ctx.font = 'bold 30px "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(params.mystery ? '解' : '象', 76, 77);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 30px "Noto Serif SC", serif';
  const mainTitle = params.mystery ? `${params.title || '悬念残局'} · 红先几步绝杀？` : params.title || '象棋X · 局面拆招卡';
  ctx.fillText(mainTitle, 118, 76, W - 168);

  ctx.fillStyle = params.mystery ? '#9E2623' : '#6C6254';
  ctx.font = '600 18px "PingFang SC", sans-serif';
  ctx.fillText(params.mystery ? '答案已隐藏 · 扫码独立推演破局' : params.subtitle, 118, 104, W - 168);

  await drawMiniBoardForPoster(
    ctx,
    params.board,
    params.flipped,
    params.themeId,
    112,
    138,
    596,
    656,
    !!params.useTraditionalChar,
  );

  const footY = 830;
  ctx.fillStyle = '#F6F1E4';
  roundRectPath(ctx, 50, footY, W - 100, 260, 20);
  ctx.fill();
  ctx.strokeStyle = params.mystery ? 'rgba(158, 38, 35, 0.24)' : 'rgba(45, 40, 33, 0.12)';
  ctx.stroke();

  const resolvedCode = params.qrImageDataUrl
    ? { qrUrl: params.qrUrl, sunCodeUrl: params.qrImageDataUrl }
    : await resolvePosterShareCode(params.shareToken, params.qrUrl);
  const usedSunCode = await drawPosterCodeBox(canvas, ctx, {
    qrUrl: resolvedCode.qrUrl,
    qrImageDataUrl: resolvedCode.sunCodeUrl,
    x: 78,
    y: footY + 25,
    size: 210,
    dark: '#2D2821',
    light: '#FAF6EE',
  });

  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 26px "Noto Serif SC", serif';
  const duelCta = params.mystery
    ? usedSunCode
      ? '微信长按小程序码 · 挑战残局'
      : '扫码挑战这道残局'
    : usedSunCode
    ? '微信长按小程序码 · 复盘本局'
    : '扫码查看本局 · 立即拆招';
  ctx.fillText(duelCta, 320, footY + 78, W - 360);

  ctx.fillStyle = '#584F42';
  ctx.font = '500 18px "PingFang SC", sans-serif';
  if (params.mystery) {
    const teaser = params.hintIdea ? `提示：${params.hintIdea.slice(0, 34)}${params.hintIdea.length > 34 ? '…' : ''}` : '不露参考着法 · 独立破局自测';
    ctx.fillText(teaser, 320, footY + 122, W - 360);
  } else {
    ctx.fillText('免登录直接查看棋盘并复盘拆招', 320, footY + 122, W - 360);
  }

  if (params.rankLabel) {
    ctx.fillStyle = '#9E681B';
    ctx.font = '600 20px "Noto Serif SC", serif';
    ctx.fillText(`${params.mystery ? '出题棋友' : '分享棋友'}：${params.rankLabel}`, 320, footY + 174);
  }

  ctx.fillStyle = '#756A5A';
  ctx.font = '500 16px "PingFang SC", sans-serif';
  ctx.fillText('象棋X · 中国象棋', 320, footY + 220);

  return exportCanvasCompat(
    canvas,
    `${params.mystery ? 'xiangqix-mystery' : 'xiangqix-duel'}-${new Date().toISOString().slice(0, 10)}.png`,
    mainTitle
  );
}

function drawWrappedCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  let line = '';
  let curY = y;
  for (const ch of text) {
    const testLine = line + ch;
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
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

export async function shareOrDownloadMbtiCard(params: {
  code: string;
  title: string;
  badge: string;
  tagline: string;
  description: string;
  strength: string;
  blindspot: string;
  soulmate: string;
  nemesis: string;
  axes: { aggression: number; tactical: number; risk: number; pace: number };
  rankName: string;
  elo: number;
  gamesSampled: number;
}): Promise<'shared' | 'downloaded'> {
  const W = 900;
  const H = 1480;
  const canvas = createCanvasCompat(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持名片导出');

  // 1. 宣纸底色与双框
  ctx.fillStyle = '#EFE8D5';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.16)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 24, 24, W - 48, H - 48, 24);
  ctx.stroke();

  // 2. 顶部象棋X 玄黑描金官方徽标 + 标题
  drawXiangqiXLogo(ctx, 56, 54, 60);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 30px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('象棋X · 我的棋风 MBTI 人格卡', 128, 82);

  ctx.fillStyle = '#6C6254';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText(
    `${params.rankName} · ${params.elo} ELO · ${params.gamesSampled > 0 ? `基于 ${params.gamesSampled} 局真实对弈` : '情景快测画像'}`,
    128,
    110
  );

  // 3. 主体人格大印章横幅
  ctx.fillStyle = '#F6F1E4';
  roundRectPath(ctx, 56, 148, W - 112, 240, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(158, 104, 27, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 右上角朱砂四字母方印
  ctx.fillStyle = '#9E2623';
  roundRectPath(ctx, W - 216, 180, 128, 72, 12);
  ctx.fill();
  ctx.fillStyle = '#FAF6EE';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.fillText(params.code, W - 152, 228);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#8E5D16';
  ctx.font = '600 18px "PingFang SC", sans-serif';
  ctx.fillText(params.badge, 92, 200);

  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 58px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(params.title, 92, 268);

  ctx.fillStyle = '#9E2623';
  ctx.font = '600 24px "Noto Serif SC", "PingFang SC", serif';
  ctx.fillText(`「${params.tagline}」`, 92, 314);

  ctx.fillStyle = '#584F42';
  ctx.font = '500 19px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.description, 92, 354, W - 184, 28);

  // 4. 四维棋风分布条
  const barBoxY = 416;
  ctx.fillStyle = '#F6F1E4';
  roundRectPath(ctx, 56, barBoxY, W - 112, 370, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.12)';
  ctx.stroke();

  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 24px "Noto Serif SC", serif';
  ctx.fillText('四维棋风雷达分布', 92, barBoxY + 46);

  const dims = [
    { left: 'A 猛攻', right: 'D 稳守', val: params.axes.aggression, color: '#A3332C' },
    { left: 'T 杀伐', right: 'S 阵地', val: params.axes.tactical, color: '#9E681B' },
    { left: 'R 奇袭', right: 'C 精密', val: params.axes.risk, color: '#3B6896' },
    { left: 'F 闪电', right: 'M 深思', val: params.axes.pace, color: '#2A7053' },
  ];

  dims.forEach((d, idx) => {
    const rowY = barBoxY + 100 + idx * 66;
    const isLeft = d.val >= 50;
    const pct = isLeft ? d.val : 100 - d.val;

    ctx.textAlign = 'left';
    ctx.fillStyle = isLeft ? '#2D2821' : '#8B8070';
    ctx.font = `${isLeft ? 'bold' : '500'} 19px "PingFang SC", sans-serif`;
    ctx.fillText(d.left, 92, rowY);

    ctx.textAlign = 'right';
    ctx.fillStyle = !isLeft ? '#2D2821' : '#8B8070';
    ctx.font = `${!isLeft ? 'bold' : '500'} 19px "PingFang SC", sans-serif`;
    ctx.fillText(d.right, W - 92, rowY);

    // 进度轨道
    const barX = 196;
    const barW = W - 392;
    const barY = rowY - 14;
    ctx.fillStyle = '#E4DAC4';
    roundRectPath(ctx, barX, barY, barW, 14, 7);
    ctx.fill();

    ctx.fillStyle = d.color;
    const fillW = Math.max(24, (d.val / 100) * barW);
    roundRectPath(ctx, barX, barY, fillW, 14, 7);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#584F42';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText(`${isLeft ? d.left.slice(0, 1) : d.right.slice(0, 1)} ${pct}%`, W / 2, rowY + 22);
  });

  // 5. 棋风优劣势 & 天敌搭档卡
  const detailY = 814;
  ctx.fillStyle = '#F6F1E4';
  roundRectPath(ctx, 56, detailY, W - 112, 330, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.12)';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#2A7053';
  ctx.font = 'bold 20px "PingFang SC", sans-serif';
  ctx.fillText('核心杀手锏', 92, detailY + 48);
  ctx.fillStyle = '#2D2821';
  ctx.font = '500 19px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.strength, 92, detailY + 80, W - 184, 28);

  ctx.fillStyle = '#A6651A';
  ctx.font = 'bold 20px "PingFang SC", sans-serif';
  ctx.fillText('易踩坑点', 92, detailY + 150);
  ctx.fillStyle = '#2D2821';
  ctx.font = '500 19px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.blindspot, 92, detailY + 182, W - 184, 28);

  // 底部搭档与天敌分隔区
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.12)';
  ctx.beginPath();
  ctx.moveTo(92, detailY + 236);
  ctx.lineTo(W - 92, detailY + 236);
  ctx.stroke();

  ctx.fillStyle = '#6C6254';
  ctx.font = '500 17px "PingFang SC", sans-serif';
  ctx.fillText('最佳拍档', 92, detailY + 272);
  ctx.fillStyle = '#2A7053';
  ctx.font = 'bold 22px "Noto Serif SC", serif';
  ctx.fillText(params.soulmate, 92, detailY + 304);

  ctx.fillStyle = '#6C6254';
  ctx.font = '500 17px "PingFang SC", sans-serif';
  ctx.fillText('宿命天敌', W / 2 + 20, detailY + 272);
  ctx.fillStyle = '#9E2623';
  ctx.font = 'bold 22px "Noto Serif SC", serif';
  ctx.fillText(params.nemesis, W / 2 + 20, detailY + 304);

  // 6. 底部扫码/小程序码卡片
  const footY = 1210;
  ctx.fillStyle = '#F6F1E4';
  roundRectPath(ctx, 56, footY, W - 112, 208, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const resolvedCode = await resolvePosterShareCode(undefined, 'https://xiangqix.com');
  const usedSunCode = await drawPosterCodeBox(canvas, ctx, {
    qrUrl: resolvedCode.qrUrl,
    qrImageDataUrl: resolvedCode.sunCodeUrl,
    x: 82,
    y: footY + 23,
    size: 162,
    dark: '#2D2821',
    light: '#FAF6EE',
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 25px "Noto Serif SC", serif';
  ctx.fillText(
    usedSunCode ? '微信长按小程序码 · 测测你的棋风' : '扫码体验象棋X · 测测你的棋风',
    274,
    footY + 74,
    W - 320
  );

  ctx.fillStyle = '#584F42';
  ctx.font = '500 18px "PingFang SC", sans-serif';
  ctx.fillText('对弈自动生成专属棋风画像与复盘报告', 274, footY + 116, W - 320);

  ctx.fillStyle = '#9A6316';
  ctx.font = '600 17px "Noto Serif SC", serif';
  ctx.fillText('象棋X · 中国象棋', 274, footY + 160);

  return exportCanvasCompat(
    canvas,
    `xiangqix-mbti-${params.code}.png`,
    `我的象棋X棋风：${params.title} (${params.code})`
  );
}

export interface ThreeStepKillFrame {
  boardBefore: BoardMatrix;
  boardAfter: BoardMatrix;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  notation: string;
  camp: 'red' | 'black';
  stepTitle: string;
}

export interface ThreeStepKillPosterPayload {
  title: string;
  subtitle: string;
  frames: ThreeStepKillFrame[];
  themeId: XiangqiThemeId;
  flipped?: boolean;
  rankName?: string;
  sealChar?: string;
  qrUrl: string;
  shareToken?: string;
  qrImageDataUrl?: string | null;
  useTraditionalChar?: boolean;
}

async function drawMiniXiangqiBoardWithArrow(
  ctx: CanvasRenderingContext2D,
  frame: ThreeStepKillFrame,
  x: number,
  y: number,
  w: number,
  h: number,
  themeId: XiangqiThemeId,
  flipped: boolean,
  useTraditionalChar = false,
  atlas?: RuntimeAtlasSource,
) {
  ctx.fillStyle = '#3B261B';
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fill();

  const pad = 12;
  const innerX = x + pad;
  const innerY = y + pad;
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;
  const bundle = atlas ?? (await loadShareAtlasBundle(themeId, useTraditionalChar));
  drawAtlasBoardInRect(
    ctx,
    bundle,
    frame.boardAfter,
    flipped,
    { x: innerX, y: innerY, w: innerW, h: innerH },
    {
      fromRow: frame.fromRow,
      fromCol: frame.fromCol,
      toRow: frame.toRow,
      toCol: frame.toCol,
    },
  );

  // Overlay kill-step arrow on top of atlas geometry (UI chrome, not golden-frame).
  const cellW = innerW / 9;
  const cellH = innerH / 10;
  const ox = innerX + cellW / 2;
  const oy = innerY + cellH / 2;
  const fCol = flipped ? 8 - frame.fromCol : frame.fromCol;
  const fRow = flipped ? 9 - frame.fromRow : frame.fromRow;
  const tCol = flipped ? 8 - frame.toCol : frame.toCol;
  const tRow = flipped ? 9 - frame.toRow : frame.toRow;
  const sx = ox + fCol * cellW;
  const sy = oy + fRow * cellH;
  const ex = ox + tCol * cellW;
  const ey = oy + tRow * cellH;
  const angle = Math.atan2(ey - sy, ex - sx);
  const headLen = 11;
  ctx.save();
  ctx.strokeStyle = frame.camp === 'red' ? '#A62E28' : '#226E50';
  ctx.fillStyle = frame.camp === 'red' ? '#A62E28' : '#226E50';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex - Math.cos(angle) * 6, ey - Math.sin(angle) * 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - headLen * Math.cos(angle - Math.PI / 6), ey - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(ex - headLen * Math.cos(angle + Math.PI / 6), ey - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export async function shareOrDownloadThreeStepKillPoster(
  payload: ThreeStepKillPosterPayload
): Promise<'shared' | 'downloaded'> {
  const frames = payload.frames.slice(-3);
  const W = 900;
  const H = 1660;
  const canvas = createCanvasCompat(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D 海报合成');

  // 1. 宣纸底纹
  ctx.fillStyle = '#EFE8D5';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.16)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 24, 24, W - 48, H - 48, 24);
  ctx.stroke();

  // 2. 顶部印章 + 标题
  ctx.fillStyle = '#9E2623';
  roundRectPath(ctx, 54, 52, 58, 58, 12);
  ctx.fill();
  ctx.fillStyle = '#FAF6EE';
  ctx.font = 'bold 32px "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(payload.sealChar || '殺', 83, 82);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 32px "Noto Serif SC", serif';
  ctx.fillText(payload.title || '象棋X · 三步连环绝杀图谱', 128, 78, W - 180);

  ctx.fillStyle = '#6C6254';
  ctx.font = '500 20px "Plus Jakarta Sans", "PingFang SC", sans-serif';
  ctx.fillText(payload.subtitle, 128, 108, W - 180);

  // 3. 三步连环分解图卡
  const startY = 142;
  const cardH = 382;
  const gapY = 20;
  const atlas = await loadShareAtlasBundle(payload.themeId, payload.useTraditionalChar !== false);

  for (let idx = 0; idx < frames.length; idx++) {
    const f = frames[idx];
    const cy = startY + idx * (cardH + gapY);
    ctx.fillStyle = '#F8F4EA';
    roundRectPath(ctx, 52, cy, W - 104, cardH, 18);
    ctx.fill();
    ctx.strokeStyle = idx === frames.length - 1 ? 'rgba(166, 46, 40, 0.38)' : 'rgba(45, 40, 33, 0.12)';
    ctx.lineWidth = idx === frames.length - 1 ? 2 : 1.5;
    ctx.stroke();

    // 左侧微缩棋盘 (312 x 344)
    await drawMiniXiangqiBoardWithArrow(
      ctx,
      f,
      72,
      cy + 19,
      312,
      344,
      payload.themeId,
      Boolean(payload.flipped),
      !!payload.useTraditionalChar,
      atlas,
    );

    // 右侧分步讲解与着法大字
    const rx = 414;
    ctx.textAlign = 'left';
    ctx.fillStyle = idx === frames.length - 1 ? '#9E2623' : '#9A6316';
    ctx.font = 'bold 20px "JetBrains Mono", "PingFang SC", sans-serif';
    ctx.fillText(`0${idx + 1} · ${f.stepTitle}`, rx, cy + 72);

    ctx.fillStyle = '#2D2821';
    ctx.font = 'bold 46px "Noto Serif SC", serif';
    ctx.fillText(f.notation, rx, cy + 142);

    ctx.fillStyle = '#584F42';
    ctx.font = '500 20px "PingFang SC", sans-serif';
    const desc =
      idx === frames.length - 1
        ? '一锤定音锁死将门，完成绝杀擒王！'
        : idx === 0
        ? '洞察防守薄弱环节，抢占关键攻击肋道。'
        : '连环催杀步步紧逼，迫使对方防线瓦解。';
    ctx.fillText(desc, rx, cy + 198, W - rx - 76);

    ctx.fillStyle = '#746959';
    ctx.font = '500 17px "JetBrains Mono", monospace';
    ctx.fillText(
      `${f.camp === 'red' ? '红方行棋' : '黑方行棋'} · 箭头标示落子轨迹`,
      rx,
      cy + 252
    );

    if (idx === frames.length - 1) {
      // 朱砂绝杀小印
      ctx.save();
      ctx.strokeStyle = '#9E2623';
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, rx, cy + 280, 128, 44, 8);
      ctx.stroke();
      ctx.fillStyle = '#9E2623';
      ctx.font = 'bold 22px "Noto Serif SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('绝杀破局', rx + 64, cy + 303);
      ctx.restore();
    }
  }

  // 4. 底部扫码挑战卡
  const footY = 1360;
  ctx.fillStyle = '#F6F1E4';
  roundRectPath(ctx, 52, footY, W - 104, 240, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const resolvedCode = payload.qrImageDataUrl
    ? { qrUrl: payload.qrUrl, sunCodeUrl: payload.qrImageDataUrl }
    : await resolvePosterShareCode(payload.shareToken, payload.qrUrl);
  const usedSunCode = await drawPosterCodeBox(canvas, ctx, {
    qrUrl: resolvedCode.qrUrl,
    qrImageDataUrl: resolvedCode.sunCodeUrl,
    x: 78,
    y: footY + 28,
    size: 184,
    dark: '#2D2821',
    light: '#FAF6EE',
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 26px "Noto Serif SC", serif';
  ctx.fillText(
    usedSunCode ? '微信长按小程序码 · 复刻此杀局' : '扫码复刻此杀局 · 亲自拆招',
    292,
    footY + 82,
    W - 330
  );

  ctx.fillStyle = '#584F42';
  ctx.font = '500 19px "PingFang SC", sans-serif';
  ctx.fillText(
    `${payload.rankName || '象棋X 棋友'}  ·  ${
      usedSunCode ? '长按识别小程序码即刻入局' : '扫码查看棋盘并复盘拆招'
    }`,
    292,
    footY + 126,
    W - 350
  );

  ctx.fillStyle = '#9A6316';
  ctx.font = '600 17px "Noto Serif SC", serif';
  ctx.fillText('象棋X · 中国象棋', 292, footY + 174);

  return exportCanvasCompat(canvas, `xiangqix-3step-kill-${new Date().toISOString().slice(0, 10)}.png`, payload.title);
}




