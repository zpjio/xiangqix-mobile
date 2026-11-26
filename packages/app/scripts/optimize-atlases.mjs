/**
 * Compress packaged craft atlases for WeChat limits:
 * - single image/audio preferably ≤ 200KB
 * - subpackage soft ceiling ~2MB
 *
 * Keeps PNG + filenames; uses palette quantization (sharp).
 * Updates sheet byte sizes + sha256 in manifests.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const atlasRoot = path.resolve(__dirname, '../src/board-skins/atlases');
const LIMIT = 200 * 1024;
/** Also squeeze mid-size sheets (e.g. shared fx ~157KB) for subpackage headroom. */
const SOFT_TARGET = 96 * 1024;

async function compressPng(filePath) {
  const input = fs.readFileSync(filePath);
  if (input.length <= SOFT_TARGET) {
    return { bytes: input, changed: false };
  }

  const trials = [
    { quality: 70, colours: 256 },
    { quality: 55, colours: 192 },
    { quality: 45, colours: 128 },
    { quality: 35, colours: 96 },
    { quality: 25, colours: 64 },
  ];

  let best = input;
  for (const t of trials) {
    const out = await sharp(input)
      .png({
        compressionLevel: 9,
        adaptiveFiltering: true,
        palette: true,
        quality: t.quality,
        colours: t.colours,
        effort: 10,
      })
      .toBuffer();
    if (out.length < best.length) best = out;
    if (out.length <= SOFT_TARGET || (input.length > LIMIT && out.length <= LIMIT)) {
      best = out;
      if (out.length <= SOFT_TARGET) break;
    }
  }

  return { bytes: best, changed: best.length !== input.length };
}

async function optimizeDir(dir) {
  const manifestPath = path.join(dir, 'xiangqi-atlas-manifest.json');
  if (!fs.existsSync(manifestPath)) return;

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  let touched = false;

  for (const key of ['board', 'pieces', 'fx']) {
    const sheet = manifest.sheets?.[key];
    if (!sheet?.filename) continue;
    const filePath = path.join(dir, sheet.filename);
    if (!fs.existsSync(filePath)) continue;

    const before = fs.statSync(filePath).size;
    const { bytes, changed } = await compressPng(filePath);
    if (changed || bytes.length !== before) {
      fs.writeFileSync(filePath, bytes);
      sheet.bytes = bytes.byteLength;
      sheet.sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
      touched = true;
      const mark = bytes.length > LIMIT ? ' STILL>200K' : '';
      console.log(
        `[optimize-atlases] ${path.basename(dir)}/${sheet.filename}: ${(before / 1024).toFixed(0)}KB → ${(bytes.length / 1024).toFixed(0)}KB${mark}`,
      );
    }
  }

  if (touched) {
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
}

async function main() {
  if (!fs.existsSync(atlasRoot)) {
    console.log('[optimize-atlases] no atlases dir, skip');
    return;
  }
  const dirs = fs
    .readdirSync(atlasRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(atlasRoot, d.name));
  for (const dir of dirs) {
    await optimizeDir(dir);
  }
  console.log(`[optimize-atlases] done (${dirs.length} bundles)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
