import path from 'node:path';
import { defineConfig, type UserConfigExport } from '@tarojs/cli';
import { UnifiedWebpackPluginV5 } from 'weapp-tailwindcss/webpack';
import devConfig from './dev';
import prodConfig from './prod';

export default defineConfig<'webpack5'>(async (merge) => {
  const baseConfig: UserConfigExport<'webpack5'> = {
    projectName: 'xiangqix-mobile',
    date: '2026-11-19',
    designWidth: 375,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      375: 2,
      828: 1.81 / 2,
    },
    sourceRoot: 'src',
    outputRoot: `dist/${process.env.TARO_ENV}`,
    // Taro 默认在 build 前清空 outputRoot（@tarojs/helper emptyDirectory 逐文件删除），
    // 产物超过 50 个文件时会命中沙箱/CI 的批量删除保护。改为不清空，
    // 由 scripts/prepare-output.mjs 把旧产物整目录 rename 到临时目录后再构建。
    // 注意：务必通过 `pnpm build:weapp` / `pnpm build:h5` 构建，直接跑 taro build 会累积旧文件。
    output: { clean: false },
    plugins: [
      '@tarojs/plugin-framework-react',
      '@tarojs/plugin-platform-weapp',
      '@tarojs/plugin-platform-h5',
      '@tarojs/plugin-html',
    ],
    defineConstants: {
      'process.env.TARO_APP_API_BASE_URL': JSON.stringify(process.env.TARO_APP_API_BASE_URL || ''),
      'process.env.TARO_APP_API_BASE': JSON.stringify(
        process.env.TARO_APP_API_BASE || process.env.TARO_APP_API_BASE_URL || ''
      ),
      'process.env.TARO_APP_CLOUD_ENGINE_URL': JSON.stringify(process.env.TARO_APP_CLOUD_ENGINE_URL || ''),
      // 覆盖 .xqnn 权重下载地址（默认走 xiangqix-server /v1/download 内网代理；小程序需把 api.xiangqix.com 加入 downloadFile 合法域名；H5 需允许 CORS；官方 OSS 直链会被改写为代理）
      'process.env.TARO_APP_NNUE_URL': JSON.stringify(process.env.TARO_APP_NNUE_URL || ''),
      'process.env.TARO_APP_AUDIO_BASE_URL': JSON.stringify(process.env.TARO_APP_AUDIO_BASE_URL || ''),
      'process.env.TARO_APP_DESKTOP_DEEP_LINK_SCHEME': JSON.stringify(
        process.env.TARO_APP_DESKTOP_DEEP_LINK_SCHEME || 'xiangqix-desktop'
      ),
      // 工信部 App 备案号（备案名称「象棋X练棋」），在「隐私合规与备案信息」卡片常驻展示
      'process.env.TARO_APP_ICP_FILING_NO': JSON.stringify(
        process.env.TARO_APP_ICP_FILING_NO || '津ICP备2026018515号-4A'
      ),
      'process.env.TARO_APP_WX_TMPL_DAILY_TRAIN': JSON.stringify(
        process.env.TARO_APP_WX_TMPL_DAILY_TRAIN || ''
      ),
      'process.env.TARO_APP_WX_TMPL_CHALLENGE': JSON.stringify(
        process.env.TARO_APP_WX_TMPL_CHALLENGE || ''
      ),
      'process.env.TARO_APP_WX_TMPL_ACCOUNT': JSON.stringify(
        process.env.TARO_APP_WX_TMPL_ACCOUNT || ''
      ),
      // 海报静态小程序码 URL：a25 在 shareCardCanvas 模块顶层读取，必须编译期替换，
      // 否则 weapp 运行时无 process 会在模块加载阶段抛 ReferenceError 导致启动黑屏。
      'process.env.TARO_APP_WEAPP_QR_URL': JSON.stringify(
        process.env.TARO_APP_WEAPP_QR_URL || ''
      ),
    },
    copy: {
      patterns: [
        ...(process.env.TARO_ENV === 'weapp'
          ? [
              { from: 'src/workers/xiangqiEngine.js', to: 'dist/weapp/workers/xiangqiEngine.js' },
              // xiangqix-engine wasm（Brotli，~115KB）。微信硬规则：Worker 内用 WXWebAssembly
              // 时 .wasm 必须放在 worker 目录之外（workers/ 只打包 .js，非 .js 会被剔除），
              // 因此运行时正本拷到 dist/weapp/engine/，WEAPP_WASM_PATH 指向它。改路径须同步。
              {
                from: 'engine-assets/xiangqix_engine.wasm.br',
                to: 'dist/weapp/engine/xiangqix_engine.wasm.br',
              },
              // 微信开发者工具上传发行包时会去 workers/ 读同名 wasm 做校验（缺了就 ENOENT
              // 上传失败），但打包时又会剔除 worker 目录的非 .js 文件。故额外放一份同源
              // 副本仅供工具校验；线上读的始终是 engine/ 正本，两份字节必须一致。
              {
                from: 'engine-assets/xiangqix_engine.wasm.br',
                to: 'dist/weapp/workers/xiangqix_engine.wasm.br',
              },
              { from: 'src/assets/audio/', to: 'dist/weapp/assets/audio/' },
              { from: 'src/assets/logo.png', to: 'dist/weapp/assets/logo.png' },
              // 共享特效精灵图（3套主题 MD5 字节完全一致，主包仅存 1 份 ~41KB，三份分包共用）
              {
                from: 'src/board-skins/atlases/xuan-rosewood--kaiti-serif--s--coords--x1/fx-simp-1x.png',
                to: 'dist/weapp/assets/atlases/shared/fx-simp-1x.png',
              },
              {
                from: 'src/board-skins/atlases/xuan-rosewood--kaiti-serif--t--coords--x1/fx-trad-1x.png',
                to: 'dist/weapp/assets/atlases/shared/fx-trad-1x.png',
              },
              // Craft Chromium-baked sRGB atlases (pixel lock) — per board subpackage.
              // 排除已编译进 JS 的 manifest JSON（~288KB）与已提至主包共享的 fx-*.png（~372KB）
              {
                from: 'src/board-skins/atlases/',
                to: 'dist/weapp/packagePlay/assets/atlases/',
                ignore: ['**/xiangqi-atlas-manifest.json', '**/fx-*.png'],
              },
              {
                from: 'src/board-skins/atlases/',
                to: 'dist/weapp/packageOpening/assets/atlases/',
                ignore: ['**/xiangqi-atlas-manifest.json', '**/fx-*.png'],
              },
              {
                from: 'src/board-skins/atlases/',
                to: 'dist/weapp/packageStudio/assets/atlases/',
                ignore: ['**/xiangqi-atlas-manifest.json', '**/fx-*.png'],
              },
            ]
          : []),
        ...(process.env.TARO_ENV === 'h5'
          ? [
              { from: 'public/', to: 'dist/h5/' },
              { from: 'engine-assets/xiangqix_engine.wasm', to: 'dist/h5/engine/xiangqix_engine.wasm' },
              { from: 'src/board-skins/atlases/', to: 'dist/h5/atlases/' },
              { from: 'src/assets/audio/jiangjun.m4a', to: 'dist/h5/assets/audio/jiangjun.m4a' },
              { from: 'src/assets/audio/juesha.m4a', to: 'dist/h5/assets/audio/juesha.m4a' },
              { from: 'src/assets/audio/chizi.m4a', to: 'dist/h5/assets/audio/chizi.m4a' },
            ]
          : []),
      ],
      options: {},
    },
    framework: 'react',
    compiler: 'webpack5',
    cache: {
      enable: false,
    },
    alias: {
      '@': path.resolve(__dirname, '../src'),
    },
    mini: {
      // WeChat main package ≤1.5MB — never ship source maps in weapp dist.
      enableSourceMap: false,
      // Move subpackage-only modules out of main-package common.js to reduce main bundle size.
      optimizeMainPackage: {
        enable: true,
      },
      postcss: {
        pxtransform: {
          enable: true,
          config: {},
        },
        url: {
          enable: true,
          config: {
            limit: 1024,
          },
        },
        cssModules: {
          enable: false,
          config: {
            namingPattern: 'module',
            generateScopedName: '[name]__[local]___[hash:base64:5]',
          },
        },
      },
      webpackChain(chain) {
        chain.devtool(false);
        // 微信小程序分包结构由 app.config.ts 的 subpackages 决定，webpack 层不会产生异步 chunk；
        // 关闭 webpack 的 Web 性能提示（NoAsyncChunksWarning / 244KiB 资产阈值）避免误导性警告。
        // 主包体积预算由 optimizeMainPackage + 微信 1.5MB 硬限制单独保障。
        chain.performance.hints(false);
        chain.resolve.alias.set(
          'lucide-react',
          path.resolve(__dirname, '../src/components/icons/lucideWeappShim.tsx')
        );
        chain.plugin('weapp-tailwindcss').use(UnifiedWebpackPluginV5, [
          {
            appType: 'taro',
            rem2rpx: true,
          },
        ]);
      },
    },
    h5: {
      publicPath: '/',
      staticDirectory: 'static',
      miniCssExtractPluginOption: {
        ignoreOrder: true,
        filename: 'css/[name].[contenthash].css',
        chunkFilename: 'css/[name].[contenthash].css',
      },
      postcss: {
        // 项目基于 Tailwind 按 1px = 1pt 设计，关闭 Taro H5 默认 pxtransform（否则在无运行时 html font-size 缩放脚本时会被按 16/20 = 0.8x 全局缩小）
        pxtransform: {
          enable: false,
          config: {},
        },
        autoprefixer: {
          enable: true,
          config: {},
        },
        cssModules: {
          enable: false,
          config: {
            namingPattern: 'module',
            generateScopedName: '[name]__[local]___[hash:base64:5]',
          },
        },
      },
      // lucide-react barrel 导出名为 Infinity 的图标，webpack5 解析会报
      // "Export 'Infinity' is not defined"；与 weapp 共用按需 shim。
      webpackChain(chain) {
        // 校准性能预算以适配已知的大体积静态/按需资产（而非关闭提示）：
        // - 最大 JS chunk ~845 KiB（PlayWorkspace 等重功能页按需 chunk）
        // - app 入口合计 ~737 KiB
        // - 静态资产：xiangqix_engine.wasm 528 KiB
        // 预算留约 8% 余量；超过即说明有新增未拆分的体积回归，仍会告警。
        chain.performance
          .hints('warning')
          .maxAssetSize(900 * 1024)
          .maxEntrypointSize(800 * 1024);
        chain.resolve.alias.set(
          'lucide-react',
          path.resolve(__dirname, '../src/components/icons/lucideWeappShim.tsx')
        );
      },
    },
  };

  if (process.env.NODE_ENV === 'development') {
    return merge({}, baseConfig, devConfig);
  }
  return merge({}, baseConfig, prodConfig);
});
