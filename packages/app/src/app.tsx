import './app.css';
import { PropsWithChildren, useEffect } from 'react';
import Taro, { useDidHide, useDidShow, useLaunch } from '@tarojs/taro';
import { getTaroSystemSafeInsets, initTaroPlatformAdapter } from '@/adapters/taroAdapter';
import { handleIncomingWeappQuery } from '@/adapters/weappIncomingQuery';
import {
  attemptSilentWeappLogin,
  capturePendingReferralCode,
  flushStorePersistence,
  getAppStoreSnapshot,
  refreshDayKey,
  scheduleAutoCloudSync,
  setStoreOnlineState,
  syncThemeToWeapp,
} from '@/store/appStore';

initTaroPlatformAdapter();

function isMeteredOrVerySlowNetwork(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  return Boolean(
    conn?.saveData || conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g'
  );
}

function warmupEngineAsync(allowOnSlowNetwork = false) {
  if (!allowOnSlowNetwork && isMeteredOrVerySlowNetwork()) {
    return;
  }
  if (process.env.TARO_ENV === 'weapp') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { engineClient } = require('@/adapters/engineClient') as typeof import('@/adapters/engineClient');
    engineClient.warmup();
    return;
  }
  void import('@/adapters/engineClient').then(({ engineClient }) => {
    engineClient.warmup();
  });
}

export default function App({ children }: PropsWithChildren) {
  useLaunch((options) => {
    const applyDeeplink = () => {
      try {
        const q = (options?.query || {}) as Record<string, string | undefined>;
        handleIncomingWeappQuery(q, typeof options?.scene === 'number' ? options.scene : undefined);
        if (!q.ref && typeof window !== 'undefined' && window.location?.search) {
          const urlRef = new URLSearchParams(window.location.search).get('ref');
          if (urlRef) capturePendingReferralCode(urlRef);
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
          handleIncomingWeappQuery(sq, typeof showOpts?.scene === 'number' ? showOpts.scene : undefined);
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
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { syncWeappSubscribeTemplatesFromServer } = require('@/adapters/weappSubscribe') as typeof import('@/adapters/weappSubscribe');
        void syncWeappSubscribeTemplatesFromServer();
      }
      if (isBoardLaunch) {
        warmupEngineAsync(true);
      }
    }, 600);
    if (!isBoardLaunch) {
      setTimeout(() => {
        warmupEngineAsync(false);
      }, 1800);
    }

    // 微信小程序版本更新守卫：体验版/开发版新包就绪后自动重启生效，避免旧主包与新分包图集资源失配导致必须删包重进
    if (process.env.TARO_ENV === 'weapp' && typeof Taro.getUpdateManager === 'function') {
      try {
        const updateManager = Taro.getUpdateManager();
        updateManager.onUpdateReady(() => {
          try {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const { clearWeappAtlasCache } = require('@/components/board/atlas/loadWeappAtlas') as typeof import('@/components/board/atlas/loadWeappAtlas');
            clearWeappAtlasCache();
          } catch {
            // ignore
          }
          let envVersion = 'release';
          try {
            envVersion = Taro.getAccountInfoSync?.()?.miniProgram?.envVersion || 'release';
          } catch {
            // ignore
          }
          if (envVersion === 'trial' || envVersion === 'develop') {
            updateManager.applyUpdate();
            return;
          }
          Taro.showModal({
            title: '发现新版本',
            content: '新版本已准备就绪，重启后即可体验最新棋盘与优化。',
            confirmText: '立即更新',
            cancelText: '稍后',
            success: (res) => {
              if (res.confirm) {
                updateManager.applyUpdate();
              }
            },
          });
        });
      } catch {
        // ignore unsupported update manager environments
      }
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
    if (process.env.TARO_ENV === 'weapp') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { stopSpeech } = require('@/adapters/sound/speech') as typeof import('@/adapters/sound/speech');
      stopSpeech();
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { pauseAllWeappClips } = require('@/adapters/sound/weappAudio') as typeof import('@/adapters/sound/weappAudio');
      pauseAllWeappClips();
    } else {
      void import('@/adapters/sound/speech').then(({ stopSpeech }) => stopSpeech()).catch(() => {});
    }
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
