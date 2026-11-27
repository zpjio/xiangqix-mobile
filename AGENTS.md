# AGENTS.md — xiangqix-mobile

- Monorepo managed by `pnpm`: `packages/core`, `packages/app`, `packages/server`.
- `@xiangqix/core` must remain 100% DOM-free and browser-API-free (all storage goes through `PlatformStorage` adapter).
- `@xiangqix/app` targets both `weapp` (WeChat Mini-Program with `< 1.5MB` main package, subpackages `packagePlay`, `packageOpening`, `packageStudio`, dual-layer `<Canvas type="2d">` board, and worker `workers/xiangqiEngine.js`) and `h5`.
- Run `pnpm check` (`test:core` + `typecheck` + `build:h5` + `build:weapp`) before committing.
- Desktop bundled NNUE (`xiangqix_v3_1.xqnn`) is **not** used by the TS worker engine today; future WASM path is documented in sibling repo `xiangqix/docs/engine-mobile-weights.md`.
