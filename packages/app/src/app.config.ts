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
  // Avoid preloading all three atlas-heavy subpackages at once (DevTools routeDone races).
  preloadRule: {
    'pages/index/index': {
      network: 'wifi',
      packages: ['play'],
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
