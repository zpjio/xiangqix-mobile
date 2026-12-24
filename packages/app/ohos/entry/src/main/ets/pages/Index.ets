import { common, Want } from '@kit.AbilityKit';
import { url } from '@kit.ArkTS';
import { webview } from '@kit.ArkWeb';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { picker } from '@kit.CoreFileKit';

const ORIGIN = 'https://appassets.xiangqix.local';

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
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  woff2: 'font/woff2',
  woff: 'font/woff',
};

const TEXT_EXTS = new Set(['html', 'js', 'mjs', 'css', 'json', 'webmanifest', 'svg']);

@Entry
@Component
struct Index {
  controller: webview.WebviewController = new webview.WebviewController();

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

  private openExternalUrl(targetUrl: string): void {
    try {
      const ctx = this.getUIContext().getHostContext() as common.UIAbilityContext | undefined;
      if (!ctx) return;
      const want: Want = {
        action: 'ohos.want.action.viewData',
        entities: ['entity.system.browsable'],
        uri: targetUrl,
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
        .domStorageAccess(true)
        .databaseAccess(true)
        .imageAccess(true)
        .onlineImageAccess(true)
        .fileAccess(false)
        .zoomAccess(false)
        .mediaPlayGestureAccess(false)
        .mixedMode(MixedMode.None)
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
            // SPA 路由兜底：无扩展名路径回退至 h5/index.html
            if (!parsed.pathname.includes('.')) {
              try {
                return this.buildAssetResponse('h5/index.html');
              } catch {
                // fall through to 404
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
  }
}
