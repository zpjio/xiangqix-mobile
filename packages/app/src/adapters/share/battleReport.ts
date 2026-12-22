import {
  XiangqiThemeId,
  BoardMatrix,
  GameEndState,
  MoveRecord,
} from '@xiangqix/core';
import { computePhaseAccuracy } from '../engineClient';
import { drawAtlasBoardInRect, loadShareAtlasBundle } from '../atlasBoardRender';
import {
  createCanvasCompat,
  drawPosterCodeBox,
  drawXiangqiXLogo,
  exportCanvasCompat,
  resolvePosterShareCode,
  roundRectPath,
  stripCampSuffix,
} from './canvasKit';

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

  // 预计算复盘精准度与回合数，用于生成自然、有亮点的战报标题
  const reviewed = payload.moves.filter((m) => m.quality !== undefined);
  const calcOverall = (camp: 'red' | 'black') => {
    const list = reviewed.filter((m) => m.camp === camp);
    if (list.length === 0) return null;
    const avgLoss = list.reduce((acc, m) => acc + Math.min(350, Math.max(0, -(m.deltaCp ?? 0))), 0) / list.length;
    return Math.max(25, Math.min(99, Math.round(100 - avgLoss * 0.22)));
  };
  const redAcc = calcOverall('red');
  const blackAcc = calcOverall('black');
  const headlineRounds = Math.max(1, Math.ceil(payload.moves.length / 2));
  const reportHeadline =
    payload.endState?.winner === 'red'
      ? redAcc !== null
        ? `红方 ${redAcc}% 精准度获胜`
        : '红方获胜 · 对局复盘'
      : payload.endState?.winner === 'black'
      ? blackAcc !== null
        ? `黑方 ${blackAcc}% 精准度获胜`
        : '黑方获胜 · 对局复盘'
      : payload.endState?.winner === 'draw'
      ? '握手言和 · 对局复盘'
      : payload.moves.length > 0
      ? `${headlineRounds} 回合精彩对局`
      : '对局复盘';

  // 2. 顶部象棋X 玄黑描金官方徽标 + 标题
  drawXiangqiXLogo(ctx, 52, 50, 60);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 32px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(reportHeadline, 124, 78, W - 176);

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
  const verdictStr = payload.endState ? `${payload.endState.label} · ${payload.endState.detail}` : '对局推演复盘';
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
    ctx.fillText('终局盘面已定格，扫码即可接手拆解变化', gx + 18, gy + 72, gw - 36);
  }

  // 5. 精准度三阶段统计卡片（无复盘数据时展示实战回合与交锋统计）
  const accY = 1048;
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

  const winnerAcc =
    payload.endState?.winner === 'red'
      ? redAcc
      : payload.endState?.winner === 'black'
      ? blackAcc
      : null;
  const poeticVerse =
    payload.endState?.winner === 'draw'
      ? '「棋逢对手，各显神通不让先」'
      : payload.endState?.winner === 'red' || payload.endState?.winner === 'black'
      ? winnerAcc !== null && winnerAcc >= 85
        ? '「落子无悔，运筹帷幄决千里」'
        : totalRounds >= 40
        ? '「楚河汉界，一着风云定乾坤」'
        : totalRounds <= 22
        ? '「奇兵突进，三军未动已擒王」'
        : '「胸有丘壑，纵横方寸见真章」'
      : '「胜负兵家常事，复盘方见真功」';

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 25px "Noto Serif SC", serif';
  ctx.fillText(
    usedSunCode ? '长按识别 · 共赏此局' : '扫码入局 · 共赏此局',
    274,
    footY + 76,
    W - 320
  );

  ctx.fillStyle = '#584F42';
  ctx.font = '500 18px "Noto Serif SC", "PingFang SC", serif';
  ctx.fillText(
    poeticVerse,
    274,
    footY + 118,
    W - 320
  );

  ctx.fillStyle = '#9A6316';
  ctx.font = '600 17px "Noto Serif SC", serif';
  ctx.fillText('象棋X · 纹枰论道', 274, footY + 162);

  return canvas;
}

export async function shareOrDownloadReport(payload: ShareCardPayload): Promise<'shared' | 'downloaded'> {
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `xiangqix-report-${stamp}.png`;
  const title = `${payload.redName} vs ${payload.blackName} · 象棋X复盘`;
  const canvas = await renderBattleReportCanvas(payload);
  return exportCanvasCompat(canvas, filename, title);
}
