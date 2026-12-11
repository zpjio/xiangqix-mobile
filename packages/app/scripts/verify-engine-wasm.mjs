#!/usr/bin/env node
/**
 * 校验移动仓内的 wasm 产物 / 权重清单与 `engine.lock.json` 完全一致。
 *
 *   node scripts/verify-engine-wasm.mjs
 *
 * 检查项：
 *   1. engine-assets 中 wasm / wasm.br 的 sha256 与体积 == lock
 *   2. 产物 ABI 版本 == lock.abiVersion == 代码里的 NNUE_WASM_ABI
 *   3. 产物 import / export 清单 == lock
 *   4. netManifest.ts 中钉扎的权重 sha256 / 体积 == lock.nets（防止代码与 lock 漂移）
 *   5. engine-assets/engine-wasm.json 与 lock 同源
 *
 * 接入 `pnpm check`：任何一项不通过就阻断构建，避免“声称 vX、实为别的东西”。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const repoRoot = path.resolve(appRoot, '../..');
const assetsDir = path.join(appRoot, 'engine-assets');
const lockPath = path.join(repoRoot, 'engine.lock.json');
const netManifestPath = path.join(repoRoot, 'packages/core/src/engine/netManifest.ts');

const problems = [];
const check = (cond, msg) => {
  if (!cond) problems.push(msg);
};

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
const wasmPath = path.join(assetsDir, lock.wasm.file);
const brPath = path.join(assetsDir, lock.wasmBr.file);

// 小程序只能用 scalar 变体；lock 里必须是它，防止误锁 simd128 产物。
check(lock.variant === 'scalar', `variant ${lock.variant} != scalar（小程序 WXWebAssembly 只支持 scalar）`);

for (const p of [wasmPath, brPath]) {
  if (!fs.existsSync(p)) problems.push(`missing asset: ${path.relative(repoRoot, p)}`);
}
if (problems.length === 0) {
  const wasm = fs.readFileSync(wasmPath);
  const br = fs.readFileSync(brPath);

  check(wasm.length === lock.wasm.bytes, `wasm bytes ${wasm.length} != lock ${lock.wasm.bytes}`);
  check(sha256(wasm) === lock.wasm.sha256, `wasm sha256 mismatch (${sha256(wasm).slice(0, 12)}…)`);
  check(br.length === lock.wasmBr.bytes, `wasm.br bytes ${br.length} != lock ${lock.wasmBr.bytes}`);
  check(sha256(br) === lock.wasmBr.sha256, `wasm.br sha256 mismatch`);

  // 结构校验
  const module = new WebAssembly.Module(wasm);
  const imports = WebAssembly.Module.imports(module).map((i) => `${i.module}.${i.name}`).sort();
  const exportsList = WebAssembly.Module.exports(module)
    .map((e) => e.name)
    .filter((n) => n !== 'memory')
    .sort();
  const expectImports = lock.imports.map((i) => `${i.module}.${i.name}`).sort();
  const expectExports = lock.exports.slice().sort();
  check(
    JSON.stringify(imports) === JSON.stringify(expectImports),
    `import mismatch: expected ${expectImports} got ${imports}`
  );
  check(
    JSON.stringify(exportsList) === JSON.stringify(expectExports),
    `export mismatch: expected ${expectExports} got ${exportsList}`
  );

  const instance = new WebAssembly.Instance(module, { env: { xiangqix_now_ms: () => Date.now() } });
  const abi = instance.exports.xiangqix_wasm_abi_version();
  check(abi === lock.abiVersion, `abi ${abi} != lock.abiVersion ${lock.abiVersion}`);

  // 代码常量必须与 lock 同步
  const netManifestSrc = fs.readFileSync(netManifestPath, 'utf8');
  const abiConst = netManifestSrc.match(/NNUE_WASM_ABI\s*=\s*(\d+)/);
  check(abiConst !== null, 'netManifest.ts is missing NNUE_WASM_ABI');
  if (abiConst) {
    check(
      Number(abiConst[1]) === lock.abiVersion,
      `NNUE_WASM_ABI ${abiConst[1]} != lock.abiVersion ${lock.abiVersion}`
    );
  }
  for (const [tier, net] of Object.entries(lock.nets)) {
    check(netManifestSrc.includes(net.sha256), `netManifest.ts 缺少 ${tier} 权重 sha256 (${net.file})`);
    check(
      netManifestSrc.includes(String(net.bytes)),
      `netManifest.ts 缺少 ${tier} 权重体积 (${net.file}: ${net.bytes})`
    );
  }

  // engine-wasm.json 与 lock 同源
  const assetsManifestPath = path.join(assetsDir, 'engine-wasm.json');
  if (!fs.existsSync(assetsManifestPath)) {
    problems.push('missing engine-assets/engine-wasm.json');
  } else {
    const m = JSON.parse(fs.readFileSync(assetsManifestPath, 'utf8'));
    check(m.abiVersion === lock.abiVersion, `engine-wasm.json abiVersion ${m.abiVersion} != lock`);
    check(m.wasmSha256 === lock.wasm.sha256, 'engine-wasm.json wasmSha256 != lock');
    check(m.brotliSha256 === lock.wasmBr.sha256, 'engine-wasm.json brotliSha256 != lock');
    check(m.engineRef === lock.engineRef, `engine-wasm.json engineRef ${m.engineRef} != lock ${lock.engineRef}`);
    check(m.variant === lock.variant, `engine-wasm.json variant ${m.variant} != lock ${lock.variant}`);
  }
}

if (problems.length > 0) {
  console.error(`[engine:verify] ${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error('[engine:verify] 修复：pnpm --filter @xiangqix/app engine:sync --from-release');
  process.exit(1);
}

console.log(
  `[engine:verify] ok: abi ${lock.abiVersion} (${lock.provenance}), raw ${lock.wasm.bytes} B, brotli ${lock.wasmBr.bytes} B, engineRef ${lock.engineRef}`
);
