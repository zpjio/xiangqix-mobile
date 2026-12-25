import { common, Want } from '@kit.AbilityKit';
import { url, util } from '@kit.ArkTS';
import { window } from '@kit.ArkUI';
import { webview } from '@kit.ArkWeb';
import { pasteboard } from '@kit.BasicServicesKit';
import { fileIo, fileUri, picker } from '@kit.CoreFileKit';
import { textToSpeech } from '@kit.CoreSpeechKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { http } from '@kit.NetworkKit';
import { vibrator } from '@kit.SensorServiceKit';
import { systemShare } from '@kit.ShareKit';
import { preferences, uniformTypeDescriptor as utd } from '@kit.ArkData';

const ORIGIN = 'https://appassets.xiangqix.local';
const VALID_REQ_ID = /^[A-Za-z0-9_-]{1,64}$/;
const VALID_HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
const CONSENT_PREFS_NAME = 'xiangqix_compliance';
const CONSENT_KEY = 'privacy_consent_v1';
const PRIVACY_URL = 'https://xiangqix.com/privacy';
const TERMS_URL = 'https://xiangqix.com/terms';
const OFFICIAL_URL = 'https://xiangqix.com';

const MIME: Record<string, string> = {
  html: 'text/html',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  webmanifest: 'application/manifest+json',
  wasm: 'application/wasm',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  woff2: 'font/woff2',
  woff: 'font/woff',
};

const TEXT_EXTS = new Set(['html', 'js', 'mjs', 'css', 'json', 'webmanifest', 'svg']);

interface OhosBridgeHandlers {
  saveImageBase64: (reqId: string, base64: string, filename: string, title: string) => void;
  vibrate: (style: string) => void;
  readClipboardText: (reqId: string) => void;
  openExternalUrl: (targetUrl: string) => void;
  shareText: (reqId: string, title: string, text: string, shareUrl: string) => void;
  loadCachedFileBase64: (reqId: string, remoteUrl: string, filename: string, expectedBytes: number) => void;
  removeCachedFile: (filename: string) => void;
  setSystemBarStyle: (isLight: boolean, bgHex: string) => void;
  speakText: (text: string, interrupt: boolean) => void;
  stopSpeak: () => void;
  setKeepScreenOn: (enabled: boolean) => void;
  openNativeAbout: () => void;
}

class XiangqiOhosBridge {
  private readonly handlers: OhosBridgeHandlers;

  constructor(handlers: OhosBridgeHandlers) {
    this.handlers = handlers;
  }

  saveImageBase64(reqId: string, base64: string, filename: string, title: string): void {
    this.handlers.saveImageBase64(reqId, base64, filename, title);
  }

  vibrate(style: string): void {
    this.handlers.vibrate(style);
  }

  readClipboardText(reqId: string): void {
    this.handlers.readClipboardText(reqId);
  }

  openExternalUrl(targetUrl: string): void {
    this.handlers.openExternalUrl(targetUrl);
  }

  shareText(reqId: string, title: string, text: string, shareUrl: string): void {
    this.handlers.shareText(reqId, title, text, shareUrl);
  }

  loadCachedFileBase64(reqId: string, remoteUrl: string, filename: string, expectedBytes: number): void {
    this.handlers.loadCachedFileBase64(reqId, remoteUrl, filename, expectedBytes);
  }

  removeCachedFile(filename: string): void {
    this.handlers.removeCachedFile(filename);
  }

  setSystemBarStyle(isLight: boolean, bgHex: string): void {
    this.handlers.setSystemBarStyle(isLight, bgHex);
  }

  speakText(text: string, interrupt: boolean): void {
    this.handlers.speakText(text, interrupt);
  }

  stopSpeak(): void {
    this.handlers.stopSpeak();
  }

  setKeepScreenOn(enabled: boolean): void {
    this.handlers.setKeepScreenOn(enabled);
  }

  openNativeAbout(): void {
    this.handlers.openNativeAbout();
  }
}

@Entry
@Component
struct Index {
  controller: webview.WebviewController = new webview.WebviewController();
  @State pageBgColor: string = '#15110E';
  @State privacyAccepted: boolean = false;
  @State showNativeAbout: boolean = false;
  @StorageProp('statusBarTopPx') @Watch('injectSafeAreaInsets') statusBarTopPx: number = 0;
  @StorageProp('safeBottomPx') @Watch('injectSafeAreaInsets') safeBottomPx: number = 0;

  private webPageLoaded: boolean = false;
  private ttsEngine: textToSpeech.TextToSpeechEngine | null = null;
  private ttsInitializing: boolean = false;
  private ttsSeq: number = 0;
  private activeTtsRequestId: string = '';
  private pendingSpeakText: string = '';
  private pendingSpeakInterrupt: boolean = true;
  private lastBackPressMs: number = 0;

  private nativeBridge: XiangqiOhosBridge = new XiangqiOhosBridge({
    saveImageBase64: (reqId, base64, filename, title) => {
      void this.handleSaveImageBase64(reqId, base64, filename, title);
    },
    vibrate: (style) => {
      this.handleVibrate(style);
    },
    readClipboardText: (reqId) => {
      void this.handleReadClipboardText(reqId);
    },
    openExternalUrl: (targetUrl) => {
      this.openExternalUrl(targetUrl);
    },
    shareText: (reqId, title, text, shareUrl) => {
      void this.handleShareText(reqId, title, text, shareUrl);
    },
    loadCachedFileBase64: (reqId, remoteUrl, filename, expectedBytes) => {
      void this.handleLoadCachedFileBase64(reqId, remoteUrl, filename, expectedBytes);
    },
    removeCachedFile: (filename) => {
      this.handleRemoveCachedFile(filename);
    },
    setSystemBarStyle: (isLight, bgHex) => {
      this.handleSetSystemBarStyle(isLight, bgHex);
    },
    speakText: (text, interrupt) => {
      void this.handleSpeakText(text, interrupt);
    },
    stopSpeak: () => {
      this.handleStopSpeak();
    },
    setKeepScreenOn: (enabled) => {
      this.handleSetKeepScreenOn(enabled);
    },
    openNativeAbout: () => {
      this.showNativeAbout = true;
    },
  });

  aboutToAppear(): void {
    try {
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      if (ctx) {
        const prefs = preferences.getPreferencesSync(ctx, { name: CONSENT_PREFS_NAME });
        this.privacyAccepted = Boolean(prefs.getSync(CONSENT_KEY, false));
      }
    } catch {
      this.privacyAccepted = false;
    }
  }

  onPageHide(): void {
    // 按 Home 键/锁屏退后台时原生层立即止音，与 iOS/Android 保持一致
    this.handleStopSpeak();
  }

  aboutToDisappear(): void {
    this.handleSetKeepScreenOn(false);
    this.shutdownTtsEngine();
  }

  onBackPress(): boolean {
    if (this.showNativeAbout) {
      this.showNativeAbout = false;
      return true;
    }
    if (!this.privacyAccepted) {
      return false;
    }
    try {
      if (this.controller.accessBackward()) {
        this.controller.backward();
        return true;
      }
    } catch {
      // ignore controller state error
    }
    // 根页采用 2 秒双击退出防误触，避免鸿蒙侧滑手势在棋盘左路提子时意外退出对局
    const now = Date.now();
    if (now - this.lastBackPressMs <= 2000) {
      return false;
    }
    this.lastBackPressMs = now;
    try {
      this.getUIContext().getPromptAction().showToast({
        message: '再按一次退出象棋X',
        duration: 1800,
      });
    } catch {
      // ignore toast errors
    }
    return true;
  }

  private acceptPrivacyConsent(): void {
    try {
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      if (ctx) {
        const prefs = preferences.getPreferencesSync(ctx, { name: CONSENT_PREFS_NAME });
        prefs.putSync(CONSENT_KEY, true);
        prefs.flushSync();
      }
    } catch {
      // ignore preference write error
    }
    this.privacyAccepted = true;
  }

  private declinePrivacyAndExit(): void {
    try {
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      ctx?.terminateSelf().catch(() => {});
    } catch {
      // ignore
    }
  }

  private injectSafeAreaInsets(): void {
    if (!this.privacyAccepted || !this.webPageLoaded) return;
    try {
      const topVp = Math.max(0, Math.round(px2vp(this.statusBarTopPx)));
      const bottomVp = Math.max(0, Math.round(px2vp(this.safeBottomPx)));
      const js = `(function(){var r=document.documentElement;if(r&&r.style){r.style.setProperty('--xq-status-bar-top','${topVp}px');r.style.setProperty('--xq-safe-bottom','${bottomVp}px');}})();`;
      this.controller.runJavaScript(js);
    } catch {
      // ignore injection error before Web is ready
    }
  }

  private handleSetSystemBarStyle(isLight: boolean, bgHex: string): void {
    const fallbackBg = isLight ? '#DDD3BF' : '#15110E';
    const trimmed = (bgHex || '').trim();
    const safeBg = VALID_HEX_COLOR.test(trimmed) ? trimmed : fallbackBg;
    const contentColor = isLight ? '#1D1814' : '#F5EFE6';
    this.pageBgColor = safeBg;
    try {
      const win = AppStorage.get<window.Window>('mainWindow');
      if (!win) return;
      win.setWindowBackgroundColor(safeBg);
      win.setWindowSystemBarProperties({
        statusBarColor: safeBg,
        statusBarContentColor: contentColor,
        navigationBarColor: safeBg,
        navigationBarContentColor: contentColor,
      }).catch(() => {});
    } catch {
      // 忽略不支持系统栏动态着色的设备
    }
  }

  private handleSetKeepScreenOn(enabled: boolean): void {
    try {
      const win = AppStorage.get<window.Window>('mainWindow');
      if (!win) return;
      win.setWindowKeepScreenOn(Boolean(enabled)).catch(() => {});
    } catch {
      // ignore
    }
  }

  private notifyNativeSpeechDone(): void {
    if (!this.webPageLoaded) return;
    try {
      this.controller.runJavaScript(
        'window.__xiangqiNativeSpeechDone && window.__xiangqiNativeSpeechDone();'
      );
    } catch {
      // ignore
    }
  }

  private shutdownTtsEngine(): void {
    this.activeTtsRequestId = '';
    this.pendingSpeakText = '';
    if (this.ttsEngine) {
      try {
        this.ttsEngine.stop();
        this.ttsEngine.shutdown();
      } catch {
        // ignore
      }
      this.ttsEngine = null;
    }
    this.ttsInitializing = false;
  }

  private async ensureTtsEngine(): Promise<textToSpeech.TextToSpeechEngine | null> {
    if (this.ttsEngine) return this.ttsEngine;
    if (this.ttsInitializing) return null;
    this.ttsInitializing = true;
    try {
      const engine = await textToSpeech.createEngine({
        language: 'zh-CN',
        person: 0,
        online: 1,
      });
      engine.setListener({
        onStart: (_requestId: string, _response: textToSpeech.StartResponse) => {},
        onComplete: (requestId: string, _response: textToSpeech.CompleteResponse) => {
          if (requestId && requestId === this.activeTtsRequestId) {
            this.activeTtsRequestId = '';
            this.notifyNativeSpeechDone();
          }
        },
        onStop: (requestId: string, _response: textToSpeech.StopResponse) => {
          if (requestId && requestId === this.activeTtsRequestId) {
            this.activeTtsRequestId = '';
            this.notifyNativeSpeechDone();
          }
        },
        onError: (requestId: string, _errorCode: number, _errorMessage: string) => {
          if (requestId && requestId === this.activeTtsRequestId) {
            this.activeTtsRequestId = '';
            this.notifyNativeSpeechDone();
          }
        },
      });
      this.ttsEngine = engine;
      this.ttsInitializing = false;
      return engine;
    } catch {
      this.ttsInitializing = false;
      return null;
    }
  }

  private speakWithEngine(engine: textToSpeech.TextToSpeechEngine, clean: string, interrupt: boolean): void {
    const reqId = `xq_ohos_tts_${Date.now()}_${++this.ttsSeq}`;
    this.activeTtsRequestId = reqId;
    try {
      if (interrupt) {
        engine.stop();
      }
      engine.speak(clean, {
        requestId: reqId,
        extraParams: {
          queueMode: interrupt ? 0 : 1,
          speed: 1.05,
          volume: 1.0,
          pitch: 1.0,
          languageContext: 'zh-CN',
          audioType: 'pcm',
          soundChannel: 3,
          playType: 1,
        },
      });
    } catch {
      if (this.activeTtsRequestId === reqId) {
        this.activeTtsRequestId = '';
        this.notifyNativeSpeechDone();
      }
    }
  }

  private async handleSpeakText(text: string, interrupt: boolean): Promise<void> {
    const clean = (text || '').trim();
    if (!clean) return;
    if (this.ttsEngine) {
      this.speakWithEngine(this.ttsEngine, clean, interrupt);
      return;
    }
    this.pendingSpeakText = clean;
    this.pendingSpeakInterrupt = interrupt;
    const engine = await this.ensureTtsEngine();
    if (!engine) {
      this.pendingSpeakText = '';
      this.notifyNativeSpeechDone();
      return;
    }
    const queued = this.pendingSpeakText;
    const queuedInterrupt = this.pendingSpeakInterrupt;
    this.pendingSpeakText = '';
    if (queued) {
      this.speakWithEngine(engine, queued, queuedInterrupt);
    }
  }

  private handleStopSpeak(): void {
    this.pendingSpeakText = '';
    this.activeTtsRequestId = '';
    if (this.ttsEngine) {
      try {
        this.ttsEngine.stop();
      } catch {
        // ignore
      }
    }
  }

  private resolveJsBool(reqId: string, ok: boolean): void {
    if (!VALID_REQ_ID.test(reqId)) return;
    const js = `window.__xqNativeResolve && window.__xqNativeResolve('${reqId}', ${ok ? 'true' : 'false'});`;
    try {
      this.controller.runJavaScript(js);
    } catch {
      // ignore
    }
  }

  private resolveJsString(reqId: string, value: string): void {
    if (!VALID_REQ_ID.test(reqId)) return;
    const js = `window.__xqNativeResolve && window.__xqNativeResolve('${reqId}', ${JSON.stringify(value)});`;
    try {
      this.controller.runJavaScript(js);
    } catch {
      // ignore
    }
  }

  private handleVibrate(style: string): void {
    try {
      if (style === 'selection') {
        vibrator.startVibration(
          { type: 'time', duration: 5 },
          { id: 0, usage: 'touch' }
        ).catch(() => {});
        return;
      }
      if (style === 'error') {
        vibrator.startVibration(
          { type: 'time', duration: 14 },
          { id: 0, usage: 'alarm' }
        ).catch(() => {});
        return;
      }
      const duration = style === 'heavy' ? 28 : style === 'medium' ? 16 : 8;
      vibrator.startVibration(
        { type: 'time', duration },
        { id: 0, usage: 'touch' }
      ).catch(() => {});
    } catch {
      // ignore vibrator error
    }
  }

  private async handleReadClipboardText(reqId: string): Promise<void> {
    try {
      const pb = pasteboard.getSystemPasteboard();
      const data = await pb.getData();
      const text = data.getPrimaryText() ?? '';
      this.resolveJsString(reqId, text);
    } catch {
      // 鸿蒙 NEXT 未申请受限 READ_PASTEBOARD 时返回 null，交由前端提示长按手动粘贴
      if (VALID_REQ_ID.test(reqId)) {
        try {
          this.controller.runJavaScript(`window.__xqNativeResolve && window.__xqNativeResolve('${reqId}', null);`);
        } catch {
          // ignore
        }
      }
    }
  }

  private async handleShareText(
    reqId: string,
    title: string,
    text: string,
    shareUrl: string
  ): Promise<void> {
    try {
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      if (!ctx) {
        this.resolveJsBool(reqId, false);
        return;
      }
      const parts: string[] = [];
      if (text && text.trim()) {
        parts.push(text.trim());
      } else if (title && title.trim()) {
        parts.push(title.trim());
      }
      if (shareUrl && shareUrl.trim()) {
        parts.push(shareUrl.trim());
      }
      const content = parts.join('\n');
      if (!content) {
        this.resolveJsBool(reqId, false);
        return;
      }
      const sharedData = new systemShare.SharedData({
        utd: utd.UniformDataType.PLAIN_TEXT,
        content,
        title: title || '象棋X分享',
      });
      const controller = new systemShare.ShareController(sharedData);
      await controller.show(ctx, {
        previewMode: systemShare.SharePreviewMode.DEFAULT,
        selectionMode: systemShare.SelectionMode.SINGLE,
      });
      this.resolveJsBool(reqId, true);
    } catch {
      this.resolveJsBool(reqId, false);
    }
  }

  private sanitizeCacheFilename(filename: string): string {
    return (filename || 'weights.bin').replace(/[^A-Za-z0-9._-]/g, '_');
  }

  private async handleLoadCachedFileBase64(
    reqId: string,
    remoteUrl: string,
    filename: string,
    expectedBytes: number
  ): Promise<void> {
    try {
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      if (!ctx || (!remoteUrl.startsWith('https://') && !remoteUrl.startsWith('http://'))) {
        this.resolveJsString(reqId, '');
        return;
      }
      const dir = `${ctx.filesDir}/xqnn`;
      if (!fileIo.accessSync(dir)) {
        fileIo.mkdirSync(dir, true);
      }
      const filePath = `${dir}/${this.sanitizeCacheFilename(filename)}`;
      let bytes: Uint8Array | null = null;

      if (fileIo.accessSync(filePath)) {
        const st = fileIo.statSync(filePath);
        if (expectedBytes <= 0 || st.size === expectedBytes) {
          const buf = new ArrayBuffer(st.size);
          const f = fileIo.openSync(filePath, fileIo.OpenMode.READ_ONLY);
          try {
            fileIo.readSync(f.fd, buf);
          } finally {
            fileIo.closeSync(f);
          }
          bytes = new Uint8Array(buf);
        }
      }

      if (!bytes) {
        const req = http.createHttp();
        try {
          const resp = await req.request(remoteUrl, {
            method: http.RequestMethod.GET,
            expectDataType: http.HttpDataType.ARRAY_BUFFER,
            connectTimeout: 20000,
            readTimeout: 60000,
          });
          if (resp.responseCode >= 200 && resp.responseCode < 300 && resp.result instanceof ArrayBuffer) {
            const ab = resp.result as ArrayBuffer;
            if (expectedBytes <= 0 || ab.byteLength === expectedBytes) {
              const f = fileIo.openSync(
                filePath,
                fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC
              );
              try {
                fileIo.writeSync(f.fd, ab);
              } finally {
                fileIo.closeSync(f);
              }
              bytes = new Uint8Array(ab);
            }
          }
        } finally {
          req.destroy();
        }
      }

      if (!bytes || bytes.byteLength === 0) {
        this.resolveJsString(reqId, '');
        return;
      }
      const base64Helper = new util.Base64Helper();
      const encoded = base64Helper.encodeToStringSync(bytes);
      this.resolveJsString(reqId, encoded);
    } catch {
      this.resolveJsString(reqId, '');
    }
  }

  private handleRemoveCachedFile(filename: string): void {
    try {
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      if (!ctx) return;
      const filePath = `${ctx.filesDir}/xqnn/${this.sanitizeCacheFilename(filename)}`;
      if (fileIo.accessSync(filePath)) {
        fileIo.unlinkSync(filePath);
      }
    } catch {
      // ignore cleanup error
    }
  }

  /**
   * 通过 HarmonyOS NEXT 官方免受限权限接口 showAssetsCreationDialog 将海报保存至系统相册。
   */
  private async handleSaveImageBase64(
    reqId: string,
    rawBase64: string,
    filename: string,
    _title: string
  ): Promise<void> {
    let tempPath = '';
    try {
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      if (!ctx || !rawBase64) {
        this.resolveJsBool(reqId, false);
        return;
      }

      const commaIdx = rawBase64.indexOf(',');
      const cleanBase64 = commaIdx >= 0 ? rawBase64.substring(commaIdx + 1) : rawBase64;
      const base64Helper = new util.Base64Helper();
      const bytes = base64Helper.decodeSync(cleanBase64);
      if (!bytes || bytes.byteLength === 0) {
        this.resolveJsBool(reqId, false);
        return;
      }

      const safeBase = (filename || `xiangqix_${Date.now()}`)
        .replace(/\.png$/i, '')
        .replace(/[^A-Za-z0-9_-]/g, '_');
      tempPath = `${ctx.cacheDir}/${safeBase}_${Date.now()}.png`;
      const tempFile = fileIo.openSync(
        tempPath,
        fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC
      );
      try {
        fileIo.writeSync(tempFile.fd, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      } finally {
        fileIo.closeSync(tempFile);
      }

      const srcUri = fileUri.getUriFromPath(tempPath);
      const helper = photoAccessHelper.getPhotoAccessHelper(ctx);
      const config: photoAccessHelper.PhotoCreationConfig = {
        title: safeBase,
        fileNameExtension: 'png',
        photoType: photoAccessHelper.PhotoType.IMAGE,
      };
      const desUris = await helper.showAssetsCreationDialog([srcUri], [config]);
      if (!desUris || desUris.length === 0) {
        this.resolveJsBool(reqId, false);
        return;
      }

      const destFile = fileIo.openSync(desUris[0], fileIo.OpenMode.READ_WRITE);
      try {
        fileIo.writeSync(destFile.fd, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      } finally {
        fileIo.closeSync(destFile);
      }
      this.resolveJsBool(reqId, true);
    } catch {
      this.resolveJsBool(reqId, false);
    } finally {
      if (tempPath) {
        try {
          fileIo.unlinkSync(tempPath);
        } catch {
          // ignore cleanup error
        }
      }
    }
  }

  private openExternalUrl(targetUrl: string): void {
    try {
      const trimmed = (targetUrl || '').trim();
      if (!trimmed.startsWith('https://') && !trimmed.startsWith('http://')) {
        return;
      }
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      if (!ctx) return;
      const want: Want = {
        action: 'ohos.want.action.viewData',
        entities: ['entity.system.browsable'],
        uri: trimmed,
      };
      ctx.startAbility(want).catch(() => {});
    } catch {
      // ignore
    }
  }

  private resolveSafeRawPath(rawPathname: string): string | null {
    let rel = decodeURIComponent(rawPathname || '/');
    if (rel === '/' || rel === '') {
      rel = '/index.html';
    }
    const normalized = rel.replace(/\\/g, '/');
    if (normalized.includes('..')) {
      return null;
    }
    return normalized.startsWith('/') ? `h5${normalized}` : `h5/${normalized}`;
  }

  private buildAssetResponse(rawPath: string): WebResourceResponse | null {
    const ctx = this.getUIContext().getHostContext();
    if (!ctx) return null;
    const data = ctx.resourceManager.getRawFileContentSync(rawPath);
    const dotIdx = rawPath.lastIndexOf('.');
    const ext = dotIdx >= 0 ? rawPath.substring(dotIdx + 1).toLowerCase() : '';
    const sliced = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);

    const resp = new WebResourceResponse();
    resp.setResponseMimeType(MIME[ext] ?? 'application/octet-stream');
    if (TEXT_EXTS.has(ext)) {
      resp.setResponseEncoding('utf-8');
    }
    resp.setResponseData(sliced);
    resp.setResponseCode(200);
    resp.setReasonMessage('OK');
    resp.setResponseHeader([
      { headerKey: 'Access-Control-Allow-Origin', headerValue: '*' },
      { headerKey: 'Cache-Control', headerValue: 'no-cache' },
    ]);
    resp.setResponseIsReady(true);
    return resp;
  }

  @Builder
  private buildPrivacyConsentView() {
    Column({ space: 18 }) {
      Column({ space: 12 }) {
        Text('欢迎使用象棋X')
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .fontColor('#F5EFE6')
          .width('100%')

        Text('在开始单机对弈、残局推演与棋谱学习前，请仔细阅读并了解我们的隐私保护说明：')
          .fontSize(14)
          .lineHeight(22)
          .fontColor('#C9BFB2')
          .width('100%')

        Column({ space: 8 }) {
          Text('• 本地优先：离线人机对弈、题库训练与棋谱记录默认仅保存在本机，无需登录即可直接使用。')
            .fontSize(13)
            .lineHeight(20)
            .fontColor('#E4DACB')
            .width('100%')
          Text('• 最小权限：仅在您主动保存战报海报、导入棋谱或启用语音报步时，按需调用系统相册选择器、文件选择器或系统语音服务，绝不私自采集设备标识符、定位或通讯录。')
            .fontSize(13)
            .lineHeight(20)
            .fontColor('#E4DACB')
            .width('100%')
          Text('• 云端同步可选：您可随时在应用内自主选择登录邮箱同步棋谱，亦可随时一键永久注销云端账号。')
            .fontSize(13)
            .lineHeight(20)
            .fontColor('#E4DACB')
            .width('100%')
        }
        .padding(14)
        .borderRadius(14)
        .backgroundColor('#1E1813')
        .width('100%')

        Row({ space: 16 }) {
          Text('《隐私政策》')
            .fontSize(13)
            .fontColor('#D4AA61')
            .onClick(() => this.openExternalUrl(PRIVACY_URL))
          Text('《用户服务协议》')
            .fontSize(13)
            .fontColor('#D4AA61')
            .onClick(() => this.openExternalUrl(TERMS_URL))
          Text('关于与合规')
            .fontSize(13)
            .fontColor('#A89B8C')
            .onClick(() => {
              this.showNativeAbout = true;
            })
        }
        .width('100%')

        Button('同意并进入象棋X')
          .width('100%')
          .height(46)
          .fontSize(15)
          .fontWeight(FontWeight.Medium)
          .fontColor('#15110E')
          .backgroundColor('#D4AA61')
          .borderRadius(12)
          .onClick(() => this.acceptPrivacyConsent())

        Button('暂不同意并退出')
          .width('100%')
          .height(42)
          .fontSize(14)
          .fontColor('#B8ADA0')
          .backgroundColor('#261F19')
          .borderRadius(12)
          .onClick(() => this.declinePrivacyAndExit())
      }
      .padding(22)
      .borderRadius(20)
      .backgroundColor('#18130F')
      .border({ width: 1, color: '#332920' })
      .width('90%')
      .constraintSize({ maxWidth: 420 })
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .alignItems(HorizontalAlign.Center)
    .backgroundColor('#15110E')
  }

  @Builder
  private buildNativeAboutOverlay() {
    Column() {
      Column({ space: 14 }) {
        Row() {
          Text('关于象棋X（鸿蒙原生版）')
            .fontSize(17)
            .fontWeight(FontWeight.Bold)
            .fontColor('#F5EFE6')
            .layoutWeight(1)
          Text('关闭')
            .fontSize(14)
            .fontColor('#D4AA61')
            .onClick(() => {
              this.showNativeAbout = false;
            })
        }
        .width('100%')

        Text('象棋X 是一款专注中国象棋单机对弈、残局练习、布局演练与棋谱复盘的棋类工具，集成原生触觉反馈、系统语音播报、防息屏与系统相册/分享能力。')
          .fontSize(13)
          .lineHeight(20)
          .fontColor('#D6CCC0')
          .width('100%')

        Column({ space: 8 }) {
          Row() {
            Text('官方网站')
              .fontSize(13)
              .fontColor('#A89B8C')
              .layoutWeight(1)
            Text('xiangqix.com')
              .fontSize(13)
              .fontColor('#D4AA61')
              .onClick(() => this.openExternalUrl(OFFICIAL_URL))
          }
          .width('100%')

          Row() {
            Text('隐私政策')
              .fontSize(13)
              .fontColor('#A89B8C')
              .layoutWeight(1)
            Text('查看完整条款')
              .fontSize(13)
              .fontColor('#D4AA61')
              .onClick(() => this.openExternalUrl(PRIVACY_URL))
          }
          .width('100%')

          Row() {
            Text('用户协议')
              .fontSize(13)
              .fontColor('#A89B8C')
              .layoutWeight(1)
            Text('查看完整条款')
              .fontSize(13)
              .fontColor('#D4AA61')
              .onClick(() => this.openExternalUrl(TERMS_URL))
          }
          .width('100%')
        }
        .padding(12)
        .borderRadius(12)
        .backgroundColor('#1E1813')
        .width('100%')

        Button('我知道了')
          .width('100%')
          .height(42)
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor('#15110E')
          .backgroundColor('#D4AA61')
          .borderRadius(12)
          .onClick(() => {
            this.showNativeAbout = false;
          })
      }
      .padding(20)
      .borderRadius(18)
      .backgroundColor('#18130F')
      .border({ width: 1, color: '#332920' })
      .width('88%')
      .constraintSize({ maxWidth: 400 })
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .alignItems(HorizontalAlign.Center)
    .backgroundColor('rgba(0, 0, 0, 0.65)')
    .onClick(() => {
      this.showNativeAbout = false;
    })
  }

  build() {
    Stack() {
      if (!this.privacyAccepted) {
        this.buildPrivacyConsentView()
      } else {
        Column() {
          Web({ src: `${ORIGIN}/index.html`, controller: this.controller })
            .backgroundColor(this.pageBgColor)
            .darkMode(WebDarkMode.Auto)
            .javaScriptAccess(true)
            .multiWindowAccess(true)
            .javaScriptProxy({
              object: this.nativeBridge,
              name: '__xiangqiOhosBridge',
              methodList: [
                'saveImageBase64',
                'vibrate',
                'readClipboardText',
                'openExternalUrl',
                'shareText',
                'loadCachedFileBase64',
                'removeCachedFile',
                'setSystemBarStyle',
                'speakText',
                'stopSpeak',
                'setKeepScreenOn',
                'openNativeAbout',
              ],
              controller: this.controller,
            })
            .domStorageAccess(true)
            .databaseAccess(true)
            .imageAccess(true)
            .onlineImageAccess(true)
            .fileAccess(false)
            .zoomAccess(false)
            .textZoomRatio(100)
            .overScrollMode(OverScrollMode.NEVER)
            .mediaPlayGestureAccess(false)
            .mixedMode(MixedMode.None)
            .onPageEnd(() => {
              this.webPageLoaded = true;
              this.injectSafeAreaInsets();
            })
            .onWindowNew((event) => {
              const targetUrl = event.targetUrl || '';
              if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
                this.openExternalUrl(targetUrl);
              }
              // 交由系统浏览器打开，不创建子 WebView 窗口
              event.handler.setWebController(null);
            })
            .onLoadIntercept((event) => {
              const reqUrl = event.data.getRequestUrl();
              if (!reqUrl) return false;
              if (reqUrl.startsWith(ORIGIN) || reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) {
                return false;
              }
              if (reqUrl.startsWith('http://') || reqUrl.startsWith('https://')) {
                // 仅对主文档导航拦截外部链接，防止外链劫持主 WebView；API/权重 XHR 不触发 onLoadIntercept
                if (event.data.isMainFrame()) {
                  this.openExternalUrl(reqUrl);
                  return true;
                }
              }
              return false;
            })
            .onShowFileSelector((event) => {
              const acceptTypes = event.fileSelector.getAcceptType() ?? [];
              const isImage = acceptTypes.some((t) => t.toLowerCase().includes('image'));
              if (isImage) {
                const photoPicker = new photoAccessHelper.PhotoViewPicker();
                const opts = new photoAccessHelper.PhotoSelectOptions();
                opts.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
                opts.maxSelectNumber = 1;
                photoPicker
                  .select(opts)
                  .then((res) => {
                    event.result.handleFileList(res.photoUris ?? []);
                  })
                  .catch(() => {
                    event.result.handleFileList([]);
                  });
                return true;
              }
              const docPicker = new picker.DocumentViewPicker();
              const docOpts = new picker.DocumentSelectOptions();
              docOpts.maxSelectNumber = 1;
              docPicker
                .select(docOpts)
                .then((uris) => {
                  event.result.handleFileList(uris ?? []);
                })
                .catch(() => {
                  event.result.handleFileList([]);
                });
              return true;
            })
            .onInterceptRequest((event) => {
              let parsed: url.URL;
              try {
                parsed = url.URL.parseURL(event.request.getRequestUrl());
              } catch {
                return null;
              }
              if (parsed.origin !== ORIGIN) {
                return null; // 外部请求（API / NNUE 权重下载）走正常网络栈
              }
              const rawPath = this.resolveSafeRawPath(parsed.pathname);
              if (!rawPath) {
                const bad = new WebResourceResponse();
                bad.setResponseCode(400);
                bad.setReasonMessage('Bad Request');
                bad.setResponseData('');
                bad.setResponseIsReady(true);
                return bad;
              }
              try {
                return this.buildAssetResponse(rawPath);
              } catch {
                // SPA 回退
                if (!rawPath.includes('.')) {
                  try {
                    return this.buildAssetResponse('h5/index.html');
                  } catch {
                    // fall through
                  }
                }
                const notFound = new WebResourceResponse();
                notFound.setResponseCode(404);
                notFound.setReasonMessage('Not Found');
                notFound.setResponseData('');
                notFound.setResponseIsReady(true);
                return notFound;
              }
            })
            .width('100%')
            .height('100%')
        }
        .backgroundColor(this.pageBgColor)
        .width('100%')
        .height('100%')
      }

      if (this.showNativeAbout) {
        this.buildNativeAboutOverlay()
      }
    }
    .backgroundColor(this.pageBgColor)
    .width('100%')
    .height('100%')
    .expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.TOP, SafeAreaEdge.BOTTOM])
  }
}
