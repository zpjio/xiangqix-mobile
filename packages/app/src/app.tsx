import './app.css';
import { PropsWithChildren, useEffect } from 'react';
import Taro, { useDidHide, useDidShow, useLaunch } from '@tarojs/taro';
import { getTaroSystemSafeInsets, initTaroPlatformAdapter } from '@/adapters/taroAdapter';
import { engineClient } from '@/adapters/engineClient';
import { syncWeappSubscribeTemplatesFromServer } from '@/adapters/weappSubscribe';
import {
  attemptSilentWeappLogin,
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

    // 中低端设备自动启用轻量渲染档位（关闭高开销毛玻璃与持续光晕循环）
    if (typeof document !== 'undefined' && getTaroSystemSafeInsets().isLowEndDevice) {
      document.documentElement?.setAttribute?.('data-perf-tier', 'low');
    }

    // 首帧并行发起老用户微信静默登录恢复，尽量缩短清缓存重进时的 3 分钟快测闪现
    if (process.env.TARO_ENV === 'weapp') {
      void attemptSilentWeappLogin();
      void syncWeappSubscribeTemplatesFromServer();
    }

    // 首屏渲染完毕后在后台预热 Worker 与引擎（棋盘图集由实际可见的页面 Canvas 节点按需解码，避免 iOS 离屏跨 Canvas 纹理为空）
    setTimeout(() => {
      engineClient.warmup();
    }, 600);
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
