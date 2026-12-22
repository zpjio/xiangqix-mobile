import {
  createCanvasCompat,
  drawPosterCodeBox,
  drawWrappedCanvasText,
  drawXiangqiXLogo,
  exportCanvasCompat,
  resolvePosterShareCode,
  roundRectPath,
} from './canvasKit';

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
  ctx.fillText('我的象棋棋风名片', 128, 82);

  ctx.fillStyle = '#6C6254';
  ctx.font = 'normal 18px "JetBrains Mono", monospace';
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
  ctx.font = 'bold 18px "PingFang SC", sans-serif';
  ctx.fillText(params.badge, 92, 200);

  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 58px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(params.title, 92, 268);

  ctx.fillStyle = '#9E2623';
  ctx.font = 'bold 24px "Noto Serif SC", "PingFang SC", serif';
  ctx.fillText(`「${params.tagline}」`, 92, 314);

  ctx.fillStyle = '#584F42';
  ctx.font = 'normal 19px "PingFang SC", sans-serif';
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
    const rowY = barBoxY + 100 + idx * 66;
    const isLeft = d.val >= 50;
    const pct = isLeft ? d.val : 100 - d.val;

    ctx.textAlign = 'left';
    ctx.fillStyle = isLeft ? '#2D2821' : '#8B8070';
    ctx.font = `${isLeft ? 'bold' : 'normal'} 19px "PingFang SC", sans-serif`;
    ctx.fillText(d.left, 92, rowY);

    ctx.textAlign = 'right';
    ctx.fillStyle = !isLeft ? '#2D2821' : '#8B8070';
    ctx.font = `${!isLeft ? 'bold' : 'normal'} 19px "PingFang SC", sans-serif`;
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
    ctx.font = 'bold 15px "JetBrains Mono", monospace';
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
  ctx.font = 'normal 19px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.strength, 92, detailY + 80, W - 184, 28);

  ctx.fillStyle = '#A6651A';
  ctx.font = 'bold 20px "PingFang SC", sans-serif';
  ctx.fillText('易踩坑点', 92, detailY + 150);
  ctx.fillStyle = '#2D2821';
  ctx.font = 'normal 19px "PingFang SC", sans-serif';
  drawWrappedCanvasText(ctx, params.blindspot, 92, detailY + 182, W - 184, 28);

  // 底部搭档与天敌分隔区
  ctx.strokeStyle = 'rgba(45, 40, 33, 0.12)';
  ctx.beginPath();
  ctx.moveTo(92, detailY + 236);
  ctx.lineTo(W - 92, detailY + 236);
  ctx.stroke();

  ctx.fillStyle = '#6C6254';
  ctx.font = 'normal 17px "PingFang SC", sans-serif';
  ctx.fillText('最佳拍档', 92, detailY + 272);
  ctx.fillStyle = '#2A7053';
  ctx.font = 'bold 22px "Noto Serif SC", serif';
  ctx.fillText(params.soulmate, 92, detailY + 304);

  ctx.fillStyle = '#6C6254';
  ctx.font = 'normal 17px "PingFang SC", sans-serif';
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

  const cleanCode = params.code.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase() || 'STYLE';
  const mbtiShareToken = `XQX1_MBTI_${cleanCode}`;
  const mbtiFallbackUrl = /^[AD][TS][RC][FM]$/.test(cleanCode)
    ? `https://app.xiangqix.com/?mbti=${encodeURIComponent(cleanCode)}`
    : 'https://app.xiangqix.com';
  const resolvedCode = await resolvePosterShareCode(mbtiShareToken, mbtiFallbackUrl);
  const usedSunCode = await drawPosterCodeBox(canvas, ctx, {
    qrUrl: resolvedCode.qrUrl,
    qrImageDataUrl: resolvedCode.sunCodeUrl,
    x: 82,
    y: footY + 23,
    size: 162,
    dark: '#2D2821',
    light: '#FAF6EE',
  });

  const codePrefix = params.code.trim().toUpperCase().slice(0, 2);
  const styleVerse =
    codePrefix === 'AT'
      ? '「其疾如风，侵略如火，落子惊雷」'
      : codePrefix === 'AS'
      ? '「大军压境，步步为营定河山」'
      : codePrefix === 'DT'
      ? '「静若处子，动如脱兔，后发制人」'
      : '「不动如山，滴水不漏化千钧」';

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2D2821';
  ctx.font = 'bold 25px "Noto Serif SC", serif';
  ctx.fillText(
    usedSunCode ? '长按识别 · 识君棋风' : '扫码入局 · 识君棋风',
    274,
    footY + 74,
    W - 320
  );

  ctx.fillStyle = '#584F42';
  ctx.font = '500 18px "Noto Serif SC", "PingFang SC", serif';
  ctx.fillText(styleVerse, 274, footY + 116, W - 320);

  ctx.fillStyle = '#9A6316';
  ctx.font = 'bold 17px "Noto Serif SC", serif';
  ctx.fillText('象棋X · 棋如其人', 274, footY + 160);

  return exportCanvasCompat(
    canvas,
    `xiangqix-mbti-${params.code}.png`,
    `我的象棋棋风：${params.title} (${params.code})`
  );
}
