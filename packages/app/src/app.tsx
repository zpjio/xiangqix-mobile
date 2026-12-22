import './app.css';
import { PropsWithChildren, useEffect } from 'react';
import Taro, { useDidHide, useDidShow, useLaunch } from '@tarojs/taro';
import { getTaroSystemSafeInsets, initTaroPlatformAdapter } from '@/adapters/taroAdapter';
import { engineClient } from '@/adapters/engineClient';
import { syncWeappSubscribeTemplatesFromServer } from '@/adapters/weappSubscribe';
import { trackShareInbound } from '@/adapters/shareAnalytics';
import {
  attemptSilentWeappLogin,
  capturePendingReferralCode,
  flushStorePersistence,
  getAppStoreSnapshot,
  handleIncomingDuelUrl,
  refreshDayKey,
  scheduleAutoCloudSync,
  setStoreOnlineState,
  syncThemeToWeapp,
} from '@/store/appStore';

initTaroPlatformAdapter();

export default function App({ children }: PropsWithChildren) {
  useLaunch((options) => {
    const applyDeeplink = () => {
      try {
        const q = (options?.query || {}) as Record<string, string | undefined>;
        trackShareInbound(q, typeof options?.scene === 'number' ? options.scene : undefined);
        if (q.ref) {
          capturePendingReferralCode(decodeURIComponent(q.ref));
        } else if (typeof window !== 'undefined' && window.location?.search) {
          const urlRef = new URLSearchParams(window.location.search).get('ref');
          if (urlRef) capturePendingReferralCode(urlRef);
        }
        const rawToken = q.xqx || q.share || q.q;
        if (rawToken) {
          handleIncomingDuelUrl(decodeURIComponent(rawToken));
        }
      } catch {
        // ignore malformed query
      }
    };
    // 等首页完成 React mount，避免 onLaunch 里 redirectTo 与首屏 onLoad mount 竞态 → app.mount 为 null
    if (process.env.TARO_ENV === 'weapp') {
      setTimeout(applyDeeplink, 32);
    } else {
      applyDeeplink();
    }

    if (typeof Taro.onAppShow === 'function') {
      Taro.onAppShow((showOpts) => {
        try {
          const sq = (showOpts?.query || {}) as Record<string, string | undefined>;
          if (sq.ref) {
            capturePendingReferralCode(decodeURIComponent(sq.ref));
          }
        } catch {
          // ignore malformed query
        }
      });
    }

    setTimeout(() => {
      if (typeof Taro.getNetworkType === 'function') {
        Taro.getNetworkType()
          .then((res) => {
            setStoreOnlineState(res.networkType !== 'none');
          })
          .catch(() => {});
      }
      if (typeof Taro.onNetworkStatusChange === 'function') {
        Taro.onNetworkStatusChange((res) => {
          setStoreOnlineState(res.isConnected);
        });
      }
    }, 120);

    // 中低端设备自动启用轻量渲染档位（关闭高开销毛玻璃与持续光晕循环）
    if (typeof document !== 'undefined' && getTaroSystemSafeInsets().isLowEndDevice) {
      document.documentElement?.setAttribute?.('data-perf-tier', 'low');
    }

    // 首屏渲染完毕后在后台静默恢复登录态与动态订阅模板；引擎 WASM Worker 在非棋盘首页延后预热，避免抢占首屏主线程
    const launchPath = String(options?.path || '');
    const isBoardLaunch =
      launchPath.includes('packagePlay') ||
      launchPath.includes('packageOpening') ||
      launchPath.includes('packageStudio');
    setTimeout(() => {
      if (process.env.TARO_ENV === 'weapp') {
        void attemptSilentWeappLogin();
        void syncWeappSubscribeTemplatesFromServer();
      }
      if (isBoardLaunch) {
        engineClient.warmup();
      }
    }, 600);
    if (!isBoardLaunch) {
      setTimeout(() => {
        engineClient.warmup();
      }, 1800);
    }
  });

  useDidShow(() => {
    refreshDayKey();
    const snap = getAppStoreSnapshot();
    syncThemeToWeapp(snap.prefs.theme, snap.prefs.boardThemeId || snap.prefs.themeId);
    if (
      snap.accountSession.isLoggedIn &&
      Date.now() - (snap.accountSession.sync.lastSyncedAt || 0) > 30_000
    ) {
      scheduleAutoCloudSync(500);
    }
  });

  useDidHide(() => {
    flushStorePersistence();
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onOnline = () => setStoreOnlineState(true);
    const onOffline = () => setStoreOnlineState(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return children;
}
