// 将 sibling 仓库 xiangqix-engine 编译为 wasm32 并同步到移动端产物目录。
//   node scripts/build-engine-wasm.mjs [--no-build]
// 环境变量：XIANGQIX_ENGINE_DIR 覆盖引擎仓库路径（默认 ../../../xiangqix-engine）。
// 产物：
//   engine-assets/xiangqix_engine.wasm      未压缩（H5 public/、Node 测试）
//   engine-assets/xiangqix_engine.wasm.br   Brotli（小程序 WXWebAssembly 支持 .wasm.br，缩小主包体积）
//   engine-assets/engine-wasm.json          来源 commit / sha256 / 体积清单
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const engineDir = path.resolve(process.env.XIANGQIX_ENGINE_DIR || path.join(appRoot, '../../../xiangqix-engine'));
const outDir = path.join(appRoot, 'engine-assets');
const wasmSrc = path.join(engineDir, 'target/wasm32-unknown-unknown/release/xiangqix_engine.wasm');

if (!process.argv.includes('--no-build')) {
  execFileSync('cargo', ['build', '--release', '--lib', '--target', 'wasm32-unknown-unknown'], {
    cwd: engineDir,
    stdio: 'inherit',
  });
}
const wasm = fs.readFileSync(wasmSrc);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'xiangqix_engine.wasm'), wasm);
const br = zlib.brotliCompressSync(wasm, {
  params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: wasm.length },
});
fs.writeFileSync(path.join(outDir, 'xiangqix_engine.wasm.br'), br);

let commit = 'unknown';
try {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: engineDir }).toString().trim();
} catch {}
const manifest = {
  engineCommit: commit,
  wasmBytes: wasm.length,
  wasmSha256: crypto.createHash('sha256').update(wasm).digest('hex'),
  brotliBytes: br.length,
  abi: 'xq_alloc/xq_free/xq_init/xq_load_nnue/xq_analyze (see xiangqix-engine/src/wasm_api.rs)',
  imports: ['env.xq_now_ms'],
};
fs.writeFileSync(path.join(outDir, 'engine-wasm.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`[build-engine-wasm] wasm ${wasm.length} B, brotli ${br.length} B, commit ${commit.slice(0, 8)}`);
