import Taro from '@tarojs/taro';
import {
  getPlatformAdapter,
  HapticKind,
  PlatformAdapter,
  PlatformHttpRequestOptions,
  PlatformHttpResponse,
  PlatformStorage,
  setPlatformAdapter,
  SystemSafeInsets,
} from '@xiangqix/core';

const isWeappEnv = (): boolean => process.env.TARO_ENV === 'weapp' || Taro.getEnv() === Taro.ENV_TYPE.WEAPP;

const memCache = new Map<string, string | null>();

export const taroStorage: PlatformStorage = {
  getItem(key: string): string | null {
    if (memCache.has(key)) {
      return memCache.get(key) ?? null;
    }
    try {
      if (isWeappEnv()) {
        const val = Taro.getStorageSync(key);
        const parsed =
          val === '' || val === undefined || val === null
            ? null
            : typeof val === 'string'
            ? val
            : JSON.stringify(val);
        memCache.set(key, parsed);
        return parsed;
      }
      if (typeof localStorage !== 'undefined') {
        const val = localStorage.getItem(key);
        memCache.set(key, val);
        return val;
      }
    } catch {
      // fallback
    }
    return null;
  },
  setItem(key: string, value: string): void {
    memCache.set(key, value);
    try {
      if (isWeappEnv()) {
        // 常规体积键（设备ID、Token、会话、定级进度等 <= 64KB）优先同步落盘，避免切后台/退出登录瞬间丢盘
        if (value.length <= 65536 && typeof Taro.setStorageSync === 'function') {
          try {
            Taro.setStorageSync(key, value);
            return;
          } catch {
            // 同步写入异常时降级异步写入
          }
        }
        if (typeof Taro.setStorage === 'function') {
          void Taro.setStorage({ key, data: value }).catch(() => {
            try {
              Taro.setStorageSync(key, value);
            } catch {
              // ignore storage quota errors
            }
          });
        } else {
          Taro.setStorageSync(key, value);
        }
        return;
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch {
      // memCache already holds latest value
    }
  },
  removeItem(key: string): void {
    memCache.set(key, null);
    try {
      if (isWeappEnv()) {
        if (typeof Taro.removeStorageSync === 'function') {
          try {
            Taro.removeStorageSync(key);
            return;
          } catch {
            // fallback to async
          }
        }
        if (typeof Taro.removeStorage === 'function') {
          void Taro.removeStorage({ key }).catch(() => {
            try {
              Taro.removeStorageSync(key);
            } catch {
              // ignore
            }
          });
        } else {
          Taro.removeStorageSync(key);
        }
        return;
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  },
};

let cachedInsets: SystemSafeInsets | null = null;

/** iPad 旋屏/分屏或微信 PC 窗口缩放时失效安全区与视口尺寸缓存 */
export function invalidateSystemSafeInsets(): void {
  cachedInsets = null;
}

export function getTaroSystemSafeInsets(): SystemSafeInsets {
  if (cachedInsets) {
    // H5 窗口宽高会随横竖屏/缩放变化；其余 inset 仍用首次缓存。
    // weapp 冷启动后尺寸基本不变，保持全量缓存即可。
    if (!isWeappEnv() && typeof window !== 'undefined') {
      return {
        ...cachedInsets,
        windowWidth: window.innerWidth || cachedInsets.windowWidth,
        windowHeight: window.innerHeight || cachedInsets.windowHeight,
      };
    }
    return cachedInsets;
  }

  if (isWeappEnv()) {
    try {
      // 优先使用新 API，避免 wx.getSystemInfoSync 弃用警告
      const winInfo =
        typeof Taro.getWindowInfo === 'function'
          ? Taro.getWindowInfo()
          : null;
      const deviceInfo =
        typeof Taro.getDeviceInfo === 'function'
          ? Taro.getDeviceInfo()
          : null;
      const appBase =
        typeof Taro.getAppBaseInfo === 'function'
          ? Taro.getAppBaseInfo()
          : null;
      const legacy =
        !winInfo || !deviceInfo
          ? (Taro.getSystemInfoSync() as Taro.getSystemInfoSync.Result)
          : null;

      const windowWidth = winInfo?.windowWidth ?? legacy?.windowWidth ?? 375;
      const windowHeight = winInfo?.windowHeight ?? legacy?.windowHeight ?? 667;
      const screenHeight = winInfo?.screenHeight ?? legacy?.screenHeight ?? windowHeight;
      const statusBarTopPx =
        winInfo?.statusBarHeight ??
        (appBase as { statusBarHeight?: number } | null)?.statusBarHeight ??
        legacy?.statusBarHeight ??
        20;
      const safeArea = winInfo?.safeArea ?? legacy?.safeArea;

      let capsuleRightInsetPx = 94;
      if (typeof Taro.getMenuButtonBoundingClientRect === 'function') {
        const rect = Taro.getMenuButtonBoundingClientRect();
        if (rect && rect.width > 0 && windowWidth > 0) {
          capsuleRightInsetPx = Math.max(88, Math.round(windowWidth - rect.left + 8));
        }
      }
      // 部分机型 safeArea.bottom 的坐标系与 screenHeight 不一致，差值会算出上百 px，
      // 经 --xq-safe-bottom 传导到页面 paddingBottom 后表现为「底部一大段拉不到底的空白」。
      // Home Indicator / 手势条通常不超过 34px，钳制到 48px 足以覆盖且能挡住异常值。
      const rawSafeBottom = safeArea
        ? Math.max(0, screenHeight - safeArea.bottom)
        : 0;
      const safeBottomPx = Math.min(48, rawSafeBottom);
      const bench = (deviceInfo as { benchmarkLevel?: number } | null)?.benchmarkLevel
        ?? (legacy as { benchmarkLevel?: number } | null)?.benchmarkLevel;
      const isLowEndDevice = typeof bench === 'number' && bench > 0 && bench < 15;
      cachedInsets = {
        statusBarTopPx,
        capsuleRightInsetPx,
        safeBottomPx,
        windowWidth,
        windowHeight,
        isLowEndDevice,
      };
      return cachedInsets;
    } catch {
      // fallback
    }
  }

  const win = typeof window !== 'undefined' ? window : undefined;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const sp =
    process.env.TARO_ENV !== 'weapp' && win?.location?.search ? new URLSearchParams(win.location.search) : null;
  const qCapsule = sp ? Number(sp.get('capsuleRight')) : NaN;
  const qStatus = sp ? Number(sp.get('statusBarTop')) : NaN;
  const hw = nav?.hardwareConcurrency || 4;
  const mem = (nav as unknown as { deviceMemory?: number } | undefined)?.deviceMemory || 4;

  cachedInsets = {
    statusBarTopPx: !Number.isNaN(qStatus) && qStatus >= 0 ? Math.min(64, Math.round(qStatus)) : 0,
    capsuleRightInsetPx: !Number.isNaN(qCapsule) && qCapsule > 0 ? Math.min(140, Math.round(qCapsule)) : 0,
    safeBottomPx: 0,
    windowWidth: win?.innerWidth || 375,
    windowHeight: win?.innerHeight || 812,
    isLowEndDevice: hw <= 4 && mem <= 3,
  };
  return cachedInsets;
}

export function triggerTaroHaptic(kind: HapticKind, enabled = true): void {
  if (!enabled) return;
  const weappStyle: 'light' | 'medium' | 'heavy' =
    kind === 'mate' || kind === 'check' ? 'heavy' : kind === 'capture' ? 'medium' : 'light';
  const nativeStyle: 'selection' | 'error' | 'light' | 'medium' | 'heavy' =
    kind === 'select' ? 'selection' : kind === 'invalid' ? 'error' : weappStyle;
  try {
    if (isWeappEnv()) {
      Taro.vibrateShort({ type: weappStyle }).catch(() => {});
      return;
    }
    if (typeof window !== 'undefined') {
      const w = window as unknown as {
        XiangqiNativeBridge?: { vibrate?: (s: string) => void };
        wx?: { vibrateShort?: (o: { type: string }) => void };
      };
      if (w.XiangqiNativeBridge?.vibrate) {
        w.XiangqiNativeBridge.vibrate(nativeStyle);
        return;
      }
      if (w.wx?.vibrateShort) {
        w.wx.vibrateShort({ type: weappStyle });
        return;
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (kind === 'select') navigator.vibrate(6);
      else if (kind === 'move') navigator.vibrate(10);
      else if (kind === 'capture') navigator.vibrate([14, 24, 14]);
      else if (kind === 'check') navigator.vibrate([20, 28, 20]);
      else if (kind === 'mate') navigator.vibrate([32, 36, 48, 34, 72]);
      else navigator.vibrate([8, 20, 8]);
    }
  } catch {
    // ignore
  }
}

export async function copyTextCrossPlatform(text: string): Promise<boolean> {
  try {
    if (isWeappEnv()) {
      await Taro.setClipboardData({ data: text });
      return true;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export async function readClipboardTextCrossPlatform(): Promise<string> {
  if (isWeappEnv()) {
    const res = await Taro.getClipboardData();
    return typeof res?.data === 'string' ? res.data : '';
  }
  if (process.env.TARO_ENV !== 'weapp' && typeof window !== 'undefined') {
    const w = window as unknown as {
      XiangqiNativeBridge?: { readClipboardText?: () => Promise<string | null> };
    };
    if (w.XiangqiNativeBridge?.readClipboardText) {
      const nativeText = await w.XiangqiNativeBridge.readClipboardText();
      if (typeof nativeText === 'string') {
        return nativeText;
      }
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
    return await navigator.clipboard.readText();
  }
  throw new Error('Clipboard read unavailable');
}

function extractWeappErrMsg(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || '';
  const obj = err as { errMsg?: unknown; message?: unknown };
  if (typeof obj.errMsg === 'string') return obj.errMsg;
  if (typeof obj.message === 'string') return obj.message;
  try {
    return JSON.stringify(err);
  } catch {
    return '';
  }
}

function ensureWeappLocalImagePath(tempFilePathOrDataUrl: string, filename: string): string {
  if (!tempFilePathOrDataUrl.startsWith('data:image/')) {
    return tempFilePathOrDataUrl;
  }
  const fsMgr = Taro.getFileSystemManager();
  const wxGlobal = globalThis as unknown as { wx?: { env?: { USER_DATA_PATH?: string } } };
  const baseDir = wxGlobal.wx?.env?.USER_DATA_PATH || Taro.env.USER_DATA_PATH || '';
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `${baseDir}/${Date.now()}_${safeName}`;
  const base64Body = tempFilePathOrDataUrl.split(',')[1] || '';
  fsMgr.writeFileSync(filePath, base64Body, 'base64');
  return filePath;
}

async function openWeappShareImageFallback(filePath: string): Promise<boolean> {
  const taroAny = Taro as unknown as {
    showShareImageMenu?: (opts: { path: string }) => Promise<unknown>;
  };
  if (typeof taroAny.showShareImageMenu === 'function') {
    try {
      await taroAny.showShareImageMenu({ path: filePath });
      return true;
    } catch (err: unknown) {
      const msg = extractWeappErrMsg(err).toLowerCase();
      if (msg.includes('cancel')) {
        return false;
      }
    }
  }
  try {
    await Taro.previewImage({
      current: filePath,
      urls: [filePath],
    });
    return true;
  } catch {
    return false;
  }
}

async function tryWeappSaveWithOpenSetting(filePath: string): Promise<boolean> {
  const res = await Taro.showModal({
    title: '需要相册权限',
    content: '请在设置中开启「添加到相册」权限以直接保存，或点击「菜单保存」通过微信图片菜单保存/转发。',
    confirmText: '前往开启',
    cancelText: '菜单保存',
  });
  if (!res.confirm) {
    return await openWeappShareImageFallback(filePath);
  }
  try {
    const settingRes = await Taro.openSetting();
    if (settingRes.authSetting?.['scope.writePhotosAlbum']) {
      await Taro.saveImageToPhotosAlbum({ filePath });
      Taro.showToast({ title: '已保存至系统相册', icon: 'success' });
      return true;
    }
  } catch (retryErr: unknown) {
    const retryMsg = extractWeappErrMsg(retryErr).toLowerCase();
    if (retryMsg.includes('cancel')) return false;
  }
  return await openWeappShareImageFallback(filePath);
}

export async function shareImageViaWeappMenu(
  tempFilePathOrDataUrl: string,
  filename = 'xiangqix-poster.png'
): Promise<boolean> {
  if (!isWeappEnv()) return false;
  let filePath = '';
  try {
    filePath = ensureWeappLocalImagePath(tempFilePathOrDataUrl, filename);
  } catch (err: unknown) {
    console.warn('[taroAdapter] write temp poster failed:', err);
    return false;
  }
  return await openWeappShareImageFallback(filePath);
}

export async function saveImageToAlbumCrossPlatform(
  tempFilePathOrDataUrl: string,
  filename = 'xiangqix-poster.png'
): Promise<boolean> {
  if (isWeappEnv()) {
    let filePath = '';
    try {
      filePath = ensureWeappLocalImagePath(tempFilePathOrDataUrl, filename);
    } catch (err: unknown) {
      console.warn('[taroAdapter] write temp poster failed:', err);
      return false;
    }

    try {
      const setting = await Taro.getSetting();
      if (setting.authSetting?.['scope.writePhotosAlbum'] === false) {
        return await tryWeappSaveWithOpenSetting(filePath);
      }
    } catch {
      // getSetting 失败时不阻塞直接尝试保存
    }

    try {
      await Taro.saveImageToPhotosAlbum({ filePath });
      Taro.showToast({ title: '已保存至系统相册', icon: 'success' });
      return true;
    } catch (err: unknown) {
      const msg = extractWeappErrMsg(err).toLowerCase();
      if (msg.includes('cancel')) {
        return false;
      }
      // 微信小程序隐私协议未声明相册写入权限或用户拒绝隐私弹窗：直接走免权限系统图片菜单兜底
      if (msg.includes('privacy')) {
        return await openWeappShareImageFallback(filePath);
      }
      if (
        msg.includes('auth deny') ||
        msg.includes('authorize') ||
        msg.includes('deny') ||
        msg.includes('scope')
      ) {
        return await tryWeappSaveWithOpenSetting(filePath);
      }
      return await openWeappShareImageFallback(filePath);
    }
  }

  if (typeof document !== 'undefined') {
    const a = document.createElement('a');
    a.href = tempFilePathOrDataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }
  return false;
}

export async function pickAndEncodeBoardImageCrossPlatform(): Promise<string | null> {
  if (isWeappEnv()) {
    try {
      const media = await Taro.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
      });
      const rawPath = media.tempFiles?.[0]?.tempFilePath;
      if (!rawPath) return null;
      const compressed = await Taro.compressImage({
        src: rawPath,
        quality: 82,
        compressedWidth: 1080,
      }).catch(() => ({ tempFilePath: rawPath }));
      const fsMgr = Taro.getFileSystemManager();
      const base64 = fsMgr.readFileSync(compressed.tempFilePath, 'base64') as string;
      return `data:image/jpeg;base64,${base64}`;
    } catch {
      return null;
    }
  }
  return null;
}

export async function pickTextFileCrossPlatform(
  extensions: string[] = ['pgn', 'fen', 'txt', 'json']
): Promise<{ name: string; content: string } | null> {
  if (isWeappEnv()) {
    try {
      const res = await Taro.chooseMessageFile({
        count: 1,
        type: 'file',
        extension: extensions,
      });
      const file = res.tempFiles?.[0];
      if (!file?.path) return null;
      const fsMgr = Taro.getFileSystemManager();
      const content = fsMgr.readFileSync(file.path, 'utf8') as string;
      return { name: file.name || 'imported.txt', content };
    } catch {
      return null;
    }
  }
  return null;
}

export async function httpRequestCrossPlatform<T = unknown>(
  options: PlatformHttpRequestOptions
): Promise<PlatformHttpResponse<T>> {
  if (isWeappEnv()) {
    const res = await Taro.request<T>({
      url: options.url,
      method: (options.method || 'GET') as Parameters<typeof Taro.request>[0]['method'],
      header: options.headers,
      data: options.data,
      timeout: options.timeoutMs || 15000,
    });
    return {
      status: res.statusCode,
      ok: res.statusCode >= 200 && res.statusCode < 300,
      data: res.data,
    };
  }

  const timeoutMs = options.timeoutMs || 15000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          controller.abort();
        }, timeoutMs)
      : null;
  try {
    const res = await fetch(options.url, {
      method: options.method || 'GET',
      headers: options.headers,
      body: options.data !== undefined ? JSON.stringify(options.data) : undefined,
      signal: controller?.signal,
    });
    const data = (await res.json().catch(() => ({}))) as T;
    return {
      status: res.status,
      ok: res.ok,
      data,
    };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export const taroPlatformAdapter: PlatformAdapter = {
  platform: isWeappEnv() ? 'weapp' : 'web',
  storage: taroStorage,
  triggerHaptic: triggerTaroHaptic,
  playMoveAudio: () => {
    // 委托至 adapters/soundEffects
  },
  speakMoveNotation: () => {
    // 委托至 adapters/soundEffects
  },
  getSystemSafeInsets: getTaroSystemSafeInsets,
  setClipboardText: copyTextCrossPlatform,
  saveCanvasImageToAlbum: saveImageToAlbumCrossPlatform,
  pickAndEncodeBoardImage: pickAndEncodeBoardImageCrossPlatform,
  pickTextFile: pickTextFileCrossPlatform,
  httpRequest: httpRequestCrossPlatform,
};

export function initTaroPlatformAdapter(): PlatformAdapter {
  if (getPlatformAdapter() !== taroPlatformAdapter) {
    setPlatformAdapter(taroPlatformAdapter);
  }
  return taroPlatformAdapter;
}

initTaroPlatformAdapter();

export function showWeappToast(title: string, duration = 2200): void {
  if (!isWeappEnv() || !title) return;
  try {
    Taro.showToast({ title, icon: 'none', duration });
  } catch {
    // 忽略非小程序运行环境异常
  }
}
