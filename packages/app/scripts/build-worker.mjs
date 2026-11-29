import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');
// 小程序 Worker 入口 = 核心引擎 + initNnue（WXWebAssembly）扩展
const coreEngineEntry = path.resolve(appRoot, 'src/nnue/weappWorkerEntry.ts');
const outDir = path.resolve(appRoot, 'src/workers');
const outFile = path.join(outDir, 'xiangqiEngine.js');

fs.mkdirSync(outDir, { recursive: true });

const bannerFooter = `
if (typeof worker !== 'undefined' && typeof worker.onMessage === 'function') {
  worker.onMessage(function (msg) {
    handleEngineWorkerMessage(msg, function (payload) {
      worker.postMessage(payload);
    });
  });
} else if (typeof self !== 'undefined') {
  self.onmessage = function (e) {
    handleEngineWorkerMessage(e.data, function (payload) {
      self.postMessage(payload);
    });
  };
}
`;

const result = await esbuild.build({
  entryPoints: [coreEngineEntry],
  bundle: true,
  // 直接吃 core 源码，不依赖 core 先 build 出 dist
  alias: { '@xiangqix/core/engine': path.resolve(appRoot, '../core/src/engine/xiangqiEngineCore.ts') },
  write: false,
  format: 'iife',
  target: ['es2020'],
  minify: true,
  globalName: 'XiangqiEngineBundle',
  footer: {
    js: `;var handleEngineWorkerMessage = XiangqiEngineBundle.handleEngineWorkerMessage;\n${bannerFooter}`,
  },
});

const code = result.outputFiles[0].text;
fs.writeFileSync(outFile, code, 'utf8');
const kb = (Buffer.byteLength(code, 'utf8') / 1024).toFixed(1);
console.log(`[build-worker] wrote ${path.relative(appRoot, outFile)} (${kb} KB)`);
