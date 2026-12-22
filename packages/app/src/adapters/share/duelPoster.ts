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
  fen?: string;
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
  const sideToMove = params.fen?.trim().split(/\s+/)[1] === 'b' ? '黑先' : '红先';
  const mainTitle = params.mystery
    ? `${params.title || '悬念残局'} · ${sideToMove}几步绝杀？`
    : params.title || '局面拆招卡';
  ctx.fillText(mainTitle, 118, 76, W - 168);

  ctx.fillStyle = params.mystery ? '#9E2623' : '#6C6254';
  ctx.font = '600 18px "Noto Serif SC", "PingFang SC", serif';
  ctx.fillText(params.mystery ? '藏招待解 · 扫码独立破局' : params.subtitle, 118, 104, W - 168);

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
      ? '长按识别 · 请君破局'
      : '扫码入局 · 请君破局'
    : usedSunCode
    ? '长按识别 · 移步纹枰'
    : '扫码入局 · 移步纹枰';
  ctx.fillText(duelCta, 320, footY + 78, W - 360);

  ctx.fillStyle = '#584F42';
  ctx.font = '500 18px "Noto Serif SC", "PingFang SC", serif';
  if (params.mystery) {
    const teaser = params.hintIdea
      ? `破局锦囊：${params.hintIdea.slice(0, 30)}${params.hintIdea.length > 30 ? '…' : ''}`
      : '「山重水复疑无路，一着惊天破迷津」';
    ctx.fillText(teaser, 320, footY + 122, W - 360);
  } else {
    ctx.fillText('「局中有局，邀君共参此着妙手」', 320, footY + 122, W - 360);
  }

  if (params.rankLabel) {
    ctx.fillStyle = '#9E681B';
    ctx.font = '600 20px "Noto Serif SC", serif';
    ctx.fillText(`${params.mystery ? '设局棋友' : '邀弈棋友'}：${params.rankLabel}`, 320, footY + 174);
  }

  ctx.fillStyle = '#756A5A';
  ctx.font = '500 16px "Noto Serif SC", serif';
  ctx.fillText(params.mystery ? '象棋X · 残局雅集' : '象棋X · 纹枰论道', 320, footY + 220);

  return exportCanvasCompat(
    canvas,
    `${params.mystery ? 'xiangqix-mystery' : 'xiangqix-duel'}-${new Date().toISOString().slice(0, 10)}.png`,
    mainTitle
  );
}
