// 钉扎的 xiangqix-engine 产物与权重清单。
//
// 与桌面端 `xiangqix/apps/desktop/src-tauri/engine-net.json` 同源：
//   - 桌面原生档 = 旗舰 `xiangqix_v7_0.xqnn`
//   - Web / 小程序档 = 小网 `xiangqix_v6_0_small.xqnn`（`webSmallFile`），2 MB，wasm 单线程快 3–8 倍
//
// 修改时先改仓库根 `engine.lock.json`，再跑 `pnpm --filter @xiangqix/app engine:sync`；
// 直接手改这里会让 `engine:verify` 与 lock 不一致而失败。

/**
 * wasm 产物对应的 ABI 版本：
 * - ABI 5 (`weapp-mvp-i32`)：纯 WebAssembly 1.0 MVP + 零 i64/BigInt out-buffer 契约（微信小程序 / Web 通用）
 * - 宿主 `NnueWasmBackend` 同时向后兼容 ABI 4。
 */
export const NNUE_WASM_ABI = 5;

export interface NnueNetManifest {
  /** 产出 wasm 的引擎 release tag（契约见引擎仓 docs/wasm-abi.md） */
  readonly engineRef: string;
  readonly file: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly url: string;
  /** 用途标签，便于状态上报与排障 */
  readonly role?: string;
}

/** 默认档：Web / 小程序（L1=128，2.07 MB，wasm 单线程 d10 ≈ 0.1 s）。 */
export const NNUE_NET_MANIFEST: NnueNetManifest = {
  engineRef: 'v7.2.0',
  file: 'xiangqix_v6_0_small.xqnn',
  bytes: 2074060,
  sha256: '95cdd76f07c04d04777da08e558321f11e9da517e5e7648b59a79617d1e82172',
  url: 'https://dl.xiangqix.com/xqnn/v6_0_small/xiangqix_v6_0_small.xqnn',
  role: 'web-and-miniprogram-default',
};

/** 深度档：旗舰 L1=512（7.93 MB，未内嵌小网；仅在「深度分析」时按需下载）。 */
export const NNUE_DEEP_NET_MANIFEST: NnueNetManifest = {
  engineRef: 'v7.2.0',
  file: 'xiangqix_v7_0.xqnn',
  bytes: 7930060,
  sha256: '668065445f8c3ec21bc7c40cfc349a5717a114a4e8840d6e3fb168a6039b94c6',
  url: 'https://dl.xiangqix.com/xqnn/v7_0/xiangqix_v7_0.xqnn',
  role: 'deep-analysis-tier',
};

export const NNUE_DEFAULT_NET = 'default';
export const NNUE_DEEP_NET = 'deep';

export type NnueNetTier = typeof NNUE_DEFAULT_NET | typeof NNUE_DEEP_NET;

export function netManifest(tier: NnueNetTier = NNUE_DEFAULT_NET): NnueNetManifest {
  return tier === NNUE_DEEP_NET ? NNUE_DEEP_NET_MANIFEST : NNUE_NET_MANIFEST;
}
