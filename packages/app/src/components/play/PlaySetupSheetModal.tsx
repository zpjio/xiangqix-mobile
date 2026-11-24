import React from 'react';
import { AI_DIFFICULTY_PROFILES } from '@xiangqix/core/data/rankSystem';
import {
  Camp,
  ClockPresetId,
  DifficultyLevel,
  HandicapMode,
  PlayOpponentMode,
} from '@xiangqix/core';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { SegmentedTabs } from '../ui/SegmentedTabs';

interface PlaySetupSheetModalProps {
  open: boolean;
  onClose: () => void;
  opponentMode: PlayOpponentMode;
  humanCamp: Camp;
  handicap: HandicapMode;
  difficulty: DifficultyLevel;
  clockPreset: ClockPresetId;
  clockPresetLabels: Record<ClockPresetId, { label: string }>;
  onSelectOpponentMode: (mode: PlayOpponentMode) => void;
  onSelectHumanCamp: (camp: Camp) => void;
  onSelectDifficulty: (diff: DifficultyLevel) => void;
  onSelectHandicap: (handicap: HandicapMode) => void;
  onSelectClockPreset: (preset: ClockPresetId) => void;
  onApplyAndStart: () => void;
}

export const PlaySetupSheetModal: React.FC<PlaySetupSheetModalProps> = ({
  open,
  onClose,
  opponentMode,
  humanCamp,
  handicap,
  difficulty,
  clockPreset,
  clockPresetLabels,
  onSelectOpponentMode,
  onSelectHumanCamp,
  onSelectDifficulty,
  onSelectHandicap,
  onSelectClockPreset,
  onApplyAndStart,
}) => {
  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="对局设定"
      closeLabel="关闭对局设定"
    >
      <div className="flex flex-col gap-4">
        <div>
          <div className="text-xs font-semibold xq-text-secondary mb-2">对弈模式</div>
          <SegmentedTabs
            fullWidth
            size="md"
            ariaLabel="对弈模式切换"
            value={opponentMode}
            onChange={(nextMode) => {
              if (nextMode === opponentMode) return;
              onSelectOpponentMode(nextMode);
            }}
            items={[
              { id: 'ai', label: '人机实战' },
              { id: 'local-pvp', label: '双人摆盘' },
            ]}
          />
        </div>

        {opponentMode === 'ai' && (
          <>
            <div>
              <div className="text-xs font-semibold xq-text-secondary mb-2">我方执子</div>
              <div className="grid grid-cols-2 gap-2">
                {(['red', 'black'] as Camp[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onSelectHumanCamp(c)}
                    className={`min-h-[44px] rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      humanCamp === c ? 'xq-btn-primary' : 'xq-btn-secondary'
                    }`}
                  >
                    {c === 'red' ? '执红（先手）' : '执黑（后手）'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold xq-text-secondary mb-2">电脑棋力档位（4 阶）</div>
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {AI_DIFFICULTY_PROFILES.map((profile) => {
                  const active = difficulty === profile.id;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => onSelectDifficulty(profile.id)}
                      className={`min-h-[48px] py-2 px-1.5 rounded-xl text-center cursor-pointer ${
                        active ? 'xq-btn-primary font-semibold' : 'xq-btn-secondary'
                      }`}
                    >
                      <div className="text-xs leading-tight whitespace-nowrap">{profile.name}</div>
                      <div
                        className={`text-[10px] mt-0.5 tabular-nums whitespace-nowrap ${
                          active ? 'opacity-90' : 'xq-text-muted'
                        }`}
                      >
                        {profile.rankHint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        <div>
          <div className="text-xs font-semibold xq-text-secondary mb-2">让子与先手规制</div>
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            {(
              [
                ['none', '分先'],
                ['yield-first', '让先'],
                ['left-horse', '让左马'],
                ['double-horse', '让双马'],
              ] as [HandicapMode, string][]
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelectHandicap(id)}
                className={`min-h-[44px] rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer ${
                  handicap === id ? 'xq-btn-primary font-semibold' : 'xq-btn-secondary'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold xq-text-secondary mb-2">包干加秒棋钟</div>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(clockPresetLabels) as ClockPresetId[]).map((cid) => (
              <button
                key={cid}
                type="button"
                onClick={() => onSelectClockPreset(cid)}
                className={`min-h-[44px] rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer ${
                  clockPreset === cid ? 'xq-btn-primary font-semibold' : 'xq-btn-secondary'
                }`}
              >
                {clockPresetLabels[cid].label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onApplyAndStart}
          className="w-full min-h-[46px] rounded-xl xq-btn-primary text-sm font-semibold cursor-pointer mt-1 whitespace-nowrap"
        >
          应用配置并开始新局
        </button>
      </div>
    </BottomSheetModal>
  );
};
