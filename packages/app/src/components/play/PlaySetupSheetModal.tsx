import React, { useState } from 'react';
import { Award, ChevronDown, ChevronUp, Cpu, RefreshCw } from 'lucide-react';
import { AI_DIFFICULTY_PROFILES, AI_PROFILE_MAP } from '@xiangqix/core/data/rankSystem';
import type { NnueBackendStatus } from '@xiangqix/core/engine';
import {
  Camp,
  ClockPresetId,
  DifficultyLevel,
  HandicapMode,
  PlayOpponentMode,
  RankProfile,
  RankTier,
} from '@xiangqix/core';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { ToggleSwitch } from '../ui/ToggleSwitch';

export interface PlayRankInfo {
  current: RankTier;
  next: RankTier | null;
  progressPct: number;
  pointsToNext: number;
}

interface PlaySetupSheetModalProps {
  open: boolean;
  onClose: () => void;
  opponentMode: PlayOpponentMode;
  humanCamp: Camp;
  handicap: HandicapMode;
  difficulty: DifficultyLevel;
  autoMatchDifficulty: boolean;
  clockPreset: ClockPresetId;
  clockPresetLabels: Record<ClockPresetId, { label: string }>;
  rankProfile: RankProfile;
  currentRankInfo: PlayRankInfo;
  engineLastDepth?: number;
  engineLastNodes?: number;
  engineLastBackend?: 'nnue' | 'wasm-hce' | 'ts';
  nnueStatus?: NnueBackendStatus;
  onRetryNnueLoad?: () => void;
  onSelectOpponentMode: (mode: PlayOpponentMode) => void;
  onSelectHumanCamp: (camp: Camp) => void;
  onSelectDifficulty: (diff: DifficultyLevel) => void;
  onToggleAutoMatchDifficulty: (enabled: boolean) => void;
  onSelectHandicap: (handicap: HandicapMode) => void;
  onSelectClockPreset: (preset: ClockPresetId) => void;
  onStartPromotionTrial: (nextTier: RankTier) => void;
  onApplyAndStart: () => void;
}

const HANDICAP_OPTIONS: readonly [HandicapMode, string][] = [
  ['none', '分先'],
  ['yield-first', '让先'],
  ['left-horse', '让左马'],
  ['double-horse', '让双马'],
];

export const PlaySetupSheetModal: React.FC<PlaySetupSheetModalProps> = ({
  open,
  onClose,
  opponentMode,
  humanCamp,
  handicap,
  difficulty,
  autoMatchDifficulty,
  clockPreset,
  clockPresetLabels,
  rankProfile,
  currentRankInfo,
  engineLastDepth,
  engineLastNodes,
  engineLastBackend,
  nnueStatus,
  onRetryNnueLoad,
  onSelectOpponentMode,
  onSelectHumanCamp,
  onSelectDifficulty,
  onToggleAutoMatchDifficulty,
  onSelectHandicap,
  onSelectClockPreset,
  onStartPromotionTrial,
  onApplyAndStart,
}) => {
  const [showMoreRules, setShowMoreRules] = useState(false);
  const activeProfile = AI_PROFILE_MAP[difficulty] ?? AI_DIFFICULTY_PROFILES[2];
  const isFullStrengthTier = activeProfile.id === 'pro-3';
  const handicapLabel = HANDICAP_OPTIONS.find(([id]) => id === handicap)?.[1] ?? '分先';
  const clockLabel = clockPresetLabels[clockPreset]?.label ?? '不限时';
  const hasCustomRules = handicap !== 'none' || clockPreset !== 'none';
  const resolvedBackend = nnueStatus?.backend ?? engineLastBackend ?? 'ts';
  const isNnueReady = resolvedBackend === 'nnue';
  const isNnueLoading = nnueStatus?.state === 'loading' || (nnueStatus?.state === 'wasm-hce' && resolvedBackend !== 'nnue');
  const formattedNodes =
    typeof engineLastNodes === 'number' && engineLastNodes > 0
      ? engineLastNodes >= 10000
        ? `${(engineLastNodes / 10000).toFixed(1)}万节点`
        : `${engineLastNodes}节点`
      : null;

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="对局设定"
      closeLabel="关闭对局设定"
    >
      <div className="flex flex-col gap-3.5">
        {/* 仅在满足晋级赛条件时展示紧凑单行入口 */}
        {rankProfile.promotionReadyTierId && currentRankInfo.next && (
          <button
            type="button"
            onClick={() => onStartPromotionTrial(currentRankInfo.next!)}
            className="w-full min-h-[40px] px-3 rounded-xl xq-btn-accent text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Award className="w-4 h-4 shrink-0" />
            <span>开启「{currentRankInfo.next.name}」晋级评测</span>
          </button>
        )}

        {/* 对弈模式 + 执子（紧凑两段） */}
        <div className="flex flex-col gap-2.5">
          <div>
            <div className="text-xs font-semibold xq-text-secondary mb-1.5">对弈模式</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['ai', '人机对弈'],
                  ['local-pvp', '双人同屏'],
                ] as [PlayOpponentMode, string][]
              ).map(([modeId, modeLabel]) => (
                <button
                  key={modeId}
                  type="button"
                  aria-pressed={opponentMode === modeId}
                  onClick={() => onSelectOpponentMode(modeId)}
                  className={`min-h-[38px] rounded-xl text-[13px] cursor-pointer whitespace-nowrap transition-colors ${
                    opponentMode === modeId ? 'xq-option-selected font-semibold' : 'xq-btn-secondary font-medium'
                  }`}
                >
                  {modeLabel}
                </button>
              ))}
            </div>
          </div>

          {opponentMode === 'ai' && (
            <div>
              <div className="text-xs font-semibold xq-text-secondary mb-1.5">执子</div>
              <div className="grid grid-cols-2 gap-2">
                {(['red', 'black'] as Camp[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={humanCamp === c}
                    onClick={() => onSelectHumanCamp(c)}
                    className={`min-h-[38px] rounded-xl text-[13px] cursor-pointer whitespace-nowrap ${
                      humanCamp === c ? 'xq-option-selected font-semibold' : 'xq-btn-secondary font-medium'
                    }`}
                  >
                    {c === 'red' ? '执红（先手）' : '执黑（后手）'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 对手棋力（自定义折叠下拉，兼容 H5 与小程序） */}
        {opponentMode === 'ai' && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs font-semibold xq-text-secondary">对手棋力</div>
              <div className="flex items-center gap-2">
                <span className="text-xs xq-text-muted whitespace-nowrap">自动匹配同级</span>
                <ToggleSwitch
                  checked={autoMatchDifficulty}
                  onChange={onToggleAutoMatchDifficulty}
                  ariaLabel="自动匹配当前棋力"
                />
              </div>
            </div>

            <div
              className="rounded-xl xq-surface border overflow-hidden"
              style={{
                borderColor: !autoMatchDifficulty ? 'var(--xq-gold-border)' : 'var(--xq-border-subtle)',
              }}
            >
              <div className="w-full min-h-[48px] px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[13px] font-semibold xq-text-primary">
                      {activeProfile.name}
                    </span>
                    <span
                      className="text-xs font-mono-tabular font-medium"
                      style={{ color: 'var(--xq-accent-gold)' }}
                    >
                      {isFullStrengthTier ? `${activeProfile.elo} · 全力` : activeProfile.elo}
                    </span>
                  </div>
                  <div className="text-xs xq-text-muted truncate">
                    {autoMatchDifficulty
                      ? `${activeProfile.persona}（随段位自动匹配）`
                      : activeProfile.persona}
                  </div>
                </div>
                {autoMatchDifficulty && (
                  <button
                    type="button"
                    onClick={() => onToggleAutoMatchDifficulty(false)}
                    className="min-h-[32px] px-2.5 rounded-lg xq-btn-secondary text-xs font-medium shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    自选棋力
                  </button>
                )}
              </div>

              {!autoMatchDifficulty && (
                <div
                  className="p-2.5 border-t"
                  style={{ borderColor: 'var(--xq-border-subtle)' }}
                >
                  <div className="grid grid-cols-4 gap-1.5">
                    {AI_DIFFICULTY_PROFILES.map((profile) => {
                      const active = difficulty === profile.id;
                      const isPeak = profile.id === 'pro-3';
                      return (
                        <button
                          key={profile.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSelectDifficulty(profile.id)}
                          className={`min-h-[40px] py-1 px-1 rounded-xl text-center cursor-pointer transition-[background-color,border-color,opacity] ${
                            active ? 'xq-option-selected font-semibold' : 'xq-btn-secondary'
                          }`}
                        >
                          <div className="text-[13px] leading-tight whitespace-nowrap">{profile.shortName}</div>
                          <div
                            className={`text-xs mt-0.5 font-mono-tabular whitespace-nowrap ${
                              active ? 'opacity-90' : isPeak ? '' : 'xq-text-muted'
                            }`}
                            style={!active && isPeak ? { color: 'var(--xq-accent-gold)' } : undefined}
                          >
                            {isPeak ? '全力' : profile.elo}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 实时引擎与 NNUE 权重状态条：方便确认当前是否已启用神经网络权重 */}
              <div
                className="px-3 py-2 border-t flex items-center justify-between gap-2 text-xs"
                style={{
                  borderColor: 'var(--xq-border-subtle)',
                  backgroundColor: 'var(--xq-bg-surface)',
                }}
              >
                <div className="min-w-0 flex items-center gap-1.5">
                  <Cpu
                    className="w-3.5 h-3.5 shrink-0"
                    style={{
                      color: isNnueReady
                        ? 'var(--xq-accent-jade)'
                        : isNnueLoading
                          ? 'var(--xq-accent-gold)'
                          : 'var(--xq-text-muted)',
                    }}
                  />
                  <span className="truncate xq-text-secondary">
                    {isNnueReady
                      ? `NNUE 权重就绪（v6_0_small）${
                          engineLastDepth && formattedNodes
                            ? ` · 上步 d${engineLastDepth} / ${formattedNodes}`
                            : ''
                        }`
                      : isNnueLoading
                        ? 'WASM-HCE 运行中 · NNUE 权重加载中'
                        : '当前为内置 TS 引擎（未启用 NNUE 权重）'}
                  </span>
                </div>
                {!isNnueReady && !isNnueLoading && onRetryNnueLoad && (
                  <button
                    type="button"
                    onClick={onRetryNnueLoad}
                    className="min-h-[28px] px-2 rounded-lg xq-btn-secondary text-xs font-medium inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3 shrink-0" />
                    <span>重试</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 低频规则折叠区：让子 + 棋钟 */}
        <div
          className="rounded-xl xq-surface border overflow-hidden"
          style={{
            borderColor: hasCustomRules ? 'var(--xq-gold-border)' : 'var(--xq-border-subtle)',
          }}
        >
          <button
            type="button"
            aria-expanded={showMoreRules}
            onClick={() => setShowMoreRules((v) => !v)}
            className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
          >
            <span className="text-xs font-semibold xq-text-secondary shrink-0">更多规则</span>
            <span className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-xs truncate ${hasCustomRules ? 'font-medium' : 'xq-text-muted'}`}
                style={hasCustomRules ? { color: 'var(--xq-accent-gold)' } : undefined}
              >
                {handicapLabel} · {clockLabel}
              </span>
              {showMoreRules ? (
                <ChevronUp className="w-4 h-4 xq-text-muted shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 xq-text-muted shrink-0" />
              )}
            </span>
          </button>

          {showMoreRules && (
            <div
              className="px-3 pb-3 pt-2.5 border-t flex flex-col gap-3"
              style={{ borderColor: 'var(--xq-border-subtle)' }}
            >
              <div>
                <div className="text-xs font-semibold xq-text-secondary mb-1.5">让子</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {HANDICAP_OPTIONS.map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={handicap === id}
                      onClick={() => onSelectHandicap(id)}
                      className={`min-h-[38px] rounded-xl text-[13px] whitespace-nowrap cursor-pointer ${
                        handicap === id ? 'xq-option-selected font-semibold' : 'xq-btn-secondary font-medium'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold xq-text-secondary mb-1.5">棋钟</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(Object.keys(clockPresetLabels) as ClockPresetId[])
                    .filter((cid) => cid !== 'classical-20-10')
                    .map((cid) => (
                    <button
                      key={cid}
                      type="button"
                      aria-pressed={clockPreset === cid}
                      onClick={() => onSelectClockPreset(cid)}
                      className={`min-h-[38px] rounded-xl text-[13px] whitespace-nowrap cursor-pointer ${
                        clockPreset === cid ? 'xq-option-selected font-semibold' : 'xq-btn-secondary font-medium'
                      }`}
                    >
                      {clockPresetLabels[cid].label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 吸底主操作按钮 */}
        <div
          className="sticky bottom-0 pt-2 pb-0.5 -mx-1 px-1"
          style={{ backgroundColor: 'var(--xq-bg-elevated)' }}
        >
          <button
            type="button"
            onClick={onApplyAndStart}
            className="w-full min-h-[44px] rounded-xl xq-btn-primary text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            开始新局
          </button>
        </div>
      </div>
    </BottomSheetModal>
  );
};
