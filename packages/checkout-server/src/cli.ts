#!/usr/bin/env node
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CheckoutEngine } from './engine.js';
import { createCheckoutHttpServer, resolveDefaultAssetPaths } from './http-server.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.WASSLCHECK_PORT ?? 4242);
const host = process.env.WASSLCHECK_HOST ?? '127.0.0.1';
const demoMode = process.env.WASSLCHECK_DEMO !== 'false';

const engine = new CheckoutEngine({
  merchantRip: process.env.WASSLCHECK_MERCHANT_RIP ?? '00799999000000020091',
  merchantName: process.env.WASSLCHECK_MERCHANT_NAME ?? 'أكاديمية الجزائر للبرمجة — DZ Dev Academy',
  webhookSecret: process.env.WASSLCHECK_WEBHOOK_SECRET ?? 'whsec_dev_local_change_in_production',
  signalSecret: process.env.WASSLCHECK_SIGNAL_SECRET ?? 'sigsec_dev_local_change_in_production',
  adminApiKey: process.env.WASSLCHECK_ADMIN_KEY ?? 'admin_dev_local_change_in_production',
  defaultAutoApproveMaxDzd: Number(process.env.WASSLCHECK_AUTO_APPROVE_MAX ?? 1500),
  defaultRequireBankSignal: process.env.WASSLCHECK_REQUIRE_BANK_SIGNAL !== 'false',
  allowLocalWebhookTargets: demoMode,
  storagePath: process.env.WASSLCHECK_DB_PATH,
});

const assets = resolveDefaultAssetPaths(__dirname);

const server = createCheckoutHttpServer({
  engine,
  widgetBundlePath: assets.widgetBundlePath,
  demoHtmlPath: assets.demoHtmlPath,
  enableDemoEndpoints: demoMode,
});

server.listen(port, host, () => {
  console.log(`\n✓ WasslCheck Self-Hosted BaridiMob Checkout Server running at http://${host}:${port}/`);
  console.log(`  Admin Panel:   http://${host}:${port}/admin`);
  console.log(`  Hosted Pay:    http://${host}:${port}/pay/<sessionId>`);
  console.log(`  JS Widget:     http://${host}:${port}/wasslcheck-checkout.js`);
  console.log(`  Storage:       ${engine.getStorageKind()}`);
  console.log(`  Merchant RIP:  ${engine.getMerchantPublicInfo().merchantRip}`);
  console.log(`  Demo Sandbox:  ${demoMode ? 'ENABLED (live storefront at /)' : 'DISABLED (production auth enforced)'}\n`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    server.close(() => {
      engine.close();
      process.exit(0);
    });
  });
}
