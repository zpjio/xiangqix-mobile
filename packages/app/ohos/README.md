# HarmonyOS NEXT (ArkTS) 壳

使用 ArkWeb `Web` 组件加载 Taro H5 产物（`dist/h5`），wasm 引擎 + NNUE 与 H5 共享同一套代码。

## 构建与运行

1. 在仓库根目录执行：
   ```bash
   pnpm --filter @xiangqix/core build
   pnpm --filter @xiangqix/app sync:ohos
   ```
   （自动生成图标、构建 `dist/h5` 并同步至 `entry/src/main/resources/rawfile/h5`）
2. 使用 **DevEco Studio 5.0+** 打开 `packages/app/ohos`。
3. 在 `File -> Project Structure -> Signing Configs` 配置自动/正式签名后运行或构建 `.hap` / `.app`。
   也可在取得 AGC 发布的 `.p7b` Profile 后执行 `./scripts/setup-ohos-signing.sh <profile.p7b>` 自动写入本地 `build-profile.json5`（含密钥口令，切勿提交）。
   正式发布证书与 EC 私钥库位于 `~/Documents/苹果开发者/XiangqiX-Harmony-Release-leaf.cer`、`XiangqiX-Harmony.p12`，
   证书 SHA-1 `0292fe240f798a7d57df83357ca5926ca48b254b`（对应 App 备案号 `津ICP备2026018515号-4A`，备案名称「象棋X练棋」）。

## 实现说明

- `onInterceptRequest` 使用 `@kit.ArkTS` `url.URL.parseURL` 将 `https://appassets.xiangqix.local/*` 映射到 `rawfile/h5/*`，并提供 UTF-8 编码与安全上下文，使 Web Worker / `WebAssembly` / Cache API 正常工作。
- `onBackPress` 优先回退 WebView 历史栈，避免侧滑直接退出应用。
- `onShowFileSelector` 桥接系统相册与文件选择器，支持拍照/选图识谱与 FEN/PGN 文件导入。
- `onLoadIntercept` 将主文档外部链接交由系统浏览器打开，防止跳离主壳。
- 请确认服务端 `api.xiangqix.com` CORS 白名单已放行 `https://appassets.xiangqix.local`，以保障云同步与 NNUE 权重下载。
