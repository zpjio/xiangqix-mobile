import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  PenTool,
  Settings,
  Swords,
  User,
} from 'lucide-react';
import { AppTheme, MobileTab, SyncStatus, XiangqiThemeId } from '@xiangqix/core';
import { getTaroSystemSafeInsets } from '@/adapters/taroAdapter';
import { getAppearanceClassName } from '@/styles/appearance';
import { decrementOpenModalCount, incrementOpenModalCount } from '@/store/appStore';

interface NavigationShellProps {
  activeTab: MobileTab;
  theme: AppTheme;
  suite?: XiangqiThemeId;
  isOnline: boolean;
  isLoggedIn: boolean;
  nickname?: string;
  sealChar?: string;
  rankShortName?: string;
  syncStatus?: SyncStatus;
  showCheckInDot?: boolean;
  topContextLabel?: string;
  topActionSlot?: React.ReactNode;
  /** 移动端沉浸式棋盘舞台模式：隐藏 52px 全局底栏、移除主区左右留白并切换顶栏左侧为返回来源页/首页 */
  immersive?: boolean;
  /** 移动端隐藏全局顶栏（由训练器单行顶栏直接承接返回与进度，消除双顶栏 48px 冗余） */
  hideMobileHeader?: boolean;
  returnTab?: MobileTab | null;
  onReturnBack?: () => void;
  onChangeTab: (tab: MobileTab) => void;
  onPrefetchTab?: (tab: MobileTab) => void;
  onOpenSettings: () => void;
  onOpenAccount: () => void;
  children: React.ReactNode;
}

const TABS: {
  id: MobileTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: string | number }>;
}[] = [
  { id: 'challenge', label: '练棋', shortLabel: '练棋', icon: Award },
  { id: 'play', label: '对弈', shortLabel: '对弈', icon: Swords },
  { id: 'opening', label: '复盘', shortLabel: '复盘', icon: BookOpen },
  { id: 'studio', label: '摆谱', shortLabel: '摆谱', icon: PenTool },
];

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
  topContextLabel,
  topActionSlot,
  immersive = false,
  hideMobileHeader = false,
  returnTab = null,
  onReturnBack,
  onChangeTab,
  onPrefetchTab,
  onOpenSettings,
  onOpenAccount,
  children,
}) => {
  const insets = getTaroSystemSafeInsets();
  const [switcherOpen, setSwitcherOpen] = useState(false);

  useEffect(() => {
    setSwitcherOpen(false);
  }, [activeTab, immersive]);

  useEffect(() => {
    if (!immersive || !switcherOpen) return;
    incrementOpenModalCount();
    return () => {
      decrementOpenModalCount();
    };
  }, [immersive, switcherOpen]);

  useEffect(() => {
    if (!switcherOpen || IS_WEAPP || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [switcherOpen]);

  const handleQuickSwitch = (tab: MobileTab) => {
    setSwitcherOpen(false);
    if (tab !== activeTab) {
      onChangeTab(tab);
    }
  };

  const hasReturnTab = Boolean(returnTab && returnTab !== activeTab);
  const showMobileBackButton = immersive && (activeTab !== 'challenge' || hasReturnTab);

  return (
    <div
      className={`xq-root ${getAppearanceClassName(theme, suite)}${
        insets.isLowEndDevice ? ' xq-perf-low' : ''
      } min-h-dvh flex flex-col xq-canvas ${
        IS_WEAPP ? 'w-full max-w-full' : 'overflow-x-clip'
      }`}
      style={{
        ['--xq-capsule-right-inset' as string]: `${insets.capsuleRightInsetPx}px`,
        ['--xq-status-bar-top' as string]: `${insets.statusBarTopPx}px`,
        ['--xq-safe-bottom' as string]: `${insets.safeBottomPx}px`,
      }}
    >
      {/* 极简成熟顶栏：左个人头像/返回来源页 · 中导航/可点快切页名 · 右情境轻按钮 + 小齿轮设置 */}
      <header
        className={
          `${hideMobileHeader ? 'hidden lg:block ' : ''}${
            IS_WEAPP
              ? 'fixed top-0 left-0 right-0 z-40 pt-safe border-b select-none xq-shell-header xq-weapp-glass'
              : 'sticky top-0 z-40 pt-safe border-b backdrop-blur-md select-none shrink-0 xq-shell-header'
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
          {/* 左：沉浸式棋盘页移动端优先返回来源页，其余场景显示个人中心头像入口 */}
          {showMobileBackButton && (() => {
            const backTarget = hasReturnTab && returnTab ? returnTab : 'challenge';
            const backLabel = backTarget === 'challenge'
              ? '首页'
              : `返回${TABS.find((t) => t.id === backTarget)?.shortLabel ?? '上页'}`;
            return (
              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen(false);
                  if (hasReturnTab && onReturnBack) {
                    onReturnBack();
                  } else {
                    onChangeTab('challenge');
                  }
                }}
                aria-label={backTarget === 'challenge' ? '返回练棋首页' : backLabel}
                title={backTarget === 'challenge' ? '返回练棋首页' : backLabel}
                className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 px-2 rounded-xl flex items-center gap-0.5 text-[13px] font-semibold xq-text-primary whitespace-nowrap shrink-0 cursor-pointer hover:bg-[var(--xq-bg-hover)]/60 active:scale-[0.97] transition-[background-color,transform] duration-150"
              >
                <ChevronLeft className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
                <span>{backLabel}</span>
              </button>
            );
          })()}
          <button
            type="button"
            onClick={onOpenAccount}
            aria-label={isLoggedIn ? `个人中心（${nickname || '棋友'}）` : '打开个人中心'}
            title="个人中心"
            className={`${showMobileBackButton ? 'hidden lg:flex' : 'flex'} min-h-[44px] min-w-[44px] pr-2 rounded-xl items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer hover:bg-[var(--xq-bg-hover)]/60 active:scale-[0.97] transition-[background-color,transform] duration-150`}
          >
            {isLoggedIn ? (
              <span
                className="relative w-7 h-7 sm:w-8 sm:h-8 rounded-full inline-flex items-center justify-center text-xs font-serif-sc font-bold shrink-0"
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
                className="relative w-7 h-7 sm:w-8 sm:h-8 rounded-full border inline-flex items-center justify-center shrink-0 xq-elevated"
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
                <span className="hidden sm:inline text-xs font-semibold xq-text-primary max-w-[88px] truncate">
                  {nickname || '棋友'}
                </span>
              )}
              {rankShortName && (
                <span
                  className="font-mono-tabular whitespace-nowrap text-xs sm:mt-0.5 font-semibold"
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

          {/* 中：移动端当前页标题（H5/iOS 绝对居中消除偏心；小程序左对齐避让胶囊；沉浸页支持一键快切工作区） */}
          <div
            className={`lg:hidden min-w-0 flex items-center ${
              IS_WEAPP
                ? 'flex-1 justify-start px-1'
                : 'absolute left-1/2 -translate-x-1/2 max-w-[34vw] justify-center'
            }`}
          >
            {topContextLabel &&
              (immersive ? (
                <button
                  type="button"
                  onClick={() => setSwitcherOpen((v) => !v)}
                  aria-expanded={switcherOpen}
                  aria-haspopup="menu"
                  aria-label={`当前${topContextLabel}，点击快速切换工作区`}
                  className="min-h-[44px] px-2.5 rounded-xl inline-flex items-center gap-1 text-[15px] font-semibold tracking-tight xq-text-primary whitespace-nowrap cursor-pointer hover:bg-[var(--xq-bg-hover)]/60 active:scale-[0.97] transition-[background-color,transform] duration-150"
                >
                  <span className="truncate">{topContextLabel}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 xq-text-muted shrink-0 transition-transform duration-150 ${
                      switcherOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={2.2}
                  />
                </button>
              ) : (
                <span className="block truncate text-[15px] font-semibold tracking-tight xq-text-primary">
                  {topContextLabel}
                </span>
              ))}
          </div>

          <nav className="hidden lg:flex items-center gap-8 text-[14px] font-medium" aria-label="主功能导航">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onPointerEnter={() => onPrefetchTab?.(t.id)}
                  onClick={() => onChangeTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative h-[50px] inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                    active
                      ? 'text-[var(--xq-text-primary)] font-semibold'
                      : 'xq-text-muted hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  <span>{t.label}</span>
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

          {/* 右：单情境轻按钮（如「电脑续拆」/「静心」）+ 36px 视觉盒/44px 触控热区小齿轮设置 */}
          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="hidden min-[390px]:inline text-xs font-medium xq-text-muted whitespace-nowrap mr-0.5">
                离线
              </span>
            )}

            {topActionSlot}

            <button
              type="button"
              onClick={() => {
                setSwitcherOpen(false);
                onOpenSettings();
              }}
              aria-label="设置"
              title="设置"
              className="min-w-[44px] min-h-[44px] -mr-1 flex items-center justify-center shrink-0 cursor-pointer group"
            >
              <span className="w-9 h-9 rounded-[10px] xq-btn-secondary flex items-center justify-center transition-transform duration-150 group-active:scale-[0.95]">
                <Settings className="w-[17px] h-[17px]" strokeWidth={1.9} />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* 移动端沉浸态工作区快切轻菜单（渲染于 header 之外，避免 backdrop-blur-md 捕获 fixed 蒙层） */}
      {immersive && switcherOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-[45]"
            style={{ backgroundColor: 'var(--xq-bg-backdrop)' }}
            onClick={() => setSwitcherOpen(false)}
            aria-hidden="true"
          />
          <div
            role="menu"
            aria-label="快速切换工作区"
            className={`lg:hidden fixed z-[48] w-48 rounded-2xl border xq-surface shadow-xl p-1.5 flex flex-col gap-0.5 ${
              IS_WEAPP ? 'left-[72px]' : 'left-1/2 -translate-x-1/2'
            }`}
            style={{
              top: 'calc(54px + var(--xq-status-bar-top, env(safe-area-inset-top, 0px)))',
              borderColor: 'var(--xq-border-strong)',
            }}
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="menuitem"
                  aria-current={active ? 'page' : undefined}
                  onTouchStart={() => onPrefetchTab?.(t.id)}
                  onClick={() => handleQuickSwitch(t.id)}
                  className={`w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-sm cursor-pointer transition-colors ${
                    active
                      ? 'font-semibold xq-text-primary'
                      : 'font-medium xq-text-secondary hover:bg-[var(--xq-bg-hover)]'
                  }`}
                  style={
                    active
                      ? { backgroundColor: 'var(--xq-selection-bg)', color: 'var(--xq-accent-gold)' }
                      : undefined
                  }
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                    <span>{t.label}</span>
                  </span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: 'var(--xq-accent-gold)' }}
                    />
                  )}
                </button>
              );
            })}
            <div className="my-1 border-t" style={{ borderColor: 'var(--xq-border-subtle)' }} />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSwitcherOpen(false);
                onOpenAccount();
              }}
              className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-sm font-medium xq-text-secondary hover:bg-[var(--xq-bg-hover)] cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <User className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                <span className="truncate">个人中心</span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                {rankShortName && (
                  <span className="text-xs font-mono-tabular font-semibold" style={{ color: 'var(--xq-accent-gold)' }}>
                    {rankShortName}
                  </span>
                )}
                {showCheckInDot && (
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--xq-accent-crimson)' }}
                  />
                )}
              </span>
            </button>
          </div>
        </>
      )}

      {/* 主内容区（沉浸式棋盘页移动端采用 100vw 全宽无侧边距，并释放底部 TabBar 52px 空间） */}
      <main
        className={`flex-1 w-full max-w-6xl mx-auto flex flex-col ${
          immersive
            ? `px-0 sm:px-6 ${hideMobileHeader ? 'pt-safe lg:pt-4' : 'pt-2.5 sm:pt-4'} pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] lg:pb-8`
            : 'px-3 sm:px-6 pt-3 sm:pt-4 pb-[calc(3.95rem+env(safe-area-inset-bottom,0px))] lg:pb-8'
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

      {/* 移动端固定 4 项底部导航栏（沉浸式棋盘页隐藏，消除双底栏叠罗汉与误触） */}
      {!immersive && <nav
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
        <div className="grid grid-cols-4 h-[52px] items-stretch max-w-lg mx-auto px-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onPointerEnter={() => onPrefetchTab?.(t.id)}
                onTouchStart={() => onPrefetchTab?.(t.id)}
                onClick={() => onChangeTab(t.id)}
                aria-current={active ? 'page' : undefined}
                className="relative flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-[color,transform] duration-150 active:scale-[0.95]"
                style={{ color: active ? 'var(--xq-accent-gold)' : 'var(--xq-text-muted)' }}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.2 : 1.75} />
                <span className={`text-xs leading-none whitespace-nowrap ${active ? 'font-semibold' : 'font-medium'}`}>
                  {t.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>}
    </div>
  );
});
