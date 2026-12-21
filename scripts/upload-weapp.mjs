import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const projectConfigPath = path.join(repoRoot, 'packages/app/project.config.json');
const rootPkgPath = path.join(repoRoot, 'package.json');
const weappDistDir = path.join(repoRoot, 'packages/app/dist/weapp');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function resolvePrivateKeyPem(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    throw new Error('缺少 WEAPP_PRIVATE_KEY 环境变量（请在 GitHub Secrets 中配置小程序代码上传私钥）');
  }
  if (trimmed.includes('-----BEGIN')) {
    return trimmed.replace(/\\n/g, '\n') + '\n';
  }
  const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
  if (!decoded.includes('-----BEGIN')) {
    throw new Error('WEAPP_PRIVATE_KEY 格式无效：请提供原始 PEM 文本或其 base64 编码');
  }
  return decoded + '\n';
}

function loadMiniprogramCi() {
  const require = createRequire(import.meta.url);
  const externalDir = process.env.MINIPROGRAM_CI_DIR;
  if (externalDir) {
    return require(path.join(externalDir, 'node_modules/miniprogram-ci'));
  }
  return require('miniprogram-ci');
}

async function main() {
  if (!fs.existsSync(path.join(weappDistDir, 'app.json'))) {
    throw new Error(`未找到小程序构建产物：${path.join(weappDistDir, 'app.json')}，请先执行 pnpm build:weapp`);
  }

  const projectConfig = readJson(projectConfigPath);
  const rootPkg = readJson(rootPkgPath);

  const appid = (process.env.WEAPP_APPID || projectConfig.appid || '').trim();
  if (!appid) {
    throw new Error('缺少小程序 AppID（请配置 WEAPP_APPID 或检查 packages/app/project.config.json）');
  }

  const runNumber = process.env.GITHUB_RUN_NUMBER || String(Math.floor(Date.now() / 1000));
  const baseVersion = (rootPkg.version || '1.0.0').split('.').slice(0, 2).join('.');
  const version = (process.env.WEAPP_VERSION || '').trim() || `${baseVersion}.${runNumber}`;
  const shortSha = (process.env.GITHUB_SHA || '').slice(0, 7);
  const defaultDesc = shortSha ? `CI 自动构建上传 (${shortSha})` : 'CI 自动构建上传';
  const desc = (process.env.WEAPP_DESC || '').trim() || defaultDesc;
  const robotRaw = Number(process.env.WEAPP_ROBOT || 1);
  const robot = Number.isInteger(robotRaw) && robotRaw >= 1 && robotRaw <= 30 ? robotRaw : 1;
  const previewQrPath = (process.env.WEAPP_PREVIEW_QR_PATH || '').trim();

  const pemContent = resolvePrivateKeyPem(process.env.WEAPP_PRIVATE_KEY);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xq-mp-ci-'));
  const keyFilePath = path.join(tmpDir, 'private.key');
  fs.writeFileSync(keyFilePath, pemContent, { mode: 0o600 });

  const ciSetting = {
    es6: Boolean(projectConfig.setting?.es6 ?? true),
    es7: Boolean(projectConfig.setting?.enhance ?? true),
    minify: Boolean(projectConfig.setting?.minified ?? true),
    minifyJS: Boolean(projectConfig.setting?.minified ?? true),
    minifyWXML: Boolean(projectConfig.setting?.minifyWXML ?? true),
    minifyWXSS: Boolean(projectConfig.setting?.minifyWXSS ?? true),
    autoPrefixWXSS: Boolean(projectConfig.setting?.postcss ?? false),
  };

  try {
    const ci = loadMiniprogramCi();
    const project = new ci.Project({
      appid,
      type: 'miniProgram',
      projectPath: weappDistDir,
      privateKeyPath: keyFilePath,
      ignores: ['node_modules/**/*'],
    });

    console.log(`[weapp-ci] 开始上传小程序体验/开发版: appid=${appid}, version=${version}, robot=${robot}`);
    console.log(`[weapp-ci] 版本备注: ${desc}`);

    const uploadResult = await ci.upload({
      project,
      version,
      desc,
      setting: ciSetting,
      robot,
      onProgressUpdate: (task) => {
        if (task && typeof task === 'object' && task._msg) {
          console.log(`[weapp-ci] ${task._msg}`);
        }
      },
    });

    console.log('[weapp-ci] 上传完成:', JSON.stringify(uploadResult?.subPackageInfo || uploadResult || {}));

    if (previewQrPath) {
      fs.mkdirSync(path.dirname(previewQrPath), { recursive: true });
      console.log(`[weapp-ci] 正在生成预览二维码 -> ${previewQrPath}`);
      await ci.preview({
        project,
        desc,
        setting: ciSetting,
        robot,
        qrcodeFormat: 'image',
        qrcodeOutputDest: previewQrPath,
      });
      console.log('[weapp-ci] 预览二维码已生成');
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[weapp-ci] 执行失败:', err instanceof Error ? err.message : err);
  process.exit(1);
});
