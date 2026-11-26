# Xiangqi Kit（自包含零外部依赖中国象棋核心组件与跨端图集 SDK）

本目录是完全自包含、可直接整体复制到任意前端或跨端项目中复用的中国象棋内核包：
- **零外部业务依赖**：不耦合任何图表库、图标库、状态管理库或后端服务。
- **三层解耦子入口**：支持按需引入纯逻辑层（SSR / Node / Vue / 小程序）、无 React 光栅图集层，或完整 React 双引擎组件层。
- **双渲染引擎 + 全八端像素锁定**：既支持矢量高清的 `XiangqiBoard`（SVG + DOM），也支持真像素级一致的 `XiangqiCanvasBoard`（sRGB 确定性图集 Blit），覆盖 iOS / Android / 鸿蒙 HarmonyOS NEXT / H5 / 微信小程序 / macOS / Windows / Linux。

---

## 一、三层子入口（按宿主项目技术栈自由选择）

| 引入路径 | 依赖要求 | 适用场景 | 核心导出 |
| :--- | :--- | :--- | :--- |
| `./xiangqi-kit/core` | **零依赖**（纯 TypeScript，无 React/DOM/CSS 副作用） | Node.js、Next.js SSR、Vue/Svelte、小程序逻辑层、Web Worker | `createInitialPieces`、`getLegalMovesForPiece`、`formatChineseNotation`、`isCampInCheck`、`detectCombatEvent`、`evaluateBoardPosition`、`XIANGQI_THEMES`、`playWoodClackSound` |
| `./xiangqi-kit/raster` | **仅 Canvas 2D API**（零 React、零 CSS） | Vue/Svelte/原生 H5、Electron/Tauri、自定义 Canvas 渲染器、离线图集编译工具 | `bakeXiangqiAtlasBundle`、`loadPrebakedAtlas`、`compositeXiangqiFrame`、`hitTestBoardIntersection`、`snapCanvasToDevicePixels`、`buildCrossPlatformZipBlob`、`generatePlatformAdapters`、`clearAtlasCache` |
| `./xiangqi-kit`（默认入口） | React 18/19 + Tailwind CSS | React + Vite / Next.js 客户端项目开箱即用 | 以上全部 + `XiangqiBoard`、`XiangqiCanvasBoard`、`XiangqiPiece`、`useXiangqiGame` + 内嵌 34KB 离线 WOFF2 书法字体样式 |

---

## 二、多端发行技术路线选型建议（专业产品务实架构）

在实际跨端产品发行中，不建议盲目「全端一刀切」，推荐采用 **「SVG/DOM 做单一设计真源 + 按端分层渲染」** 的混合务实路线：

| 目标平台 / 宿主形态 | 推荐渲染方案 | 选型理由与取舍 |
| :--- | :--- | :--- |
| **Web / H5 / 现代浏览器** | **SVG + DOM 矢量**（`XiangqiBoard`） | 任意缩放无损锐利、样式热改成本最低、体积小；接受不同浏览器引擎（WebKit/Blink）间 1px 抗锯齿微差 |
| **桌面端 Web 容器**（Electron / Tauri：macOS / Windows / Linux） | **SVG + DOM 矢量**（常规对弈）<br>可选 **sRGB 图集**（严格像素验收） | Chromium / WebView2 渲染一致度极高，日常对弈首选 SVG/DOM；仅当对 Windows 125%/150% 分数缩放或跨平台截图校验有零像素差要求时切至 `XiangqiCanvasBoard` |
| **微信小程序 / 支付宝等小程序** | **预烘焙 sRGB 图集 + Canvas 2D**（必选） | 小程序不支持完整 SVG 滤镜、DOM 节点开销大且受包体积红线限制，必须走预烘焙图集 1:1 贴图 |
| **原生移动端与鸿蒙**（iOS Swift / Android Kotlin / 鸿蒙 HarmonyOS NEXT 手机·平板·PC） | **预烘焙 sRGB 图集 + 原生 2D/GPU**（推荐） | 原生客户端无内置 DOM/SVG 引擎，强嵌 WebView 会带来白屏、内存与手势延迟；消费 `@2x/@3x` sRGB 图集配合 `adapters/` 原生适配器最轻最快、零字体偏移 |
| **原生桌面端**（macOS AppKit / WinUI 3 / Linux Qt6·信创麒麟·UOS） | **预烘焙 sRGB 图集 + 原生渲染**（推荐） | 彻底绕开 Display P3 偏色、Windows ClearType 彩边与 Linux Fontconfig 发行版字体差异 |
| **战绩海报 / 复盘分享图 / 跨端 CI 黄金截图** | **预烘焙 sRGB 图集**（`compositeXiangqiFrame`） | 保证全端生成的棋谱截图与战局朱印特效逐像素一致、SHA-256 可校验 |

> **一句话落地准则**：平时视觉调优与 Web/Electron/Tauri 桌面版直接维护 **`XiangqiBoard`（SVG/DOM 真源）**；发版时从「像素一致性实验室」一键导出 `.zip`（含 `@1.5x/@2x/@3x` sRGB 图集、`manifest.json` 与全八端适配器），供**小程序、原生移动/鸿蒙/桌面客户端与分享图管线**统一消费。一套真源、双轨分发，研发维护成本最低且各端均落在最佳体验轨道。

---

## 三、6 行代码极速接入（React · `useXiangqiGame`）

内置 `useXiangqiGame` Hook 自动托管选子、合法走法校验、四字纵线记谱、吃子/将军/绝杀水墨朱印特效、空间木音与悔棋/重置：

```tsx
import { XiangqiBoard, useXiangqiGame } from './xiangqi-kit';

export function MyXiangqiGame() {
  const game = useXiangqiGame({ strictTurns: true, soundEnabled: true });

  return (
    <div>
      <XiangqiBoard
        {...game.boardProps}
        themeId="xuan-rosewood"
        fontScheme="kaiti-serif"
        useTraditionalChar
      />
      <button onClick={game.undo}>悔棋</button>
      <button onClick={() => game.reset()}>重置</button>
    </div>
  );
}
```

> 若需只读观战或残局展示，直接传入 `disabled` 属性即可关闭棋盘交互；若需嵌入自定义外框可传 `frameless`；若需无缝切换至像素锁定 Canvas 引擎，只需将 `<XiangqiBoard>` 替换为 `<XiangqiCanvasBoard>`，全部 Props 完全一致。

---

## 四、全八端生产级接入（预烘焙资产直载 · 零运行时烘焙）

在演示台「像素一致性实验室」导出 `.zip` 资产包后，将 `assets/` 与 `manifest/` 放入静态目录（如 `public/xiangqi-bundle/`），即可实现**零运行时字体加载、零烘焙耗时、全八端像素 100% 锁定**：

```tsx
import { XiangqiCanvasBoard, useXiangqiGame } from './xiangqi-kit';

export function PixelExactXiangqi() {
  const game = useXiangqiGame({ strictTurns: true });

  return (
    <XiangqiCanvasBoard
      {...game.boardProps}
      prebakedAtlas={{
        manifest: '/xiangqi-bundle/manifest/xiangqi-atlas-manifest.json',
        baseUrl: '/xiangqi-bundle/assets/',
      }}
    />
  );
}
```

---

## 五、非 React 项目接入示例（Vue / Svelte / 原生 H5 / Electron / Tauri）

直接引入 `./xiangqi-kit/core` 与 `./xiangqi-kit/raster`，完全不触发 React 或 CSS 导入：

```ts
import { createInitialPieces, getLegalMovesForPiece } from './xiangqi-kit/core';
import {
  compositeXiangqiFrame,
  hitTestBoardIntersection,
  loadPrebakedAtlas,
  snapCanvasToDevicePixels,
} from './xiangqi-kit/raster';

async function mountVanillaBoard(canvas: HTMLCanvasElement) {
  const pieces = createInitialPieces();
  const atlas = await loadPrebakedAtlas({
    manifest: '/xiangqi-bundle/manifest/xiangqi-atlas-manifest.json',
    baseUrl: '/xiangqi-bundle/assets/',
  });

  // Windows 125%/150% 分数倍 DPI 物理像素整数锁步
  snapCanvasToDevicePixels(canvas, 560, atlas.options.showCoordinates);
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' })!;

  canvas.width = atlas.boardCanvas.width;
  canvas.height = atlas.boardCanvas.height;
  compositeXiangqiFrame(ctx, { bundle: atlas, pieces });

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const hit = hitTestBoardIntersection(
      e.clientX - rect.left,
      e.clientY - rect.top,
      rect.width,
      rect.height,
      atlas.options.showCoordinates
    );
    if (hit) {
      const target = pieces.find((p) => p.row === hit.row && p.col === hit.col);
      if (target) console.log('合法落点：', getLegalMovesForPiece(target, pieces));
    }
  });
}
```

---

## 六、目录结构一览

- `core.ts`：无头纯 TS 入口（规则、记谱、主题、声学、类型）
- `raster.ts`：无 React 光栅与图集 SDK 入口（确定性烘焙、预烘焙加载、合成、命中、DPI 锁步、ZIP 打包与全八端适配器）
- `index.ts`：完整 React 入口（含离线字体 CSS、`useXiangqiGame` 与双引擎棋盘组件）
- `components/XiangqiBoard.tsx`：SVG + DOM 矢量棋盘组件（支持 `compact` / `frameless` / `disabled`）
- `components/XiangqiCanvasBoard.tsx`：确定性 sRGB 图集 Canvas 棋盘组件（支持实时烘焙与 `prebakedAtlas` 直载）
- `components/XiangqiPiece.tsx`：十四子微差阴刻棋子组件
- `hooks/useXiangqiGame.ts`：零样板状态管理 Hook
- `raster/deterministicBaker.ts`：确定性 Mulberry32 FBM 肌理与三张无损图集烘焙器（兼容旧版 Safari/小程序无 `roundRect` 环境）
- `raster/atlasLoader.ts`：预烘焙 PNG/JSON 加载器、90 交点命中与桌面端 DPI 锁步工具
- `raster/atlasCompositor.ts`：整数坐标 Blit 合成器、六端漂移模拟与真实 `ImageData` 差值热力分析
- `raster/platformAdapters.ts`：iOS / Android / 鸿蒙（手机·平板·PC）/ H5 / 微信小程序 / macOS / Windows / Linux 全八端适配器与 ZIP 导出器
- `raster/pngZipUtils.ts`：零依赖 PNG `sRGB` + `gAMA` 块注入器、真实 SHA-256 与 Store 模式 ZIP 封装器
- `engine/rules.ts` & `engine/acoustics.ts`：完整象棋走法校验、四字纵线记谱、局面估值与 Web Audio 物理木音合成
- `themes.ts`、`types.ts`、`styles/xiangqi-kit.css`、`assets/fonts/*.woff2`：三套固定东方雅集套系与 34KB 离线书法字体子集
