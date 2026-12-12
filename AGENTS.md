# AGENTS.md — xiangqix-mobile

- Monorepo managed by `pnpm`: `packages/core`, `packages/app`, `packages/server`.
- `@xiangqix/core` must remain 100% DOM-free and browser-API-free (all storage goes through `PlatformStorage` adapter).
- `@xiangqix/app` targets both `weapp` (WeChat Mini-Program with `< 1.5MB` main package, subpackages `packagePlay`, `packageOpening`, `packageStudio`, dual-layer `<Canvas type="2d">` board, and worker `workers/xiangqiEngine.js`) and `h5`.
- Run `pnpm check` (`core build` + `test:core` + `typecheck` + `engine:verify` + `build:h5` + `build:weapp`) before committing.
- **Builds inside WorkBuddy/sandboxed shells**: the brokered-FS shim breaks Taro's recursive `mkdir` (EIO on `dist/**`). Run builds with the shim disabled: `pnpm check:native` (or `env -u NODE_OPTIONS CODEBUDDY_BROKERED_FS_HOOK_ENABLED=0 pnpm build:weapp`). A plain local terminal is unaffected.
- **Engine wasm is owned by the sibling repo `xiangqix-engine`** (ABI 4, contract: `xiangqix-engine/docs/wasm-abi.md`). This repo only consumes the published artifact — never `cargo build` here:
  - `engine.lock.json` (repo root) pins `engineRef`, the wasm/wasm.br sha256+bytes, the ABI version, the exact import/export lists, and both nets.
  - `pnpm --filter @xiangqix/app engine:sync [--from-release|--from-file <wasm>] [--update-lock]` downloads/ingests the artifact into `packages/app/engine-assets/` and refreshes the lock.
  - `engine:verify` (part of `pnpm check`) fails loudly when assets, lock, and `packages/core/src/engine/netManifest.ts` drift apart.
- Weights: default tier = `xiangqix_v6_0_small.xqnn` (2.07 MB, L1=128 — same net desktop uses as `webSmallFile`); deep tier = `xiangqix_v7_0.xqnn` (7.93 MB, on-demand only). Both are `.xqnn` v4 and require the ABI 4 wasm; weights are downloaded and SHA-256 verified, never bundled. Background: `xiangqix/docs/engine-mobile-weights.md`.
- wasm ABI 4 requires the `env.xiangqix_now_ms` import (live clock) — `movetime` limits do not work without it; `nnueWasmImports()` supplies it.
- **WeChat mini-program wasm layout — two copies are required, for two different reasons** (official rule: https://developers.weixin.qq.com/miniprogram/dev/framework/performance/wasm.html):
  - Runtime copy: `dist/weapp/engine/xiangqix_engine.wasm.br`, read via `WEAPP_WASM_PATH = 'engine/xiangqix_engine.wasm.br'`. It MUST stay outside `workers/`: WeChat only packs `.js` from the worker directory, so a wasm there is silently dropped from the uploaded package and `WXWebAssembly.instantiate` fails with `load wasm failed!` (online fallback to the TS engine).
  - Upload-probe copy: `dist/weapp/workers/xiangqix_engine.wasm.br` (byte-identical). The WeChat DevTools reads the worker-directory wasm at upload time and fails with `ENOENT ... workers/xiangqix_engine.wasm.br` without it, yet still excludes that directory's non-`.js` files from the package — so this copy only satisfies the tool and is never loaded at runtime.
  - Both are produced by copy patterns in `config/index.ts`. `engine:verify` (source paths) and the post-`build:weapp` gate `verify-weapp-wasm-layout.mjs` (actual dist bytes, sha256 vs lock, and byte-for-byte equality between the two copies) enforce both constraints.
