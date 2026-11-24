/**
 * 语音包瘦身：剥离 m4a 顶层的 free / skip 填充块。
 *
 * 背景：afconvert 输出的 m4a 会预留一个约 3.2KB 的 free box（用于后续原地写入元数据），
 * 而单条着法语音的真实音频数据只有约 1.1KB —— 填充块占了文件体积的 60% 以上。
 * 82 条语音因此从约 250KB 膨胀到 656KB，且全部计入小程序主包（上限 2MB）。
 *
 * 删除 free/skip 会让其后的 mdat 前移，必须同步修正 moov 内 stco/co64 的 chunk offset，
 * 否则播放器按旧偏移读不到音频数据（表现为能播但无声 / 直接报错）。
 *
 * 安全策略：
 * - 仅当整个 box 结构可完整解析、且每一处 chunk offset 都能映射到新位置时才写回；
 *   任何异常一律原样保留该文件（宁可不瘦身，也不产出坏文件）。
 * - 幂等：已无填充块的文件直接跳过，可安全重复执行。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const audioDir = path.resolve(__dirname, '../src/assets/audio');

const FILLER_TYPES = new Set(['free', 'skip']);
/** 可能包含 stco/co64 的容器 box 白名单，避免误入 udta/meta 等结构 */
const CONTAINER_TYPES = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);

/**
 * 解析 [start, end) 区间内连续的 box 列表。
 * @returns {Array<{type:string,start:number,size:number,headerSize:number,end:number}>|null} null 表示结构异常
 */
function parseBoxes(buf, start, end) {
  const boxes = [];
  let off = start;
  while (off + 8 <= end) {
    let size = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    let headerSize = 8;
    if (size === 1) {
      // 64 位 box 长度：largesize 紧跟 type
      if (off + 16 > end) return null;
      const hi = buf.readUInt32BE(off + 8);
      const lo = buf.readUInt32BE(off + 12);
      size = hi * 0x100000000 + lo;
      headerSize = 16;
    } else if (size === 0) {
      // size 为 0 表示延伸到文件末尾
      size = end - off;
    }
    // 长度必须能覆盖头部且不越界，否则视为损坏
    if (size < headerSize || off + size > end) return null;
    boxes.push({ type, start: off, size, headerSize, end: off + size });
    off += size;
  }
  // 必须刚好铺满区间，尾部残留说明结构不可信
  return off === end ? boxes : null;
}

/**
 * 剥离填充块。返回新 buffer；无需改动或无法安全处理时返回 null。
 */
function stripFiller(buf) {
  const top = parseBoxes(buf, 0, buf.length);
  if (!top) return null;

  const filler = top.filter((b) => FILLER_TYPES.has(b.type) && b.size > 8);
  if (filler.length === 0) return null;

  const kept = top.filter((b) => !filler.includes(b));
  // 记录每个保留 box 的新起点，用于把原始偏移映射到新文件
  let cursor = 0;
  for (const b of kept) {
    b.newStart = cursor;
    cursor += b.size;
  }

  const out = Buffer.alloc(cursor);
  for (const b of kept) buf.copy(out, b.newStart, b.start, b.end);

  /** 原始绝对偏移 -> 新文件偏移 */
  const remap = (value) => {
    for (const b of kept) {
      if (value >= b.start && value < b.end) return value - (b.start - b.newStart);
    }
    return null;
  };

  const moov = kept.find((b) => b.type === 'moov');
  if (!moov) return null;

  let patched = 0;
  let failed = false;

  const walk = (start, end) => {
    // 注意：这里解析的是新 buffer，box 内部相对布局与原始一致（仅位置平移）
    const boxes = parseBoxes(out, start, end);
    if (!boxes) {
      failed = true;
      return;
    }
    for (const box of boxes) {
      if (box.type === 'stco' || box.type === 'co64') {
        const entrySize = box.type === 'stco' ? 4 : 8;
        const count = out.readUInt32BE(box.start + box.headerSize + 4);
        const entriesStart = box.start + box.headerSize + 8;
        if (entriesStart + count * entrySize > box.end) {
          failed = true;
          return;
        }
        for (let i = 0; i < count; i++) {
          const pos = entriesStart + i * entrySize;
          const old = entrySize === 4 ? out.readUInt32BE(pos) : out.readBigUInt64BE(pos);
          const next = remap(Number(old));
          if (next === null) {
            failed = true;
            return;
          }
          if (entrySize === 4) out.writeUInt32BE(next, pos);
          else out.writeBigUInt64BE(BigInt(next), pos);
          patched += 1;
        }
      } else if (CONTAINER_TYPES.has(box.type)) {
        walk(box.start + box.headerSize, box.end);
        if (failed) return;
      }
    }
  };

  walk(moov.newStart + moov.headerSize, moov.newStart + moov.size);
  if (failed || patched === 0) return null;

  return out;
}

function main() {
  if (!fs.existsSync(audioDir)) {
    console.log(`[optimize-audio] 目录不存在，跳过：${audioDir}`);
    return;
  }

  const files = fs.readdirSync(audioDir).filter((f) => f.endsWith('.m4a'));
  let savedBytes = 0;
  let optimized = 0;
  let skipped = 0;
  let failed = 0;

  for (const name of files) {
    const file = path.join(audioDir, name);
    const before = fs.readFileSync(file);
    let after = null;
    try {
      after = stripFiller(before);
    } catch (err) {
      console.warn(`[optimize-audio] ${name} 解析失败，保持原样：${err.message}`);
      failed += 1;
      continue;
    }
    if (!after) {
      skipped += 1;
      continue;
    }
    // 兜底：瘦身后必须更小才写回
    if (after.length >= before.length) {
      skipped += 1;
      continue;
    }
    fs.writeFileSync(file, after);
    savedBytes += before.length - after.length;
    optimized += 1;
  }

  console.log(
    `[optimize-audio] 优化 ${optimized} 个 / 跳过 ${skipped} 个 / 失败 ${failed} 个，` +
      `节省 ${(savedBytes / 1024).toFixed(1)} KB`
  );
}

main();
