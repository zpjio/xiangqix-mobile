import React, { useCallback, useId, useMemo, useRef } from 'react';
import Taro from '@tarojs/taro';
import { Image as TaroImage } from '@tarojs/components';
import { MoveRecord } from '@xiangqix/core';
import { triggerHapticFeedback } from '@/adapters/sound/haptics';

interface EvalGraphProps {
  moves: MoveRecord[];
  activePly: number;
  onSelectPly: (ply: number) => void;
  hapticsEnabled?: boolean;
}

const W = 360;
const H = 96;
const padX = 8;
const padY = 10;
const innerW = W - padX * 2;
const innerH = H - padY * 2;
const midY = padY + innerH * 0.5;

export const EvalGraph: React.FC<EvalGraphProps> = React.memo(({ moves, activePly, onSelectPly, hapticsEnabled = true }) => {
  const draggingRef = useRef(false);
  const clipUid = useId().replace(/:/g, '');
  const redClipId = `xq-eg-red-${clipUid}`;
  const blackClipId = `xq-eg-blk-${clipUid}`;

  const points = useMemo(
    () => [
      { ply: 0, winRateRed: 50 },
      ...moves.map((m) => ({
        ply: m.ply,
        winRateRed:
          m.winRateRed ??
          (m.evalAfter !== undefined
            ? Math.max(2, Math.min(98, Math.round(100 / (1 + Math.exp(-m.evalAfter / 330)))))
            : 50),
      })),
    ],
    [moves]
  );

  const getX = useCallback(
    (idx: number) => padX + (points.length <= 1 ? innerW / 2 : (idx / (points.length - 1)) * innerW),
    [points.length]
  );
  const getY = useCallback((wr: number) => padY + ((100 - wr) / 100) * innerH, []);

  const { linePath, areaPath } = useMemo(() => {
    const lp = points
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(pt.winRateRed).toFixed(1)}`)
      .join(' ');
    const ap = `${lp} L ${getX(points.length - 1).toFixed(1)} ${midY.toFixed(1)} L ${getX(0).toFixed(1)} ${midY.toFixed(1)} Z`;
    return { linePath: lp, areaPath: ap };
  }, [points, getX, getY]);

  const emitSelectWithDetent = useCallback(
    (targetIdx: number) => {
      const targetPly = points[targetIdx]?.ply ?? 0;
      if (targetPly === activePly) return;
      const mv = targetIdx > 0 ? moves[targetIdx - 1] : null;
      if (
        mv &&
        (mv.quality === 'blunder' || mv.quality === 'mistake' || mv.quality === 'brilliant')
      ) {
        triggerHapticFeedback('select', hapticsEnabled);
      }
      onSelectPly(targetPly);
    },
    [points, activePly, moves, hapticsEnabled, onSelectPly]
  );

  const scrubFromEvent = useCallback(
    (svgEl: SVGSVGElement, clientX: number) => {
      if (points.length === 0) return;
      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetIdx = Math.round(ratio * (points.length - 1));
      emitSelectWithDetent(targetIdx);
    },
    [points.length, emitSelectWithDetent]
  );

  const activeIdx = Math.min(Math.max(0, activePly), points.length - 1);
  const activePt = points[activeIdx];
  const activeX = getX(activeIdx);

  const weappSvgDataUri = useMemo(() => {
    if (process.env.TARO_ENV !== 'weapp' || moves.length === 0) return '';
    const dots = points
      .map((pt, idx) => {
        const move = idx > 0 ? moves[idx - 1] : null;
        const isBlunderOrMistake = move?.quality === 'blunder' || move?.quality === 'mistake';
        const isBrilliant = move?.quality === 'brilliant';
        if (!isBlunderOrMistake && !isBrilliant && idx !== activeIdx) return '';
        const fill = idx === activeIdx ? '#9A6316' : isBrilliant ? '#226E50' : '#A62E28';
        const r = idx === activeIdx ? 4.8 : 3.4;
        return `<circle cx="${getX(idx).toFixed(1)}" cy="${getY(pt.winRateRed).toFixed(1)}" r="${r}" fill="${fill}" stroke="#F8F4EA" stroke-width="1.5"/>`;
      })
      .join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><defs><clipPath id="xq-eg-red"><rect x="${padX}" y="0" width="${innerW}" height="${midY}"/></clipPath><clipPath id="xq-eg-blk"><rect x="${padX}" y="${midY}" width="${innerW}" height="${H - midY}"/></clipPath></defs><line x1="${padX}" y1="${midY}" x2="${W - padX}" y2="${midY}" stroke="rgba(45,40,33,0.18)" stroke-dasharray="4 4" stroke-width="1"/><path d="${areaPath}" fill="#A62E28" fill-opacity="0.18" clip-path="url(#xq-eg-red)"/><path d="${areaPath}" fill="#302B26" fill-opacity="0.22" clip-path="url(#xq-eg-blk)"/><path d="${linePath}" fill="none" stroke="#9A6316" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><line x1="${activeX.toFixed(1)}" y1="${padY - 2}" x2="${activeX.toFixed(1)}" y2="${H - padY + 2}" stroke="#9A6316" stroke-opacity="0.48" stroke-width="1.2"/>${dots}</svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }, [activeIdx, activeX, areaPath, getX, getY, linePath, moves, points]);

  const handleWeappTouchScrub = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (process.env.TARO_ENV !== 'weapp' || points.length === 0) return;
      const touch = e.touches?.[0] || e.changedTouches?.[0];
      const clientX = touch?.clientX;
      if (typeof clientX !== 'number') return;
      Taro.createSelectorQuery()
        .select('#xq-eval-graph')
        .boundingClientRect((rectRes) => {
          const rect = Array.isArray(rectRes) ? rectRes[0] : rectRes;
          if (!rect || rect.width <= 0) return;
          const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
          const targetIdx = Math.round(ratio * (points.length - 1));
          emitSelectWithDetent(targetIdx);
        })
        .exec();
    },
    [emitSelectWithDetent, points.length]
  );

  if (moves.length === 0) {
    return (
      <div className="h-24 flex items-center justify-center text-xs xq-text-muted rounded-xl xq-elevated">
        尚无着法记录，落子或载入棋谱后即可查看胜率走势
      </div>
    );
  }

  return (
    <div className="w-full rounded-xl p-2.5 xq-elevated select-none">
      <div className="flex items-center justify-between text-xs xq-text-muted mb-1 px-0.5">
        <span>局势胜率曲线（拖动快进）</span>
        <span className="font-mono-tabular">
          第 {activePt.ply} 手 · {activePt.winRateRed >= 50 ? `红 ${activePt.winRateRed}%` : `黑 ${100 - activePt.winRateRed}%`}
        </span>
      </div>
      {process.env.TARO_ENV === 'weapp' ? (
        <div
          id="xq-eval-graph"
          className="w-full h-24 touch-none"
          onTouchStart={handleWeappTouchScrub}
          onTouchMove={handleWeappTouchScrub}
        >
          <TaroImage
            src={weappSvgDataUri}
            mode="scaleToFill"
            className="w-full h-24 block"
            style={{ width: '100%', height: '96px' }}
          />
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-24 cursor-ew-resize touch-none"
          onPointerDown={(e) => {
            draggingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            scrubFromEvent(e.currentTarget, e.clientX);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            scrubFromEvent(e.currentTarget, e.clientX);
          }}
          onPointerUp={(e) => {
            if (!draggingRef.current) return;
            draggingRef.current = false;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
          }}
          role="img"
          aria-label="对局胜率走势折线图"
        >
          <defs>
            <clipPath id={redClipId}>
              <rect x={padX} y={0} width={innerW} height={midY} />
            </clipPath>
            <clipPath id={blackClipId}>
              <rect x={padX} y={midY} width={innerW} height={H - midY} />
            </clipPath>
          </defs>
          <line x1={padX} y1={midY} x2={W - padX} y2={midY} stroke="var(--xq-border-strong)" strokeDasharray="4 4" strokeWidth="1" />
          <path d={areaPath} fill="var(--xq-eval-red)" fillOpacity="0.18" clipPath={`url(#${redClipId})`} />
          <path d={areaPath} fill="var(--xq-eval-black)" fillOpacity="0.28" clipPath={`url(#${blackClipId})`} />
          <path d={linePath} fill="none" stroke="var(--xq-accent-gold)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

          {/* 当前手数游标竖丝线 */}
          <line
            x1={activeX}
            y1={padY - 2}
            x2={activeX}
            y2={H - padY + 2}
            stroke="var(--xq-accent-gold)"
            strokeOpacity="0.48"
            strokeWidth="1.2"
          />

          {points.map((pt, idx) => {
            const move = idx > 0 ? moves[idx - 1] : null;
            const isBlunderOrMistake = move?.quality === 'blunder' || move?.quality === 'mistake';
            const isBrilliant = move?.quality === 'brilliant';
            if (!isBlunderOrMistake && !isBrilliant && idx !== activeIdx) return null;
            const fill =
              idx === activeIdx
                ? 'var(--xq-accent-gold)'
                : isBrilliant
                ? 'var(--xq-badge-best)'
                : 'var(--xq-badge-blunder)';
            return (
              <circle
                key={pt.ply}
                cx={getX(idx)}
                cy={getY(pt.winRateRed)}
                r={idx === activeIdx ? 4.8 : 3.4}
                fill={fill}
                stroke="var(--xq-bg-elevated)"
                strokeWidth="1.5"
              />
            );
          })}
        </svg>
      )}
    </div>
  );
});
