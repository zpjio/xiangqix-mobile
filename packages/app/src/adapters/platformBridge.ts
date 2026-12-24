import Taro from '@tarojs/taro';
import {
  getTaroSystemSafeInsets,
  triggerTaroHaptic,
} from './taroAdapter';

export type RuntimeContainerType =
  | 'wechat-miniprogram'
  | 'wechat-h5'
  | 'native-app'
  | 'standalone-pwa'
  | 'browser';

export type NativePlatformOs = 'ios' | 'android' | 'harmonyos' | null;

export interface PlatformEnvironmentInfo {
  container: RuntimeContainerType;
  label: string;
  isWeChat: boolean;
  isMiniProgram: boolean;
  isNativeApp: boolean;
  nativeOs: NativePlatformOs;
  isIosNative: boolean;
  isAndroidNative: boolean;
  isStandalonePwa: boolean;
  isMobileTouch: boolean;
  isLowEndDevice: boolean;
  capsuleRightInsetPx: number;
  statusBarTopPx: number;
  safeBottomPx: number;
}

export interface PosterPreviewEventDetail {
  dataUrl: string;
  /** 微信小程序本地临时文件路径（用于原生 <Image showMenuByLongpress> 与 previewImage） */
  tempFilePath?: string;
  filename: string;
  title: string;
}

interface NativePhotoTransport {
  saveImageBase64?: (reqId: string, base64: string, filename: string, title: string) => void;
}

declare global {
  interface Window {
    XiangqiNativeBridge?: {
      saveImageBase64?: (payload: {
        base64: string;
        filename: string;
        title?: string;
      }) => Promise<boolean> | boolean;
    };
    __xiangqiAndroidBridge?: NativePhotoTransport;
    __xiangqiOhosBridge?: NativePhotoTransport;
    __xqNativeResolve?: (reqId: string, ok: boolean) => void;
    webkit?: {
      messageHandlers?: {
        xiangqiSaveImage?: {
          postMessage: (payload: {
            reqId: string;
            base64: string;
            filename: string;
            title: string;
          }) => void;
        };
      };
    };
  }
}

const pendingNativeSaveMap = new Map<string, (ok: boolean) => void>();
let nativeSaveSeq = 0;

/**
 * 统一挂载 iOS (WKScriptMessageHandler) / Android (JavascriptInterface) / 鸿蒙 (javaScriptProxy)
 * 的原生相册保存桥接至 window.XiangqiNativeBridge.saveImageBase64，消除脚本注入时序竞态。
 */
export function ensureNativePhotoBridge(): void {
  if (typeof window === 'undefined') return;
  if (window.XiangqiNativeBridge?.saveImageBase64) return;

  const iosHandler = window.webkit?.messageHandlers?.xiangqiSaveImage;
  const androidBridge = window.__xiangqiAndroidBridge;
  const ohosBridge = window.__xiangqiOhosBridge;
  if (!iosHandler && !androidBridge?.saveImageBase64 && !ohosBridge?.saveImageBase64) {
    return;
  }

  window.__xqNativeResolve = (reqId: string, ok: boolean) => {
    const resolver = pendingNativeSaveMap.get(reqId);
    if (!resolver) return;
    pendingNativeSaveMap.delete(reqId);
    resolver(Boolean(ok));
  };

  window.XiangqiNativeBridge = {
    ...(window.XiangqiNativeBridge || {}),
    saveImageBase64: (payload) =>
      new Promise<boolean>((resolve) => {
        const reqId = `xq_save_${Date.now()}_${++nativeSaveSeq}`;
        const timer = window.setTimeout(() => {
          if (pendingNativeSaveMap.delete(reqId)) {
            resolve(false);
          }
        }, 20000);

        pendingNativeSaveMap.set(reqId, (ok) => {
          window.clearTimeout(timer);
          resolve(ok);
        });

        const base64 = String(payload?.base64 || '');
        const filename = String(payload?.filename || 'xiangqix-poster.png');
        const title = String(payload?.title || '象棋X分享海报');

        try {
          if (iosHandler) {
            iosHandler.postMessage({ reqId, base64, filename, title });
          } else if (androidBridge?.saveImageBase64) {
            androidBridge.saveImageBase64(reqId, base64, filename, title);
          } else if (ohosBridge?.saveImageBase64) {
            ohosBridge.saveImageBase64(reqId, base64, filename, title);
          } else {
            pendingNativeSaveMap.delete(reqId);
            window.clearTimeout(timer);
            resolve(false);
          }
        } catch {
          pendingNativeSaveMap.delete(reqId);
          window.clearTimeout(timer);
          resolve(false);
        }
      }),
  };
}

let cachedEnvInfo: PlatformEnvironmentInfo | null = null;
const posterListeners = new Set<(detail: PosterPreviewEventDetail) => void>();

export function detectPlatformEnvironment(): PlatformEnvironmentInfo {
  if (cachedEnvInfo) return cachedEnvInfo;

  const insets = getTaroSystemSafeInsets();
  const isWeapp = process.env.TARO_ENV === 'weapp' || Taro.getEnv() === Taro.ENV_TYPE.WEAPP;

  if (isWeapp) {
    cachedEnvInfo = {
      container: 'wechat-miniprogram',
      label: '微信小程序',
      isWeChat: true,
      isMiniProgram: true,
      isNativeApp: false,
      nativeOs: null,
      isIosNative: false,
      isAndroidNative: false,
      isStandalonePwa: false,
      isMobileTouch: true,
      isLowEndDevice: insets.isLowEndDevice,
      capsuleRightInsetPx: insets.capsuleRightInsetPx,
      statusBarTopPx: insets.statusBarTopPx,
      safeBottomPx: insets.safeBottomPx,
    };
    return cachedEnvInfo;
  }

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      container: 'browser',
      label: 'Web 标准端',
      isWeChat: false,
      isMiniProgram: false,
      isNativeApp: false,
      nativeOs: null,
      isIosNative: false,
      isAndroidNative: false,
      isStandalonePwa: false,
      isMobileTouch: false,
      isLowEndDevice: false,
      capsuleRightInsetPx: 0,
      statusBarTopPx: 0,
      safeBottomPx: 0,
    };
  }

  ensureNativePhotoBridge();
  const ua = navigator.userAgent || '';
  const searchParams = new URLSearchParams(window.location.search);
  const w = window as unknown as {
    __wxjs_environment?: string;
    XiangqiNativeBridge?: unknown;
    ReactNativeWebView?: unknown;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  };
  const isWeChatUa = /MicroMessenger/i.test(ua);
  const isMiniProgramUa =
    /miniProgram/i.test(ua) ||
    w.__wxjs_environment === 'miniprogram' ||
    searchParams.get('mp') === '1';

  let isCapacitorNative = false;
  let capPlatform = '';
  try {
    const cap = w.Capacitor;
    isCapacitorNative = Boolean(cap?.isNativePlatform?.());
    capPlatform = String(cap?.getPlatform?.() || '').toLowerCase();
  } catch {
    // ignore runtime Capacitor probe errors
  }

  const isHarmonyShell = window.location.origin === 'https://appassets.xiangqix.local';
  const isNativeApp =
    isCapacitorNative ||
    isHarmonyShell ||
    Boolean(w.XiangqiNativeBridge) ||
    Boolean(w.ReactNativeWebView) ||
    searchParams.get('app') === '1';

  let nativeOs: NativePlatformOs = null;
  if (capPlatform === 'ios') {
    nativeOs = 'ios';
  } else if (capPlatform === 'android') {
    nativeOs = 'android';
  } else if (isHarmonyShell) {
    nativeOs = 'harmonyos';
  } else if (isNativeApp) {
    if (/iPhone|iPad|iPod/i.test(ua)) nativeOs = 'ios';
    else if (/HarmonyOS|OpenHarmony/i.test(ua)) nativeOs = 'harmonyos';
    else if (/Android/i.test(ua)) nativeOs = 'android';
  }

  const isIosNative = isNativeApp && nativeOs === 'ios';
  const isAndroidNative = isNativeApp && nativeOs === 'android';

  const isStandalonePwa =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  const isMobileTouch =
    /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua) ||
    Boolean(navigator.maxTouchPoints && navigator.maxTouchPoints > 1);

  let container: RuntimeContainerType = 'browser';
  let label = 'Web 浏览器';
  if (isMiniProgramUa) {
    container = 'wechat-miniprogram';
    label = '微信小程序容器';
  } else if (isWeChatUa) {
    container = 'wechat-h5';
    label = '微信内置浏览器';
  } else if (isNativeApp) {
    container = 'native-app';
    label =
      nativeOs === 'ios'
        ? '象棋X iOS App'
        : nativeOs === 'android'
        ? '象棋X Android App'
        : nativeOs === 'harmonyos'
        ? '象棋X 鸿蒙 App'
        : '象棋X 原生 App 容器';
  } else if (isStandalonePwa) {
    container = 'standalone-pwa';
    label = '独立安装应用 (PWA)';
  }

  cachedEnvInfo = {
    container,
    label,
    isWeChat: isWeChatUa || isMiniProgramUa,
    isMiniProgram: isMiniProgramUa,
    isNativeApp,
    nativeOs,
    isIosNative,
    isAndroidNative,
    isStandalonePwa,
    isMobileTouch,
    isLowEndDevice: insets.isLowEndDevice,
    capsuleRightInsetPx: insets.capsuleRightInsetPx,
    statusBarTopPx: insets.statusBarTopPx,
    safeBottomPx: insets.safeBottomPx,
  };
  return cachedEnvInfo;
}

export function triggerCrossPlatformHaptic(
  kind: 'select' | 'move' | 'capture' | 'check' | 'mate' | 'invalid'
): void {
  triggerTaroHaptic(kind, true);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('图片编码转换失败'));
    };
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(blob);
  });
}

export function openPosterPreviewModal(detail: PosterPreviewEventDetail): void {
  for (const listener of posterListeners) {
    listener(detail);
  }
}

export function subscribePosterPreviewModal(
  handler: (detail: PosterPreviewEventDetail) => void
): () => void {
  posterListeners.add(handler);
  return () => {
    posterListeners.delete(handler);
  };
}
