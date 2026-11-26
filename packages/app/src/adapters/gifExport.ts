import Taro from '@tarojs/taro';
import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import {
  applyMoveOnBoard,
  XiangqiThemeId,
  BoardMatrix,
  GameEndState,
  MoveRecord,
  parseFen,
} from '@xiangqix/core';
import type { RuntimeAtlasSource } from '@/xiangqi-kit/raster';
import { drawAtlasBoardInRect, loadShareAtlasBundle } from './atlasBoardRender';

export interface GifReplayPayload {
  redName: string;
  blackName: string;
  openingName?: string | null;
  baseFen: string;
  moves: MoveRecord[];
  flipped: boolean;
  themeId: XiangqiThemeId;
  endState: GameEndState | null;
  useTraditionalChar?: boolean;
  onProgress?: (pct: number) => void;
}

function drawBoardFrame(
  ctx: CanvasRenderingContext2D,
  atlas: RuntimeAtlasSource,
  opts: {
    W: number;
    H: number;
    board: BoardMatrix;
    flipped: boolean;
    redName: string;
    blackName: string;
    ply: number;
    totalPlies: number;
    notation: string;
    winRateRed: number;
    lastMove: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null;
    endBanner?: string | null;
  },
) {
  const { W, H, board, flipped, redName, blackName, ply, totalPlies, notation, winRateRed, lastMove, endBanner } =
    opts;

  ctx.fillStyle = '#EFE8D5';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#9E2623';
  ctx.fillRect(18, 16, 26, 26);
  ctx.fillStyle = '#FAF6EE';
  ctx.font = 'bold 17px "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('象', 31, 30);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 16px "Noto Serif SC", serif';
  ctx.fillText(`${redName} vs ${blackName}`, 52, 34);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#6C6254';
  ctx.font = 'bold 13px "JetBrains Mono", monospace';
  ctx.fillText(`第 ${ply}/${totalPlies} 手`, W - 18, 34);

  const barX = 18;
  const barY = 50;
  const barW = W - 36;
  const barH = 10;
  const redW = Math.max(4, Math.min(barW - 4, Math.round((winRateRed / 100) * barW)));
  ctx.fillStyle = '#2A2623';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.fillStyle = '#A3332C';
  ctx.fillRect(barX, barY, redW, barH);

  const frameX = 18;
  const frameY = 70;
  const frameW = W - 36;
  const frameH = 450;
  ctx.fillStyle = '#332016';
  ctx.fillRect(frameX, frameY, frameW, frameH);

  const innerX = frameX + 12;
  const innerY = frameY + 12;
  const innerW = frameW - 24;
  const innerH = frameH - 24;
  drawAtlasBoardInRect(ctx, atlas, board, flipped, { x: innerX, y: innerY, w: innerW, h: innerH }, lastMove);

  if (endBanner) {
    ctx.save();
    ctx.translate(W / 2, frameY + frameH / 2);
    ctx.rotate(-0.08);
    ctx.fillStyle = 'rgba(244, 239, 226, 0.92)';
    ctx.fillRect(-74, -30, 148, 60);
    ctx.strokeStyle = '#9E2623';
    ctx.lineWidth = 3;
    ctx.strokeRect(-74, -30, 148, 60);
    ctx.fillStyle = '#9E2623';
    ctx.font = 'bold 28px "Noto Serif SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(endBanner, 0, 1);
    ctx.restore();
  }

  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 17px "Noto Serif SC", serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(notation, 18, H - 24);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#756A5A';
  ctx.font = '500 12px "PingFang SC", sans-serif';
  ctx.fillText('象棋X · 动态复盘', W - 18, H - 24);
}

export async function exportAnimatedGifReplay(payload: GifReplayPayload): Promise<'shared' | 'downloaded'> {
  const W = 440;
  const H = 580;
  const canvas =
    process.env.TARO_ENV === 'weapp' || typeof document === 'undefined'
      ? (Taro.createOffscreenCanvas({ type: '2d', width: W, height: H }) as unknown as HTMLCanvasElement)
      : (() => {
          const c = document.createElement('canvas');
          c.width = W;
          c.height = H;
          return c;
        })();
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('不支持 Canvas GIF 导出');

  const atlas = await loadShareAtlasBundle(payload.themeId, payload.useTraditionalChar !== false);
  const gif = GIFEncoder();
  const parsed = parseFen(payload.baseFen);
  let board = parsed.board;
  const totalPlies = payload.moves.length;

  const pushFrame = (
    curBoard: BoardMatrix,
    ply: number,
    notation: string,
    winRateRed: number,
    lastMove: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null,
    delay: number,
    endBanner?: string | null,
  ) => {
    drawBoardFrame(ctx, atlas, {
      W,
      H,
      board: curBoard,
      flipped: payload.flipped,
      redName: payload.redName,
      blackName: payload.blackName,
      ply,
      totalPlies,
      notation,
      winRateRed,
      lastMove,
      endBanner,
    });
    const imgData = ctx.getImageData(0, 0, W, H);
    const palette = quantize(imgData.data, 64);
    const index = applyPalette(imgData.data, palette);
    gif.writeFrame(index, W, H, { palette, delay, repeat: 0 });
  };

  pushFrame(board, 0, payload.openingName ? `布局 · ${payload.openingName}` : '开局列阵', 50, null, 700, null);
  payload.onProgress?.(5);

  const stepStride = totalPlies > 85 ? 2 : 1;
  for (let i = 0; i < totalPlies; i++) {
    const m = payload.moves[i];
    board = applyMoveOnBoard(board, m.fromRow, m.fromCol, m.toRow, m.toCol).nextBoard;
    const isLast = i === totalPlies - 1;
    if (stepStride === 1 || i % stepStride === 0 || isLast) {
      const endSeal = isLast && payload.endState ? payload.endState.label : null;
      const delay = isLast ? 1800 : 520;
      const moveLabel = `${m.camp === 'red' ? '红' : '黑'}：${m.notation}`;
      pushFrame(
        board,
        m.ply,
        isLast && payload.endState ? `${moveLabel} · ${payload.endState.label}` : moveLabel,
        m.winRateRed ?? 50,
        { fromRow: m.fromRow, fromCol: m.fromCol, toRow: m.toRow, toCol: m.toCol },
        delay,
        endSeal,
      );
    }
    if (i % 4 === 0) {
      payload.onProgress?.(Math.min(95, Math.round(((i + 1) / totalPlies) * 90) + 5));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  gif.finish();
  payload.onProgress?.(100);

  const rawBytes = gif.bytes();
  const safeBuffer = new Uint8Array(rawBytes.length);
  safeBuffer.set(rawBytes);
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `xiangqix-replay-${stamp}.gif`;

  if (process.env.TARO_ENV === 'weapp') {
    try {
      const fsMgr = Taro.getFileSystemManager();
      const dir = Taro.env.USER_DATA_PATH || '';
      const filePath = `${dir}/${Date.now()}_${filename}`;
      fsMgr.writeFileSync(filePath, safeBuffer.buffer as ArrayBuffer, 'binary');
      if (typeof Taro.shareFileMessage === 'function') {
        await Taro.shareFileMessage({ filePath, fileName: filename });
        return 'shared';
      }
    } catch {
      Taro.showToast({ title: '请使用战报长图分享给好友', icon: 'none' });
    }
    return 'downloaded';
  }

  const blob = new Blob([safeBuffer.buffer], { type: 'image/gif' });
  const file = new File([blob], filename, { type: 'image/gif' });

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        title: `${payload.redName} vs ${payload.blackName} · 象棋X动态复盘`,
        files: [file],
      });
      return 'shared';
    } catch {
      // fallback to download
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
