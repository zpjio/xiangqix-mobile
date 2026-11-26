# Prebaked sRGB atlases (weapp / share)

Craft `bakeXiangqiAtlasBundle` 产物，经 `scripts/bake-atlas-from-craft.mjs` + `optimize-atlases.mjs` 写入。

- 目录名：`{theme}--{font}--{t|s}--{coords|plain}--x{scale}`（微信禁止 `__`）
- 文件名：`-1x.png`（禁止 `@`）
- 矩阵：三主题 × **楷体** × 简/繁（6 套）。行书 / 篆书不进包——H5 用 SVG 现场渲染，小程序不做
- 单文件目标 ≤200KB；仅 weapp 子包与分享图管线消费
- H5 日常对弈走 SVG `XiangqiBoardCraft`，不依赖本目录上屏
