import React from 'react';
import { DEFAULT_XIANGQI_THEME_ID, getXiangqiTheme } from '../themes';
import { FontScheme, Piece, XiangqiThemeId } from '../types';
import { PIECE_LABELS } from '../engine/rules';

export interface XiangqiPieceProps {
  piece: Piece;
  themeId?: XiangqiThemeId;
  fontScheme?: FontScheme;
  useTraditionalChar?: boolean;
  isSelected?: boolean;
  isLastMove?: boolean;
  isChecked?: boolean;
  onClick?: () => void;
  /** 稳定坐标回调（与 React.memo 配合避免 32 枚棋子因内联闭包逐一重渲染） */
  onSelectPosition?: (row: number, col: number) => void;
  sizeClass?: string;
}

const FONT_CLASS_MAP: Record<FontScheme, string> = {
  'kaiti-serif': 'xq-font-serif font-black',
  'calligraphy-brush': 'xq-font-calligraphy font-normal',
  'seal-script': 'xq-font-cursive font-normal',
};

const BLACK_OCTAGON_POINTS = '50,12 77,23 88,50 77,77 50,88 23,77 12,50 23,23';

export const XiangqiPiece: React.FC<XiangqiPieceProps> = React.memo(({
  piece,
  themeId = DEFAULT_XIANGQI_THEME_ID,
  fontScheme = 'kaiti-serif',
  useTraditionalChar = true,
  isSelected = false,
  isLastMove = false,
  isChecked = false,
  onClick,
  onSelectPosition,
  sizeClass = 'w-full h-full',
}) => {
  const theme = getXiangqiTheme(themeId);
  const isRed = piece.camp === 'red';
  const labelObj = PIECE_LABELS[piece.camp][piece.type];
  const char = useTraditionalChar ? labelObj.traditional : labelObj.simplified;

  const surfaceClass = isRed ? theme.piece.redSurfaceClass : theme.piece.blackSurfaceClass;
  const charClass = isRed ? theme.piece.redCharClass : theme.piece.blackCharClass;
  const ringColor = isRed ? theme.piece.redRingColor : theme.piece.blackRingColor;
  const rimHighlight = isRed ? theme.piece.redRimHighlight : theme.piece.blackRimHighlight;
  const isGeneral = piece.type === 'general';
  const handleButtonClick = onClick
    ? onClick
    : onSelectPosition
      ? () => onSelectPosition(piece.row, piece.col)
      : undefined;

  return (
    <div className={`relative flex items-center justify-center ${sizeClass} ${isSelected ? 'z-30' : 'z-10'}`}>
      {/* 选中态独立盘面分离投影：停留在原交叉点平面，随棋子悬浮微微呼应 */}
      {isSelected && (
        <span
          aria-hidden="true"
          className="absolute inset-[4%] rounded-full pointer-events-none xq-piece-selected-shadow"
        />
      )}

      {/* 被将军统帅朱砂呼吸警示环 */}
      {isChecked && !isSelected && (
        <span
          aria-hidden="true"
          className="absolute -inset-1.5 rounded-full border-2 border-[#D9382E] shadow-[0_0_16px_rgba(217,56,46,0.75)] pointer-events-none xq-general-check-ring"
        />
      )}

      <button
        type="button"
        onClick={handleButtonClick}
        aria-label={`${isRed ? '红方' : '黑方'}${char}`}
        className={`xq-board-piece-hit group relative w-full h-full rounded-full select-none cursor-pointer flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#D4AF37] touch-manipulation ${surfaceClass} ${
          isSelected
            ? 'xq-piece-selected-float ring-2 ring-[#E8C55A]'
            : ''
        }`}
      >
        {/* 选中态外扩鎏金脉冲光晕 */}
        {isSelected && (
          <>
            <span
              className="absolute -inset-1 rounded-full border border-[#F2D272]/85 pointer-events-none xq-piece-selected-halo"
              aria-hidden="true"
            />
            <span
              className="absolute -inset-0.5 rounded-full border border-[#FFF3C4]/45 pointer-events-none"
              aria-hidden="true"
            />
          </>
        )}

        {/* 上一手落点微弱鎏金内衬光（主标识由棋盘四隅折角框承担） */}
        {isLastMove && !isSelected && !isChecked && (
          <span
            className="absolute -inset-0.5 rounded-full border border-[#D4AF37]/45 pointer-events-none"
            aria-hidden="true"
          />
        )}

        {/* SVG 阴刻纹饰与汉字层（100×100 等比坐标系） */}
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <circle cx="50" cy="50" r="46.5" fill="none" stroke={rimHighlight} strokeWidth="1" />

          <circle
            cx="50"
            cy="50"
            r="42"
            fill="none"
            stroke={ringColor}
            strokeWidth="2.2"
            strokeOpacity="0.88"
          />

          {isRed ? (
            <g>
              <circle
                cx="50"
                cy="50"
                r="37.2"
                fill="none"
                stroke={ringColor}
                strokeWidth={isGeneral ? '1.3' : '0.95'}
                strokeDasharray={isGeneral ? '5 2.5' : undefined}
                strokeOpacity="0.68"
              />
              <polygon points="50,5.5 52,8 50,10.5 48,8" fill={ringColor} fillOpacity="0.85" />
              <polygon points="50,89.5 52,92 50,94.5 48,92" fill={ringColor} fillOpacity="0.85" />
              <polygon points="5.5,50 8,48 10.5,50 8,52" fill={ringColor} fillOpacity="0.85" />
              <polygon points="89.5,50 92,48 94.5,50 92,52" fill={ringColor} fillOpacity="0.85" />
            </g>
          ) : (
            <g>
              <polygon
                points={BLACK_OCTAGON_POINTS}
                fill="none"
                stroke={ringColor}
                strokeWidth={isGeneral ? '1.4' : '1.05'}
                strokeLinejoin="round"
                strokeOpacity="0.72"
              />
              <rect x="48.6" y="6.8" width="2.8" height="2.8" fill={ringColor} fillOpacity="0.8" />
              <rect x="48.6" y="90.4" width="2.8" height="2.8" fill={ringColor} fillOpacity="0.8" />
              <rect x="6.8" y="48.6" width="2.8" height="2.8" fill={ringColor} fillOpacity="0.8" />
              <rect x="90.4" y="48.6" width="2.8" height="2.8" fill={ringColor} fillOpacity="0.8" />
            </g>
          )}

          {isGeneral && (
            <circle
              cx="50"
              cy="50"
              r="31"
              fill="none"
              stroke={ringColor}
              strokeWidth="0.6"
              strokeDasharray="2 3"
              strokeOpacity="0.45"
            />
          )}

          <text
            x="50"
            y="50"
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="49"
            fill="currentColor"
            className={`select-none pointer-events-none ${FONT_CLASS_MAP[fontScheme]} ${charClass}`}
          >
            {char}
          </text>
        </svg>
      </button>
    </div>
  );
}, (prev, next) => (
  prev.piece.id === next.piece.id &&
  prev.piece.camp === next.piece.camp &&
  prev.piece.type === next.piece.type &&
  prev.piece.row === next.piece.row &&
  prev.piece.col === next.piece.col &&
  prev.themeId === next.themeId &&
  prev.fontScheme === next.fontScheme &&
  prev.useTraditionalChar === next.useTraditionalChar &&
  prev.isSelected === next.isSelected &&
  prev.isLastMove === next.isLastMove &&
  prev.isChecked === next.isChecked &&
  prev.sizeClass === next.sizeClass &&
  prev.onClick === next.onClick &&
  prev.onSelectPosition === next.onSelectPosition
));
