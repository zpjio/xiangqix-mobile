import React from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  PenTool,
  Settings,
  Swords,
  User,
} from 'lucide-react';
import { AppTheme, MobileTab, SyncStatus } from '@xiangqix/core';
import { getTaroSystemSafeInsets } from '@/adapters/taroAdapter';

interface NavigationShellProps {
  activeTab: MobileTab;
  theme: AppTheme;
  isOnline: boolean;
  isLoggedIn: boolean;
  nickname?: string;
  sealChar?: string;
  rankShortName?: string;
  syncStatus?: SyncStatus;
  showCheckInDot?: boolean;
  topContextLabel?: string;
  topActionSlot?: React.ReactNode;
  onChangeTab: (tab: MobileTab) => void;
  onPrefetchTab?: (tab: MobileTab) => void;
  onOpenSettings: () => void;
  onOpenAccount: () => void;
  children: React.ReactNode;
}

const TABS: {
  id: MobileTab;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: string | number }>;
}[] = [
  { id: 'challenge', label: '棋力评测', icon: Award },
  { id: 'play', label: '实战对弈', icon: Swords },
  { id: 'opening', label: '拆棋复盘', icon: BookOpen },
  { id: 'studio', label: '局面编辑', icon: PenTool },
];

const IS_WEAPP = process.env.TARO_ENV === 'weapp';

export const NavigationShell: React.FC<NavigationShellProps> = React.memo(({
  activeTab,
  theme,
  isOnline,
  isLoggedIn,
  nickname,
  sealChar,
  rankShortName,
  syncStatus = 'idle',
  showCheckInDot = false,
  topContextLabel,
  topActionSlot,
  onChangeTab,
  onPrefetchTab,
  onOpenSettings,
  onOpenAccount,
  children,
}) => {
  const insets = getTaroSystemSafeInsets();
  return (
    <div
      className={`xq-root xq-theme-${theme} min-h-dvh flex flex-col xq-canvas ${
        IS_WEAPP ? 'w-full max-w-full' : 'overflow-x-clip'
      } ${theme === 'dark' ? 'dark' : ''}`}
      style={{
        ['--xq-capsule-right-inset' as string]: `${insets.capsuleRightInsetPx}px`,
        ['--xq-status-bar-top' as string]: `${insets.statusBarTopPx}px`,
        ['--xq-safe-bottom' as string]: `${insets.safeBottomPx}px`,
      }}
    >
      {/* 极简成熟顶栏：左个人头像 · 中导航/页名 · 右情境轻按钮 + 小齿轮设置 */}
      <header
        className={
          IS_WEAPP
            ? 'fixed top-0 left-0 right-0 z-40 pt-safe border-b select-none xq-shell-header xq-weapp-glass'
            : 'sticky top-0 z-40 pt-safe border-b backdrop-blur-md select-none shrink-0 xq-shell-header'
        }
        style={{
          backgroundColor: IS_WEAPP ? 'var(--xq-bg-surface)' : 'var(--xq-bg-glass)',
          borderColor: 'var(--xq-border-subtle)',
        }}
      >
        <div
          className="max-w-6xl mx-auto h-11 sm:h-[50px] pl-3 sm:pl-6 pr-3 sm:pr-6 flex items-center justify-between gap-2 sm:gap-8"
          style={{
            paddingRight: 'max(0.75rem, calc(0.5rem + var(--xq-capsule-right-inset, 0px)))',
          }}
        >
          {/* 左：个人中心头像入口（全端统一，替换传统占位 Logo） */}
          <button
            type="button"
            onClick={onOpenAccount}
            aria-label={isLoggedIn ? `个人中心（${nickname || '棋友'}）` : '打开个人中心'}
            title="个人中心"
            className="min-h-[40px] min-w-[40px] pr-2 rounded-xl flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer hover:bg-[var(--xq-bg-hover)]/60 active:scale-[0.97] transition-[background-color,transform] duration-150"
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
                  className={`font-mono-tabular whitespace-nowrap ${
                    isLoggedIn
                      ? 'text-[11px] sm:mt-0.5 font-semibold'
                      : 'text-xs font-semibold'
                  }`}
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

          {/* 中：移动端当前页标题 / 桌面端四项单行导航 */}
          <div className="lg:hidden min-w-0 flex-1 text-center px-1">
            {topContextLabel && (
              <span className="block truncate text-[15px] font-semibold tracking-tight xq-text-primary">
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

          {/* 右：单情境轻按钮（如「电脑续拆」/「静心」）+ 小齿轮设置图标 */}
          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="hidden min-[390px]:inline text-[11px] font-medium xq-text-muted whitespace-nowrap mr-0.5">
                离线
              </span>
            )}

            {topActionSlot}

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="设置"
              title="设置"
              className="min-w-[40px] min-h-[40px] rounded-xl xq-btn-secondary flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Settings className="w-[17px] h-[17px]" strokeWidth={1.9} />
            </button>
          </div>
        </div>
      </header>

      {/* 主内容区 */}
      <main
        className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 pt-2 sm:pt-4 pb-[calc(3.95rem+env(safe-area-inset-bottom,0px))] lg:pb-8"
        style={
          IS_WEAPP
            ? {
                paddingTop: 'calc(56px + var(--xq-status-bar-top, 0px))',
                paddingBottom: 'calc(68px + var(--xq-safe-bottom, 0px))',
              }
            : undefined
        }
      >
        {children}
      </main>

      {/* 移动端固定 4 项底部导航栏（52px + 安全区） */}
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
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 w-6 h-[2px] rounded-b-full"
                    style={{ backgroundColor: 'var(--xq-accent-gold)' }}
                  />
                )}
                <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.2 : 1.75} />
                <span className={`text-[10.5px] leading-none whitespace-nowrap ${active ? 'font-semibold' : 'font-medium'}`}>
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
});
