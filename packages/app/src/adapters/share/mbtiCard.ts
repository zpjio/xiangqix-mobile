import { getChessMbtiArchetypeByCode } from '@xiangqix/core/data/chessMbti';
import {
  createCanvasCompat,
  drawPosterCodeBox,
  drawWrappedCanvasText,
  drawXiangqiXLogo,
  exportCanvasCompat,
  resolvePosterShareCode,
  roundRectPath,
} from './canvasKit';

function drawSubtleBoardWatermark(ctx: CanvasRenderingContext2D, W: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(142, 93, 22, 0.065)';
  ctx.lineWidth = 1.5;

  const gridLeft = W - 360;
  const gridTop = 96;
  const cell = 56;
  const cols = 5;
  const rows = 5;

  for (let c = 0; c <= cols; c++) {
    const x = gridLeft + c * cell;
    ctx.beginPath();
    ctx.moveTo(x, gridTop);
    ctx.lineTo(x, gridTop + rows * cell);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    const y = gridTop + r * cell;
    ctx.beginPath();
    ctx.moveTo(gridLeft, y);
    ctx.lineTo(gridLeft + cols * cell, y);
    ctx.stroke();
  }

  // 九宫斜线暗纹
  ctx.beginPath();
  ctx.moveTo(gridLeft + cell, gridTop);
  ctx.lineTo(gridLeft + 3 * cell, gridTop + 2 * cell);
  ctx.moveTo(gridLeft + 3 * cell, gridTop);
  ctx.lineTo(gridLeft + cell, gridTop + 2 * cell);
  ctx.stroke();

  ctx.restore();
}

function drawClassicalFrame(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  // 外框：墨韵细线
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.22)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, 26, 26, W - 52, H - 52, 18);
  ctx.stroke();

  // 内框：描金细线
  ctx.strokeStyle = 'rgba(154, 102, 28, 0.26)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, 36, 36, W - 72, H - 72, 12);
  ctx.stroke();

  // 四角古典折角饰纹
  const inset = 46;
  const arm = 22;
  ctx.strokeStyle = 'rgba(158, 38, 35, 0.36)';
  ctx.lineWidth = 2;
  const corners: Array<[number, number, number, number]> = [
    [inset, inset, 1, 1],
    [W - inset, inset, -1, 1],
    [inset, H - inset, 1, -1],
    [W - inset, H - inset, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * arm);
    ctx.stroke();
  }
}

function drawVermilionChopSeal(
  ctx: CanvasRenderingContext2D,
  code: string,
  x: number,
  y: number,
  size: number
): void {
  const clean = (code || 'ATCM').toUpperCase().slice(0, 4).padEnd(4, 'X');
  ctx.save();
  // 朱砂印泥底
  ctx.fillStyle = '#9E2623';
  roundRectPath(ctx, x, y, size, size, 12);
  ctx.fill();

  // 印章内细边
  ctx.strokeStyle = 'rgba(250, 246, 238, 0.55)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, x + 7, y + 7, size - 14, size - 14, 7);
  ctx.stroke();

  // 2x2 篆印排布
  ctx.fillStyle = '#FAF6EE';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px "JetBrains Mono", "Noto Serif SC", monospace';
  const col1 = x + size * 0.31;
  const col2 = x + size * 0.69;
  const row1 = y + size * 0.33;
  const row2 = y + size * 0.69;
  ctx.fillText(clean[0], col1, row1);
  ctx.fillText(clean[1], col2, row1);
  ctx.fillText(clean[2], col1, row2);
  ctx.fillText(clean[3], col2, row2);
  ctx.restore();
}

export async function shareOrDownloadMbtiCard(params: {
  code: string;
  title: string;
  badge: string;
  tagline: string;
  verse?: string;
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

  // 1. 宣纸温润渐变底色 + 棋盘九宫暗纹 + 双线雅帖框
  const paperGrad = ctx.createLinearGradient(0, 0, 0, H);
  paperGrad.addColorStop(0, '#F5EFE1');
  paperGrad.addColorStop(0.55, '#EFE7D4');
  paperGrad.addColorStop(1, '#E8DEC7');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, W, H);

  drawSubtleBoardWatermark(ctx, W);
  drawClassicalFrame(ctx, W, H);

  // 2. 卷首报头：徽标 + 棋风画像 + 实时采样落款
  drawXiangqiXLogo(ctx, 68, 66, 54);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#26211B';
  ctx.font = 'bold 28px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('象棋棋风画像', 136, 92);

  ctx.fillStyle = '#736859';
  ctx.font = 'normal 16px "PingFang SC", "JetBrains Mono", sans-serif';
  ctx.fillText(
    params.gamesSampled > 0
      ? `基于 ${params.gamesSampled} 局有效实战实时演化`
      : '情景快测初版 · 随实战对局动态演化',
    136,
    117
  );

  // 右上角段位 ELO 简签
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8E5D16';
  ctx.font = 'bold 18px "Noto Serif SC", serif';
  ctx.fillText(params.rankName, W - 68, 92);
  ctx.fillStyle = '#736859';
  ctx.font = 'normal 16px "JetBrains Mono", monospace';
  ctx.fillText(`${params.elo} ELO`, W - 68, 117);

  // 卷首分隔金线与菱形饰点
  const mastDivY = 144;
  ctx.strokeStyle = 'rgba(154, 102, 28, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(68, mastDivY);
  ctx.lineTo(W / 2 - 14, mastDivY);
  ctx.moveTo(W / 2 + 14, mastDivY);
  ctx.lineTo(W - 68, mastDivY);
  ctx.stroke();

  ctx.fillStyle = '#9E681B';
  ctx.beginPath();
  ctx.moveTo(W / 2, mastDivY - 5);
  ctx.lineTo(W / 2 + 5, mastDivY);
  ctx.lineTo(W / 2, mastDivY + 5);
  ctx.lineTo(W / 2 - 5, mastDivY);
  ctx.closePath();
  ctx.fill();

  // 3. 留白式主体名号区 + 朱砂四字方印
  const heroTop = 188;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8E5D16';
  ctx.font = 'bold 17px "PingFang SC", sans-serif';
  ctx.fillText(params.badge, 72, heroTop + 14);

  ctx.fillStyle = '#231E18';
  ctx.font = 'bold 64px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(params.title, 70, heroTop + 88);

  // 朱砂 2x2 篆感方印
  drawVermilionChopSeal(ctx, params.code, W - 186, heroTop - 4, 114);

  // 一句评语
  ctx.fillStyle = '#9E2623';
  ctx.font = 'bold 23px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(`「${params.tagline}」`, 68, heroTop + 138, W - 140);

  // 棋风简评
  ctx.fillStyle = '#4F473B';
  ctx.font = 'normal 19px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.description, 72, heroTop + 180, W - 144, 30);

  // 4. 专属雅句横幅（居中留白，凸显中式雅韵）
  const cleanCode = params.code.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase() || 'ATCM';
  const matchedArchetype = getChessMbtiArchetypeByCode(cleanCode);
  const codePrefix = cleanCode.slice(0, 2);
  const fallbackVerse =
    codePrefix === 'AT'
      ? '其疾如风，侵略如火，落子惊雷'
      : codePrefix === 'AS'
      ? '大军压境，步步为营定河山'
      : codePrefix === 'DT'
      ? '静若处子，动如脱兔，后发先至'
      : '不动如山，滴水不漏化千钧';
  const styleVerse = (params.verse || matchedArchetype?.verse || fallbackVerse).trim();

  const verseY = 456;
  ctx.fillStyle = 'rgba(154, 102, 28, 0.08)';
  roundRectPath(ctx, 68, verseY - 34, W - 136, 62, 12);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#6B4817';
  ctx.font = '600 22px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(`—  ${styleVerse}  —`, W / 2, verseY + 5, W - 172);

  // 5. 四维棋风双向光谱卡（以 50% 为中轴向优势极延展，视觉语义精准）
  const barBoxY = 512;
  ctx.fillStyle = 'rgba(250, 246, 238, 0.78)';
  roundRectPath(ctx, 68, barBoxY, W - 136, 336, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#26211B';
  ctx.font = 'bold 22px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('四维棋风光谱', 100, barBoxY + 44);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#857968';
  ctx.font = 'normal 15px "PingFang SC", sans-serif';
  ctx.fillText('自中轴向优势侧延展', W - 100, barBoxY + 42);

  const clampAxis = (v: unknown) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : 50;
    return Math.max(0, Math.min(100, Math.round(n)));
  };
  const dims = [
    { left: 'A 猛攻', right: 'D 稳守', val: clampAxis(params.axes?.aggression), color: '#A3332C' },
    { left: 'T 杀伐', right: 'S 阵地', val: clampAxis(params.axes?.tactical), color: '#9E681B' },
    { left: 'R 奇袭', right: 'C 精密', val: clampAxis(params.axes?.risk), color: '#3B6896' },
    { left: 'F 闪电', right: 'M 深思', val: clampAxis(params.axes?.pace), color: '#2A7053' },
  ];

  dims.forEach((d, idx) => {
    const rowY = barBoxY + 96 + idx * 62;
    const isLeft = d.val >= 50;
    const pct = isLeft ? d.val : 100 - d.val;

    ctx.textAlign = 'left';
    ctx.fillStyle = isLeft ? '#231E18' : '#968B7B';
    ctx.font = `${isLeft ? 'bold' : 'normal'} 18px "PingFang SC", sans-serif`;
    ctx.fillText(d.left, 100, rowY);

    ctx.textAlign = 'right';
    ctx.fillStyle = !isLeft ? '#231E18' : '#968B7B';
    ctx.font = `${!isLeft ? 'bold' : 'normal'} 18px "PingFang SC", sans-serif`;
    ctx.fillText(d.right, W - 100, rowY);

    // 轨道与中轴
    const barX = 198;
    const barW = W - 396;
    const barY = rowY - 12;
    const barH = 12;
    const midX = barX + barW / 2;

    ctx.fillStyle = '#E4DAC4';
    roundRectPath(ctx, barX, barY, barW, barH, 6);
    ctx.fill();

    // 从中轴向优势极延展的彩色条
    const spanRatio = Math.max(0.08, Math.abs(d.val - 50) / 50);
    const fillW = spanRatio * (barW / 2);
    ctx.fillStyle = d.color;
    if (isLeft) {
      roundRectPath(ctx, midX - fillW, barY, fillW, barH, 6);
    } else {
      roundRectPath(ctx, midX, barY, fillW, barH, 6);
    }
    ctx.fill();

    // 中轴刻度竖线
    ctx.fillStyle = 'rgba(45, 40, 33, 0.28)';
    ctx.fillRect(midX - 1, barY - 3, 2, barH + 6);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#584F42';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.fillText(`${isLeft ? d.left.slice(0, 1) : d.right.slice(0, 1)} ${pct}%`, midX, rowY + 21);
  });

  // 6. 棋风评语（所长 / 宜戒）与 棋逢知音 / 宿命劲敌
  const detailY = 874;
  ctx.fillStyle = 'rgba(250, 246, 238, 0.78)';
  roundRectPath(ctx, 68, detailY, W - 136, 304, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 所长
  ctx.fillStyle = '#2A7053';
  roundRectPath(ctx, 100, detailY + 28, 4, 22, 2);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px "Noto Serif SC", serif';
  ctx.fillText('所长', 114, detailY + 46);
  ctx.fillStyle = '#3A342B';
  ctx.font = 'normal 18px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.strength, 100, detailY + 78, W - 200, 27);

  // 宜戒
  ctx.fillStyle = '#A6651A';
  roundRectPath(ctx, 100, detailY + 124, 4, 22, 2);
  ctx.fill();
  ctx.font = 'bold 20px "Noto Serif SC", serif';
  ctx.fillText('宜戒', 114, detailY + 142);
  ctx.fillStyle = '#3A342B';
  ctx.font = 'normal 18px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.blindspot, 100, detailY + 174, W - 200, 27);

  // 底部双栏知音与劲敌
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(100, detailY + 218);
  ctx.lineTo(W - 100, detailY + 218);
  ctx.moveTo(W / 2, detailY + 234);
  ctx.lineTo(W / 2, detailY + 284);
  ctx.stroke();

  ctx.fillStyle = '#736859';
  ctx.font = 'normal 15px "PingFang SC", sans-serif';
  ctx.fillText('棋逢知音', 100, detailY + 250);
  ctx.fillStyle = '#2A7053';
  ctx.font = 'bold 21px "Noto Serif SC", serif';
  ctx.fillText(params.soulmate, 100, detailY + 281);

  ctx.fillStyle = '#736859';
  ctx.font = 'normal 15px "PingFang SC", sans-serif';
  ctx.fillText('宿命劲敌', W / 2 + 28, detailY + 250);
  ctx.fillStyle = '#9E2623';
  ctx.font = 'bold 21px "Noto Serif SC", serif';
  ctx.fillText(params.nemesis, W / 2 + 28, detailY + 281);

  // 7. 卷尾太阳码 + 落款印章
  const footY = 1206;
  ctx.fillStyle = 'rgba(250, 246, 238, 0.88)';
  roundRectPath(ctx, 68, footY, W - 136, 198, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(154, 102, 28, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const mbtiShareToken = `XQX1_MBTI_${cleanCode}`;
  const mbtiFallbackUrl = /^[AD][TS][RC][FM]$/.test(cleanCode)
    ? `https://app.xiangqix.com/?mbti=${encodeURIComponent(cleanCode)}`
    : 'https://app.xiangqix.com';
  const resolvedCode = await resolvePosterShareCode(mbtiShareToken, mbtiFallbackUrl);
  const usedSunCode = await drawPosterCodeBox(canvas, ctx, {
    qrUrl: resolvedCode.qrUrl,
    qrImageDataUrl: resolvedCode.sunCodeUrl,
    x: 94,
    y: footY + 20,
    size: 158,
    dark: '#231E18',
    light: '#FAF6EE',
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#231E18';
  ctx.font = 'bold 26px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(
    usedSunCode ? '长按测测你的棋风' : '扫码测测你的棋风',
    280,
    footY + 76,
    W - 410
  );

  ctx.fillStyle = '#625749';
  ctx.font = 'normal 18px "PingFang SC", sans-serif';
  ctx.fillText('每一局有效对弈，都在雕刻你的棋风', 280, footY + 114, W - 410);

  ctx.fillStyle = '#8E5D16';
  ctx.font = 'bold 16px "Noto Serif SC", serif';
  ctx.fillText('象棋X · 随实战演化的象棋名片', 280, footY + 152, W - 410);

  // 右侧朱砂竖印落款「棋如其人」
  const miniX = W - 140;
  const miniY = footY + 42;
  ctx.save();
  ctx.strokeStyle = '#9E2623';
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, miniX, miniY, 44, 114, 6);
  ctx.stroke();
  ctx.fillStyle = '#9E2623';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 19px "Noto Serif SC", "Songti SC", serif';
  const sealChars = ['棋', '如', '其', '人'];
  sealChars.forEach((ch, i) => {
    ctx.fillText(ch, miniX + 22, miniY + 20 + i * 25);
  });
  ctx.restore();

  return exportCanvasCompat(
    canvas,
    `xiangqix-mbti-${cleanCode}.png`,
    `我的象棋棋风：${params.title} (${cleanCode})`
  );
}
