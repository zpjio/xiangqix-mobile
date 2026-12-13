#!/usr/bin/env node
/**
 * 同步 xiangqix-engine 的 wasm 产物到 `packages/app/engine-assets/`，并维护仓库根 `engine.lock.json`。
 *
 * 用法：
 *   node scripts/sync-engine-wasm.mjs --from-release [tag]     # 从 GitHub Release 拉取并校验（默认，发版后使用）
 *   node scripts/sync-engine-wasm.mjs --from-file <wasm>       # 用本地编译产物（发版前的开发路径）
 *   ... --update-lock                                          # 允许把新的 sha256/体积写回 lock
 *
 * 设计要点：
 * - **引擎仓是 wasm 的唯一 owner**，本脚本只消费产物，绝不 cargo build。
 * - 产物 sha256、体积、ABI 版本、导出名清单全部对齐 `engine.lock.json`；不一致直接失败。
 * - 小程序侧需要 Brotli 变体（WXWebAssembly 只能加载代码包内文件，主包体积敏感）。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { auditWeappMvp } from './audit-mvp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const repoRoot = path.resolve(appRoot, '../..');
const assetsDir = path.join(appRoot, 'engine-assets');
const lockPath = path.join(repoRoot, 'engine.lock.json');
const RELEASE_BASE = 'https://github.com/zpjio/xiangqix-engine/releases/download';

// 小程序 WXWebAssembly 消费纯 WebAssembly 1.0 MVP + 零 i64 变体 `weapp-mvp-i32`（ABI 5）。
// 引擎仓 release workflow 挂出的附件名固定为 `xiangqix_engine-<variant>.wasm[.br]`。
const args = process.argv.slice(2);
const variantIdx = args.indexOf('--variant');
const VARIANT = (variantIdx >= 0 ? args[variantIdx + 1] : null) || 'weapp-mvp-i32';

const MAX_RAW_BYTES = 640 * 1024;
const MAX_BROTLI_BYTES = 140 * 1024;

const fromFileIdx = args.indexOf('--from-file');
const fromFile = fromFileIdx >= 0 ? args[fromFileIdx + 1] : null;
const fromRelease = args.includes('--from-release') || !fromFile;
const updateLock = args.includes('--update-lock');
const explicitTag = !fromFile && args[args.indexOf('--from-release') + 1];
const tag = explicitTag && !explicitTag.startsWith('--') ? explicitTag : null;

function die(msg) {
  console.error(`[engine:sync] ${msg}`);
  process.exit(1);
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

if (!fs.existsSync(lockPath)) die(`missing lock file: ${lockPath}`);
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));

async function download(url) {
  const resp = await fetch(url, { redirect: 'follow' });
  if (!resp.ok) throw new Error(`GET ${url} -> ${resp.status}`);
  return new Uint8Array(await resp.arrayBuffer());
}

let wasm;
let provenance;
let engineRef = tag || lock.engineRef;
let remoteWasmBr = null;

if (fromFile) {
  provenance = 'local-build';
  if (!fs.existsSync(fromFile)) die(`missing wasm file: ${fromFile}`);
  wasm = new Uint8Array(fs.readFileSync(fromFile));
  console.log(`[engine:sync] local build: ${fromFile}`);
} else {
  provenance = 'release';
  const base = `${RELEASE_BASE}/${engineRef}`;
  console.log(`[engine:sync] release ${engineRef} (variant ${VARIANT})`);
  try {
    wasm = await download(`${base}/xiangqix_engine-${VARIANT}.wasm`);
    remoteWasmBr = await download(`${base}/xiangqix_engine-${VARIANT}.wasm.br`);
  } catch (err) {
    die(
      `cannot fetch release artifacts (${err.message}).\n` +
        `  先打 tag 让引擎仓发布 wasm，或临时用 --from-file <本地 wasm>。`
    );
  }
}

// ---- 结构校验：ABI 版本 + 导出清单与 lock 完全一致 -------------------------------
const module = new WebAssembly.Module(wasm);
const imports = WebAssembly.Module.imports(module).map((i) => `${i.module}.${i.name}`);
const exportsList = WebAssembly.Module.exports(module)
  .map((e) => e.name)
  .filter((n) => n !== 'memory');

const probe = new WebAssembly.Instance(module, {
  env: { xiangqix_now_ms: () => Date.now() },
});
const abi = probe.exports.xiangqix_wasm_abi_version();
if (abi !== lock.abiVersion) {
  die(`abi ${abi} != lock.abiVersion ${lock.abiVersion}（引擎侧 ABI 破坏性变更时先更新 lock 再 --update-lock）`);
}
const expectImports = lock.imports.map((i) => `${i.module}.${i.name}`).sort();
if (JSON.stringify(imports.sort()) !== JSON.stringify(expectImports)) {
  die(`import mismatch: expected ${expectImports} got ${imports}`);
}
const expectExports = lock.exports.slice().sort();
if (JSON.stringify(exportsList.slice().sort()) !== JSON.stringify(expectExports)) {
  die(`export mismatch: expected ${expectExports} got ${exportsList.slice().sort()}`);
}

if (VARIANT === 'weapp-mvp-i32') {
  const audit = auditWeappMvp(wasm);
  if (!audit.ok) {
    die(`weapp-mvp-i32 MVP audit failed: ${JSON.stringify(audit)}`);
  }
}

if (wasm.length > MAX_RAW_BYTES) die(`wasm ${wasm.length} B exceeds ${MAX_RAW_BYTES} B budget`);

// ---- Brotli（小程序变体） --------------------------------------------------------
const wasmBr = remoteWasmBr
  ? Buffer.from(remoteWasmBr)
  : zlib.brotliCompressSync(Buffer.from(wasm), {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: wasm.length,
      },
    });
if (wasmBr.length > MAX_BROTLI_BYTES) die(`wasm.br ${wasmBr.length} B exceeds ${MAX_BROTLI_BYTES} B`);

// ---- 落盘 ------------------------------------------------------------------------
const wasmSha = sha256(wasm);
const brSha = sha256(wasmBr);
const lockWasm = lock.wasm;
const drift = [];
if (lockWasm.bytes !== wasm.length) drift.push(`bytes ${lockWasm.bytes} -> ${wasm.length}`);
if (lockWasm.sha256 !== wasmSha) drift.push(`sha256 ${lockWasm.sha256.slice(0, 12)}… -> ${wasmSha.slice(0, 12)}…`);
if (lock.wasmBr.sha256 !== brSha) drift.push(`wasm.br sha256 变更`);
if (provenance === 'release' && lock.provenance !== 'release') drift.push(`provenance ${lock.provenance} -> release`);
if (lock.engineRef !== engineRef) drift.push(`engineRef ${lock.engineRef} -> ${engineRef}`);
if (lock.variant !== VARIANT) drift.push(`variant ${lock.variant} -> ${VARIANT}`);

if (drift.length > 0 && !updateLock) {
  die(
    `产物与 lock 不一致（如需接受请加 --update-lock）：\n  - ${drift.join('\n  - ')}`
  );
}

fs.mkdirSync(assetsDir, { recursive: true });
fs.writeFileSync(path.join(assetsDir, 'xiangqix_engine.wasm'), wasm);
fs.writeFileSync(path.join(assetsDir, 'xiangqix_engine.wasm.br'), wasmBr);

const assetsManifest = {
  engineRef,
  provenance,
  variant: VARIANT,
  source: fromFile ? `local:${path.basename(fromFile)}` : `${RELEASE_BASE}/${engineRef}`,
  abiVersion: abi,
  wasmBytes: wasm.length,
  wasmSha256: wasmSha,
  brotliBytes: wasmBr.length,
  brotliSha256: brSha,
  imports,
  abi: `${abi} (see xiangqix-engine docs/wasm-abi.md)`,
};
fs.writeFileSync(
  path.join(assetsDir, 'engine-wasm.json'),
  `${JSON.stringify(assetsManifest, null, 2)}\n`
);

if (updateLock) {
  const next = {
    ...lock,
    engineRef,
    provenance,
    variant: VARIANT,
    wasm: { file: 'xiangqix_engine.wasm', bytes: wasm.length, sha256: wasmSha },
    wasmBr: { file: 'xiangqix_engine.wasm.br', bytes: wasmBr.length, sha256: brSha },
  };
  fs.writeFileSync(lockPath, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`[engine:sync] lock updated (${provenance})`);
} else if (drift.length > 0) {
  console.log(`[engine:sync] lock drift accepted? no (should not reach here)`);
}

console.log(
  `[engine:sync] ok: abi ${abi}, raw ${wasm.length} B, brotli ${wasmBr.length} B, sha256 ${wasmSha.slice(0, 12)}…`
);
