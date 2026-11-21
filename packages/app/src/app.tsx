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
  setStoreOnlineState,
  syncThemeToWeapp,
} from '@/store/appStore';

initTaroPlatformAdapter();

export default function App({ children }: PropsWithChildren) {
  useLaunch((options) => {
    try {
      const q = (options?.query || {}) as Record<string, string | undefined>;
      const rawToken = q.xqx || q.share || q.q;
      if (rawToken) {
        handleIncomingDuelUrl(decodeURIComponent(rawToken));
      }
    } catch {
      // ignore malformed query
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
    syncThemeToWeapp(getAppStoreSnapshot().prefs.theme);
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
