import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { encodeRgbaToPng } from '@wasslcheck/core';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = join(rootDir, 'dist');
const iconsDir = join(distDir, 'icons');

mkdirSync(iconsDir, { recursive: true });

// Bundle service worker + popup with @wasslcheck/core inlined (100% self-contained offline extension!)
await esbuild.build({
  entryPoints: [join(rootDir, 'src/background.ts'), join(rootDir, 'src/popup.ts')],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outdir: distDir,
  minify: true,
});

copyFileSync(join(rootDir, 'manifest.json'), join(distDir, 'manifest.json'));
copyFileSync(join(rootDir, 'src/popup.html'), join(distDir, 'popup.html'));

// Generate crisp emerald/gold WasslCheck shield icons (16, 48, 128px) using pure-TS PNG encoder
function generateShieldIcon(size) {
  const data = new Uint8ClampedArray(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.44;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      if (dist <= rOuter) {
        // Emerald rounded shield badge
        const grad = y / size;
        data[idx] = Math.round(16 * (1 - grad) + 4 * grad);
        data[idx + 1] = Math.round(185 * (1 - grad) + 120 * grad);
        data[idx + 2] = Math.round(129 * (1 - grad) + 87 * grad);
        data[idx + 3] = 255;

        // Crisp white checkmark
        const nx = (x - cx) / rOuter;
        const ny = (y - cy) / rOuter;
        const onLeftArm = nx >= -0.45 && nx <= -0.05 && Math.abs(ny - (nx + 0.35)) < 0.16;
        const onRightArm = nx >= -0.05 && nx <= 0.5 && Math.abs(ny - (-nx + 0.25)) < 0.16;
        if (onLeftArm || onRightArm) {
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
        }
      } else {
        data[idx + 3] = 0;
      }
    }
  }
  return encodeRgbaToPng({ width: size, height: size, data });
}

for (const size of [16, 48, 128]) {
  writeFileSync(join(iconsDir, `icon${size}.png`), generateShieldIcon(size));
}

console.log('✓ Built WasslCheck Chrome/Edge MV3 extension -> apps/extension/dist');
