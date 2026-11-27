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
  // 不开 requiredComponents：分包页 usingComponents.comp 会在首次 create 时变成 wx://not-found。
  workers: 'workers',
  window: {
    navigationStyle: 'custom',
    backgroundColor: '#141312',
    backgroundTextStyle: 'light',
  },
});
