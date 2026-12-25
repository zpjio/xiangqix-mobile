import React, { useMemo } from 'react';
import { Award, ChevronRight, Sliders } from 'lucide-react';
import { PIECE_LABELS, type Camp, type ClockPresetId, type HandicapMode, type Piece, type PlayOpponentMode } from '@xiangqix/core';

const PIECE_DISPLAY_RANK: Record<Piece['type'], number> = {
  rook: 6,
  cannon: 5,
  horse: 4,
  advisor: 3,
  elephant: 2,
  pawn: 1,
  general: 0,
};

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function sortCapturedPieces(pieces: Piece[]): Piece[] {
  if (pieces.length <= 1) return pieces;
  return [...pieces].sort((a, b) => PIECE_DISPLAY_RANK[b.type] - PIECE_DISPLAY_RANK[a.type]);
}

export interface PlaySeatBarProps {
  camp: Camp;
  isTopSeat?: boolean;
  name: string;
  clockMs: number;
  clockPreset: ClockPresetId;
  opponentMode: PlayOpponentMode;
  humanCamp: Camp;
  handicap: HandicapMode;
  isActiveTurn: boolean;
  isChecked: boolean;
  isBotThinking: boolean;
  isEndState: boolean;
  isRatedExam: boolean;
  isPromotionTrial: boolean;
  analysisEnabled: boolean;
  isEvaluating: boolean;
  evalScoreCp?: number;
  evalMateIn?: number | null;
  evalWinRateRed?: number;
  hasEvaluation: boolean;
  capturedPieces?: Piece[];
  materialLead?: number;
  openingName?: string | null;
  movesCount?: number;
  onOpenSetup: () => void;
  onOpenMobileAnalysis: () => void;
  onOpenMoveList?: () => void;
  onExitRatedExam: () => void;
}

/**
 * 独立 memo 化的对弈席位条、超薄玩家态势条与嵌入式 2px 胜率细线：
 * 隔离每秒棋钟倒计时与引擎评估变化，避免触发 PlayWorkspace 整棵树无效重绘。
 */
export const PlaySeatBar: React.FC<PlaySeatBarProps> = React.memo(({
  camp,
  isTopSeat = false,
  name,
  clockMs,
  clockPreset,
  opponentMode,
  humanCamp,
  handicap,
  isActiveTurn,
  isChecked,
  isBotThinking,
  isEndState,
  isRatedExam,
  isPromotionTrial,
  analysisEnabled,
  isEvaluating,
  evalScoreCp = 0,
  evalMateIn = null,
  evalWinRateRed = 50,
  hasEvaluation,
  capturedPieces = [],
  materialLead = 0,
  openingName = null,
  movesCount = 0,
  onOpenSetup,
  onOpenMobileAnalysis,
  onOpenMoveList,
  onExitRatedExam,
}) => {
  const isRed = camp === 'red';
  const showClock = clockPreset !== 'none';
  const lowTime = showClock && clockMs <= 10000;
  const isHumanSeat = opponentMode === 'ai' && camp === humanCamp;
  const isOpponentThinking = opponentMode === 'ai' && camp !== humanCamp && isActiveTurn && isBotThinking;
  const showEmbeddedEval = isTopSeat && analysisEnabled;
  const roundNumber = Math.max(1, Math.ceil(movesCount / 2));

  const sortedCaptured = useMemo(() => sortCapturedPieces(capturedPieces), [capturedPieces]);
  const hasMaterialInfo = sortedCaptured.length > 0 || materialLead > 0;

  const renderMaterialStrip = (maxVisible: number) => {
    if (!hasMaterialInfo) return null;
    const shown = sortedCaptured.slice(0, maxVisible);
    const overflow = sortedCaptured.length - shown.length;
    return (
      <span className="inline-flex items-center gap-1 min-w-0 truncate">
        {shown.length > 0 && (
          <span className="inline-flex items-center gap-0.5 font-serif-sc text-xs leading-none">
            {shown.map((p, idx) => (
              <span
                key={`${p.id}-${idx}`}
                className="font-semibold"
                style={{
                  color: p.camp === 'red' ? 'var(--xq-eval-red)' : 'var(--xq-text-secondary)',
                }}
              >
                {PIECE_LABELS[p.camp][p.type]}
              </span>
            ))}
            {overflow > 0 && (
              <span className="text-xs font-mono-tabular xq-text-muted">+{overflow}</span>
            )}
          </span>
        )}
        {materialLead > 0 && (
          <span
            className="text-xs font-mono-tabular font-bold whitespace-nowrap shrink-0"
            style={{ color: 'var(--xq-accent-gold)' }}
          >
            +{materialLead}
          </span>
        )}
      </span>
    );
  };

  // 超薄玩家态势条（人机无限时常规局）：仅 ~30px 高度，不压缩棋盘首屏，同步提供轮次、吃子/子力差、开局名与一键看谱
  if (!isTopSeat && !showClock && opponentMode !== 'local-pvp' && !(isHumanSeat && isPromotionTrial)) {
    return (
      <div className="xq-board-stage px-2.5 sm:px-0">
        <div className="px-1 min-h-[30px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor: isChecked
                  ? 'var(--xq-eval-red)'
                  : isRed
                  ? 'var(--xq-eval-red)'
                  : 'var(--xq-text-primary)',
                boxShadow:
                  isChecked
                    ? '0 0 0 2px rgba(181, 46, 37, 0.28)'
                    : isActiveTurn && !isEndState
                    ? '0 0 0 2px rgba(196, 150, 74, 0.32)'
                    : 'none',
              }}
              aria-hidden="true"
            />
            {isChecked ? (
              <span className="text-xs font-bold whitespace-nowrap shrink-0" style={{ color: 'var(--xq-eval-red)' }}>
                被将军
              </span>
            ) : !isEndState && isActiveTurn ? (
              <span className="text-xs font-semibold whitespace-nowrap shrink-0" style={{ color: 'var(--xq-accent-gold)' }}>
                轮到你
              </span>
            ) : isEndState ? (
              <span className="text-xs font-medium xq-text-muted whitespace-nowrap shrink-0">
                对局已结束
              </span>
            ) : (
              <span className="text-xs font-medium xq-text-muted whitespace-nowrap shrink-0">
                {isRed ? '执红' : '执黑'}
              </span>
            )}

            {hasMaterialInfo ? (
              <>
                <span className="text-xs xq-text-muted shrink-0" aria-hidden="true">·</span>
                {renderMaterialStrip(5)}
              </>
            ) : openingName ? (
              <>
                <span className="text-xs xq-text-muted shrink-0" aria-hidden="true">·</span>
                <span className="text-xs font-serif-sc xq-text-secondary truncate" title={openingName}>
                  {openingName}
                </span>
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {movesCount > 0 ? (
              <>
                {onOpenMoveList && (
                  <button
                    type="button"
                    onClick={onOpenMoveList}
                    aria-label={`查看第 ${roundNumber} 回合棋谱`}
                    className="lg:hidden h-7 px-2 rounded-full xq-btn-secondary text-xs font-mono-tabular font-medium inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap active:scale-[0.97] transition-transform"
                  >
                    <span>第{roundNumber}回合 · 棋谱</span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 xq-text-muted" aria-hidden="true" />
                  </button>
                )}
                <span className="hidden lg:inline text-xs font-mono-tabular xq-text-muted whitespace-nowrap">
                  第 {roundNumber} 回合
                </span>
              </>
            ) : (
              <span className="text-xs xq-text-muted whitespace-nowrap">
                {isRed ? '红方先走' : '执黑后手'}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  const winRed = Math.max(4, Math.min(96, evalWinRateRed));
  const evalScoreText = hasEvaluation
    ? evalMateIn != null
      ? evalMateIn > 0
        ? `红杀${evalMateIn}`
        : `黑杀${Math.abs(evalMateIn)}`
      : evalScoreCp === 0
      ? '均势'
      : `${evalScoreCp > 0 ? '红' : '黑'}${(Math.abs(evalScoreCp) / 100).toFixed(1)}`
    : isEvaluating
    ? '算路'
    : '均势';

  const isClickableTopSeat = isTopSeat && !isRatedExam;
  const handicapShortLabel =
    handicap === 'yield-first'
      ? '让先'
      : handicap === 'left-horse'
      ? '让左马'
      : handicap === 'double-horse'
      ? '让双马'
      : null;

  return (
    <div className="xq-board-stage flex flex-col gap-1 px-2.5 sm:px-0">
      <div className="px-1 py-0.5 flex items-center justify-between gap-2 min-h-[44px]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center font-serif-sc text-xs sm:text-sm font-bold shrink-0 transition-shadow"
            style={{
              backgroundColor: isRed ? 'rgba(181, 46, 37, 0.14)' : 'rgba(42, 46, 54, 0.16)',
              color: isRed ? 'var(--xq-eval-red)' : 'var(--xq-text-primary)',
              border: `1.5px solid ${
                isChecked
                  ? 'var(--xq-eval-red)'
                  : isActiveTurn
                  ? 'var(--xq-accent-gold)'
                  : 'var(--xq-border-subtle)'
              }`,
              boxShadow: isChecked
                ? '0 0 0 2px rgba(181, 46, 37, 0.25)'
                : isActiveTurn
                ? '0 0 0 2px rgba(196, 150, 74, 0.25)'
                : 'none',
            }}
            aria-hidden="true"
          >
            {isRed ? '帅' : '将'}
          </span>

          <div className="flex flex-col min-w-0 leading-tight">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[13px] sm:text-sm font-medium truncate xq-text-primary">
                {opponentMode === 'local-pvp' && isTopSeat ? `${name} · 双人` : name}
              </span>
              {isClickableTopSeat && handicapShortLabel && (
                <span className="text-xs font-medium xq-text-muted whitespace-nowrap shrink-0">
                  · {handicapShortLabel}
                </span>
              )}
              {isChecked ? (
                <span className="text-xs font-bold whitespace-nowrap shrink-0" style={{ color: 'var(--xq-eval-red)' }}>
                  被将军
                </span>
              ) : isOpponentThinking ? (
                <span
                  className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0"
                  style={{ color: 'var(--xq-accent-gold)' }}
                >
                  <span>思考中</span>
                  <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                    <span className="w-1 h-1 rounded-full bg-current xq-thinking-dot" style={{ animationDelay: '0ms' }} />
                    <span className="w-1 h-1 rounded-full bg-current xq-thinking-dot" style={{ animationDelay: '180ms' }} />
                    <span className="w-1 h-1 rounded-full bg-current xq-thinking-dot" style={{ animationDelay: '360ms' }} />
                  </span>
                </span>
              ) : opponentMode === 'local-pvp' && isActiveTurn ? (
                <span className="text-xs font-medium whitespace-nowrap shrink-0" style={{ color: 'var(--xq-accent-gold)' }}>
                  行棋
                </span>
              ) : null}
            </div>

            {hasMaterialInfo ? (
              <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                {renderMaterialStrip(5)}
              </div>
            ) : !isTopSeat && openingName ? (
              <div className="text-xs font-serif-sc xq-text-muted truncate mt-0.5" title={openingName}>
                {openingName}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showEmbeddedEval && (
            <button
              type="button"
              onClick={onOpenMobileAnalysis}
              title="点击查看本地引擎详细局势与着法推荐"
              className="lg:pointer-events-none text-xs font-mono-tabular font-semibold whitespace-nowrap cursor-pointer"
              style={{
                color:
                  evalScoreCp > 60
                    ? 'var(--xq-eval-red)'
                    : evalScoreCp < -60
                    ? 'var(--xq-text-primary)'
                    : 'var(--xq-accent-gold)',
              }}
            >
              {evalScoreText}
            </button>
          )}
          {!isTopSeat && onOpenMoveList && movesCount > 0 && (
            <button
              type="button"
              onClick={onOpenMoveList}
              aria-label={`查看第 ${roundNumber} 回合棋谱`}
              className="lg:hidden h-7 px-2 rounded-full xq-btn-secondary text-xs font-mono-tabular font-medium inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap active:scale-[0.97] transition-transform"
            >
              <span>谱 {movesCount}</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 xq-text-muted" aria-hidden="true" />
            </button>
          )}
          {isHumanSeat && isPromotionTrial && !isRatedExam && (
            <span className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--xq-accent-crimson)' }}>
              晋级赛
            </span>
          )}
          {showClock && (
            <span
              className={`font-mono-tabular text-xs sm:text-sm font-bold px-2 py-0.5 rounded-md border xq-elevated whitespace-nowrap ${
                lowTime && isActiveTurn && !isEndState ? 'xq-clock-urgent' : ''
              }`}
              style={{
                color: lowTime ? 'var(--xq-eval-red)' : isActiveTurn ? 'var(--xq-text-primary)' : 'var(--xq-text-muted)',
                borderColor: lowTime
                  ? 'var(--xq-eval-red)'
                  : isActiveTurn
                  ? 'var(--xq-accent-gold)'
                  : 'var(--xq-border-subtle)',
                ...(lowTime && isActiveTurn && !isEndState
                  ? { backgroundColor: 'var(--xq-crimson-soft-bg)' }
                  : {}),
              }}
            >
              {formatClock(clockMs)}
            </span>
          )}
          {isClickableTopSeat && (
            <button
              type="button"
              onClick={onOpenSetup}
              title="调整对手棋力、模式、让子与棋钟"
              aria-label="打开对局设定"
              className="h-8 px-2.5 rounded-full xq-btn-secondary text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.97] transition-transform"
            >
              <Sliders className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} aria-hidden="true" />
              <span>设定</span>
            </button>
          )}
          {isTopSeat && isRatedExam && (
            isEndState ? (
              <button
                type="button"
                onClick={onExitRatedExam}
                className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              >
                退出评测
              </button>
            ) : (
              <span
                className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0"
                style={{ color: 'var(--xq-accent-gold)' }}
              >
                <Award className="w-3.5 h-3.5 shrink-0" />
                <span>{isPromotionTrial ? '晋级守关' : '正式评测'}</span>
              </span>
            )
          )}
        </div>
      </div>

      {/* 嵌入式 2px 胜率细线（仅分析开启时显现） */}
      {showEmbeddedEval && (
        <div
          onClick={onOpenMobileAnalysis}
          role="presentation"
          className="h-[2px] w-full flex rounded-full overflow-hidden cursor-pointer lg:cursor-default"
          style={{ backgroundColor: 'var(--xq-eval-black)' }}
        >
          <div
            className="h-full transition-[width] duration-300"
            style={{
              width: `${winRed}%`,
              backgroundColor: 'var(--xq-eval-red)',
            }}
          />
        </div>
      )}
    </div>
  );
});
