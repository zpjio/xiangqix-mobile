#!/usr/bin/env node
/**
 * 从品牌图标（public/pwa-512x512.png）一键生成 iOS / Android / 鸿蒙三端原生图标与深色启动图。
 * 消除 Capacitor 默认白色占位图标与冷启动白屏闪烁（深色背景色 #15110E 对齐默认暗黑主题）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appRoot = path.resolve(__dirname, '..');
const srcIcon = path.join(appRoot, 'public/pwa-512x512.png');

const DARK_BG = { r: 21, g: 17, b: 14, alpha: 1 }; // #15110E

if (!fs.existsSync(srcIcon)) {
  throw new Error(`[assets:native] 找不到品牌源图: ${srcIcon}`);
}

async function writeIcon(outPath, size, { flatten = false, paddingRatio = 0 } = {}) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const innerSize = Math.max(1, Math.round(size * (1 - paddingRatio * 2)));
  const resized = await sharp(srcIcon)
    .resize(innerSize, innerSize, { fit: 'cover' })
    .png()
    .toBuffer();

  let pipeline = sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: flatten ? DARK_BG : { r: 0, g: 0, b: 0, alpha: 0 },
    },
  }).composite([{ input: resized, gravity: 'center' }]);

  if (flatten) {
    pipeline = pipeline.flatten({ background: DARK_BG });
  }
  await pipeline.png({ compressionLevel: 9 }).toFile(outPath);
}

async function writeSplash(outPath, width, height) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const minSide = Math.min(width, height);
  const logoSize = Math.max(96, Math.round(minSide * 0.24));
  const cornerRadius = Math.round(logoSize * 0.22);

  const maskSvg = Buffer.from(
    `<svg width="${logoSize}" height="${logoSize}" viewBox="0 0 ${logoSize} ${logoSize}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect x="0" y="0" width="${logoSize}" height="${logoSize}" rx="${cornerRadius}" ry="${cornerRadius}" fill="#ffffff"/>` +
      `</svg>`
  );

  const roundedLogo = await sharp(srcIcon)
    .resize(logoSize, logoSize, { fit: 'cover' })
    .composite([{ input: maskSvg, blend: 'dest-in' }])
    .png()
    .toBuffer();

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: DARK_BG,
    },
  })
    .composite([{ input: roundedLogo, gravity: 'center' }])
    .flatten({ background: DARK_BG })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

async function main() {
  // 1. iOS AppIcon (1024x1024 不透明 RGB，符合 App Store 规范) + Splash (2732x2732 深色底)
  const iosAssets = path.join(appRoot, 'ios/App/App/Assets.xcassets');
  if (fs.existsSync(iosAssets)) {
    await writeIcon(path.join(iosAssets, 'AppIcon.appiconset/AppIcon-512@2x.png'), 1024, {
      flatten: true,
    });
    for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
      await writeSplash(path.join(iosAssets, 'Splash.imageset', name), 2732, 2732);
    }
    console.log('[assets:native] iOS AppIcon & Splash updated');
  }

  // 2. Android mipmap 图标 + adaptive foreground + 深色 Splash
  const androidRes = path.join(appRoot, 'android/app/src/main/res');
  if (fs.existsSync(androidRes)) {
    const densities = [
      ['mdpi', 48, 108],
      ['hdpi', 72, 162],
      ['xhdpi', 96, 216],
      ['xxhdpi', 144, 324],
      ['xxxhdpi', 192, 432],
    ];
    for (const [density, launcherSize, fgSize] of densities) {
      const dir = path.join(androidRes, `mipmap-${density}`);
      await writeIcon(path.join(dir, 'ic_launcher.png'), launcherSize, { flatten: true });
      await writeIcon(path.join(dir, 'ic_launcher_round.png'), launcherSize, { flatten: true });
      await writeIcon(path.join(dir, 'ic_launcher_foreground.png'), fgSize, {
        flatten: false,
        paddingRatio: 0.18,
      });
    }

    const splashes = [
      ['drawable/splash.png', 480, 800],
      ['drawable-port-mdpi/splash.png', 320, 480],
      ['drawable-port-hdpi/splash.png', 480, 800],
      ['drawable-port-xhdpi/splash.png', 720, 1280],
      ['drawable-port-xxhdpi/splash.png', 960, 1600],
      ['drawable-port-xxxhdpi/splash.png', 1280, 1920],
      ['drawable-land-mdpi/splash.png', 480, 320],
      ['drawable-land-hdpi/splash.png', 800, 480],
      ['drawable-land-xhdpi/splash.png', 1280, 720],
      ['drawable-land-xxhdpi/splash.png', 1600, 960],
      ['drawable-land-xxxhdpi/splash.png', 1920, 1280],
    ];
    for (const [rel, w, h] of splashes) {
      const target = path.join(androidRes, rel);
      if (fs.existsSync(path.dirname(target))) {
        await writeSplash(target, w, h);
      }
    }
    console.log('[assets:native] Android mipmap & Splash updated');
  }

  // 3. HarmonyOS AppScope & entry 图标
  const ohosIcons = [
    path.join(appRoot, 'ohos/AppScope/resources/base/media/app_icon.png'),
    path.join(appRoot, 'ohos/entry/src/main/resources/base/media/app_icon.png'),
  ];
  for (const outPath of ohosIcons) {
    if (fs.existsSync(path.dirname(outPath))) {
      await writeIcon(outPath, 512, { flatten: true });
    }
  }
  console.log('[assets:native] HarmonyOS icons updated');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
