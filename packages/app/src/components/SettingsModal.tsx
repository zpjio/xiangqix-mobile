import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  Settings,
  Volume2,
} from 'lucide-react';
import {
  getXiangqiTheme,
  resolveXiangqiThemeId,
  themeIdToLegacyCraft,
  XIANGQI_THEME_LIST,
} from '@xiangqix/core/data/xiangqiThemes';
import { APPEARANCE_MODES, getPaletteSwatch, resolveMode } from '@/styles/appearance';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  DEFAULT_PREFS,
  PIECE_LABELS,
  Piece,
  UserPreferences,
  XiangqiThemeId,
} from '@xiangqix/core';
import { stopSpeech, testVoiceAnnouncement, triggerHapticFeedback, unlockAudioContext } from '@/adapters/soundEffects';
import { getMoveTempoMode, MoveTempoMode, setMoveTempoMode } from '@/adapters/sound/moveTempo';
import { getVoiceAnnounceMode, setVoiceAnnounceMode, VoiceAnnounceMode } from '@/adapters/sound/voiceConfig';
import { BottomSheetModal, Button, GroupedCard, SwitchRow } from './ui';

interface SettingsModalProps {
  open: boolean;
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onClose: () => void;
}

const PREVIEW_PIECES: { id: string; piece: Piece }[] = [
  { id: 'r-gen', piece: { id: 'p-r-g', camp: 'red', type: 'general', row: 9, col: 4 } },
  { id: 'r-can', piece: { id: 'p-r-c', camp: 'red', type: 'cannon', row: 7, col: 1 } },
  { id: 'b-roo', piece: { id: 'p-b-r', camp: 'black', type: 'rook', row: 0, col: 0 } },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  prefs,
  onUpdatePrefs,
  onClose,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [subview, setSubview] = useState<'main' | 'appearance'>('main');
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [moveTempo, setMoveTempo] = useState<MoveTempoMode>(() => getMoveTempoMode());
  const [voiceMode, setVoiceMode] = useState<VoiceAnnounceMode>(() => getVoiceAnnounceMode());

  useEffect(() => {
    if (!open) {
      setSubview('main');
      setVoiceFeedback(null);
      setShowIOSGuide(false);
      setConfirmReset(false);
    }
  }, [open]);

  const activeThemeId: XiangqiThemeId = resolveXiangqiThemeId(
    prefs.boardThemeId,
    prefs.boardMaterial,
    prefs.pieceCraft
  );
  const activeTheme = getXiangqiTheme(activeThemeId);
  const activeMode = resolveMode(prefs.theme);
  const activeSwatch = getPaletteSwatch(activeMode, activeThemeId);

  const handleSelectThemeSuite = (nextThemeId: XiangqiThemeId) => {
    const legacy = themeIdToLegacyCraft(nextThemeId);
    onUpdatePrefs({
      themeId: nextThemeId,
      boardThemeId: nextThemeId,
      boardMaterial: legacy.boardMaterial,
      pieceCraft: legacy.pieceCraft,
    });
  };

  const handleTestVoice = () => {
    const res = testVoiceAnnouncement();
    if (!res.status.supported) {
      setVoiceFeedback({
        type: 'warn',
        text: '当前浏览器不支持系统语音播报',
      });
      return;
    }
    if (!res.status.hasChineseVoice && res.status.voiceCount > 0) {
      setVoiceFeedback({
        type: 'warn',
        text: '未检测到中文语音包，请在系统设置安装中文语音',
      });
      return;
    }
    setVoiceFeedback({
      type: 'ok',
      text: '已试听「炮二平五，将军！」',
    });
  };

  const handleResetDefaults = () => {
    onUpdatePrefs({
      theme: DEFAULT_PREFS.theme,
      themeId: DEFAULT_PREFS.themeId,
      boardThemeId: DEFAULT_PREFS.boardThemeId,
      fontScheme: DEFAULT_PREFS.fontScheme,
      boardMaterial: DEFAULT_PREFS.boardMaterial,
      pieceCraft: DEFAULT_PREFS.pieceCraft,
      confirmMove: DEFAULT_PREFS.confirmMove,
      soundEnabled: DEFAULT_PREFS.soundEnabled,
      voiceEnabled: DEFAULT_PREFS.voiceEnabled,
      hapticsEnabled: DEFAULT_PREFS.hapticsEnabled,
      inkEffectsEnabled: DEFAULT_PREFS.inkEffectsEnabled,
      showCoordinates: DEFAULT_PREFS.showCoordinates,
      showThreatArrow: DEFAULT_PREFS.showThreatArrow,
      blunderGuardEnabled: DEFAULT_PREFS.blunderGuardEnabled,
      autoMatchAiDifficulty: DEFAULT_PREFS.autoMatchAiDifficulty,
    });
    setConfirmReset(false);
    setVoiceFeedback(null);
  };

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title={subview === 'appearance' ? '棋具套系与盘面' : '设置'}
      titleIcon={<Settings className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />}
      closeLabel="关闭设置"
      maxWidthClass="sm:max-w-lg"
    >
      {subview === 'appearance' ? (
        <div className="flex flex-col gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSubview('main')}
            className="self-start"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span>返回设置</span>
          </Button>

          {/* 实时雅集棋具微缩预览 */}
          <div
            className={`relative rounded-xl p-2 overflow-hidden border transition-colors duration-200 ${activeTheme.board.frameClass}`}
            aria-label="当前棋具套装预览"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 left-1 w-2.5 h-2.5 border-t-2 border-l-2 ${activeTheme.board.cornerClass}`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 right-1 w-2.5 h-2.5 border-t-2 border-r-2 ${activeTheme.board.cornerClass}`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-1 left-1 w-2.5 h-2.5 border-b-2 border-l-2 ${activeTheme.board.cornerClass}`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-1 right-1 w-2.5 h-2.5 border-b-2 border-r-2 ${activeTheme.board.cornerClass}`}
            />
            <div
              className="relative rounded-md h-[80px] overflow-hidden flex items-center justify-around px-5 shadow-inner"
              style={{
                background: `radial-gradient(circle at 50% 48%, ${activeTheme.board.surfaceStart} 0%, ${activeTheme.board.surfaceMid} 65%, ${activeTheme.board.surfaceEnd} 100%)`,
              }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 xq-board-night-veil"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1/2 h-[1.2px] -translate-y-1/2"
                style={{ backgroundColor: activeTheme.board.inkLine, opacity: 0.6 }}
              />
              {(['20%', '50%', '80%'] as const).map((left) => (
                <span
                  key={left}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-[1.2px] -translate-x-1/2"
                  style={{ left, backgroundColor: activeTheme.board.inkLine, opacity: 0.6 }}
                />
              ))}
              {PREVIEW_PIECES.map((entry) => (
                <div key={entry.id} className="relative z-10 w-12 h-12 shrink-0">
                  <span
                    className={`w-full h-full rounded-full inline-flex items-center justify-center text-2xl border xq-font-serif font-black ${
                      entry.piece.camp === 'red'
                        ? `${activeTheme.piece.redSurfaceClass} ${activeTheme.piece.redCharClass}`
                        : `${activeTheme.piece.blackSurfaceClass} ${activeTheme.piece.blackCharClass}`
                    }`}
                    style={{
                      borderColor:
                        entry.piece.camp === 'red'
                          ? activeTheme.piece.redRingColor
                          : activeTheme.piece.blackRingColor,
                    }}
                  >
                    {PIECE_LABELS[entry.piece.camp][entry.piece.type]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 棋具套系 */}
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <span className="text-xs font-semibold xq-text-secondary">棋具套系</span>
              <span className="text-xs xq-text-muted">界面色调随套系自动配套</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {XIANGQI_THEME_LIST.map((suite) => {
                const active = activeThemeId === suite.id;
                const pageSwatch = getPaletteSwatch(prefs.theme, suite.id);
                return (
                  <button
                    key={suite.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectThemeSuite(suite.id)}
                    className={`p-1.5 rounded-xl text-left flex flex-col gap-1.5 cursor-pointer transition-colors ${
                      active ? 'xq-option-selected' : 'xq-btn-secondary'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="relative w-full h-11 rounded-lg overflow-hidden flex items-center justify-center"
                      style={{ backgroundColor: pageSwatch.canvas }}
                    >
                      <span
                        className="w-[62%] h-7 rounded-[5px] flex items-center justify-center gap-1.5"
                        style={{
                          backgroundColor: suite.preview.boardSwatch,
                          border: `2px solid ${suite.preview.frameSwatch}`,
                        }}
                      >
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{
                            backgroundColor: suite.preview.redPieceSwatch,
                            boxShadow: `inset 0 0 0 1.5px ${suite.piece.redRingColor}`,
                          }}
                        />
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{
                            backgroundColor: suite.preview.blackPieceSwatch,
                            boxShadow: `inset 0 0 0 1.5px ${suite.piece.blackRingColor}`,
                          }}
                        />
                      </span>
                      <span
                        className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: pageSwatch.accent }}
                      />
                    </span>
                    <span className="px-1 pb-0.5 flex flex-col gap-0.5 min-w-0">
                      <span className="text-xs font-semibold whitespace-nowrap">{suite.name}</span>
                      <span className={`text-xs leading-tight truncate ${active ? 'opacity-85' : 'xq-text-muted'}`}>
                        {suite.pieceLabel.split(' · ')[0]}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* 一、外观（精简两行分组，首屏立省 280px） */}
          <GroupedCard title="外观">
            <div className="px-3.5 py-2.5 min-h-[52px] flex items-center justify-between gap-3">
              <span className="text-sm font-medium xq-text-primary">主题明暗</span>
              <div
                role="radiogroup"
                aria-label="主题明暗"
                className="grid grid-cols-2 gap-1 p-1 rounded-xl border"
                style={{
                  backgroundColor: 'var(--xq-bg-surface)',
                  borderColor: 'var(--xq-border-subtle)',
                }}
              >
                {APPEARANCE_MODES.map((m) => {
                  const active = activeMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onUpdatePrefs({ theme: m.id })}
                      className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-[background-color,color,box-shadow] duration-150 ${
                        active ? 'xq-text-primary xq-segment-shadow' : 'xq-text-secondary'
                      }`}
                      style={active ? { backgroundColor: 'var(--xq-bg-elevated)' } : undefined}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSubview('appearance')}
              className="w-full px-3.5 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--xq-bg-hover)] transition-colors"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium xq-text-primary">棋具套系与盘面</div>
                <div className="text-xs xq-text-muted mt-0.5">
                  {activeTheme.pieceLabel.split(' · ')[0]} · 同色系案台联动
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  aria-hidden="true"
                  className="w-5 h-5 rounded-full flex items-center justify-center"
                  style={{
                    backgroundColor: activeSwatch.canvas,
                    boxShadow: 'inset 0 0 0 1px var(--xq-border-strong)',
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: activeTheme.preview.boardSwatch }}
                  />
                </span>
                <span className="text-xs font-medium xq-text-secondary">{activeTheme.name}</span>
                <ChevronRight className="w-4 h-4 xq-text-muted" />
              </div>
            </button>
          </GroupedCard>

          {/* 二、对弈与声音（高频核心项直达首屏） */}
          <section className="flex flex-col gap-2.5">
            <h3 className="text-xs font-semibold xq-text-secondary px-1">对弈与声音</h3>

            <div className="rounded-2xl xq-card p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium xq-text-primary">防误触策略</span>
                <span className="text-xs xq-text-muted">评测局自动关闭</span>
              </div>
              <div
                role="radiogroup"
                aria-label="防误触策略"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl border"
                style={{
                  backgroundColor: 'var(--xq-bg-surface)',
                  borderColor: 'var(--xq-border-subtle)',
                }}
              >
                {(
                  [
                    {
                      id: 'smart',
                      label: '智能防误触',
                      active: !prefs.confirmMove && !!prefs.blunderGuardEnabled,
                      patch: { confirmMove: false, blunderGuardEnabled: true },
                    },
                    {
                      id: 'confirm',
                      label: '两步确认',
                      active: !!prefs.confirmMove,
                      patch: { confirmMove: true, blunderGuardEnabled: false },
                    },
                    {
                      id: 'off',
                      label: '直接落子',
                      active: !prefs.confirmMove && !prefs.blunderGuardEnabled,
                      patch: { confirmMove: false, blunderGuardEnabled: false },
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={opt.active}
                    onClick={() => onUpdatePrefs(opt.patch)}
                    className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-[background-color,color,box-shadow] duration-150 ${
                      opt.active
                        ? 'xq-text-primary xq-segment-shadow'
                        : 'xq-text-secondary hover:text-[var(--xq-text-primary)]'
                    }`}
                    style={opt.active ? { backgroundColor: 'var(--xq-bg-elevated)' } : undefined}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

            </div>

            <GroupedCard>
              <SwitchRow
                label="落子音效"
                checked={prefs.soundEnabled}
                onChange={(next) => onUpdatePrefs({ soundEnabled: next })}
              />
              <SwitchRow
                label="语音唱谱"
                description="播报中文着法"
                checked={prefs.voiceEnabled !== false}
                onChange={(next) => {
                  onUpdatePrefs({ voiceEnabled: next });
                  if (next) {
                    unlockAudioContext();
                  } else {
                    stopSpeech();
                    setVoiceFeedback(null);
                  }
                }}
                trailing={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleTestVoice}
                    title="试听中文着法语音"
                    className="px-2.5"
                  >
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    <span>试听</span>
                  </Button>
                }
                footer={
                  voiceFeedback ? (
                    <div
                      className="mt-2 text-xs leading-snug"
                      style={{
                        color:
                          voiceFeedback.type === 'warn'
                            ? 'var(--xq-accent-amber)'
                            : 'var(--xq-accent-jade)',
                      }}
                    >
                      {voiceFeedback.text}
                    </div>
                  ) : null
                }
              />
              {process.env.TARO_ENV !== 'weapp' && prefs.voiceEnabled && (
                <div className="px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium xq-text-primary">播报范围</div>
                    <div className="text-xs xq-text-muted mt-0.5">先落木后人声，吃子/将军自动抢占</div>
                  </div>
                  <div className="inline-flex rounded-xl p-0.5 xq-surface border shrink-0" style={{ borderColor: 'var(--xq-border-subtle)' }}>
                    {(
                      [
                        { id: 'events', label: '关键事件' },
                        { id: 'full', label: '完整报谱' },
                      ] as const
                    ).map((opt) => {
                      const active = voiceMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            triggerHapticFeedback('select', prefs.hapticsEnabled);
                            setVoiceMode(opt.id);
                            setVoiceAnnounceMode(opt.id);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                            active ? 'xq-option-selected font-semibold' : 'xq-text-muted'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <SwitchRow
                label="震动反馈"
                description="走子、吃子与将军轻震"
                checked={prefs.hapticsEnabled}
                onChange={(next) => onUpdatePrefs({ hapticsEnabled: next })}
              />
            </GroupedCard>
          </section>

          {/* 三、盘面与高级 */}
          <section className="flex flex-col gap-2.5">
            <h3 className="text-xs font-semibold xq-text-secondary px-1">盘面与高级</h3>
            <GroupedCard>
              <SwitchRow
                label="棋盘坐标"
                description="显示红黑路数"
                checked={prefs.showCoordinates}
                onChange={(next) => onUpdatePrefs({ showCoordinates: next })}
              />
              {process.env.TARO_ENV !== 'weapp' && (
                <div className="px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium xq-text-primary">走子节奏</div>
                    <div className="text-xs xq-text-muted mt-0.5">调节棋子滑行与落木声震节律</div>
                  </div>
                  <div className="inline-flex rounded-xl p-0.5 xq-surface border shrink-0" style={{ borderColor: 'var(--xq-border-subtle)' }}>
                    {(
                      [
                        { id: 'immersive', label: '沉浸' },
                        { id: 'standard', label: '标准' },
                        { id: 'fast', label: '极速' },
                      ] as const
                    ).map((opt) => {
                      const active = moveTempo === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            triggerHapticFeedback('select', prefs.hapticsEnabled);
                            setMoveTempo(opt.id);
                            setMoveTempoMode(opt.id);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                            active ? 'xq-option-selected font-semibold' : 'xq-text-muted'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </GroupedCard>

            {!isInstalled && (isInstallable || isIOS) && (
              <div>
                {isInstallable ? (
                  <Button variant="primary" fullWidth onClick={install} className="min-h-[46px] text-sm">
                    <Download className="w-4 h-4" />
                    <span>安装「象棋X」至手机桌面</span>
                  </Button>
                ) : (
                  <div className="flex flex-col gap-2">
                    <Button
                      variant="secondary"
                      fullWidth
                      onClick={() => setShowIOSGuide((v) => !v)}
                      className="min-h-[46px] text-sm font-semibold"
                    >
                      <Download className="w-4 h-4" />
                      <span>添加到 iPhone / iPad 主屏幕</span>
                    </Button>
                    {showIOSGuide && (
                      <div className="p-3 rounded-xl text-xs xq-text-secondary xq-surface leading-relaxed">
                        1. 点击 Safari 底部工具栏的「分享」按钮。<br />
                        2. 选择「添加到主屏幕」，即可全屏使用。
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 底部恢复默认设置 */}
          <div
            className="pt-3 border-t flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--xq-border-subtle)' }}
          >
            {confirmReset ? (
              <>
                <span className="text-xs xq-text-secondary">仅重置界面与交互偏好</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button variant="secondary" size="sm" onClick={() => setConfirmReset(false)}>
                    取消
                  </Button>
                  <Button variant="primary" size="sm" onClick={handleResetDefaults}>
                    确认恢复
                  </Button>
                </div>
              </>
            ) : (
              <>
                <span className="text-xs xq-text-muted">更改即时生效</span>
                <Button variant="ghost" onClick={() => setConfirmReset(true)}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>恢复默认设置</span>
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </BottomSheetModal>
  );
};
