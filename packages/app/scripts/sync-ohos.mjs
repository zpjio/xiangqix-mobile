// 将 dist/h5 同步到 HarmonyOS 工程 rawfile（先执行 build:h5）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'dist/h5');
const dst = path.join(root, 'ohos/entry/src/main/resources/rawfile/h5');
if (!fs.existsSync(src)) throw new Error('dist/h5 not found, run build:h5 first');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log(`[sync-ohos] ${src} -> ${dst}`);
