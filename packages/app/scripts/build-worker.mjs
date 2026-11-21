import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');
const coreEngineEntry = path.resolve(appRoot, '../core/src/engine/xiangqiEngineCore.ts');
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
