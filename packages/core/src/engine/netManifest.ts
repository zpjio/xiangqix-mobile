// 钉扎的 xiangqix-engine 权重清单（与桌面端 apps/desktop/src-tauri/engine-net.json 保持一致）。
// 修改权重版本时：同步更新此处、engine-assets/engine-wasm.json 以及 wasm 产物。
export interface NnueNetManifest {
  readonly engineRef: string;
  readonly file: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly url: string;
}

export const NNUE_NET_MANIFEST: NnueNetManifest = {
  engineRef: 'v4.0.0',
  file: 'xiangqix_v4_0.xqnn',
  bytes: 5857100,
  sha256: '427bbcaf06492262237efe871c481216f3548222932030af1d1c6f9ffd9ecba9',
  url: 'https://github.com/zpjio/xiangqix-engine/releases/download/v4.0.0/xiangqix_v4_0.xqnn',
};
