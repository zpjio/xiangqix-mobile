# AGENTS.md — xiangqix-mobile

- Monorepo managed by `pnpm`: `packages/core`, `packages/app`, `packages/server`.
- `@xiangqix/core` must remain 100% DOM-free and browser-API-free (all storage goes through `PlatformStorage` adapter).
- `@xiangqix/app` targets both `weapp` (WeChat Mini-Program with `< 1.5MB` main package, subpackages `packagePlay`, `packageOpening`, `packageStudio`, dual-layer `<Canvas type="2d">` board, and worker `workers/xiangqiEngine.js`) and `h5`.
- Run `pnpm check` (`test:core` + `typecheck` + `build:h5` + `build:weapp`) before committing.
- `xiangqix-engine` (wasm32) + pinned `xiangqix_v4_0.xqnn` is wired via `packages/core/src/engine/nnueBackend.ts` (progressive enhancement over the TS engine, SHA-256 verified; weights are downloaded, never bundled). Details: sibling repo `xiangqix/docs/engine-mobile-weights.md`. Regenerate wasm with `pnpm --filter @xiangqix/app build:engine-wasm`.
