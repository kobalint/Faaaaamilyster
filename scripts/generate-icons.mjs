import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const MASTER_LOGO = path.join(ROOT, 'resources/logo-clean.png');

async function exists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function renderSquareIcon(outPath, size, fillRatio = 0.8) {
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const innerSize = Math.round(size * fillRatio);
  const logoResized = await sharp(MASTER_LOGO)
    .resize(innerSize, innerSize, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite([{ input: logoResized, gravity: 'center' }])
    .png()
    .toFile(outPath);
}

async function renderTransparentForeground(outPath, size, fillRatio = 0.62) {
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const innerSize = Math.round(size * fillRatio);

  // Convert pure white pixels to transparent for adaptive foreground
  const { data, info } = await sharp(MASTER_LOGO)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (r >= 248 && g >= 248 && b >= 248) {
      data[i + 3] = 0;
    }
  }

  const transparentResized = await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .resize(innerSize, innerSize, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: transparentResized, gravity: 'center' }])
    .png()
    .toFile(outPath);
}

async function main() {
  if (!(await exists(MASTER_LOGO))) {
    throw new Error(`Missing master logo at ${MASTER_LOGO}`);
  }

  await fs.mkdir(path.join(ROOT, 'public/icons'), { recursive: true });
  await fs.copyFile(MASTER_LOGO, path.join(ROOT, 'public/icons/logo.png'));

  await renderSquareIcon(path.join(ROOT, 'public/icons/icon-192.png'), 192, 0.8);
  await renderSquareIcon(path.join(ROOT, 'public/icons/icon-512.png'), 512, 0.8);
  await renderSquareIcon(path.join(ROOT, 'public/icons/apple-touch-icon.png'), 180, 0.8);
  await renderSquareIcon(path.join(ROOT, 'resources/icon-1024.png'), 1024, 0.8);

  const androidResDir = path.join(ROOT, 'android/app/src/main/res');
  if (await exists(androidResDir)) {
    const densities = [
      { folder: 'mipmap-mdpi', launcher: 48, foreground: 108 },
      { folder: 'mipmap-hdpi', launcher: 72, foreground: 162 },
      { folder: 'mipmap-xhdpi', launcher: 96, foreground: 216 },
      { folder: 'mipmap-xxhdpi', launcher: 144, foreground: 324 },
      { folder: 'mipmap-xxxhdpi', launcher: 192, foreground: 432 },
    ];
    for (const d of densities) {
      const dir = path.join(androidResDir, d.folder);
      await renderSquareIcon(path.join(dir, 'ic_launcher.png'), d.launcher, 0.8);
      await renderSquareIcon(path.join(dir, 'ic_launcher_round.png'), d.launcher, 0.72);
      await renderTransparentForeground(
        path.join(dir, 'ic_launcher_foreground.png'),
        d.foreground,
        0.62
      );
    }
    const bgXml = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FFFFFF</color>\n</resources>\n`;
    await fs.writeFile(
      path.join(androidResDir, 'values/ic_launcher_background.xml'),
      bgXml,
      'utf8'
    );
    console.log('Synced Android mipmap icons.');
  }

  const iosIconSet = path.join(
    ROOT,
    'ios/App/App/Assets.xcassets/AppIcon.appiconset'
  );
  if (await exists(iosIconSet)) {
    await renderSquareIcon(path.join(iosIconSet, 'AppIcon-512@2x.png'), 1024, 0.8);
    console.log('Synced iOS AppIcon-512@2x.png (1024x1024).');
  }

  console.log('Generated Faaaaamilyster balloon icons successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
