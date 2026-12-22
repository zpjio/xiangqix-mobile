import { BoardMatrix, XiangqiThemeId } from '@xiangqix/core';
import { drawAtlasBoardInRect, loadShareAtlasBundle } from '../atlasBoardRender';
import {
  createCanvasCompat,
  drawWrappedCanvasText,
  drawXiangqiXLogo,
  exportCanvasToWeappTempFile,
  roundRectPath,
} from './canvasPrimitives';

export interface WeappShareBoardCoverParams {
  board: BoardMatrix;
  flipped?: boolean;
  themeId: XiangqiThemeId;
  useTraditionalChar?: boolean;
  badge?: string;
  headline?: string;
  subline?: string;
  accent?: 'crimson' | 'jade' | 'gold';
}

/**
 * 生成微信小程序转发卡片专用 5:4 棋盘快照封面图（500×400）。
 * 仅在 weapp 环境下执行，复用预烘焙棋盘图集并覆写固定临时文件，不累积本地存储。
 */
export async function renderWeappShareBoardCover(
  params: WeappShareBoardCoverParams
): Promise<string | undefined> {
  if (process.env.TARO_ENV !== 'weapp') return undefined;

  const W = 500;
  const H = 400;
  const canvas = createCanvasCompat(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  // 1. 宣纸底色与典雅内框
  ctx.fillStyle = '#EFE8D5';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.14)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, 10, 10, W - 20, H - 20, 14);
  ctx.stroke();

  // 2. 左侧木框棋盘（严格保持 9:10 象棋盘比例）
  const frameX = 22;
  const frameY = 20;
  const frameW = 304;
  const frameH = 360;
  const frameGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
  frameGrad.addColorStop(0, '#4B3224');
  frameGrad.addColorStop(1, '#261710');
  ctx.fillStyle = frameGrad;
  roundRectPath(ctx, frameX, frameY, frameW, frameH, 12);
  ctx.fill();

  const atlas = await loadShareAtlasBundle(params.themeId, params.useTraditionalChar !== false);
  drawAtlasBoardInRect(ctx, atlas, params.board, Boolean(params.flipped), {
    x: frameX + 10,
    y: frameY + 10,
    w: frameW - 20,
    h: frameH - 20,
  });

  // 3. 右侧清爽信息栏
  const rx = 342;
  const rw = W - rx - 20;

  drawXiangqiXLogo(ctx, rx, 26, 36);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 20px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('象棋X', rx + 44, 44);

  const accentBg =
    params.accent === 'jade'
      ? 'rgba(42, 112, 83, 0.14)'
      : params.accent === 'crimson'
      ? 'rgba(158, 38, 35, 0.12)'
      : 'rgba(154, 99, 22, 0.14)';
  const accentFg =
    params.accent === 'jade'
      ? '#2A7053'
      : params.accent === 'crimson'
      ? '#9E2623'
      : '#9A6316';

  let cursorY = 92;
  if (params.badge) {
    ctx.fillStyle = accentBg;
    roundRectPath(ctx, rx, cursorY, rw, 32, 8);
    ctx.fill();
    ctx.fillStyle = accentFg;
    ctx.font = 'bold 16px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(params.badge.slice(0, 10), rx + rw / 2, cursorY + 16, rw - 12);
    cursorY += 54;
  } else {
    cursorY += 10;
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (params.headline) {
    ctx.fillStyle = '#2D2821';
    ctx.font = 'bold 22px "Noto Serif SC", "Songti SC", serif';
    cursorY = drawWrappedCanvasText(ctx, params.headline.slice(0, 18), rx, cursorY + 14, rw, 30);
    cursorY += 12;
  }

  if (params.subline) {
    ctx.fillStyle = '#6C6254';
    ctx.font = '500 15px "PingFang SC", sans-serif';
    drawWrappedCanvasText(ctx, params.subline.slice(0, 22), rx, cursorY + 8, rw, 22);
  }

  // 右下角极简提示
  ctx.fillStyle = '#9A6316';
  ctx.font = '600 15px "PingFang SC", sans-serif';
  ctx.fillText('点开直接摆盘 →', rx, H - 30, rw);

  return exportCanvasToWeappTempFile(canvas, 'share_cover_latest.png');
}
