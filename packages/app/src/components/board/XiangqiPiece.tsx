import React from 'react';
import { Piece, PieceCraftStyle, resolvePieceGlyph } from '@xiangqix/core';
import { useAppStoreSelector } from '@/store/appStore';
import {
  BEVEL_RADIUS_RATIO,
  BLACK_RING_RADIUS_RATIO,
  GENERAL_RIM_RADIUS_RATIO,
  LIFT_EASE,
  LIFT_MS,
  PIECE_GLYPH_FONT_STACK,
  RING_RADIUS_RATIO,
  SELECT_SCALE,
  SVG_GLYPH_FONT_SIZE,
  SVG_GLYPH_STROKE,
} from './boardSpec';

interface XiangqiPieceProps {
  piece: Piece;
  craftStyle: PieceCraftStyle;
  isSelected?: boolean;
  isLastMove?: boolean;
  isHinted?: boolean;
  /** 拖拽幽灵：更大 scale，关闭呼吸 */
  isDragging?: boolean;
  sizeClass?: string;
  useSharedSymbol?: boolean;
}

const VB = 50; // viewBox 中心；半径单位按 50=棋子半径

function ringPathRed(): string {
  // 完整单圈（在 SVG 用 circle）
  return '';
}

/**
 * 棋盘共享棋子弦纹 SVG Symbol（单圈外弦：红连续 / 黑四象微断 + 将帅尊位双缘）
 */
export const XiangqiPieceSharedDefs: React.FC = React.memo(() => {
  const bevel = VB * BEVEL_RADIUS_RATIO;
  const ring = VB * RING_RADIUS_RATIO;
  const blackRing = VB * BLACK_RING_RADIUS_RATIO;
  const genRim = VB * GENERAL_RIM_RADIUS_RATIO;
  // 四象断口：每象限中心留约 8° 空隙
  const gap = 8;
  const arcs = [90, 180, 270, 360].map((end, i) => {
    const start = i * 90 + gap / 2;
    const sweep = 90 - gap;
    const toRad = (d: number) => ((d - 90) * Math.PI) / 180;
    const x1 = 50 + blackRing * Math.cos(toRad(start));
    const y1 = 50 + blackRing * Math.sin(toRad(start));
    const x2 = 50 + blackRing * Math.cos(toRad(start + sweep));
    const y2 = 50 + blackRing * Math.sin(toRad(start + sweep));
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${blackRing} ${blackRing} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  });

  return (
    <svg width="0" height="0" className="absolute pointer-events-none overflow-hidden" aria-hidden="true">
      <defs>
        <symbol id="xq-piece-ring-red" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r={bevel} fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.1" />
          <circle cx="50" cy="50" r={ring} fill="none" stroke="currentColor" strokeWidth="2.6" strokeOpacity="0.9" />
        </symbol>
        <symbol id="xq-piece-ring-red-gen" viewBox="0 0 100 100">
          <use href="#xq-piece-ring-red" />
          <circle cx="50" cy="50" r={genRim} fill="none" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" />
        </symbol>
        <symbol id="xq-piece-ring-black" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r={bevel} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.1" />
          <path d={arcs.join(' ')} fill="none" stroke="currentColor" strokeWidth="2.6" strokeOpacity="0.9" strokeLinecap="round" />
        </symbol>
        <symbol id="xq-piece-ring-black-gen" viewBox="0 0 100 100">
          <use href="#xq-piece-ring-black" />
          <circle cx="50" cy="50" r={genRim} fill="none" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" />
        </symbol>
      </defs>
    </svg>
  );
});

export const XiangqiPiece: React.FC<XiangqiPieceProps> = React.memo(
  ({
    piece,
    craftStyle,
    isSelected = false,
    isLastMove = false,
    isHinted = false,
    isDragging = false,
    sizeClass = 'w-full h-full',
    useSharedSymbol = false,
  }) => {
    const isRed = piece.camp === 'red';
    const useTraditionalChar = useAppStoreSelector((s) => !!s.prefs.useTraditionalChar);
    const label = resolvePieceGlyph(piece.camp, piece.type, useTraditionalChar);

    const surfaceClass =
      craftStyle === 'boxwood-ebony'
        ? isRed
          ? 'piece-boxwood-red'
          : 'piece-ebony-black'
        : craftStyle === 'ebony-gilt'
        ? isRed
          ? 'piece-ebony-red'
          : 'piece-ebony-black'
        : 'piece-jade-token';

    const ringColor =
      craftStyle === 'boxwood-ebony'
        ? isRed
          ? 'var(--xq-piece-ring-red)'
          : 'var(--xq-piece-ring-gold)'
        : craftStyle === 'ebony-gilt'
        ? isRed
          ? 'var(--xq-piece-ring-crimson)'
          : 'var(--xq-piece-ring-gold)'
        : isRed
        ? 'var(--xq-piece-ring-red)'
        : 'var(--xq-piece-ring-ink)';

    const textColor =
      craftStyle === 'boxwood-ebony'
        ? isRed
          ? 'var(--xq-engraved-red)'
          : 'var(--xq-engraved-gold)'
        : craftStyle === 'ebony-gilt'
        ? isRed
          ? 'var(--xq-engraved-crimson-gold)'
          : 'var(--xq-engraved-gold)'
        : isRed
        ? 'var(--xq-engraved-red)'
        : 'var(--xq-engraved-ink)';

    const isDarkGlyph = craftStyle === 'ebony-gilt' || (!isRed && craftStyle === 'boxwood-ebony');
    const strokeW = isDarkGlyph ? SVG_GLYPH_STROKE * 0.9 : SVG_GLYPH_STROKE;

    const sharedHref = isRed
      ? piece.type === 'general'
        ? '#xq-piece-ring-red-gen'
        : '#xq-piece-ring-red'
      : piece.type === 'general'
      ? '#xq-piece-ring-black-gen'
      : '#xq-piece-ring-black';

    const bevel = VB * BEVEL_RADIUS_RATIO;
    const ring = VB * (isRed ? RING_RADIUS_RATIO : BLACK_RING_RADIUS_RATIO);
    const genRim = VB * GENERAL_RIM_RADIUS_RATIO;

    void ringPathRed;

    return (
      <div
        className={`relative aspect-square rounded-full select-none flex items-center justify-center xq-piece-shell ${surfaceClass} ${sizeClass} ${
          isSelected && !isDragging ? 'xq-piece-lift' : ''
        } ${isDragging ? 'xq-piece-drag' : ''}`}
        style={{
          transition: isDragging || isSelected ? undefined : `transform ${LIFT_MS}ms ${LIFT_EASE}`,
          // 选中呼吸由 .xq-piece-lift keyframes 驱动；拖拽用 inline
          transform: isDragging ? `translateY(-18%) scale(${SELECT_SCALE * 1.055})` : undefined,
          boxShadow:
            isSelected || isDragging
              ? undefined
              : isHinted
              ? '0 0 0 2.5px var(--xq-accent-jade), var(--xq-piece-shadow-main)'
              : isLastMove
              ? '0 0 0 2.6px var(--xq-accent-gold), 0 0 10px 2px rgba(184,134,45,0.35), var(--xq-piece-shadow-main)'
              : undefined,
        }}
      >
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ color: ringColor }}
          aria-hidden="true"
        >
          {useSharedSymbol ? (
            <use href={sharedHref} width="100" height="100" />
          ) : (
            <>
              <circle cx="50" cy="50" r={bevel} fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1.1" />
              {isRed ? (
                <circle cx="50" cy="50" r={ring} fill="none" stroke={ringColor} strokeWidth="2.6" strokeOpacity="0.9" />
              ) : (
                <g stroke={ringColor} strokeWidth="2.6" strokeOpacity="0.9" fill="none" strokeLinecap="round">
                  {[0, 1, 2, 3].map((i) => {
                    const gap = 8;
                    const start = i * 90 + gap / 2;
                    const sweep = 90 - gap;
                    const toRad = (d: number) => ((d - 90) * Math.PI) / 180;
                    const x1 = 50 + ring * Math.cos(toRad(start));
                    const y1 = 50 + ring * Math.sin(toRad(start));
                    const x2 = 50 + ring * Math.cos(toRad(start + sweep));
                    const y2 = 50 + ring * Math.sin(toRad(start + sweep));
                    return (
                      <path
                        key={i}
                        d={`M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${ring} ${ring} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`}
                      />
                    );
                  })}
                </g>
              )}
              {piece.type === 'general' && (
                <circle cx="50" cy="50" r={genRim} fill="none" stroke={ringColor} strokeWidth="1" strokeOpacity="0.55" />
              )}
            </>
          )}

          {/* 粗楷大字：SVG text + paintOrder 光学描边，字心 63% */}
          <text
            x="50"
            y="50"
            textAnchor="middle"
            dominantBaseline="central"
            fill={textColor}
            stroke={textColor}
            strokeWidth={strokeW}
            paintOrder="stroke fill"
            strokeLinejoin="round"
            fontSize={SVG_GLYPH_FONT_SIZE}
            fontWeight={700}
            style={{ fontFamily: PIECE_GLYPH_FONT_STACK }}
          >
            {label}
          </text>
          {/* 浅底阴刻亮边 */}
          {!isDarkGlyph && (
            <text
              x="50"
              y="50.8"
              textAnchor="middle"
              dominantBaseline="central"
              fill="rgba(255,250,240,0.35)"
              fontSize={SVG_GLYPH_FONT_SIZE}
              fontWeight={700}
              style={{ fontFamily: PIECE_GLYPH_FONT_STACK }}
              opacity={0.55}
            >
              {label}
            </text>
          )}
        </svg>
      </div>
    );
  }
);
