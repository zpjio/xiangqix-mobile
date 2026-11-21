# 象棋X 移动端跨端工程 (`xiangqix-mobile`)

基于 **Taro 4 (React 18 + TypeScript + Tailwind CSS)** 与零 DOM 依赖纯 TS 内核 `@xiangqix/core` 构建的移动端跨端工作台，1:1 还原 `zpjio/xiangqix-app` 的东方器物美学与四大提分闭环（专项特训、实战对弈、拆棋复盘、局面编辑），并与桌面端 `xiangqix`（`xq_rules` / `xq_pgn` / `#share=`）保持规则与协议同构。

## 目录结构

- `packages/core` (`@xiangqix/core`): 零 DOM 依赖的象棋规则、多分支 PGN、战术雷达、Zobrist TT + PVS 搜索内核、积分与器物解锁状态、题库数据与 `xq_rules` 对拍层
- `packages/app` (`@xiangqix/app`): Taro 4 跨端客户端（支持微信小程序主包+三分包 & 双层 Canvas 2D 棋盘，以及 H5 高精 SVG + 可切 Canvas 2D 双模式）
- `packages/server` (`@xiangqix/server`): **本地联调原型**（JSON 文件存储）；正式生产后端与多端同步契约将由独立私有仓库 `xiangqix-server` 在 Phase 1 接替，迁移映射见 [docs/account-sync-migration.md](docs/account-sync-migration.md)

## 常用命令

```bash
pnpm install
pnpm test:core       # 运行核心层与 Rust xq_wasm Golden Oracle 对拍测试
pnpm typecheck       # 全仓 TypeScript 校验
pnpm dev:server      # 启动本地 API 服务 (默认 :3100)
pnpm dev:h5          # 启动 H5 移动端预览
pnpm dev:weapp       # 编译微信小程序开发包 (dist/weapp)
pnpm build:h5        # 构建 H5 生产产物
pnpm build:weapp     # 构建微信小程序生产产物
```
