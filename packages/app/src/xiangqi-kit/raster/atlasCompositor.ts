import { getXiangqiTheme } from '../themes';
import { Camp, CombatEffect, ImpactEffect, MoveRecord, Piece, Position } from '../types';
import {
  BOARD_OFFSET_X,
  BOARD_PIECE_DIAMETER,
  BOARD_STEP,
  evaluateDeterministicCombatFrame,
  getBoardOffsetY,
} from './boardMetrics';
import type { RuntimeAtlasSource, SpriteRect } from './deterministicBaker';

export interface CompositeFrameParams {
  bundle: RuntimeAtlasSource;
  pieces: Piece[];
  selectedPieceId?: string | null;
  legalMoves?: Position[];
  lastMove?: MoveRecord | null;
  checkedCamp?: Camp | null;
  impactEffect?: ImpactEffect | null;
  combatEffect?: CombatEffect | null;
  /** 动画时钟（毫秒），静态无动画帧可传 0 */
  nowMs?: number;
  impactStartMs?: number;
  combatStartMs?: number;
  moveStartMs?: number;
  /** 可选：锁定精确帧号（用于 0-60 帧审片器与确定性黄金图测试） */
  forcedCombatFrame?: number | null;
  reducedMotion?: boolean;
}

function drawSpriteCentered(
  ctx: CanvasRenderingContext2D,
  sheet: HTMLCanvasElement,
  rect: SpriteRect,
  dstCenterX: number,
  dstCenterY: number,
  scaleX = 1,
  scaleY = 1,
  alpha = 1,
  rotationRad = 0
): void {
  if (alpha <= 0.001) return;
  const dw = Math.round(rect.w * scaleX);
  const dh = Math.round(rect.h * scaleY);
  const ix = Math.round(dstCenterX);
  const iy = Math.round(dstCenterY);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (rotationRad === 0 && scaleX === 1 && scaleY === 1) {
    // 严格整数对齐 1:1 零插值 Blit（四端真像素一致核心）
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sheet,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      Math.round(ix - rect.anchorX),
      Math.round(iy - rect.anchorY),
      rect.w,
      rect.h
    );
  } else {
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) {
      ctx.imageSmoothingQuality = 'high';
    }
    ctx.translate(ix, iy);
    if (rotationRad !== 0) ctx.rotate(rotationRad);
    ctx.drawImage(
      sheet,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      Math.round(-dw / 2),
      Math.round(-dh / 2),
      dw,
      dh
    );
  }
  ctx.restore();
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfSize: number,
  arm: number,
  stroke: string,
  lineWidth: number,
  alpha: number
): void {
  const x1 = Math.round(cx - halfSize);
  const x2 = Math.round(cx + halfSize);
  const y1 = Math.round(cy - halfSize);
  const y2 = Math.round(cy + halfSize);
  const a = Math.round(arm);

  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.max(1, Math.round(lineWidth));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  // TL
  ctx.moveTo(x1, y1 + a);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 + a, y1);
  // TR
  ctx.moveTo(x2 - a, y1);
  ctx.lineTo(x2, y1);
  ctx.lineTo(x2, y1 + a);
  // BL
  ctx.moveTo(x1, y2 - a);
  ctx.lineTo(x1, y2);
  ctx.lineTo(x1 + a, y2);
  // BR
  ctx.moveTo(x2 - a, y2);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2, y2 - a);
  ctx.stroke();
  ctx.restore();
}

/**
 * 统一像素锁定图集合成器：
 * 运行时零字体光栅、零 SVG 滤镜，全部由预烘焙 sRGB 图集经严格整数坐标 Blit 完成。
 */
export function compositeXiangqiFrame(
  ctx: CanvasRenderingContext2D,
  params: CompositeFrameParams
): void {
  const {
    bundle,
    pieces,
    selectedPieceId = null,
    legalMoves = [],
    lastMove = null,
    checkedCamp = null,
    impactEffect = null,
    combatEffect = null,
    nowMs = 0,
    impactStartMs = 0,
    combatStartMs = 0,
    moveStartMs = 0,
    forcedCombatFrame = null,
    reducedMotion = false,
  } = params;

  const { boardCanvas, piecesCanvas, fxCanvas, manifest, options } = bundle;
  const scale = options.scale;
  const theme = getXiangqiTheme(options.themeId);
  const { board } = theme;
  const offsetY = getBoardOffsetY(options.showCoordinates);

  const w = boardCanvas.width;
  const h = boardCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // 计算战局微震位移（确定性帧公式）
  let combatPose: ReturnType<typeof evaluateDeterministicCombatFrame> | null = null;
  if (combatEffect) {
    const frameIndex =
      forcedCombatFrame !== null && forcedCombatFrame !== undefined
        ? forcedCombatFrame
        : Math.floor(Math.max(0, nowMs - combatStartMs) / (1000 / 60));
    const maxF =
      combatEffect.type === 'checkmate' ? 126 : combatEffect.type === 'check' ? 84 : 56;
    if (frameIndex <= maxF) {
      combatPose = evaluateDeterministicCombatFrame(combatEffect.type, frameIndex);
    }
  }

  ctx.save();
  if (combatPose && !reducedMotion && (combatPose.shakeX !== 0 || combatPose.shakeY !== 0)) {
    ctx.translate(Math.round(combatPose.shakeX * scale), Math.round(combatPose.shakeY * scale));
  }

  // Layer 1: 完整无损底盘 1:1 整数贴图
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(boardCanvas, 0, 0);

  const coordOf = (row: number, col: number) => ({
    x: Math.round((BOARD_OFFSET_X + col * BOARD_STEP) * scale),
    y: Math.round((offsetY + row * BOARD_STEP) * scale),
  });

  // Layer 2: 上一手起止折角定位框 + 方向箭头轨迹线
  if (lastMove) {
    const p1 = coordOf(lastMove.from.row, lastMove.from.col);
    const p2 = coordOf(lastMove.to.row, lastMove.to.col);
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy);

    ctx.save();
    ctx.fillStyle = board.lastMoveFromStroke;
    ctx.globalAlpha = 0.09;
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, Math.round(20 * scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.78;
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, Math.round(7 * scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = board.lastMoveFromStroke;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = Math.max(1, 1.6 * scale);
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, Math.round(12 * scale), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawCornerBrackets(ctx, p1.x, p1.y, 29 * scale, 11 * scale, board.lastMoveFromStroke, 3.2 * scale, 0.86);

    if (dist > 44 * scale) {
      const ux = dx / dist;
      const uy = dy / dist;
      const startTrim = 26 * scale;
      const endTrim = 49 * scale;
      if (dist > startTrim + endTrim + 8 * scale) {
        const sx = p1.x + ux * startTrim;
        const sy = p1.y + uy * startTrim;
        const tipX = p2.x - ux * endTrim;
        const tipY = p2.y - uy * endTrim;
        const headLen = 13 * scale;
        const headHalfW = 7 * scale;
        const baseX = tipX - ux * headLen;
        const baseY = tipY - uy * headLen;
        const px = -uy * headHalfW;
        const py = ux * headHalfW;

        ctx.save();
        ctx.strokeStyle = board.lastMoveTrailStroke;
        ctx.globalAlpha = 0.76;
        ctx.lineWidth = Math.max(1.5, 3 * scale);
        ctx.lineCap = 'round';
        ctx.setLineDash([8 * scale, 5 * scale]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(baseX, baseY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = board.lastMoveTrailStroke;
        ctx.globalAlpha = 0.88;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(baseX + px, baseY + py);
        ctx.lineTo(baseX - px, baseY - py);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    drawCornerBrackets(ctx, p2.x, p2.y, 47 * scale, 15 * scale, board.lastMoveToStroke, 4.2 * scale, 0.94);
  }

  // Layer 3: 空位合法落点松绿标示
  const occupiedKeys = new Set(pieces.map((p) => `${p.row}-${p.col}`));
  const legalDotSprite = manifest.markerSprites.legal_dot;
  if (legalDotSprite) {
    for (const move of legalMoves) {
      if (!occupiedKeys.has(`${move.row}-${move.col}`)) {
        const pt = coordOf(move.row, move.col);
        drawSpriteCentered(ctx, piecesCanvas, legalDotSprite, pt.x, pt.y);
      }
    }
  }

  // Layer 4: 落子物理碰撞震波与确定性飞屑粒子
  if (impactEffect && !reducedMotion) {
    const elapsedMs = nowMs - impactStartMs;
    if (elapsedMs >= 0 && elapsedMs < 680) {
      const pt = coordOf(impactEffect.row, impactEffect.col);
      const ringSprite =
        impactEffect.isCapture || impactEffect.camp === 'red'
          ? manifest.markerSprites.impact_ring_red
          : manifest.markerSprites.impact_ring_gold;
      if (ringSprite && elapsedMs < 440) {
        const rp = elapsedMs / 440;
        const rScale = 0.65 + (1.65 - 0.65) * (1 - Math.pow(1 - rp, 3));
        drawSpriteCentered(ctx, piecesCanvas, ringSprite, pt.x, pt.y, rScale, rScale, 0.82 * (1 - rp));
      }

      const count = impactEffect.isCapture ? 18 : 10;
      for (let idx = 0; idx < count; idx++) {
        const seed = ((impactEffect.id * 31 + idx * 17) % 97) / 97;
        const delayMs = (idx % 4) * 12;
        const durMs = (impactEffect.isCapture ? 520 : 420) + seed * 160;
        const localT = (elapsedMs - delayMs) / durMs;
        if (localT < 0 || localT >= 1) continue;

        const baseAngle = (idx / count) * Math.PI * 2 + (seed - 0.5) * 0.42;
        const minR = impactEffect.isCapture ? 24 : 18;
        const maxR = impactEffect.isCapture ? 50 : 34;
        const dist = (minR + seed * (maxR - minR)) * scale;
        const ease = 1 - Math.pow(1 - localT, 3);
        const px = pt.x + Math.cos(baseAngle) * dist * ease;
        const py = pt.y + Math.sin(baseAngle) * dist * ease;
        const rot = ((seed - 0.5) * 260 * localT * Math.PI) / 180;
        const pScale = localT < 0.28 ? 0.5 + localT * 2 : (1 - localT) * 1.1;
        const alpha = localT < 0.28 ? 0.94 : 0.94 * (1 - (localT - 0.28) / 0.72);

        const isSplinter = idx % 3 === 0;
        const spriteKey = isSplinter
          ? idx % 2 === 0
            ? 'dust_wood_light'
            : 'dust_wood_dark'
          : impactEffect.camp === 'black' && idx % 2 === 1
          ? 'dust_gold'
          : 'dust_cinnabar';
        const pSprite = manifest.fxSprites[spriteKey];
        if (pSprite) {
          drawSpriteCentered(ctx, fxCanvas, pSprite, px, py, pScale, pScale, alpha, rot);
        }
      }
    }
  }

  const moveGridDist = lastMove
    ? Math.hypot(lastMove.from.col - lastMove.to.col, lastMove.from.row - lastMove.to.row)
    : 0;
  const moveBaseMs = Math.min(340, Math.max(225, 210 + moveGridDist * 22));
  const MOVE_GLIDE_MS = Math.round((moveBaseMs + (impactEffect?.isCapture ? 16 : 0)) * 1.5);
  const glideElapsed =
    !reducedMotion && lastMove && moveStartMs > 0 ? nowMs - moveStartMs : -1;
  const isGlideActive = glideElapsed >= 0 && glideElapsed < MOVE_GLIDE_MS;
  const glideToRow = isGlideActive && lastMove ? lastMove.to.row : -1;
  const glideToCol = isGlideActive && lastMove ? lastMove.to.col : -1;

  // Layer 5: 棋子层（先绘常规棋子，再绘滑行中棋子，最后绘选中悬浮棋子保证层级最高）
  const orderedPieces = [...pieces].sort((a, b) => {
    if (a.id === selectedPieceId) return 1;
    if (b.id === selectedPieceId) return -1;
    const aGlide = isGlideActive && a.row === glideToRow && a.col === glideToCol;
    const bGlide = isGlideActive && b.row === glideToRow && b.col === glideToCol;
    if (aGlide !== bGlide) return aGlide ? 1 : -1;
    return a.row - b.row;
  });

  const legalSet = new Set(legalMoves.map((m) => `${m.row}-${m.col}`));

  for (const piece of orderedPieces) {
    const sprite = manifest.pieceSprites[`${piece.camp}_${piece.type}`];
    if (!sprite) continue;
    const pt = coordOf(piece.row, piece.col);
    const isSelected = piece.id === selectedPieceId;
    const isChecked = Boolean(checkedCamp) && piece.type === 'general' && piece.camp === checkedCamp;
    const isCaptureTarget = legalSet.has(`${piece.row}-${piece.col}`);
    const landingElapsed = nowMs - impactStartMs;
    const isLanding =
      !reducedMotion &&
      impactEffect &&
      impactEffect.row === piece.row &&
      impactEffect.col === piece.col &&
      landingElapsed >= 0 &&
      landingElapsed < 180;

    // 1. 被将军统帅朱砂呼吸警示环
    if (isChecked && !isSelected && manifest.markerSprites.check_ring) {
      const pulse = reducedMotion ? 0 : (Math.sin((nowMs / 1150) * Math.PI * 2) + 1) * 0.5;
      const ringScale = 1.02 + pulse * 0.14;
      const ringAlpha = 0.92 - pulse * 0.46;
      drawSpriteCentered(
        ctx,
        piecesCanvas,
        manifest.markerSprites.check_ring,
        pt.x,
        pt.y,
        ringScale,
        ringScale,
        ringAlpha
      );
    }

    // 2. 选中棋子分离地面投影 + 外扩鎏金光晕
    if (isSelected) {
      const breath = reducedMotion ? 0 : (Math.sin((nowMs / 2100) * Math.PI * 2) + 1) * 0.5;
      if (manifest.markerSprites.selected_shadow) {
        drawSpriteCentered(
          ctx,
          piecesCanvas,
          manifest.markerSprites.selected_shadow,
          pt.x,
          pt.y + (6 + breath * 2) * scale,
          0.94 + breath * 0.1,
          0.82 + breath * 0.06,
          0.64 - breath * 0.16
        );
      }

      const liftY = (-10 - breath * 3) * scale;
      const liftScale = 1.13 + breath * 0.02;

      if (manifest.markerSprites.selected_halo) {
        const haloP = reducedMotion ? 0.25 : ((nowMs % 1650) / 1650);
        const haloScale = 0.98 + haloP * 0.28;
        const haloAlpha = 0.82 * (1 - haloP);
        drawSpriteCentered(
          ctx,
          piecesCanvas,
          manifest.markerSprites.selected_halo,
          pt.x,
          pt.y + liftY,
          haloScale,
          haloScale,
          haloAlpha
        );
      }

      drawSpriteCentered(ctx, piecesCanvas, sprite, pt.x, pt.y + liftY, liftScale, liftScale, 1);
    } else if (isGlideActive && lastMove && piece.row === glideToRow && piece.col === glideToCol) {
      const t = Math.max(0, Math.min(1, glideElapsed / MOVE_GLIDE_MS));
      const ease = 1 - Math.pow(1 - t, 3);
      const fromPt = coordOf(lastMove.from.row, lastMove.from.col);
      const gx = fromPt.x + (pt.x - fromPt.x) * ease;
      const gy = fromPt.y + (pt.y - fromPt.y) * ease;
      const arc = Math.sin(t * Math.PI);
      const pressT = t > 0.88 ? Math.sin(((t - 0.88) / 0.12) * Math.PI) : 0;
      const liftY = (-9.5 * arc + 1.5 * pressT) * scale;
      const glideScale = 1 + 0.1 * arc - 0.018 * pressT;
      if (manifest.markerSprites.selected_shadow && arc > 0.05) {
        drawSpriteCentered(
          ctx,
          piecesCanvas,
          manifest.markerSprites.selected_shadow,
          gx,
          gy + 5 * arc * scale,
          0.92 + 0.06 * arc,
          0.8 + 0.05 * arc,
          0.45 * arc
        );
      }
      drawSpriteCentered(ctx, piecesCanvas, sprite, gx, gy + liftY, glideScale, glideScale, 1);
    } else if (isLanding) {
      const lp = Math.max(0, Math.min(1, (nowMs - impactStartMs) / 180));
      let ly = 0;
      let ls = 1;
      if (lp < 0.55) {
        const k = lp / 0.55;
        ly = (-6 + 7 * k) * scale;
        ls = 1.12 - 0.15 * k;
      } else {
        const k = (lp - 0.55) / 0.45;
        ly = (1 - 1 * k) * scale;
        ls = 0.97 + 0.03 * k;
      }
      drawSpriteCentered(ctx, piecesCanvas, sprite, pt.x, pt.y + ly, ls, ls, 1);
    } else {
      // 标准静态落子：1:1 严格整数 Blit
      drawSpriteCentered(ctx, piecesCanvas, sprite, pt.x, pt.y);
    }

    // 2.5 上一手落子棋子微弱鎏金内衬环（与 XiangqiPiece isLastMove 一致）
    const isLastMovePiece =
      Boolean(lastMove) && lastMove?.to.row === piece.row && lastMove?.to.col === piece.col;
    if (isLastMovePiece && !isGlideActive && !isSelected && !isChecked) {
      ctx.save();
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
      ctx.lineWidth = Math.max(1, 1.3 * scale);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (BOARD_PIECE_DIAMETER / 2 + 1.5) * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. 可吃敌子朱砂瞄准环
    if (isCaptureTarget && manifest.markerSprites.legal_capture_ring) {
      drawSpriteCentered(ctx, piecesCanvas, manifest.markerSprites.legal_capture_ring, pt.x, pt.y);
    }
  }

  // Layer 6: 战局水墨朱印特效（吃子 / 将军 / 绝杀，全像素锁定自 fxCanvas 贴图）
  if (combatEffect && combatPose) {
    if (combatEffect.type === 'capture') {
      const row = combatEffect.target?.row ?? 4;
      const col = combatEffect.target?.col ?? 4;
      const rawPt = coordOf(row, col);
      const cx = Math.max(Math.round(w * 0.12), Math.min(Math.round(w * 0.88), rawPt.x));
      const cy = Math.max(Math.round(h * 0.14), Math.min(Math.round(h * 0.88), rawPt.y));

      const ripple = manifest.fxSprites.ink_ripple_red;
      if (ripple && combatPose.rippleOpacity > 0.01) {
        drawSpriteCentered(
          ctx,
          fxCanvas,
          ripple,
          cx,
          cy,
          combatPose.rippleScale * 0.72,
          combatPose.rippleScale * 0.72,
          combatPose.rippleOpacity
        );
      }

      const seal = manifest.fxSprites.capture_seal;
      if (seal) {
        drawSpriteCentered(
          ctx,
          fxCanvas,
          seal,
          cx,
          cy + combatPose.offsetY * scale,
          combatPose.scale,
          combatPose.scale,
          combatPose.opacity,
          (combatPose.rotationDeg * Math.PI) / 180
        );
      }
    } else {
      const cx = Math.round(w / 2);
      const cy = Math.round(h / 2);
      const isMate = combatEffect.type === 'checkmate';
      const ripple = isMate ? manifest.fxSprites.ink_ripple_gold : manifest.fxSprites.ink_ripple_red;
      if (ripple && combatPose.rippleOpacity > 0.01) {
        const mult = isMate ? 1.55 : 1.15;
        drawSpriteCentered(
          ctx,
          fxCanvas,
          ripple,
          cx,
          cy,
          combatPose.rippleScale * mult,
          combatPose.rippleScale * mult,
          combatPose.rippleOpacity
        );
      }

      const banner = isMate ? manifest.fxSprites.checkmate_banner : manifest.fxSprites.check_banner;
      if (banner) {
        drawSpriteCentered(
          ctx,
          fxCanvas,
          banner,
          cx,
          cy,
          combatPose.scale,
          combatPose.scale,
          combatPose.opacity
        );
      }
    }
  }

  ctx.restore();
}
