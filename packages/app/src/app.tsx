import './app.css';
import { PropsWithChildren, useEffect } from 'react';
import Taro, { useDidHide, useDidShow, useLaunch } from '@tarojs/taro';
import { initTaroPlatformAdapter } from '@/adapters/taroAdapter';
import {
  checkWelcomeToastOnce,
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

    setTimeout(() => {
      checkWelcomeToastOnce();
    }, 260);
  });

  useDidShow(() => {
    refreshDayKey();
    const snap = getAppStoreSnapshot();
    syncThemeToWeapp(snap.prefs.theme);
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
