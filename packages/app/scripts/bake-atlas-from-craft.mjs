/**
 * Bake craft deterministic sRGB atlases via Chromium (single golden rasterizer).
 * Writes packages/app/src/board-skins/atlases/{themeId}--{font}--{t|s}--{coords}--x{scale}/
 * (WeChat-safe `--` separators; never `__` or `@`.)
 *
 * Requires: craft `npm run dev` on :3000 OR CRAFT_URL env, and playwright chromium.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outRoot = path.resolve(__dirname, '../src/board-skins/atlases');
const craftUrl = (process.env.CRAFT_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const scale = Number(process.env.ATLAS_SCALE || 1);

/**
 * Package matrix (weapp ≤2MB / subpackage):
 * 3 themes × kaiti-serif × 简/繁 only.
 * Calligraphy / seal stay H5-SVG-only — not packaged for weapp.
 */
const BAKE_COMBOS = [
  ...['xuan-rosewood', 'imperial-lacquer', 'song-celadon'].flatMap((themeId) =>
    [true, false].map((useTraditionalChar) => ({
      themeId,
      fontScheme: 'kaiti-serif',
      useTraditionalChar,
      showCoordinates: true,
    })),
  ),
];

async function main() {
  fs.mkdirSync(outRoot, { recursive: true });
  // Prefer system Chrome — bundled Playwright Chromium may be unsupported on older macOS.
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(180_000);

  console.log(`[bake-atlas] open ${craftUrl}`);
  await page.goto(craftUrl, { waitUntil: 'networkidle' });

  // Ensure craft kit CSS fonts are in the document before baking glyphs.
  await page.addStyleTag({ url: `${craftUrl}/src/xiangqi-kit/styles/xiangqi-kit.css` }).catch(() => {});
  await page.waitForTimeout(800);

  const results = await page.evaluate(
    async ({ combos, scale }) => {
      const raster = await import('/src/xiangqi-kit/raster.ts');
      const toB64 = (bytes) => {
        let s = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          s += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        return btoa(s);
      };
      const out = [];
      for (const combo of combos) {
        const { themeId, fontScheme, useTraditionalChar, showCoordinates } = combo;
        const bundle = await raster.bakeXiangqiAtlasBundle({
          themeId,
          fontScheme,
          useTraditionalChar,
          showCoordinates,
          scale,
        });
        const boardPng = await raster.canvasToSrgbPng(bundle.boardCanvas);
        const piecesPng = await raster.canvasToSrgbPng(bundle.piecesCanvas);
        const fxPng = await raster.canvasToSrgbPng(bundle.fxCanvas);
        const manifest = {
          ...bundle.manifest,
          sheets: {
            board: {
              ...bundle.manifest.sheets.board,
              bytes: boardPng.bytes.byteLength,
              sha256: boardPng.sha256,
            },
            pieces: {
              ...bundle.manifest.sheets.pieces,
              bytes: piecesPng.bytes.byteLength,
              sha256: piecesPng.sha256,
            },
            fx: {
              ...bundle.manifest.sheets.fx,
              bytes: fxPng.bytes.byteLength,
              sha256: fxPng.sha256,
            },
          },
        };
        out.push({
          themeId,
          fontScheme,
          useTraditionalChar,
          showCoordinates,
          scale,
          manifest,
          boardB64: toB64(boardPng.bytes),
          piecesB64: toB64(piecesPng.bytes),
          fxB64: toB64(fxPng.bytes),
          boardFile: manifest.sheets.board.filename,
          piecesFile: manifest.sheets.pieces.filename,
          fxFile: manifest.sheets.fx.filename,
        });
        raster.clearAtlasCache();
      }
      return out;
    },
    { combos: BAKE_COMBOS, scale },
  );

  /** WeChat mini-program ignores path segments with `@` — rewrite craft `@Nx` → `-Nx`. */
  const wechatSafeName = (name) => String(name).replace(/@/g, '-');

  for (const item of results) {
    // WeChat reserves `__name__` dirs — use `--` separators, never `__`.
    const dirName = [
      item.themeId,
      item.fontScheme,
      item.useTraditionalChar ? 't' : 's',
      item.showCoordinates ? 'coords' : 'plain',
      `x${item.scale}`,
    ].join('--');
    const dir = path.join(outRoot, dirName);
    fs.mkdirSync(dir, { recursive: true });

    const boardFile = wechatSafeName(item.boardFile);
    const piecesFile = wechatSafeName(item.piecesFile);
    const fxFile = wechatSafeName(item.fxFile);
    const manifest = structuredClone(item.manifest);
    if (manifest?.sheets?.board) manifest.sheets.board.filename = boardFile;
    if (manifest?.sheets?.pieces) manifest.sheets.pieces.filename = piecesFile;
    if (manifest?.sheets?.fx) manifest.sheets.fx.filename = fxFile;

    // Drop any previous craft `@` artifacts so loaders never pick a broken path.
    for (const f of fs.readdirSync(dir)) {
      if (f.includes('@') || f.endsWith('.png') || f.endsWith('.json')) {
        try {
          fs.unlinkSync(path.join(dir, f));
        } catch {
          /* ignore */
        }
      }
    }

    fs.writeFileSync(path.join(dir, boardFile), Buffer.from(item.boardB64, 'base64'));
    fs.writeFileSync(path.join(dir, piecesFile), Buffer.from(item.piecesB64, 'base64'));
    fs.writeFileSync(path.join(dir, fxFile), Buffer.from(item.fxB64, 'base64'));
    fs.writeFileSync(path.join(dir, 'xiangqi-atlas-manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(`[bake-atlas] wrote ${dirName} (${boardFile})`);
  }

  await browser.close();

  // Regenerate static manifest registry so weapp can resolve every baked combo.
  const dirs = fs
    .readdirSync(outRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const registryPath = path.resolve(__dirname, '../src/components/board/atlas/atlasRegistry.ts');
  const imports = dirs
    .map((dir, i) => `import m${i} from '@/board-skins/atlases/${dir}/xiangqi-atlas-manifest.json';`)
    .join('\n');
  const entries = dirs.map((dir, i) => `  '${dir}': m${i} as CrossPlatformAtlasManifest,`).join('\n');
  fs.writeFileSync(
    registryPath,
    `/* AUTO-GENERATED by scripts/bake-atlas-from-craft.mjs — do not edit by hand. */
import type { CrossPlatformAtlasManifest } from '@/xiangqi-kit/raster';
import type { AtlasBundleKey } from './resolveAtlasBundle';
import { atlasBundleDirName } from './resolveAtlasBundle';

${imports}

const MANIFESTS: Record<string, CrossPlatformAtlasManifest> = {
${entries}
};

export function getPackagedAtlasManifest(key: AtlasBundleKey): CrossPlatformAtlasManifest | null {
  const dir = atlasBundleDirName({ ...key, scale: key.scale ?? 1 });
  return MANIFESTS[dir] ?? null;
}

/** Prefer exact prefs match, then degrade font → kaiti, charset → traditional. */
export function resolvePackagedAtlasKey(key: AtlasBundleKey): AtlasBundleKey {
  const scale = key.scale ?? 1;
  const candidates: AtlasBundleKey[] = [
    { ...key, scale },
    { ...key, scale, fontScheme: 'kaiti-serif' },
    { ...key, scale, useTraditionalChar: true },
    { ...key, scale, fontScheme: 'kaiti-serif', useTraditionalChar: true },
    {
      themeId: 'xuan-rosewood',
      fontScheme: 'kaiti-serif',
      useTraditionalChar: true,
      showCoordinates: true,
      scale,
    },
  ];
  for (const c of candidates) {
    if (getPackagedAtlasManifest(c)) return c;
  }
  return candidates[candidates.length - 1];
}
`,
  );
  console.log(`[bake-atlas] wrote registry (${dirs.length} manifests) → atlasRegistry.ts`);
  console.log(`[bake-atlas] done → ${outRoot} (${results.length} bundles)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
