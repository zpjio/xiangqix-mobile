import { BoardMatrix, XiangqiThemeId } from '@xiangqix/core';
import type { RuntimeAtlasSource } from '@/xiangqi-kit/raster';
import { drawAtlasBoardInRect, loadShareAtlasBundle } from '../atlasBoardRender';
import {
  createCanvasCompat,
  drawPosterCodeBox,
  exportCanvasCompat,
  resolvePosterShareCode,
  roundRectPath,
} from './canvasKit';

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
