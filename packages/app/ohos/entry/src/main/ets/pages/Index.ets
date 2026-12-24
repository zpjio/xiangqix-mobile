import { common, Want } from '@kit.AbilityKit';
import { url, util } from '@kit.ArkTS';
import { webview } from '@kit.ArkWeb';
import { pasteboard } from '@kit.BasicServicesKit';
import { fileIo, fileUri, picker } from '@kit.CoreFileKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { http } from '@kit.NetworkKit';
import { vibrator } from '@kit.SensorServiceKit';
import { systemShare } from '@kit.ShareKit';
import { uniformTypeDescriptor as utd } from '@kit.ArkData';

const ORIGIN = 'https://appassets.xiangqix.local';
const VALID_REQ_ID = /^[A-Za-z0-9_-]{1,64}$/;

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
}

@Entry
@Component
struct Index {
  controller: webview.WebviewController = new webview.WebviewController();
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
  });

  onBackPress(): boolean {
    try {
      if (this.controller.accessBackward()) {
        this.controller.backward();
        return true;
      }
    } catch {
      // ignore controller state error
    }
    return false;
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

  build() {
    Column() {
      Web({ src: `${ORIGIN}/index.html`, controller: this.controller })
        .backgroundColor('#15110E')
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
          ],
          controller: this.controller,
        })
        .domStorageAccess(true)
        .databaseAccess(true)
        .imageAccess(true)
        .onlineImageAccess(true)
        .fileAccess(false)
        .zoomAccess(false)
        .mediaPlayGestureAccess(false)
        .mixedMode(MixedMode.None)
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
    .backgroundColor('#15110E')
    .width('100%')
    .height('100%')
    .expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.TOP, SafeAreaEdge.BOTTOM])
  }
}
