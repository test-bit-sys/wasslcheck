import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

await esbuild.build({
  entryPoints: [join(root, 'src/index.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'WasslCheckCheckout',
  target: 'es2022',
  minify: true,
  outfile: join(root, 'dist/wasslcheck-checkout.js'),
});

console.log('✓ Bundled embeddable widget -> packages/checkout-widget/dist/wasslcheck-checkout.js');
