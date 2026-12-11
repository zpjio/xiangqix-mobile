import React, { useEffect, useState } from 'react';
import {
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
  Piece,
  UserPreferences,
  XiangqiThemeId,
} from '@xiangqix/core';
import { stopSpeech, testVoiceAnnouncement, unlockAudioContext } from '@/adapters/soundEffects';
import { DEFAULT_PREFS } from '@xiangqix/core';
import { BottomSheetModal, SwitchRow } from './ui';
import { PIECE_LABELS } from '@xiangqix/core';
import { EngineStatusBadge } from './EngineStatusBadge';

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
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!open) {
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
        text: '未检测到中文语音包，如无声请在系统设置安装中文语音',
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
      title="设置"
      titleIcon={<Settings className="w-4 h-4 shrink-0" style={{ color: 'var(--xq-accent-gold)' }} />}
      closeLabel="关闭设置"
      maxWidthClass="sm:max-w-lg"
    >
      <div className="flex flex-col gap-5">
        {/* 一、外观与雅集棋具 */}
        <section className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold xq-text-secondary">外观</h3>
            <span className="text-[11px] xq-text-muted">{activeTheme.name}</span>
          </div>

          {/* 实时雅集棋具微缩预览（使用与主棋盘完全一致的外框、渐层、线条与字体） */}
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
              className="relative rounded-md h-[76px] overflow-hidden flex items-center justify-around px-5 shadow-inner"
              style={{
                background: `radial-gradient(circle at 50% 48%, ${activeTheme.board.surfaceStart} 0%, ${activeTheme.board.surfaceMid} 65%, ${activeTheme.board.surfaceEnd} 100%)`,
              }}
            >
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
                      borderColor: entry.piece.camp === 'red' ? activeTheme.piece.redRingColor : activeTheme.piece.blackRingColor,
                    }}
                  >
                    {PIECE_LABELS[entry.piece.camp][entry.piece.type]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 棋具套系：决定整套界面的色温与强调色（Design Spec v2 · 套系定色相） */}
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <span className="text-xs font-medium xq-text-muted">棋具套系</span>
              <span className="text-[11px] xq-text-muted">界面色调随套系自动配套</span>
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
                    {/* 缩略「案台 + 棋盘 + 棋子」：一眼看出页面与棋具的配套关系 */}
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
                          style={{ backgroundColor: suite.preview.redPieceSwatch, boxShadow: `inset 0 0 0 1.5px ${suite.piece.redRingColor}` }}
                        />
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: suite.preview.blackPieceSwatch, boxShadow: `inset 0 0 0 1.5px ${suite.piece.blackRingColor}` }}
                        />
                      </span>
                      <span
                        className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: pageSwatch.accent }}
                      />
                    </span>
                    <span className="px-1 pb-0.5 flex flex-col gap-0.5 min-w-0">
                      <span className="text-[13px] font-semibold whitespace-nowrap">{suite.name}</span>
                      <span className={`text-[11px] leading-tight truncate ${active ? 'opacity-85' : 'xq-text-muted'}`}>
                        {suite.pieceLabel.split(' · ')[0]}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 明暗：只决定亮度，色相交给套系 */}
          <div>
            <div className="text-xs font-medium xq-text-muted mb-2">明暗</div>
            <div className="grid grid-cols-2 gap-2">
              {APPEARANCE_MODES.map((m) => {
                const active = resolveMode(prefs.theme) === m.id;
                const swatch = getPaletteSwatch(m.id, activeThemeId);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdatePrefs({ theme: m.id })}
                    className={`min-h-[52px] px-3 py-2 rounded-xl text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                      active ? 'xq-option-selected' : 'xq-btn-secondary'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: swatch.canvas, boxShadow: 'inset 0 0 0 1px var(--xq-border-strong)' }}
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: swatch.accent }} />
                    </span>
                    <span className="flex flex-col min-w-0">
                      <span className="text-[13px] font-semibold whitespace-nowrap">{m.label}</span>
                      <span className={`text-[11px] truncate ${active ? 'opacity-85' : 'xq-text-muted'}`}>{m.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 二、对弈与盘面交互 */}
        <section className="flex flex-col gap-2.5">
          <h3 className="text-xs font-semibold xq-text-secondary">对弈与盘面</h3>

          {/* 智能防误触策略：三档直选 */}
          <div className="rounded-2xl xq-card p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold xq-text-primary">防误触策略</span>
              <span className="text-[11px] xq-text-muted">评测局自动关闭</span>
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
                  className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-all duration-150 ${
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
            <p className="text-[11.5px] leading-relaxed xq-text-muted">
              {prefs.confirmMove
                ? '每步先预览落点再点一次确认，最适合极小屏严谨慢棋。'
                : prefs.blunderGuardEnabled
                ? '推荐：常规步零延迟直落；大子白送或将帅险招时在盘下弹出轻量确认并标出威胁箭头。'
                : '关闭所有落子前拦截，点击后即刻落子。'}
            </p>
          </div>

          <div className="flex flex-col divide-y rounded-2xl xq-card">
            <SwitchRow
              label="显示棋盘坐标"
              description="盘边标注红方九~一、黑方 1~9"
              checked={prefs.showCoordinates}
              onChange={(next) => onUpdatePrefs({ showCoordinates: next })}
            />
            <SwitchRow
              label="分析时标注威胁箭头"
              description="拆棋时虚线标出对手直接威胁"
              checked={prefs.showThreatArrow}
              onChange={(next) => onUpdatePrefs({ showThreatArrow: next })}
            />
            <SwitchRow
              label="对弈与特训战局特效"
              description="吃子朱印、将军微震与落子尘粒（复盘摆局保持轻动效）"
              checked={prefs.inkEffectsEnabled !== false}
              onChange={(next) => onUpdatePrefs({ inkEffectsEnabled: next })}
            />
          </div>
        </section>

        {/* 三、声音与触感 */}
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold xq-text-secondary">声音与触感</h3>
          <div className="flex flex-col divide-y rounded-2xl xq-card">
            <SwitchRow
              label="立体声落子与战局音效"
              description="空间木纹声像、提子微响及金石战局和鸣"
              checked={prefs.soundEnabled}
              onChange={(next) => onUpdatePrefs({ soundEnabled: next })}
            />
            <SwitchRow
              label="语音唱谱"
              description="落子自动播报中文着法"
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
                <button
                  type="button"
                  onClick={handleTestVoice}
                  className="inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded-lg text-xs font-medium whitespace-nowrap xq-btn-secondary cursor-pointer"
                  title="试听中文着法语音"
                >
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  <span>试听</span>
                </button>
              }
              footer={
                voiceFeedback ? (
                  <div
                    className="mt-2 text-[11.5px] leading-snug"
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
            <SwitchRow
              label="震动反馈"
              description="走子、吃子与将军轻震提示"
              checked={prefs.hapticsEnabled}
              onChange={(next) => onUpdatePrefs({ hapticsEnabled: next })}
            />
          </div>
        </section>

        {/* PWA 安装引导 */}
        {!isInstalled && (isInstallable || isIOS) && (
          <div>
            {isInstallable ? (
              <button
                type="button"
                onClick={install}
                className="w-full min-h-[46px] rounded-xl xq-btn-engine-on text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>安装「象棋X」至手机桌面</span>
              </button>
            ) : (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setShowIOSGuide((v) => !v)}
                  className="w-full min-h-[46px] rounded-xl xq-btn-secondary text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>添加到 iPhone / iPad 主屏幕</span>
                </button>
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

        {/* 本地引擎与 NNUE 权重状态 */}
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold xq-text-secondary">本地棋力引擎</h3>
          <EngineStatusBadge variant="card" />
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
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[38px] px-3 rounded-lg xq-btn-secondary text-xs cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="min-h-[38px] px-3 rounded-lg xq-btn-primary text-xs font-semibold cursor-pointer"
                >
                  确认恢复
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="text-[11.5px] xq-text-muted">更改即时生效</span>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium xq-text-secondary hover:text-[var(--xq-text-primary)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>恢复默认设置</span>
              </button>
            </>
          )}
        </div>
      </div>
    </BottomSheetModal>
  );
};
