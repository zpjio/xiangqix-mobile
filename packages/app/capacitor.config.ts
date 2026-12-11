import type { CapacitorConfig } from '@capacitor/cli';

// Android / iOS 原生壳：加载 Taro H5 构建产物（dist/h5），wasm 引擎 + NNUE 权重随 H5 一并工作。
const config: CapacitorConfig = {
  appId: 'com.xiangqix.app',
  appName: '象棋X练棋',
  webDir: 'dist/h5',
  server: {
    // Android 使用 https://localhost，使 Worker / WebAssembly / Cache API 处于安全上下文
    androidScheme: 'https',
  },
  ios: { contentInset: 'never' },
};

export default config;
