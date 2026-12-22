import { sha256Hex } from './pngZipUtils';

export type PlatformDriftProfile =
  | 'ios-coretext'
  | 'android-skia'
  | 'harmony-vp-density'
  | 'win-fractional-dpi'
  | 'macos-p3'
  | 'linux-fontconfig';

export const DRIFT_PROFILES: {
  id: PlatformDriftProfile;
  name: string;
  shortLabel: string;
  cause: string;
  fixSummary: string;
}[] = [
  {
    id: 'ios-coretext',
    name: 'iOS · CoreText 字体基线与笔画增重',
    shortLabel: 'iOS CoreText',
    cause: 'CoreText 垂直基线居中偏下 1.5–2px，且对 CJK 笔画做轻度膨胀抗锯齿。',
    fixSummary: '运行时零文字绘制，改为预烘焙棋子切片 1:1 CGContextDrawImage。',
  },
  {
    id: 'android-skia',
    name: 'Android · Skia 滤镜噪声与 FreeType 偏瘦',
    shortLabel: 'Android Skia',
    cause: 'Skia feTurbulence 浮点步进与 WebKit 不一致，FreeType Hinting 令棋字更细。',
    fixSummary: 'Mulberry32 确定性 FBM 像素底盘 + Bitmap isFilterBitmap=false 贴图。',
  },
  {
    id: 'harmony-vp-density',
    name: '鸿蒙 HarmonyOS · 非整数 vp 密度（3.25x）与广色域',
    shortLabel: '鸿蒙 3.25x vp',
    cause: '部分鸿蒙设备采用 3.25x/3.5x 非整数 vp 像素比且默认 P3 广色域，常规 vp 绘线易发虚偏色。',
    fixSummary: 'ArkUI Canvas 关闭平滑插值 + vp2px 整数物理像素对齐 + 强制 sRGB PixelMap。',
  },
  {
    id: 'win-fractional-dpi',
    name: 'Windows · 125% 分数倍 DPI 模糊与 ClearType',
    shortLabel: 'Win 125% DPI',
    cause: '1.25x 非整数重采样导致 1px 棋线发虚宽窄不一，ClearType 引入次像素彩边。',
    fixSummary: 'Per-Monitor DPI v2 物理像素整数锁步 + @1.5x/@2x 整数坐标 Blit。',
  },
  {
    id: 'macos-p3',
    name: 'macOS · Display P3 未标记广色域偏色',
    shortLabel: 'macOS P3 色偏',
    cause: '未带 sRGB 块的画布/图片在广色域屏按 P3 解释，朱砂红与赤金明显过饱和。',
    fixSummary: 'PNG 二进制强制注入 sRGB + gAMA 块 + CGColorSpace.sRGB 锁色。',
  },
  {
    id: 'linux-fontconfig',
    name: 'Linux · Fontconfig 发行版字体差异与 Wayland 分数缩放',
    shortLabel: 'Linux Wayland',
    cause: 'Ubuntu/Arch/麒麟/UOS 各发行版 Fontconfig Hinting 与 Wayland 150% 分数缩放差异显著。',
    fixSummary: '完全绕过 Fontconfig/Pango，由 Qt/Cairo 锁定 sRGB 与最近邻整数像素 Blit。',
  },
];

/**
 * 基于真实基准帧构造跨端原生渲染漂移对照帧（用于对比实验室真实像素差值分析）：
 * - 当 locked=true 时直接输出完全一致的图集锁定帧（0 误差）
 * - 当 locked=false 时按各端光栅特性施加真实的几何/模糊/色域扰动
 */
export function renderPlatformDriftComparisonFrame(
  sourceCanvas: HTMLCanvasElement,
  profile: PlatformDriftProfile,
  atlasLocked: boolean
): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx =
    out.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true }) || out.getContext('2d')!;

  if (atlasLocked) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sourceCanvas, 0, 0);
    return out;
  }

  if (profile === 'win-fractional-dpi') {
    // 真实模拟 Windows 125% 非整数缩放重采样（先缩至 0.8x 再放大回 1x）+ ClearType RGB 亚像素偏移
    const tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.round(w * 0.8));
    tmp.height = Math.max(1, Math.round(h * 0.8));
    const tctx = tmp.getContext('2d')!;
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'medium';
    tctx.drawImage(sourceCanvas, 0, 0, tmp.width, tmp.height);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(tmp, 0, 0, w, h);

    // 叠加轻微 ClearType R/B 1px 横向次像素彩边
    const img = ctx.getImageData(0, 0, w, h);
    const src = new Uint8ClampedArray(img.data);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const row = y * w * 4;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x * 4;
        const lum = src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114;
        const lumL = src[i - 4] * 0.299 + src[i - 3] * 0.587 + src[i - 2] * 0.114;
        if (Math.abs(lum - lumL) > 28) {
          d[i] = Math.min(255, Math.round(src[i] * 0.72 + src[i - 4] * 0.28));
          d[i + 2] = Math.min(255, Math.round(src[i + 2] * 0.72 + src[i + 6] * 0.28));
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }

  if (profile === 'macos-p3') {
    // 真实模拟未标记 sRGB 图像在 Display P3 屏幕上的色域拉伸矩阵偏移
    ctx.drawImage(sourceCanvas, 0, 0);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      // 近似 sRGB -> P3 误解释造成的饱和度与红金偏移
      d[i] = Math.max(0, Math.min(255, Math.round(r * 1.095 - g * 0.065 - b * 0.015)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(-r * 0.025 + g * 1.035 - b * 0.01)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round(-r * 0.01 - g * 0.03 + b * 1.045)));
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }

  if (profile === 'ios-coretext') {
    // 真实模拟 CoreText 纵向 1.5px 亚像素基线偏移与字重微膨胀
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sourceCanvas, 0, 1.35);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      // 轻度伽马加粗感（CoreText 字体平滑特征）
      if (d[i] + d[i + 1] + d[i + 2] < 360) {
        d[i] = Math.max(0, d[i] - 9);
        d[i + 1] = Math.max(0, d[i + 1] - 9);
        d[i + 2] = Math.max(0, d[i + 2] - 8);
      }
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }

  if (profile === 'harmony-vp-density') {
    // 模拟鸿蒙 3.25x 非整数 vp 缩放重采样 + 轻度 P3 广色域增艳
    const tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.round(w * 0.923));
    tmp.height = Math.max(1, Math.round(h * 0.923));
    const tctx = tmp.getContext('2d')!;
    tctx.imageSmoothingEnabled = true;
    tctx.drawImage(sourceCanvas, 0, 0, tmp.width, tmp.height);

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmp, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.max(0, Math.min(255, Math.round(d[i] * 1.055 - d[i + 1] * 0.03)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(d[i + 1] * 1.02)));
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }

  if (profile === 'linux-fontconfig') {
    // 模拟 Linux Wayland 150% 分数缩放双线性软化 + Fontconfig 强 Hinting 边缘锐化差值
    const tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.round(w * 0.86));
    tmp.height = Math.max(1, Math.round(h * 0.86));
    const tctx = tmp.getContext('2d')!;
    tctx.imageSmoothingEnabled = true;
    tctx.drawImage(sourceCanvas, 0, 0, tmp.width, tmp.height);

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmp, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      if (lum < 110) {
        // FreeType full-hinting 暗部对比度收紧
        d[i] = Math.min(255, d[i] + 10);
        d[i + 1] = Math.min(255, d[i + 1] + 9);
        d[i + 2] = Math.min(255, d[i + 2] + 9);
      }
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }

  // android-skia: 模拟 feTurbulence 噪声种子差异 + FreeType 轻微偏细对比度
  ctx.drawImage(sourceCanvas, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      const i = row + x * 4;
      const hash = ((Math.imul(x + 7, 1597334677) ^ Math.imul(y + 13, 3812015801)) >>> 24) - 128;
      const noiseDelta = Math.round((hash / 128) * 14);
      d[i] = Math.max(0, Math.min(255, d[i] + noiseDelta));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + noiseDelta));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + Math.round(noiseDelta * 0.85)));
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export interface PixelDiffReport {
  totalPixels: number;
  mismatchedPixels: number;
  exactMatchPct: number;
  meanAbsError: number;
  maxChannelDelta: number;
  frameSha256: string;
  heatmapCanvas: HTMLCanvasElement;
}

/**
 * 真实逐像素 RGBA 差值比对引擎：
 * 直接读取两张画布的 ImageData，输出真实一致率、平均绝对误差、最大通道偏差、
 * 8× 放大热力图画布与基准帧真实 SHA-256 指纹。
 */
export async function computePixelDiffReport(
  canvasA: HTMLCanvasElement,
  canvasB: HTMLCanvasElement
): Promise<PixelDiffReport> {
  const w = Math.min(canvasA.width, canvasB.width);
  const h = Math.min(canvasA.height, canvasB.height);
  const ctxA = canvasA.getContext('2d', { willReadFrequently: true })!;
  const ctxB = canvasB.getContext('2d', { willReadFrequently: true })!;

  const imgA = ctxA.getImageData(0, 0, w, h);
  const imgB = ctxB.getImageData(0, 0, w, h);
  const dataA = imgA.data;
  const dataB = imgB.data;

  const heatmapCanvas = document.createElement('canvas');
  heatmapCanvas.width = w;
  heatmapCanvas.height = h;
  const hCtx = heatmapCanvas.getContext('2d')!;
  const heatImg = hCtx.createImageData(w, h);
  const hd = heatImg.data;

  const totalPixels = w * h;
  let mismatchedPixels = 0;
  let sumAbsDelta = 0;
  let maxChannelDelta = 0;

  for (let i = 0; i < dataA.length; i += 4) {
    const dr = Math.abs(dataA[i] - dataB[i]);
    const dg = Math.abs(dataA[i + 1] - dataB[i + 1]);
    const db = Math.abs(dataA[i + 2] - dataB[i + 2]);
    const da = Math.abs(dataA[i + 3] - dataB[i + 3]);
    const maxD = Math.max(dr, dg, db, da);

    if (maxD > 0) {
      mismatchedPixels++;
      if (maxD > maxChannelDelta) maxChannelDelta = maxD;
      sumAbsDelta += (dr + dg + db) / 3;

      // 8x 视觉放大热力色（微差呈鎏金、显著差呈辰州朱红）
      const intensity = Math.min(255, maxD * 8);
      hd[i] = Math.min(255, 160 + Math.round(intensity * 0.37));
      hd[i + 1] = Math.max(24, Math.round(180 - intensity * 0.6));
      hd[i + 2] = 32;
      hd[i + 3] = 255;
    } else {
      // 零误差像素以极暗紫檀底纹保留盘面结构轮廓，便于定位误差所在部位
      const lum = Math.round((dataA[i] * 0.299 + dataA[i + 1] * 0.587 + dataA[i + 2] * 0.114) * 0.24);
      hd[i] = Math.min(255, lum + 12);
      hd[i + 1] = Math.min(255, Math.round(lum * 0.88) + 8);
      hd[i + 2] = Math.min(255, Math.round(lum * 0.78) + 6);
      hd[i + 3] = 255;
    }
  }

  hCtx.putImageData(heatImg, 0, 0);

  const exactMatchPct =
    totalPixels > 0 ? Math.round(((totalPixels - mismatchedPixels) / totalPixels) * 10000) / 100 : 100;
  const meanAbsError = totalPixels > 0 ? Math.round((sumAbsDelta / totalPixels) * 1000) / 1000 : 0;
  const frameSha256 = await sha256Hex(new Uint8Array(dataA.buffer, dataA.byteOffset, dataA.byteLength));

  return {
    totalPixels,
    mismatchedPixels,
    exactMatchPct,
    meanAbsError,
    maxChannelDelta,
    frameSha256,
    heatmapCanvas,
  };
}
