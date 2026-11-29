import { webview } from '@kit.ArkWeb';
import { util } from '@kit.ArkTS';

const ORIGIN = 'https://appassets.xiangqix.local';

const MIME: Record<string, string> = {
  html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css',
  json: 'application/json', webmanifest: 'application/manifest+json', wasm: 'application/wasm',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', woff2: 'font/woff2', woff: 'font/woff',
};

@Entry
@Component
struct Index {
  controller: webview.WebviewController = new webview.WebviewController();

  build() {
    Column() {
      Web({ src: `${ORIGIN}/index.html`, controller: this.controller })
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(false)
        .mixedMode(MixedMode.None)
        .onInterceptRequest((event) => {
          const url = new URL(event.request.getRequestUrl());
          if (url.origin !== ORIGIN) {
            return null; // 其余请求（权重下载等）走网络
          }
          let rel = decodeURIComponent(url.pathname);
          if (rel === '/' || rel === '') {
            rel = '/index.html';
          }
          const ext = rel.substring(rel.lastIndexOf('.') + 1).toLowerCase();
          try {
            const data = getContext(this).resourceManager.getRawFileContentSync(`h5${rel}`);
            const resp = new WebResourceResponse();
            resp.setResponseMimeType(MIME[ext] ?? 'application/octet-stream');
            resp.setResponseData(data.buffer);
            resp.setResponseCode(200);
            resp.setReasonMessage('OK');
            resp.setResponseHeader([{ headerKey: 'Access-Control-Allow-Origin', headerValue: '*' }]);
            return resp;
          } catch (e) {
            const resp = new WebResourceResponse();
            resp.setResponseCode(404);
            resp.setReasonMessage('Not Found');
            resp.setResponseData('');
            return resp;
          }
        })
        .width('100%')
        .height('100%')
    }
    .width('100%')
    .height('100%')
  }
}
