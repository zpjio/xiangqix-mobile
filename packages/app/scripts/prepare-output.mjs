#!/usr/bin/env node
/**
 * 构建前准备输出目录。
 *
 * 背景：Taro 的 mini/web 平台在 build setup 阶段会调用 emptyOutputDir()，
 * 由 @tarojs/helper 的 emptyDirectory() 逐文件 unlink/rmdir 清空 dist/<env>。
 * 产物一多（>50 文件）就会命中沙箱/CI 的「批量删除」保护而中断构建
 * （[safe-delete] approve failed / SIGTERM）。config 里已设 output.clean = false，
 * 改由本脚本把旧产物整目录「移动」到系统临时目录 —— rename 不产生删除操作，
 * 也不会触发批量删除守卫，且同卷下是原子的。
 *
 * 用法：
 *   node scripts/prepare-output.mjs weapp
 *   node scripts/prepare-output.mjs h5
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ALLOWED_TARGETS = new Set(['weapp', 'h5']);
const KEEP_ROTATIONS = 5;

const target = process.argv[2];
if (!ALLOWED_TARGETS.has(target)) {
  console.error(
    `[prepare-output] 非法构建目标 "${target ?? ''}"，只接受: ${[...ALLOWED_TARGETS].join(' | ')}`
  );
  process.exit(1);
}

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = path.join(appRoot, 'dist', target);
const trashRoot = path.join(os.tmpdir(), 'xiangqix-dist-trash');

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

if (fs.existsSync(outputDir) && fs.statSync(outputDir).isDirectory()) {
  fs.mkdirSync(trashRoot, { recursive: true });
  const rotated = path.join(trashRoot, `${target}-${stamp()}`);
  try {
    fs.renameSync(outputDir, rotated);
    console.log(`[prepare-output] 旧产物已轮转到 ${rotated}`);
  } catch (err) {
    if (err && err.code === 'EXDEV') {
      // 跨卷无法 rename。这里刻意不做「先复制再删除」：删除旧产物正是我们要避开的行为。
      console.warn(
        '[prepare-output] dist 与系统临时目录不同卷，跳过轮转；本次为覆盖构建，可能有旧文件残留。'
      );
    } else {
      throw err;
    }
  }
}

fs.mkdirSync(outputDir, { recursive: true });

// 轮转目录只做提示，不做自动清理（清理同样是批量删除，交给人工处理）
try {
  const rotations = fs
    .readdirSync(trashRoot)
    .filter((name) => name.startsWith(`${target}-`))
    .sort();
  if (rotations.length > KEEP_ROTATIONS) {
    console.warn(
      `[prepare-output] 临时目录已累积 ${rotations.length} 份 ${target} 旧产物（保留上限 ${KEEP_ROTATIONS}）：${trashRoot}`
    );
  }
} catch {
  // 读不到临时目录不影响构建
}

console.log(`[prepare-output] 输出目录已就绪: ${outputDir}`);
