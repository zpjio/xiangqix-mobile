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

interface NativeJsTransport {
  saveImageBase64?: (reqId: string, base64: string, filename: string, title: string) => void;
  vibrate?: (style: string) => void;
  readClipboardText?: (reqId: string) => void;
  openExternalUrl?: (url: string) => void;
  shareText?: (reqId: string, title: string, text: string, url: string) => void;
  loadCachedFileBase64?: (reqId: string, remoteUrl: string, filename: string, expectedBytes: number) => void;
  removeCachedFile?: (filename: string) => void;
  setSystemBarStyle?: (isLight: boolean, bgHex: string) => void;
  speakText?: (text: string, interrupt: boolean) => void;
  stopSpeak?: () => void;
  setKeepScreenOn?: (enabled: boolean) => void;
  openNativeAbout?: () => void;
}

export interface AppleSignInNativeResult {
  ok: boolean;
  canceled?: boolean;
  identityToken?: string;
  authorizationCode?: string;
  nonce?: string;
  email?: string;
  error?: string;
}

interface IosMessageHandler<T = unknown> {
  postMessage: (payload: T) => void;
}

declare global {
  interface Window {
    XiangqiNativeBridge?: {
      saveImageBase64?: (payload: {
        base64: string;
        filename: string;
        title?: string;
      }) => Promise<boolean> | boolean;
      vibrate?: (style: 'selection' | 'error' | 'light' | 'medium' | 'heavy' | string) => void;
      readClipboardText?: () => Promise<string | null>;
      openExternalUrl?: (url: string) => boolean;
      shareText?: (payload: {
        title?: string;
        text?: string;
        url?: string;
      }) => Promise<boolean>;
      loadCachedFileBase64?: (
        remoteUrl: string,
        filename: string,
        expectedBytes: number
      ) => Promise<string | null>;
      removeCachedFile?: (filename: string) => void;
      signInWithApple?: () => Promise<AppleSignInNativeResult>;
    };
    __xiangqiAndroidBridge?: NativeJsTransport;
    __xiangqiOhosBridge?: NativeJsTransport;
    __xqNativeResolve?: (reqId: string, value: unknown) => void;
    webkit?: {
      messageHandlers?: {
        xiangqiSaveImage?: IosMessageHandler<{
          reqId: string;
          base64: string;
          filename: string;
          title: string;
        }>;
        xiangqiVibrate?: IosMessageHandler<{ style: string }>;
        xiangqiReadClipboard?: IosMessageHandler<{ reqId: string }>;
        xiangqiOpenUrl?: IosMessageHandler<{ url: string }>;
        xiangqiShareText?: IosMessageHandler<{
          reqId: string;
          title: string;
          text: string;
          url: string;
        }>;
        xiangqiSystemBar?: IosMessageHandler<{ isLight: boolean; bgHex: string }>;
        xiangqiKeepScreenOn?: IosMessageHandler<{ enabled: boolean }>;
        xiangqiSpeak?: IosMessageHandler<{ text: string; interrupt: boolean } | { stop: boolean }>;
        xiangqiAppleSignIn?: IosMessageHandler<{ reqId: string }>;
      };
    };
  }
}

const pendingNativeRequestMap = new Map<string, (value: unknown) => void>();
let nativeRequestSeq = 0;

function dispatchNativeRequest<T>(
  prefix: string,
  timeoutMs: number,
  fallbackValue: T,
  invoke: (reqId: string) => void
): Promise<T> {
  return new Promise<T>((resolve) => {
    const reqId = `xq_${prefix}_${Date.now()}_${++nativeRequestSeq}`;
    const timer = window.setTimeout(() => {
      if (pendingNativeRequestMap.delete(reqId)) {
        resolve(fallbackValue);
      }
    }, timeoutMs);

    pendingNativeRequestMap.set(reqId, (val) => {
      window.clearTimeout(timer);
      resolve(val as T);
    });

    try {
      invoke(reqId);
    } catch {
      pendingNativeRequestMap.delete(reqId);
      window.clearTimeout(timer);
      resolve(fallbackValue);
    }
  });
}

function isSafeHttpUrl(raw: string): boolean {
  const trimmed = (raw || '').trim().toLowerCase();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

/**
 * 统一挂载 iOS (WKScriptMessageHandler) / Android (JavascriptInterface) / 鸿蒙 (javaScriptProxy)
 * 的全部原生能力至 window.XiangqiNativeBridge（相册保存、触觉反馈、剪贴板读取、外链打开、系统分享、鸿蒙文件缓存）。
 */
export function ensureNativeBridge(): void {
  if (process.env.TARO_ENV === 'weapp' || typeof window === 'undefined') return;

  const iosHandlers = window.webkit?.messageHandlers;
  const androidBridge = window.__xiangqiAndroidBridge;
  const ohosBridge = window.__xiangqiOhosBridge;

  const hasAnyTransport = Boolean(
    iosHandlers?.xiangqiSaveImage ||
      iosHandlers?.xiangqiVibrate ||
      iosHandlers?.xiangqiReadClipboard ||
      iosHandlers?.xiangqiOpenUrl ||
      iosHandlers?.xiangqiShareText ||
      iosHandlers?.xiangqiAppleSignIn ||
      androidBridge ||
      ohosBridge
  );
  if (!hasAnyTransport) return;

  if (!window.__xqNativeResolve) {
    window.__xqNativeResolve = (reqId: string, value: unknown) => {
      const resolver = pendingNativeRequestMap.get(reqId);
      if (!resolver) return;
      pendingNativeRequestMap.delete(reqId);
      resolver(value);
    };
  }

  const current = window.XiangqiNativeBridge || {};
  const next: NonNullable<Window['XiangqiNativeBridge']> = { ...current };

  if (!next.saveImageBase64) {
    if (iosHandlers?.xiangqiSaveImage || androidBridge?.saveImageBase64 || ohosBridge?.saveImageBase64) {
      next.saveImageBase64 = (payload) =>
        dispatchNativeRequest<boolean>('save', 20000, false, (reqId) => {
          const base64 = String(payload?.base64 || '');
          const filename = String(payload?.filename || 'xiangqix-poster.png');
          const title = String(payload?.title || '象棋X分享海报');
          if (iosHandlers?.xiangqiSaveImage) {
            iosHandlers.xiangqiSaveImage.postMessage({ reqId, base64, filename, title });
          } else if (androidBridge?.saveImageBase64) {
            androidBridge.saveImageBase64(reqId, base64, filename, title);
          } else if (ohosBridge?.saveImageBase64) {
            ohosBridge.saveImageBase64(reqId, base64, filename, title);
          }
        }).then((v) => Boolean(v));
    }
  }

  if (!next.vibrate) {
    if (iosHandlers?.xiangqiVibrate || androidBridge?.vibrate || ohosBridge?.vibrate) {
      next.vibrate = (style) => {
        const norm =
          style === 'heavy' || style === 'medium' || style === 'selection' || style === 'error'
            ? style
            : 'light';
        try {
          if (iosHandlers?.xiangqiVibrate) {
            iosHandlers.xiangqiVibrate.postMessage({ style: norm });
          } else if (androidBridge?.vibrate) {
            androidBridge.vibrate(norm);
          } else if (ohosBridge?.vibrate) {
            ohosBridge.vibrate(norm);
          }
        } catch {
          // ignore
        }
      };
    }
  }

  if (!next.readClipboardText) {
    if (iosHandlers?.xiangqiReadClipboard || androidBridge?.readClipboardText || ohosBridge?.readClipboardText) {
      next.readClipboardText = () =>
        dispatchNativeRequest<string | null>('clip', 4000, null, (reqId) => {
          if (iosHandlers?.xiangqiReadClipboard) {
            iosHandlers.xiangqiReadClipboard.postMessage({ reqId });
          } else if (androidBridge?.readClipboardText) {
            androidBridge.readClipboardText(reqId);
          } else if (ohosBridge?.readClipboardText) {
            ohosBridge.readClipboardText(reqId);
          }
        }).then((v) => (typeof v === 'string' ? v : null));
    }
  }

  if (!next.openExternalUrl) {
    if (iosHandlers?.xiangqiOpenUrl || androidBridge?.openExternalUrl || ohosBridge?.openExternalUrl) {
      next.openExternalUrl = (targetUrl) => {
        if (!isSafeHttpUrl(targetUrl)) return false;
        const clean = targetUrl.trim();
        try {
          if (iosHandlers?.xiangqiOpenUrl) {
            iosHandlers.xiangqiOpenUrl.postMessage({ url: clean });
            return true;
          }
          if (androidBridge?.openExternalUrl) {
            androidBridge.openExternalUrl(clean);
            return true;
          }
          if (ohosBridge?.openExternalUrl) {
            ohosBridge.openExternalUrl(clean);
            return true;
          }
        } catch {
          return false;
        }
        return false;
      };
    }
  }

  if (!next.shareText) {
    if (iosHandlers?.xiangqiShareText || androidBridge?.shareText || ohosBridge?.shareText) {
      next.shareText = (payload) =>
        dispatchNativeRequest<boolean>('share', 15000, false, (reqId) => {
          const title = String(payload?.title || '');
          const text = String(payload?.text || '');
          const url = String(payload?.url || '');
          if (iosHandlers?.xiangqiShareText) {
            iosHandlers.xiangqiShareText.postMessage({ reqId, title, text, url });
          } else if (androidBridge?.shareText) {
            androidBridge.shareText(reqId, title, text, url);
          } else if (ohosBridge?.shareText) {
            ohosBridge.shareText(reqId, title, text, url);
          }
        }).then((v) => Boolean(v));
    }
  }

  if (!next.loadCachedFileBase64 && ohosBridge?.loadCachedFileBase64) {
    next.loadCachedFileBase64 = (remoteUrl, filename, expectedBytes) =>
      dispatchNativeRequest<string>('nnue', 65000, '', (reqId) => {
        ohosBridge.loadCachedFileBase64?.(reqId, remoteUrl, filename, expectedBytes);
      }).then((v) => (typeof v === 'string' && v.length > 0 ? v : null));
  }

  if (!next.removeCachedFile && ohosBridge?.removeCachedFile) {
    next.removeCachedFile = (filename) => {
      try {
        ohosBridge.removeCachedFile?.(filename);
      } catch {
        // ignore
      }
    };
  }

  if (!next.signInWithApple && iosHandlers?.xiangqiAppleSignIn) {
    next.signInWithApple = () =>
      dispatchNativeRequest<AppleSignInNativeResult>(
        'apple',
        120000,
        { ok: false, error: 'Apple 登录超时，请重试' },
        (reqId) => {
          iosHandlers.xiangqiAppleSignIn?.postMessage({ reqId });
        }
      ).then((v) =>
        v && typeof v === 'object'
          ? v
          : { ok: false, error: 'Apple 授权返回格式异常，请重试' }
      );
  }

  window.XiangqiNativeBridge = next;
}

export function canUseNativeAppleSignIn(): boolean {
  if (process.env.TARO_ENV === 'weapp' || typeof window === 'undefined') return false;
  ensureNativeBridge();
  return (
    detectPlatformEnvironment().isIosNative &&
    typeof window.XiangqiNativeBridge?.signInWithApple === 'function'
  );
}

/** 保持旧导出名兼容 */
export const ensureNativePhotoBridge = ensureNativeBridge;

if (process.env.TARO_ENV !== 'weapp' && typeof window !== 'undefined') {
  ensureNativeBridge();
}

export function openExternalUrlCrossPlatform(targetUrl: string): boolean {
  if (process.env.TARO_ENV === 'weapp' || typeof window === 'undefined' || !isSafeHttpUrl(targetUrl)) {
    return false;
  }
  ensureNativeBridge();
  const clean = targetUrl.trim();
  if (window.XiangqiNativeBridge?.openExternalUrl?.(clean)) {
    return true;
  }
  try {
    window.open(clean, '_blank', 'noopener,noreferrer');
    return true;
  } catch {
    return false;
  }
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

  ensureNativeBridge();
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
  ensureNativeBridge();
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

/**
 * 同步原生 App 状态栏/导航栏明暗图标及底色，以及 PWA/浏览器 theme-color 元标签。
 * 避免切换至「护眼浅色」模式时顶部状态栏与底部导航栏仍停留在深色硬编码。
 */
export function syncNativeSystemBars(mode: 'light' | 'dark', bgHex: string): void {
  if (process.env.TARO_ENV === 'weapp' || typeof window === 'undefined') return;
  const isLight = mode === 'light';
  try {
    window.__xiangqiAndroidBridge?.setSystemBarStyle?.(isLight, bgHex);
  } catch {
    // ignore
  }
  try {
    window.__xiangqiOhosBridge?.setSystemBarStyle?.(isLight, bgHex);
  } catch {
    // ignore
  }
  try {
    window.webkit?.messageHandlers?.xiangqiSystemBar?.postMessage({ isLight, bgHex });
  } catch {
    // ignore
  }
  if (typeof document !== 'undefined') {
    try {
      let themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (!themeMeta) {
        themeMeta = document.createElement('meta');
        themeMeta.name = 'theme-color';
        document.head.appendChild(themeMeta);
      }
      themeMeta.content = bgHex;

      const appleBarMeta = document.querySelector<HTMLMetaElement>(
        'meta[name="apple-mobile-web-app-status-bar-style"]'
      );
      if (appleBarMeta) {
        appleBarMeta.content = isLight ? 'default' : 'black-translucent';
      }
    } catch {
      // ignore
    }
  }
}

interface WebWakeLockSentinel {
  released?: boolean;
  release: () => Promise<void>;
}

let activeWebWakeLock: WebWakeLockSentinel | null = null;

/**
 * 跨端屏幕常亮控制（对局进行中防思考息屏，终局/切后台/离页自动释放）：
 * - 微信小程序：Taro.setKeepScreenOn
 * - iOS / Android / 鸿蒙原生壳：Native Bridge（isIdleTimerDisabled / FLAG_KEEP_SCREEN_ON）
 * - H5 / PWA：Screen Wake Lock API（不支持时静默忽略）
 */
export function setKeepScreenOnCrossPlatform(enabled: boolean): void {
  if (process.env.TARO_ENV === 'weapp') {
    try {
      if (typeof Taro.setKeepScreenOn === 'function') {
        const res = Taro.setKeepScreenOn({ keepScreenOn: enabled }) as unknown as Promise<unknown> | void;
        if (res && typeof (res as Promise<unknown>).catch === 'function') {
          (res as Promise<unknown>).catch(() => {});
        }
      }
    } catch {
      // ignore
    }
    return;
  }
  if (typeof window === 'undefined') return;
  try {
    window.__xiangqiAndroidBridge?.setKeepScreenOn?.(enabled);
  } catch {
    // ignore
  }
  try {
    window.__xiangqiOhosBridge?.setKeepScreenOn?.(enabled);
  } catch {
    // ignore
  }
  try {
    window.webkit?.messageHandlers?.xiangqiKeepScreenOn?.postMessage({ enabled });
  } catch {
    // ignore
  }
  const nav = typeof navigator !== 'undefined'
    ? (navigator as unknown as { wakeLock?: { request?: (type: 'screen') => Promise<WebWakeLockSentinel> } })
    : null;
  if (!nav?.wakeLock?.request) return;
  if (enabled) {
    if (activeWebWakeLock && !activeWebWakeLock.released) return;
    nav.wakeLock
      .request('screen')
      .then((sentinel) => {
        activeWebWakeLock = sentinel;
      })
      .catch(() => {});
  } else if (activeWebWakeLock) {
    const prev = activeWebWakeLock;
    activeWebWakeLock = null;
    prev.release().catch(() => {});
  }
}

/**
 * 跨端原生 TTS 语音播报（Android TextToSpeech / 鸿蒙 CoreSpeechKit / iOS AVSpeechSynthesizer）。
 * 返回 true 表示已交由原生引擎播报，false 表示当前环境无原生 TTS 桥接（调用方可回退 Web Speech）。
 */
export function speakNativeTextCrossPlatform(text: string, interrupt = true): boolean {
  if (process.env.TARO_ENV === 'weapp' || typeof window === 'undefined') return false;
  const clean = (text || '').trim();
  if (!clean) return false;
  try {
    if (window.__xiangqiAndroidBridge?.speakText) {
      window.__xiangqiAndroidBridge.speakText(clean, interrupt);
      return true;
    }
    if (window.__xiangqiOhosBridge?.speakText) {
      window.__xiangqiOhosBridge.speakText(clean, interrupt);
      return true;
    }
    if (window.webkit?.messageHandlers?.xiangqiSpeak) {
      window.webkit.messageHandlers.xiangqiSpeak.postMessage({ text: clean, interrupt });
      return true;
    }
  } catch {
    // ignore native TTS dispatch errors
  }
  return false;
}

export function stopNativeSpeechCrossPlatform(): void {
  if (process.env.TARO_ENV === 'weapp' || typeof window === 'undefined') return;
  try {
    window.__xiangqiAndroidBridge?.stopSpeak?.();
  } catch {
    // ignore
  }
  try {
    window.__xiangqiOhosBridge?.stopSpeak?.();
  } catch {
    // ignore
  }
  try {
    window.webkit?.messageHandlers?.xiangqiSpeak?.postMessage({ stop: true });
  } catch {
    // ignore
  }
}

export const NATIVE_PRIVACY_CONSENT_STORAGE_KEY = 'xiangqix_native_privacy_consent_v1';
export const NATIVE_PRIVACY_CONSENT_VERSION = '2026-12';

export function hasNativePrivacyConsent(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(NATIVE_PRIVACY_CONSENT_STORAGE_KEY) === NATIVE_PRIVACY_CONSENT_VERSION;
  } catch {
    return false;
  }
}

export function shouldRequireNativePrivacyConsent(): boolean {
  if (process.env.TARO_ENV === 'weapp') return false;
  const env = detectPlatformEnvironment();
  if (!env.isNativeApp) return false;
  // 鸿蒙端已在 ArkTS 原生入口 Index.ets 挂载 <Web> 前完成首启隐私同意拦截，避免二次弹窗
  return env.nativeOs === 'android' || env.nativeOs === 'ios';
}

/**
 * 原生壳联网守卫：
 * - 小程序 / H5 Web / 鸿蒙（已在 ArkTS 原生入口拦截）默认允许；
 * - Android / iOS 原生壳在用户点击「同意并继续使用」前禁止静默联网。
 */
export function canUseNativeNetwork(): boolean {
  if (process.env.TARO_ENV === 'weapp') return true;
  if (!shouldRequireNativePrivacyConsent()) return true;
  return hasNativePrivacyConsent();
}
