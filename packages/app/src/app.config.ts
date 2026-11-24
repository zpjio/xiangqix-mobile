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
  preloadRule: {
    'pages/index/index': {
      network: 'all',
      packages: ['play', 'opening', 'studio'],
    },
  },
  lazyCodeLoading: 'requiredComponents',
  workers: 'workers',
  window: {
    navigationStyle: 'custom',
    backgroundColor: '#141312',
    backgroundTextStyle: 'light',
  },
});
