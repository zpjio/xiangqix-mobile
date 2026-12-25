import React from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  ChevronLeft,
  Swords,
  User,
} from 'lucide-react';
import { AppTheme, MobileTab, SyncStatus, XiangqiThemeId } from '@xiangqix/core';
import { getTaroSystemSafeInsets } from '@/adapters/taroAdapter';
import { getAppearanceClassName, getPaletteSwatch, resolveMode } from '@/styles/appearance';
import { syncNativeSystemBars } from '@/adapters/platformBridge';
import { triggerHapticFeedback } from '@/adapters/sound/haptics';

export type ShellNavTab = MobileTab | 'mine';

interface NavigationShellProps {
  activeTab: ShellNavTab;
  theme: AppTheme;
  suite?: XiangqiThemeId;
  isOnline: boolean;
  isLoggedIn: boolean;
  nickname?: string;
  sealChar?: string;
  rankShortName?: string;
  syncStatus?: SyncStatus;
  showCheckInDot?: boolean;
  hapticsEnabled?: boolean;
  topContextLabel?: string;
  topActionSlot?: React.ReactNode;
  /** 移动端沉浸式棋盘舞台模式：隐藏 52px 全局底栏、移除主区左右留白并切换顶栏左侧为返回来源页/首页 */
  immersive?: boolean;
  /** 移动端隐藏全局顶栏（由训练器单行顶栏直接承接返回与进度，消除双顶栏 48px 冗余） */
  hideMobileHeader?: boolean;
  returnTab?: ShellNavTab | null;
  onReturnBack?: () => void;
  onChangeTab: (tab: ShellNavTab) => void;
  onPrefetchTab?: (tab: MobileTab) => void;
  onOpenAccount: () => void;
  children: React.ReactNode;
}

const TABS: {
  id: ShellNavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: string | number }>;
}[] = [
  { id: 'challenge', label: '练棋', shortLabel: '练棋', icon: Award },
  { id: 'play', label: '对弈', shortLabel: '对弈', icon: Swords },
  { id: 'opening', label: '复盘', shortLabel: '复盘', icon: BookOpen },
  { id: 'mine', label: '我的', shortLabel: '我的', icon: User },
];

const RETURN_TAB_LABEL: Record<ShellNavTab, string> = {
  challenge: '首页',
  play: '对弈',
  opening: '复盘',
  studio: '摆盘',
  mine: '我的',
};

const IS_WEAPP = process.env.TARO_ENV === 'weapp';

export const NavigationShell: React.FC<NavigationShellProps> = React.memo(({
  activeTab,
  theme,
  suite,
  isOnline,
  isLoggedIn,
  nickname,
  sealChar,
  rankShortName,
  syncStatus = 'idle',
  showCheckInDot = false,
  hapticsEnabled = true,
  topContextLabel,
  topActionSlot,
  immersive = false,
  hideMobileHeader = false,
  returnTab = null,
  onReturnBack,
  onChangeTab,
  onPrefetchTab,
  onOpenAccount,
  children,
}) => {
  const insets = getTaroSystemSafeInsets();

  React.useEffect(() => {
    if (IS_WEAPP) return;
    const mode = resolveMode(theme);
    const swatch = getPaletteSwatch(mode, suite);
    syncNativeSystemBars(mode, swatch.canvas);
  }, [theme, suite]);

  const hasReturnTab = Boolean(returnTab && returnTab !== activeTab);
  const showMobileBackButton = immersive && (activeTab !== 'challenge' || hasReturnTab);

  const rootInsetStyle = React.useMemo<React.CSSProperties | undefined>(() => {
    if (IS_WEAPP) {
      return {
        ['--xq-capsule-right-inset' as string]: `${insets.capsuleRightInsetPx}px`,
        ['--xq-status-bar-top' as string]: `${insets.statusBarTopPx}px`,
        ['--xq-safe-bottom' as string]: `${insets.safeBottomPx}px`,
      };
    }
    // 非小程序端仅在查询参数显式提供 > 0 值时才覆写，避免以 0px 遮盖鸿蒙 Index.ets 注入至 html 根节点的系统安全区变量
    const patch: Record<string, string> = {};
    if (insets.capsuleRightInsetPx > 0) patch['--xq-capsule-right-inset'] = `${insets.capsuleRightInsetPx}px`;
    if (insets.statusBarTopPx > 0) patch['--xq-status-bar-top'] = `${insets.statusBarTopPx}px`;
    if (insets.safeBottomPx > 0) patch['--xq-safe-bottom'] = `${insets.safeBottomPx}px`;
    return Object.keys(patch).length > 0 ? (patch as React.CSSProperties) : undefined;
  }, [insets.capsuleRightInsetPx, insets.statusBarTopPx, insets.safeBottomPx]);

  return (
    <div
      className={`xq-root ${getAppearanceClassName(theme, suite)}${
        insets.isLowEndDevice ? ' xq-perf-low' : ''
      } min-h-dvh flex flex-col xq-canvas ${
        IS_WEAPP ? 'w-full max-w-full' : 'overflow-x-clip'
      }`}
      style={rootInsetStyle}
    >
      {/* 极简顶栏：沉浸页左侧返回来源页 · 居中/左对齐纯标题 · 右侧仅留情境轻按钮（设置与个人中心统一收归右下角「我的」） */}
      <header
        className={
          `${hideMobileHeader ? 'hidden lg:block ' : ''}${
            IS_WEAPP
              ? `fixed top-0 left-0 right-0 z-40 pt-safe ${immersive ? 'border-b' : 'lg:border-b'} select-none xq-shell-header xq-weapp-glass`
              : `sticky top-0 z-40 pt-safe ${immersive ? 'border-b' : 'lg:border-b'} backdrop-blur-md select-none shrink-0 xq-shell-header`
          }`
        }
        style={{
          backgroundColor: IS_WEAPP ? 'var(--xq-bg-surface)' : 'var(--xq-bg-glass)',
          borderColor: 'var(--xq-border-subtle)',
        }}
      >
        <div
          className="relative max-w-6xl mx-auto h-12 sm:h-[50px] pl-3 sm:pl-6 pr-3 sm:pr-6 flex items-center justify-between gap-2 sm:gap-8"
          style={{
            ...(IS_WEAPP ? { height: '48px' } : {}),
            paddingRight: 'max(0.75rem, calc(0.5rem + var(--xq-capsule-right-inset, 0px)))',
          }}
        >
          {/* 左：移动端仅在沉浸式棋盘页显示返回来源页/首页；桌面端显示个人印章快捷入口 */}
          {showMobileBackButton && (() => {
            const backTarget = hasReturnTab && returnTab ? returnTab : 'challenge';
            const backLabel = backTarget === 'challenge'
              ? '首页'
              : `返回${RETURN_TAB_LABEL[backTarget] ?? '上页'}`;
            return (
              <button
                type="button"
                onClick={() => {
                  triggerHapticFeedback('select', hapticsEnabled);
                  if (hasReturnTab && onReturnBack) {
                    onReturnBack();
                  } else {
                    onChangeTab('challenge');
                  }
                }}
                aria-label={backTarget === 'challenge' ? '返回练棋首页' : backLabel}
                title={backTarget === 'challenge' ? '返回练棋首页' : backLabel}
                className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 px-2 rounded-xl flex items-center gap-0.5 text-[15px] font-medium xq-text-primary whitespace-nowrap shrink-0 cursor-pointer hover:bg-[var(--xq-bg-hover)]/60 active:scale-[0.97] transition-[background-color,transform] duration-150"
              >
                <ChevronLeft className="w-5 h-5 shrink-0" strokeWidth={2.2} />
                <span>{backLabel}</span>
              </button>
            );
          })()}

          <button
            type="button"
            onClick={onOpenAccount}
            aria-label={isLoggedIn ? `我的（${nickname || '棋友'}）` : '打开我的'}
            title="我的"
            className="hidden lg:flex min-h-[44px] min-w-[44px] pr-2 rounded-xl items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer hover:bg-[var(--xq-bg-hover)]/60 active:scale-[0.97] transition-[background-color,transform] duration-150"
          >
            {isLoggedIn ? (
              <span
                className="relative w-8 h-8 rounded-full inline-flex items-center justify-center text-xs font-serif-sc font-bold shrink-0"
                style={{
                  backgroundColor: 'var(--xq-eval-red)',
                  color: 'var(--xq-text-on-accent)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
                }}
              >
                {sealChar || '棋'}
                {showCheckInDot && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: 'var(--xq-accent-crimson)',
                      border: '1.5px solid var(--xq-bg-surface)',
                    }}
                  />
                )}
              </span>
            ) : (
              <span
                className="relative w-8 h-8 rounded-full border inline-flex items-center justify-center shrink-0 xq-elevated"
                style={{ borderColor: 'var(--xq-border-strong)' }}
              >
                <User className="w-4 h-4 xq-text-secondary" />
                {showCheckInDot && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: 'var(--xq-accent-crimson)',
                      border: '1.5px solid var(--xq-bg-surface)',
                    }}
                  />
                )}
              </span>
            )}
            <span className="flex flex-col items-start leading-none min-w-0">
              {isLoggedIn && (
                <span className="text-xs font-semibold xq-text-primary max-w-[88px] truncate">
                  {nickname || '棋友'}
                </span>
              )}
              {rankShortName && (
                <span
                  className="font-mono-tabular whitespace-nowrap text-xs mt-0.5 font-semibold"
                  style={{ color: 'var(--xq-accent-gold)' }}
                >
                  {rankShortName}
                </span>
              )}
            </span>
            {syncStatus === 'conflict' && (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--xq-radar-warn)' }} />
            )}
          </button>

          {/* 中/左：一级非沉浸页（练棋/我的）左对齐大标题更贴合原生 iOS/Android 观感；沉浸页居中避让左侧返回键；小程序始终左对齐避让胶囊 */}
          <div
            className={`lg:hidden min-w-0 flex items-center ${
              IS_WEAPP || !immersive
                ? 'flex-1 justify-start px-1'
                : 'absolute left-1/2 -translate-x-1/2 max-w-[46vw] justify-center'
            }`}
          >
            {topContextLabel && (
              <span
                className={`block truncate tracking-tight xq-text-primary ${
                  !immersive && !IS_WEAPP
                    ? 'text-[19px] font-bold'
                    : 'text-[16px] font-semibold'
                }`}
              >
                {topContextLabel}
              </span>
            )}
          </div>

          <nav className="hidden lg:flex items-center gap-8 text-[14px] font-medium" aria-label="主功能导航">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onPointerEnter={() => {
                    if (t.id !== 'mine') onPrefetchTab?.(t.id);
                  }}
                  onClick={() => onChangeTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative h-[50px] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                    active
                      ? 'text-[var(--xq-text-primary)] font-semibold'
                      : 'xq-text-muted hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.id === 'mine' && showCheckInDot && (
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--xq-accent-crimson)' }}
                    />
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-0 h-[2px] rounded-full"
                      style={{ backgroundColor: 'var(--xq-accent-gold)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* 右：仅保留当前页情境轻按钮（如首页未签到领积分 / 桌面端电脑续拆），撤除全局设置齿轮 */}
          <div className="ml-auto lg:ml-0 flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="hidden min-[390px]:inline text-xs font-medium xq-text-muted whitespace-nowrap mr-0.5">
                离线
              </span>
            )}

            {topActionSlot}
          </div>
        </div>
      </header>

      {/* 主内容区（沉浸式棋盘页移动端采用 100vw 全宽无侧边距，并释放底部 TabBar 54px 空间） */}
      <main
        className={`flex-1 w-full max-w-6xl mx-auto flex flex-col ${
          immersive
            ? `px-0 sm:px-6 ${hideMobileHeader ? 'pt-safe lg:pt-4' : 'pt-2.5 sm:pt-4'} pb-[max(0.5rem,env(safe-area-inset-bottom,0px),var(--xq-safe-bottom,0px))] lg:pb-8`
            : 'px-3 sm:px-6 pt-3 sm:pt-4 pb-[calc(3.95rem+max(env(safe-area-inset-bottom,0px),var(--xq-safe-bottom,0px)))] lg:pb-8'
        }`}
        style={
          IS_WEAPP
            ? {
                paddingTop: hideMobileHeader
                  ? 'calc(6px + var(--xq-status-bar-top, 0px))'
                  : immersive
                  ? 'calc(60px + var(--xq-status-bar-top, 0px))'
                  : 'calc(62px + var(--xq-status-bar-top, 0px))',
                paddingBottom: immersive
                  ? 'calc(8px + var(--xq-safe-bottom, 0px))'
                  : 'calc(68px + var(--xq-safe-bottom, 0px))',
              }
            : undefined
        }
      >
        {children}
      </main>

      {/* 移动端固定 4 项底部导航栏：练棋 · 对弈 · 复盘 · 我的（沉浸式棋盘页隐藏） */}
      {!immersive && (
        <nav
          className={
            IS_WEAPP
              ? 'lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t pb-safe xq-weapp-glass'
              : 'lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-md pb-safe'
          }
          style={{
            backgroundColor: IS_WEAPP ? 'var(--xq-bg-surface)' : 'var(--xq-bg-glass)',
            borderColor: 'var(--xq-border-subtle)',
          }}
          aria-label="移动端底部导航"
        >
          <div className="grid grid-cols-4 h-[54px] items-stretch max-w-lg mx-auto px-1">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              const showMineDot = t.id === 'mine' && (showCheckInDot || syncStatus === 'conflict');
              return (
                <button
                  key={t.id}
                  type="button"
                  onPointerEnter={() => {
                    if (t.id !== 'mine') onPrefetchTab?.(t.id);
                  }}
                  onTouchStart={() => {
                    if (t.id !== 'mine') onPrefetchTab?.(t.id);
                  }}
                  onClick={() => {
                    triggerHapticFeedback('select', hapticsEnabled);
                    if (active) {
                      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                      return;
                    }
                    onChangeTab(t.id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className="relative flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-[color,transform] duration-150 active:scale-[0.95]"
                  style={{ color: active ? 'var(--xq-accent-gold)' : 'var(--xq-text-muted)' }}
                >
                  <span
                    className="relative inline-flex items-center justify-center px-3.5 py-0.5 rounded-full transition-colors duration-150"
                    style={active ? { backgroundColor: 'var(--xq-selection-bg)' } : undefined}
                  >
                    <Icon className="w-[20px] h-[20px]" strokeWidth={active ? 2.2 : 1.75} />
                    {showMineDot && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 right-2 w-2 h-2 rounded-full"
                        style={{
                          backgroundColor:
                            syncStatus === 'conflict'
                              ? 'var(--xq-radar-warn)'
                              : 'var(--xq-accent-crimson)',
                          border: '1.5px solid var(--xq-bg-surface)',
                        }}
                      />
                    )}
                  </span>
                  <span className={`text-xs leading-none whitespace-nowrap ${active ? 'font-semibold' : 'font-medium'}`}>
                    {t.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
});
