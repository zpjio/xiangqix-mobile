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
 *   6. 微信小程序 wasm 布局（源码层）：运行时正本在 worker 目录外，且 workers/ 有同源校验副本
 *
 * 接入 `pnpm check`：任何一项不通过就阻断构建，避免“声称 vX、实为别的东西”。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditWeappMvp } from './audit-mvp.mjs';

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

// 微信硬规则：Worker 内用 WXWebAssembly 时，运行时 .wasm 必须在 worker 目录**之外**，
// 因为 workers/ 只会打包 .js，非 .js 文件会被静默剔除 —— 线上表现就是 `load wasm failed!`
// 然后降级到基础引擎。另需在 workers/ 放一份同源副本：微信开发者工具上传发行包时会去
// worker 目录读该 wasm 做校验，缺失即 ENOENT 上传失败（但它不会被打进包，仅工具校验用途）。
// 这里在源码层把运行时路径钉死；实际 dist 字节与两份副本一致性由 build:weapp 末尾的
// verify-weapp-wasm-layout.mjs 校验。
const weappSource = fs.readFileSync(
  path.join(appRoot, 'src/nnue/weappWeightsProvider.ts'),
  'utf8'
);
const configSource = fs.readFileSync(path.join(appRoot, 'config/index.ts'), 'utf8');
const runtimeWasmPath = weappSource.match(/WEAPP_WASM_PATH\s*=\s*['"]([^'"]+)['"]/)?.[1];
const copyTargets = [
  ...configSource.matchAll(
    /from:\s*['"]engine-assets\/xiangqix_engine\.wasm\.br['"],\s*to:\s*['"]([^'"]+)['"]/g
  ),
].map((m) => m[1]);
const inWorkerDir = (p) => p.split('/').includes('workers');
const runtimeCopyTarget = copyTargets.find((p) => !inWorkerDir(p));
const uploadProbeTarget = 'dist/weapp/workers/xiangqix_engine.wasm.br';

check(Boolean(runtimeWasmPath), 'weappWeightsProvider.ts 缺少 WEAPP_WASM_PATH');
check(
  !runtimeWasmPath || !inWorkerDir(runtimeWasmPath),
  `运行时 wasm 路径 "${runtimeWasmPath}" 位于 workers/ 内（微信打包会剔除该 wasm）`
);
check(Boolean(runtimeCopyTarget), 'config/index.ts 缺少 worker 目录外的 wasm 正本 copy pattern');
check(
  copyTargets.length === 2,
  `config/index.ts 应有且仅有 2 条 wasm.br copy pattern（正本 + workers 校验副本），实际 ${copyTargets.length} 条`
);
check(
  Boolean(runtimeWasmPath && runtimeCopyTarget) &&
    runtimeCopyTarget === `dist/weapp/${runtimeWasmPath}`,
  `wasm 路径不一致：正本 copy 到 "${runtimeCopyTarget}"，运行时读 "${runtimeWasmPath}"`
);
check(
  copyTargets.includes(uploadProbeTarget),
  `config/index.ts 缺少 ${uploadProbeTarget} 的校验副本 copy pattern（开发者工具上传会 ENOENT）`
);

// 小程序消费纯 WebAssembly 1.0 MVP 变体 `weapp-mvp-i32`（防止误锁 simd128 或含 post-MVP 指令产物）。
check(
  lock.variant === 'weapp-mvp-i32' || lock.variant === 'scalar',
  `variant ${lock.variant} != weapp-mvp-i32（小程序 WXWebAssembly 禁止 simd128）`
);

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

  if (lock.variant === 'weapp-mvp-i32' || lock.abiVersion === 5) {
    const mvpAudit = auditWeappMvp(wasm);
    check(
      mvpAudit.ok,
      `weapp-mvp-i32 字节码门禁失败（0xfc=${mvpAudit.fcCount}, sign-ext=${mvpAudit.signExtCount}, simd=${mvpAudit.simdCount}, i64=${mvpAudit.i64BoundaryViolations.join(',')})`
    );
  }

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
  const isSafeWeightUrl = (raw) => {
    if (typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    const hostMatch = trimmed.match(/^https:\/\/([^/]+)\//);
    if (!hostMatch) return false;
    const host = hostMatch[1].split('@').pop().split(':')[0].toLowerCase();
    const isOssHost =
      host === 'xiangqix.com' ||
      host === 'www.xiangqix.com' ||
      host === 'dl.xiangqix.com' ||
      host === 'aliyuncs.com' ||
      (host.endsWith('.aliyuncs.com') && (host.startsWith('oss-') || host.includes('.oss-')));
    if (isOssHost) return false;
    return (
      trimmed.startsWith('https://api.xiangqix.com/v1/download/') ||
      trimmed.startsWith('https://cdn.xiangqix.com/')
    );
  };
  for (const [tier, net] of Object.entries(lock.nets)) {
    check(netManifestSrc.includes(net.sha256), `netManifest.ts 缺少 ${tier} 权重 sha256 (${net.file})`);
    check(
      netManifestSrc.includes(String(net.bytes)),
      `netManifest.ts 缺少 ${tier} 权重体积 (${net.file}: ${net.bytes})`
    );
    check(
      isSafeWeightUrl(net.url),
      `engine.lock.json ${tier} 权重 URL 必须走内网代理或 CDN（禁止 OSS 公网直连）：${net.url}`
    );
    check(
      netManifestSrc.includes(net.url),
      `netManifest.ts 缺少 ${tier} 权重 URL：${net.url}`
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
  console.error('[engine:verify] 产物漂移修复：pnpm --filter @xiangqix/app engine:sync --from-release');
  console.error('[engine:verify] wasm 路径问题：正本在 dist/weapp/engine/ 且 WEAPP_WASM_PATH 指向它，workers/ 下留同源校验副本');
  process.exit(1);
}

console.log(
  `[engine:verify] ok: abi ${lock.abiVersion} (${lock.variant}, ${lock.provenance}), raw ${lock.wasm.bytes} B, brotli ${lock.wasmBr.bytes} B, engineRef ${lock.engineRef}`
);
