#!/usr/bin/env node
/**
 * 象棋X 公测性能体积预算自检脚本（H5 + WeApp）
 * 用法：pnpm perf:budget [--strict]
 */
import fs from 'node:fs';
import path from 'node:path';

const STRICT = process.argv.includes('--strict');
const ROOT = process.cwd();
const H5_DIST = path.join(ROOT, 'packages/app/dist/h5');
const WEAPP_DIST = path.join(ROOT, 'packages/app/dist/weapp');

const KB = 1024;
const MB = 1024 * 1024;

function fmtKB(bytes) {
  return `${(bytes / KB).toFixed(1)} KB`;
}

function fmtMB(bytes) {
  return `${(bytes / MB).toFixed(2)} MB`;
}

function walkFiles(dir, baseDir = dir) {
  const result = [];
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      const stat = fs.statSync(full);
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      result.push({ full, rel, size: stat.size });
    }
  }
  return result;
}

const warnings = [];
const errors = [];

function checkBudget(ok, msg, isError = false) {
  if (ok) {
    console.log(`  [PASS] ${msg}`);
  } else if (isError) {
    errors.push(msg);
    console.error(`  [FAIL] ${msg}`);
  } else {
    warnings.push(msg);
    console.warn(`  [WARN] ${msg}`);
  }
}

console.log('=== 象棋X 构建体积与性能预算报告 ===\n');

// ── 1. H5 产物审计 ──
if (!fs.existsSync(H5_DIST)) {
  warnings.push('dist/h5 不存在，请先运行 pnpm build:h5');
  console.warn('[H5] dist/h5 不存在，跳过 H5 审计。\n');
} else {
  const h5Files = walkFiles(H5_DIST);
  const jsFiles = h5Files.filter((f) => /^(?:js|chunk)\/.+\.js$/.test(f.rel));
  const entryJsFiles = jsFiles.filter((f) => f.rel.startsWith('js/'));
  const asyncChunks = jsFiles.filter((f) => f.rel.startsWith('chunk/'));
  const cssFiles = h5Files.filter((f) => /^css\/.+\.css$/.test(f.rel));

  const totalEntryJs = entryJsFiles.reduce((s, f) => s + f.size, 0);
  const totalAsyncJs = asyncChunks.reduce((s, f) => s + f.size, 0);
  const largestAsync = asyncChunks.reduce((max, f) => (f.size > max.size ? f : max), {
    rel: '-',
    size: 0,
  });

  console.log('[H5 产物体积明细]');
  console.log('  初始入口 JS（js/*）:');
  for (const f of [...entryJsFiles].sort((a, b) => b.size - a.size)) {
    console.log(`    - ${f.rel}: ${fmtKB(f.size)}`);
  }
  console.log(`  异步分包 Top 10（共 ${asyncChunks.length} 个，合计 ${fmtKB(totalAsyncJs)}）:`);
  for (const f of [...asyncChunks].sort((a, b) => b.size - a.size).slice(0, 10)) {
    console.log(`    - ${f.rel}: ${fmtKB(f.size)}`);
  }
  console.log('  样式表（css/*）:');
  for (const f of cssFiles) {
    console.log(`    - ${f.rel}: ${fmtKB(f.size)}`);
  }

  // 内容哈希校验
  const HASH_RE = /\.[0-9a-f]{8,}\.js$/i;
  const unhashedJs = jsFiles.filter((f) => !HASH_RE.test(f.rel));
  checkBudget(
    unhashedJs.length === 0,
    `H5 所有 JS 文件均带 contenthash（未带哈希: ${unhashedJs.map((f) => f.rel).join(', ') || '无'}）`,
    true
  );

  // 重复打包校验：engineClient / XiangqiBoard 应当仅存在于 1 个 chunk 中
  let engineHits = [];
  let boardHits = [];
  for (const f of jsFiles) {
    const content = fs.readFileSync(f.full, 'utf8');
    if (content.includes('handleEngineWorkerMessage')) engineHits.push(f.rel);
    if (content.includes('中国象棋九路十线棋盘')) boardHits.push(f.rel);
  }
  checkBudget(
    engineHits.length <= 1,
    `engineClient 无重复打包（出现于 ${engineHits.length} 个 chunk: ${engineHits.join(', ') || '无'}）`,
    true
  );
  checkBudget(
    boardHits.length <= 1,
    `XiangqiBoard SVG 棋盘无重复打包（出现于 ${boardHits.length} 个 chunk: ${boardHits.join(', ') || '无'}）`,
    true
  );

  // 体积阈值校验
  checkBudget(
    totalEntryJs <= 850 * KB,
    `H5 初始入口 JS 总计 ${fmtKB(totalEntryJs)}（预算 <= 850.0 KB）`
  );
  checkBudget(
    largestAsync.size <= 450 * KB,
    `H5 最大单异步 chunk ${largestAsync.rel} = ${fmtKB(largestAsync.size)}（预算 <= 450.0 KB）`
  );
  checkBudget(
    totalEntryJs + totalAsyncJs <= 2.4 * MB,
    `H5 全站 JS 合计 ${fmtMB(totalEntryJs + totalAsyncJs)}（预算 <= 2.40 MB，优化前基线 3.67 MB）`
  );
  console.log('');
}

// ── 2. WeApp 产物审计 ──
if (!fs.existsSync(WEAPP_DIST)) {
  warnings.push('dist/weapp 不存在，请先运行 pnpm build:weapp');
  console.warn('[WeApp] dist/weapp 不存在，跳过 WeApp 审计。\n');
} else {
  const SUBPACKAGES = ['packagePlay', 'packageOpening', 'packageStudio'];
  const weappFiles = walkFiles(WEAPP_DIST);
  const buckets = { main: 0, packagePlay: 0, packageOpening: 0, packageStudio: 0 };
  const mainTop = [];

  for (const f of weappFiles) {
    // workers/ 下非 .js 文件不会被微信计入实际上传包（upload-probe 副本仅给 DevTools 校验）
    if (f.rel.startsWith('workers/') && !f.rel.endsWith('.js')) {
      continue;
    }
    const sub = SUBPACKAGES.find((p) => f.rel.startsWith(`${p}/`));
    if (sub) {
      buckets[sub] += f.size;
    } else {
      buckets.main += f.size;
      mainTop.push(f);
    }
  }

  console.log('[WeApp 包体积明细（不含 workers/ 非 .js 校验副本）]');
  console.log(`  主包合计: ${fmtKB(buckets.main)} (${fmtMB(buckets.main)})`);
  console.log('  主包 Top 8 文件:');
  for (const f of mainTop.sort((a, b) => b.size - a.size).slice(0, 8)) {
    console.log(`    - ${f.rel}: ${fmtKB(f.size)}`);
  }
  for (const sub of SUBPACKAGES) {
    console.log(`  分包 ${sub}: ${fmtKB(buckets[sub])} (${fmtMB(buckets[sub])})`);
  }

  checkBudget(
    buckets.main <= 1.5 * MB,
    `WeApp 主包 ${fmtMB(buckets.main)}（红线 <= 1.50 MB）`,
    true
  );
  for (const sub of SUBPACKAGES) {
    checkBudget(
      buckets[sub] <= 1.8 * MB,
      `WeApp 分包 ${sub} ${fmtMB(buckets[sub])}（预算 <= 1.80 MB）`
    );
  }
  console.log('');
}

if (errors.length > 0 || (STRICT && warnings.length > 0)) {
  console.error(
    `体积预算检查未通过：${errors.length} 项失败，${warnings.length} 项告警。`
  );
  process.exit(1);
}
console.log(
  `体积预算检查完成：0 项失败，${warnings.length} 项告警。`
);
