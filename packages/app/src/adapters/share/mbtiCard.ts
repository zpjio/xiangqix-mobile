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

function drawPaperTextureAndWatermark(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  ctx.save();
  // 宣纸细微横纹肌理（克制不抢视觉）
  ctx.strokeStyle = 'rgba(130, 108, 76, 0.032)';
  ctx.lineWidth = 1;
  for (let y = 52; y < H - 52; y += 22) {
    ctx.beginPath();
    ctx.moveTo(44, y);
    ctx.lineTo(W - 44, y);
    ctx.stroke();
  }

  // 右上角九宫棋盘暗纹
  ctx.strokeStyle = 'rgba(142, 93, 22, 0.065)';
  ctx.lineWidth = 1.5;
  const gridLeft = W - 364;
  const gridTop = 94;
  const cell = 58;
  for (let c = 0; c <= 5; c++) {
    const x = gridLeft + c * cell;
    ctx.beginPath();
    ctx.moveTo(x, gridTop);
    ctx.lineTo(x, gridTop + 5 * cell);
    ctx.stroke();
  }
  for (let r = 0; r <= 5; r++) {
    const y = gridTop + r * cell;
    ctx.beginPath();
    ctx.moveTo(gridLeft, y);
    ctx.lineTo(gridLeft + 5 * cell, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(gridLeft + cell, gridTop);
  ctx.lineTo(gridLeft + 3 * cell, gridTop + 2 * cell);
  ctx.moveTo(gridLeft + 3 * cell, gridTop);
  ctx.lineTo(gridLeft + cell, gridTop + 2 * cell);
  ctx.stroke();
  ctx.restore();
}

function drawClassicalScrollFrame(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  // 外框：墨韵双线（线装书/雅帖风格）
  ctx.strokeStyle = 'rgba(38, 33, 27, 0.28)';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  // 内框：细金线
  ctx.strokeStyle = 'rgba(154, 102, 28, 0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(38, 38, W - 76, H - 76);

  // 四角朱砂折角饰纹
  const inset = 48;
  const arm = 20;
  ctx.strokeStyle = 'rgba(158, 38, 35, 0.42)';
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

function drawChessPieceMedallion(
  ctx: CanvasRenderingContext2D,
  pieceChar: string,
  cx: number,
  cy: number,
  radius: number
): void {
  ctx.save();
  // 温润檀木宣纸棋子底
  const pieceGrad = ctx.createRadialGradient(cx - 14, cy - 16, 6, cx, cy, radius);
  pieceGrad.addColorStop(0, '#FBF7ED');
  pieceGrad.addColorStop(0.75, '#EFE5CF');
  pieceGrad.addColorStop(1, '#DFD0B1');
  ctx.fillStyle = pieceGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // 外圈描金暗影边
  ctx.strokeStyle = 'rgba(130, 88, 26, 0.42)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 内圈朱砂细环
  ctx.strokeStyle = 'rgba(158, 38, 35, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 9, 0, Math.PI * 2);
  ctx.stroke();

  // 棋子大字
  ctx.fillStyle = '#9E2623';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 54px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(pieceChar, cx, cy + 3);
  ctx.restore();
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
  ctx.fillStyle = '#9E2623';
  roundRectPath(ctx, x, y, size, size, 10);
  ctx.fill();

  ctx.strokeStyle = 'rgba(250, 246, 238, 0.55)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, x + 6, y + 6, size - 12, size - 12, 6);
  ctx.stroke();

  ctx.fillStyle = '#FAF6EE';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 31px "JetBrains Mono", "Noto Serif SC", monospace';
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
  pieceChar?: string;
  classicEcho?: string;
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
  // 宣纸长卷比例（900 × 1760，留白从容、拒绝廉价卡片堆砌）
  const W = 900;
  const H = 1760;
  const canvas = createCanvasCompat(W, H);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持名片导出');

  const cleanCode = params.code.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase() || 'ATCM';
  const matchedArchetype = getChessMbtiArchetypeByCode(cleanCode);
  const pieceChar = params.pieceChar || matchedArchetype?.pieceChar || '帅';
  const classicEcho = params.classicEcho || matchedArchetype?.classicEcho || '气韵近于古谱名家';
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

  // 1. 宣纸温润渐变底 + 纸纹暗格 + 线装双框
  const paperGrad = ctx.createLinearGradient(0, 0, 0, H);
  paperGrad.addColorStop(0, '#F6F0E2');
  paperGrad.addColorStop(0.5, '#EFE7D4');
  paperGrad.addColorStop(1, '#E7DCC4');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, W, H);

  drawPaperTextureAndWatermark(ctx, W, H);
  drawClassicalScrollFrame(ctx, W, H);

  // 2. 卷首报头：象棋X 徽标 + 棋风录 + 实战资历落款
  drawXiangqiXLogo(ctx, 76, 72, 50);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#231E18';
  ctx.font = 'bold 25px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('象棋X · 棋风录', 140, 96);

  ctx.fillStyle = '#736859';
  ctx.font = 'normal 15px "PingFang SC", sans-serif';
  ctx.fillText(
    params.gamesSampled >= 3
      ? `历 ${params.gamesSampled} 局有效实战 · 随对弈实时演化`
      : params.gamesSampled > 0
      ? `实战校准中 ${params.gamesSampled}/3 局 · 随对弈演化`
      : '情景初测 · 实战 3 局见真章',
    140,
    120
  );

  // 右上角段位与 ELO 荣衔
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8E5D16';
  ctx.font = 'bold 19px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(params.rankName, W - 76, 96);
  ctx.fillStyle = '#736859';
  ctx.font = 'normal 15px "JetBrains Mono", monospace';
  ctx.fillText(`${params.elo} ELO`, W - 76, 120);

  // 卷首分隔金线与菱形饰点
  const mastDivY = 152;
  ctx.strokeStyle = 'rgba(154, 102, 28, 0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(76, mastDivY);
  ctx.lineTo(W / 2 - 14, mastDivY);
  ctx.moveTo(W / 2 + 14, mastDivY);
  ctx.lineTo(W - 76, mastDivY);
  ctx.stroke();

  ctx.fillStyle = '#9E681B';
  ctx.beginPath();
  ctx.moveTo(W / 2, mastDivY - 5);
  ctx.lineTo(W / 2 + 5, mastDivY);
  ctx.lineTo(W / 2, mastDivY + 5);
  ctx.lineTo(W / 2 - 5, mastDivY);
  ctx.closePath();
  ctx.fill();

  // 3. 卷首主视觉：棋子圆徽 + 棋风雅号 + 古谱气韵 + 朱砂方印
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8E5D16';
  ctx.font = 'bold 16px "PingFang SC", sans-serif';
  ctx.fillText(params.badge, 76, 206);

  drawChessPieceMedallion(ctx, pieceChar, 134, 294, 56);

  ctx.fillStyle = '#201B15';
  ctx.font = 'bold 68px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(params.title, 214, 304, 480);

  ctx.fillStyle = '#7B541B';
  ctx.font = '500 18px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(classicEcho, 216, 342, 480);

  drawVermilionChopSeal(ctx, cleanCode, W - 184, 238, 108);

  // 一句评语 + 棋风总评（纯留白排版，无厚重卡片边框）
  ctx.fillStyle = '#9E2623';
  ctx.font = 'bold 25px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(`「${params.tagline}」`, 70, 412, W - 140);

  ctx.fillStyle = '#4A4237';
  ctx.font = 'normal 20px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.description, 76, 456, W - 152, 33);

  // 4. 专属雅句题跋（长卷视觉气口）
  const verseTopLine = 562;
  const verseBottomLine = 652;
  ctx.strokeStyle = 'rgba(154, 102, 28, 0.34)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 120, verseTopLine);
  ctx.lineTo(W / 2 + 120, verseTopLine);
  ctx.moveTo(W / 2 - 120, verseBottomLine);
  ctx.lineTo(W / 2 + 120, verseBottomLine);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#5E3E13';
  ctx.font = 'bold 28px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(styleVerse, W / 2, 617, W - 160);

  // 5. 四维棋风刻度（细线中轴 + 棋子游标圆点，告别粗条进度条）
  const specHeadY = 712;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#231E18';
  ctx.font = 'bold 21px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('棋风四维', 76, specHeadY);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#857968';
  ctx.font = 'normal 14px "PingFang SC", sans-serif';
  ctx.fillText('自中轴向优势极延展', W - 76, specHeadY - 2);

  ctx.strokeStyle = 'rgba(45, 40, 33, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(76, specHeadY + 18);
  ctx.lineTo(W - 76, specHeadY + 18);
  ctx.stroke();

  const clampAxis = (v: unknown) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : 50;
    return Math.max(0, Math.min(100, Math.round(n)));
  };
  const dims = [
    { left: 'A 猛攻', right: 'D 稳守', val: clampAxis(params.axes?.aggression), color: '#9E2623' },
    { left: 'T 杀伐', right: 'S 阵地', val: clampAxis(params.axes?.tactical), color: '#9A6316' },
    { left: 'R 奇袭', right: 'C 精密', val: clampAxis(params.axes?.risk), color: '#37618A' },
    { left: 'F 闪电', right: 'M 深思', val: clampAxis(params.axes?.pace), color: '#27694E' },
  ];

  dims.forEach((d, idx) => {
    const rowY = 778 + idx * 62;
    const isLeft = d.val >= 50;
    const pct = isLeft ? d.val : 100 - d.val;

    ctx.textAlign = 'left';
    ctx.fillStyle = isLeft ? '#201B15' : '#968B7B';
    ctx.font = `${isLeft ? 'bold' : 'normal'} 18px "PingFang SC", sans-serif`;
    ctx.fillText(d.left, 76, rowY + 4);

    ctx.textAlign = 'right';
    ctx.fillStyle = !isLeft ? '#201B15' : '#968B7B';
    ctx.font = `${!isLeft ? 'bold' : 'normal'} 18px "PingFang SC", sans-serif`;
    ctx.fillText(d.right, W - 76, rowY + 4);

    const barX = 196;
    const barW = W - 392;
    const midX = barX + barW / 2;
    const lineY = rowY - 2;

    // 底线细轨
    ctx.fillStyle = 'rgba(45, 40, 33, 0.14)';
    roundRectPath(ctx, barX, lineY - 2, barW, 4, 2);
    ctx.fill();

    // 优势侧延展细线 + 游标圆珠
    const spanRatio = Math.max(0.08, Math.abs(d.val - 50) / 50);
    const fillW = spanRatio * (barW / 2 - 8);
    const tipX = isLeft ? midX - fillW : midX + fillW;

    ctx.fillStyle = d.color;
    if (isLeft) {
      roundRectPath(ctx, tipX, lineY - 3, fillW, 6, 3);
    } else {
      roundRectPath(ctx, midX, lineY - 3, fillW, 6, 3);
    }
    ctx.fill();

    // 中轴小刻度
    ctx.fillStyle = 'rgba(45, 40, 33, 0.35)';
    ctx.fillRect(midX - 1, lineY - 7, 2, 14);

    // 棋子式游标圆点
    ctx.beginPath();
    ctx.arc(tipX, lineY, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#F6F0E2';
    ctx.fill();
    ctx.strokeStyle = d.color;
    ctx.lineWidth = 3;
    ctx.stroke();

    // 数值小签
    ctx.textAlign = 'center';
    ctx.fillStyle = '#625749';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.fillText(`${isLeft ? d.left.slice(0, 1) : d.right.slice(0, 1)} ${pct}%`, midX, rowY + 25);
  });

  // 6. 棋风评语（所长 / 宜戒）—— 线装眉批排版
  const noteDividerY = 1024;
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(76, noteDividerY);
  ctx.lineTo(W - 76, noteDividerY);
  ctx.stroke();

  // 所长
  ctx.fillStyle = '#27694E';
  roundRectPath(ctx, 76, 1056, 4, 22, 2);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = 'bold 21px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('所长 · 杀着本色', 92, 1075);

  ctx.fillStyle = '#383229';
  ctx.font = 'normal 19px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.strength, 76, 1110, W - 152, 30);

  // 宜戒
  ctx.fillStyle = '#9A6316';
  roundRectPath(ctx, 76, 1184, 4, 22, 2);
  ctx.fill();
  ctx.font = 'bold 21px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('宜戒 · 进境之阶', 92, 1203);

  ctx.fillStyle = '#383229';
  ctx.font = 'normal 19px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.blindspot, 76, 1238, W - 152, 30);

  // 7. 棋逢知音 & 宿命劲敌（双栏对照，天然引发棋友互测）
  const matchTopY = 1314;
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(76, matchTopY);
  ctx.lineTo(W - 76, matchTopY);
  ctx.moveTo(W / 2, matchTopY + 24);
  ctx.lineTo(W / 2, matchTopY + 124);
  ctx.stroke();

  ctx.fillStyle = '#7A6E5E';
  ctx.font = 'normal 15px "PingFang SC", sans-serif';
  ctx.fillText('棋逢知音', 76, matchTopY + 46);
  ctx.fillStyle = '#27694E';
  ctx.font = 'bold 25px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(params.soulmate, 76, matchTopY + 86, W / 2 - 104);
  ctx.fillStyle = '#857968';
  ctx.font = 'normal 14px "PingFang SC", sans-serif';
  ctx.fillText('攻守互补 · 拆局同频', 76, matchTopY + 114);

  ctx.fillStyle = '#7A6E5E';
  ctx.font = 'normal 15px "PingFang SC", sans-serif';
  ctx.fillText('宿命劲敌', W / 2 + 34, matchTopY + 46);
  ctx.fillStyle = '#9E2623';
  ctx.font = 'bold 25px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(params.nemesis, W / 2 + 34, matchTopY + 86, W / 2 - 110);
  ctx.fillStyle = '#857968';
  ctx.font = 'normal 14px "PingFang SC", sans-serif';
  ctx.fillText('棋风相克 · 切磋见锋', W / 2 + 34, matchTopY + 114);

  // 8. 卷尾双线分隔 + 太阳码与朱砂竖印落款
  const footDivY = 1474;
  ctx.strokeStyle = 'rgba(154, 102, 28, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(76, footDivY);
  ctx.lineTo(W - 76, footDivY);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(76, footDivY + 5);
  ctx.lineTo(W - 76, footDivY + 5);
  ctx.stroke();

  const mbtiShareToken = `XQX1_MBTI_${cleanCode}`;
  const mbtiFallbackUrl = /^[AD][TS][RC][FM]$/.test(cleanCode)
    ? `https://app.xiangqix.com/?mbti=${encodeURIComponent(cleanCode)}`
    : 'https://app.xiangqix.com';
  const resolvedCode = await resolvePosterShareCode(mbtiShareToken, mbtiFallbackUrl);

  // 太阳码外细框
  const qrX = 82;
  const qrY = 1516;
  const qrSize = 158;
  ctx.strokeStyle = 'rgba(154, 102, 28, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12);

  const usedSunCode = await drawPosterCodeBox(canvas, ctx, {
    qrUrl: resolvedCode.qrUrl,
    qrImageDataUrl: resolvedCode.sunCodeUrl,
    x: qrX,
    y: qrY,
    size: qrSize,
    dark: '#231E18',
    light: '#F6F0E2',
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#201B15';
  ctx.font = 'bold 27px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(
    usedSunCode ? '长按测测你的棋风' : '扫码测测你的棋风',
    274,
    1568,
    W - 390
  );

  ctx.fillStyle = '#5A5043';
  ctx.font = 'normal 18px "PingFang SC", sans-serif';
  ctx.fillText('每一局有效对弈，都在雕刻你的棋风', 274, 1608, W - 390);

  ctx.fillStyle = '#8E5D16';
  ctx.font = 'bold 16px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText('象棋X · 以棋会友 · 棋如其人', 274, 1648, W - 390);

  // 右下角朱砂竖印落款「棋如其人」
  const miniX = W - 128;
  const miniY = 1534;
  ctx.save();
  ctx.strokeStyle = '#9E2623';
  ctx.lineWidth = 2;
  roundRectPath(ctx, miniX, miniY, 46, 120, 6);
  ctx.stroke();
  ctx.fillStyle = '#9E2623';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 20px "Noto Serif SC", "Songti SC", serif';
  const sealChars = ['棋', '如', '其', '人'];
  sealChars.forEach((ch, i) => {
    ctx.fillText(ch, miniX + 23, miniY + 21 + i * 26);
  });
  ctx.restore();

  return exportCanvasCompat(
    canvas,
    `xiangqix-mbti-${cleanCode}.png`,
    `我的象棋棋风：${params.title} (${cleanCode})`
  );
}
