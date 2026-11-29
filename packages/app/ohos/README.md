# HarmonyOS (ArkTS) 壳

用 ArkWeb `Web` 组件加载 Taro H5 产物（`dist/h5`），wasm 引擎 + NNUE 与 H5 同一套代码。

1. `pnpm --filter @xiangqix/app build:h5 && node scripts/sync-ohos.mjs`（拷贝到 `entry/src/main/resources/rawfile/h5`）
2. 用 DevEco Studio 打开 `packages/app/ohos`，配置签名后运行。

页面通过 `onInterceptRequest` 把 `https://appassets.xiangqix.local/*` 映射到 rawfile，
使 Worker / `WebAssembly` / Cache API 处于安全上下文（`resource://rawfile` 不允许 fetch）。
权重由 Worker 自行 `fetch` 并写入 Cache Storage（需 `TARO_APP_NNUE_URL` 指向允许 CORS 的自托管地址）。

> 状态：骨架未在 DevEco / 真机验证（当前开发环境无 hdc/ohpm）。
