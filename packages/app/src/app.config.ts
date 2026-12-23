export default defineAppConfig({
  pages: ['pages/index/index', 'pages/qr-confirm/index'],
  subPackages: [
    {
      root: 'packagePlay',
      name: 'play',
      pages: ['pages/index/index'],
    },
    {
      root: 'packageOpening',
      name: 'opening',
      pages: ['pages/index/index'],
    },
    {
      root: 'packageStudio',
      name: 'studio',
      pages: ['pages/index/index'],
    },
  ],
  // 全网络按需预加载高频棋盘分包（单规则控制在微信 2MB 上限内，避免首次切入棋盘页闪现原生「加载中」黑屏）
  preloadRule: {
    'pages/index/index': {
      network: 'all',
      // 首页仅预下载最高频的「对弈」分包，避免低端 Android 冷启动同时解压两份含图集分包争抢 IO/CPU；
      // 切入对弈页后由 packagePlay 继续静默预载 opening / studio
      packages: ['play'],
    },
    'packagePlay/pages/index/index': {
      network: 'all',
      packages: ['opening', 'studio'],
    },
    'packageOpening/pages/index/index': {
      network: 'all',
      packages: ['play', 'studio'],
    },
    'packageStudio/pages/index/index': {
      network: 'all',
      packages: ['play', 'opening'],
    },
  },
  resizable: true,
  lazyCodeLoading: 'requiredComponents',
  workers: 'workers',
  window: {
    navigationStyle: 'custom',
    backgroundColor: '#15110E',
    backgroundTextStyle: 'light',
  },
});
