#!/usr/bin/env node
/**
 * 构建后校验小程序 wasm 的落盘位置（微信 WXWebAssembly 的硬规则 + DevTools 上传怪癖）。
 *
 * 官方文档：在 Worker 内使用 WXWebAssembly 时，.wasm 文件需要放在 worker 目录外，
 * 因为 worker 目录只会打包 .js 文件，非 .js 文件会被忽略。
 * https://developers.weixin.qq.com/miniprogram/dev/framework/performance/wasm.html
 *
 * 线上曾因此报 `load wasm failed!` 并降级到基础引擎，而本地 dist 一切正常、Node 测试
 * 全绿——因为只有微信上传代码包时才会剔除 workers/ 下的非 .js 文件。
 *
 * 两个约束必须同时满足：
 *   1. 运行时读的 wasm（WEAPP_WASM_PATH）在 worker 目录外，且字节与 lock 一致 —— 保证线上能加载。
 *   2. workers/ 下有一份同源副本 —— 微信开发者工具上传发行包时会去 worker 目录读该 wasm
 *      做校验（缺失即 ENOENT 上传失败），但打包时仍会剔除它，所以它只用于过工具校验。
 *
 * 由 build:weapp 末尾调用；与源码层的 engine:verify 互补（那里查路径，这里查实际字节）。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const repoRoot = path.resolve(appRoot, '../..');

const problems = [];
const check = (cond, msg) => {
  if (!cond) problems.push(msg);
};
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const lock = JSON.parse(fs.readFileSync(path.join(repoRoot, 'engine.lock.json'), 'utf8')).wasmBr;
const distRoot = path.join(appRoot, 'dist/weapp');

const source = fs.readFileSync(
  path.join(appRoot, 'src/nnue/weappWeightsProvider.ts'),
  'utf8'
);
const runtimePath = source.match(/WEAPP_WASM_PATH\s*=\s*['"]([^'"]+)['"]/)?.[1];
check(Boolean(runtimePath), 'weappWeightsProvider.ts 缺少 WEAPP_WASM_PATH');
check(
  !runtimePath || !runtimePath.split('/').includes('workers'),
  `运行时 wasm 路径 "${runtimePath}" 位于 workers/ 内（微信会剔除）`
);
check(fs.existsSync(distRoot), 'dist/weapp 不存在，请先跑 build:weapp');

/** 读取一份产物并核对与 lock 同源，返回 Buffer 供跨副本逐字节比对。 */
function readAndVerify(relPath, label) {
  const full = path.join(distRoot, relPath);
  if (!fs.existsSync(full)) {
    problems.push(`${label} 不存在: dist/weapp/${relPath}`);
    return null;
  }
  const buf = fs.readFileSync(full);
  check(buf.length === lock.bytes, `${label} ${buf.length} B != lock ${lock.bytes} B`);
  check(sha256(buf) === lock.sha256, `${label} sha256 与 lock 不一致`);
  return buf;
}

const runtime = runtimePath ? readAndVerify(runtimePath, '运行时正本') : null;
const uploadProbeRel = `workers/${path.basename(runtimePath || lock.file)}`;
const probe = readAndVerify(uploadProbeRel, 'workers/ 上传校验副本');

// 两份不仅要各自与 lock 同源，还必须逐字节相同（防止其中一份是占位/过期文件）。
if (runtime && probe) {
  check(runtime.equals(probe), '运行时正本与 workers/ 校验副本不是逐字节一致');
}

check(
  fs.existsSync(path.join(distRoot, 'workers/xiangqiEngine.js')),
  'dist/weapp/workers/xiangqiEngine.js 不存在'
);

if (problems.length > 0) {
  console.error(`[weapp-wasm-layout] ${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(
  `[weapp-wasm-layout] ok: 正本 ${runtimePath} 在 worker 目录外且与 lock 一致；workers/ 下有逐字节同源的校验副本`
);
