import Taro from '@tarojs/taro';

export function createCanvasCompat(width: number, height: number): HTMLCanvasElement {
  if (process.env.TARO_ENV === 'weapp' || typeof document === 'undefined') {
    return Taro.createOffscreenCanvas({ type: '2d', width, height }) as unknown as HTMLCanvasElement;
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

export function writeWeappPosterTempFile(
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

export function canvasToDataUrlCompat(canvas: HTMLCanvasElement): string {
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
    console.warn('[canvasPrimitives] toDataURL(image/png) failed, falling back to jpeg:', err);
  }
  try {
    const jpeg = toDataURL.call(canvas, 'image/jpeg', 0.92);
    if (typeof jpeg === 'string' && jpeg.startsWith('data:image/')) {
      return jpeg;
    }
  } catch (err) {
    console.warn('[canvasPrimitives] toDataURL(image/jpeg) failed:', err);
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
    console.warn('[canvasPrimitives] exportCanvasToWeappTempFile failed:', err);
    return undefined;
  }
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

  const bgGrad = ctx.createLinearGradient(x, y, x + size, y + size);
  bgGrad.addColorStop(0, '#1B1712');
  bgGrad.addColorStop(1, '#100D0A');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(x, y, size, size);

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

  ctx.beginPath();
  ctx.arc(cx, cy, ringR * 0.84, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(218, 178, 98, 0.45)';
  ctx.lineWidth = Math.max(1, size * 0.016);
  ctx.stroke();

  ctx.fillStyle = '#F5EFE2';
  ctx.font = `bold ${Math.round(size * 0.46)}px "Noto Serif SC", "Songti SC", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('象', cx, cy + size * 0.02);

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
