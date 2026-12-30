import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ccpToRip } from '@wasslcheck/core';
import {
  CheckoutEngine,
  createCheckoutHttpServer,
  parseAlgeriePosteNotification,
  signWebhookPayload,
  verifyWebhookSignature,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const MERCHANT_RIP = ccpToRip('200').rip; // 00799999000000020091
const OTHER_RIP = ccpToRip('1012344597').rip;

function makeBaridiMobPdf(opts: {
  amountDzd: number;
  recipientRip: string;
  txId: string;
  dateStr: string;
  pdfDate: string;
  producer?: string;
  tamperAmount?: boolean;
}): string {
  const amountOp = opts.tamperAmount
    ? `1 1 1 rg 248 654 90 17 re f\n0.08 0.08 0.10 rg BT /F3 11.8 Tf 1 0 0 1 254.5 662.2 Tm (${opts.amountDzd.toFixed(2)}) Tj ET`
    : `BT /F1 11 Tf 1 0 0 1 250 660 Tm (${opts.amountDzd.toFixed(2)}) Tj ET`;

  const stream = [
    'BT /F1 11 Tf 1 0 0 1 255 760 Tm (Algeria Poste) Tj ET',
    'BT /F1 11 Tf 1 0 0 1 175 742 Tm (Receipt for operation in the system BaridiMob) Tj ET',
    'BT /F1 11 Tf 1 0 0 1 90 660 Tm (Amount) Tj ET',
    amountOp,
    'BT /F1 11 Tf 1 0 0 1 90 636 Tm (Operation date:) Tj ET',
    `BT /F1 11 Tf 1 0 0 1 250 636 Tm (${opts.dateStr}) Tj ET`,
    'BT /F1 11 Tf 1 0 0 1 90 612 Tm (Recipient:) Tj ET',
    `BT /F1 11 Tf 1 0 0 1 250 612 Tm (${opts.recipientRip}) Tj ET`,
    'BT /F1 11 Tf 1 0 0 1 90 588 Tm (Operation type:) Tj ET',
    'BT /F1 11 Tf 1 0 0 1 250 588 Tm (TRANSFER) Tj ET',
    'BT /F1 11 Tf 1 0 0 1 90 564 Tm (External id:) Tj ET',
    `BT /F1 11 Tf 1 0 0 1 250 564 Tm (${opts.txId}) Tj ET`,
    'BT /F1 10 Tf 1 0 0 1 162 70 Tm (Quartier des affaires, 16024, Bab Ezzouar, Algeria) Tj ET',
  ].join('\n');

  const fontRefs = opts.tamperAmount ? '/F1 6 0 R /F3 7 0 R' : '/F1 6 0 R';
  const extraFont = opts.tamperAmount
    ? '7 0 obj << /Type /Font /Subtype /Type1 /BaseFont /ZZZYYY+Helvetica >> endobj\n'
    : '';
  const producer = opts.producer ?? (opts.tamperAmount ? 'iLovePDF Online Editor' : 'OpenPDF 1.3.30');

  const pdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << ${fontRefs} >> >> /Contents 4 0 R >> endobj\n4 0 obj << /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n5 0 obj << /Producer (${producer}) /CreationDate (${opts.pdfDate}) /ModDate (${opts.pdfDate}) >> endobj\n6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /ABCDEF+Helvetica >> endobj\n${extraFont}trailer << /Size 8 /Root 1 0 R /Info 5 0 R >>\nstartxref\n0\n%%EOF\n`;
  return Buffer.from(pdf, 'utf-8').toString('base64');
}

describe('HMAC-SHA256 Webhooks & Algérie Poste Notification Parser', () => {
  it('signs and verifies HMAC-SHA256 webhook payloads accurately', () => {
    const body = JSON.stringify({ type: 'payment.confirmed', orderId: 'ORD-1' });
    const sig = signWebhookPayload(body, 'whsec_test_123', 1767090000);
    expect(verifyWebhookSignature(body, sig, 'whsec_test_123', 300, 1767090050).valid).toBe(true);
    expect(verifyWebhookSignature(`${body} `, sig, 'whsec_test_123', 300, 1767090050).valid).toBe(false);
    expect(verifyWebhookSignature(body, sig, 'whsec_wrong', 300, 1767090050).valid).toBe(false);
    expect(verifyWebhookSignature(body, sig, 'whsec_test_123', 300, 1767091000).valid).toBe(false);
  });

  it('parses French, Arabic & English Algérie Poste credit notifications and ignores outgoing debits', () => {
    const fr = parseAlgeriePosteNotification(
      'Algérie Poste: Vous avez reçu un virement de 2 507,00 DZD sur votre compte CCP.'
    );
    expect(fr.isIncomingCredit).toBe(true);
    expect(fr.amountDzd).toBe(2507);

    const ar = parseAlgeriePosteNotification('بريد الجزائر: تم استلام تحويل بمبلغ 4512 دج في حسابك.');
    expect(ar.isIncomingCredit).toBe(true);
    expect(ar.amountDzd).toBe(4512);

    const outgoing = parseAlgeriePosteNotification('Algérie Poste: Votre compte a été débité de 2507.00 DZD.');
    expect(outgoing.isIncomingCredit).toBe(false);
  });
});

describe('CheckoutEngine — Dual-Tier BaridiMob Automated Verification', () => {
  const now = new Date('2026-12-30T12:00:00+01:00');
  const receiptTime = new Date('2026-12-30T12:03:00+01:00');

  function makeEngine() {
    const deliveredWebhooks: Array<{ url: string; body: string; headers: Record<string, string> }> = [];
    const engine = new CheckoutEngine({
      merchantRip: MERCHANT_RIP,
      merchantName: 'Test Store DZ',
      webhookSecret: 'whsec_secret_999',
      signalSecret: 'sigsec_secret_999',
      adminApiKey: 'admin_999',
      defaultAutoApproveMaxDzd: 1500,
      defaultRequireBankSignal: true,
      defaultWebhookUrl: 'https://merchant.example.dz/webhooks/wasslcheck',
      webhookDispatcher: async (url, body, headers) => {
        deliveredWebhooks.push({ url, body, headers });
        return { ok: true, status: 200 };
      },
    });
    return { engine, deliveredWebhooks };
  }

  it('allocates distinct unique amounts across concurrent sessions with identical base price', () => {
    const { engine } = makeEngine();
    const s1 = engine.createSession({ orderId: 'ORD-1', baseAmountDzd: 2500 }, now);
    const s2 = engine.createSession({ orderId: 'ORD-2', baseAmountDzd: 2500 }, now);
    const s3 = engine.createSession({ orderId: 'ORD-3', baseAmountDzd: 2500 }, now);

    const amounts = new Set([s1.payableAmountDzd, s2.payableAmountDzd, s3.payableAmountDzd]);
    expect(amounts.size).toBe(3);
    expect(s1.payableAmountDzd).toBeGreaterThan(2500);
    expect(s1.payableAmountDzd).toBeLessThanOrEqual(2599);
  });

  it('rejects a forged in-place number-edited PDF instantly and never confirms the order', async () => {
    const { engine, deliveredWebhooks } = makeEngine();
    const session = engine.createSession({ orderId: 'ORD-FORGED', baseAmountDzd: 2500 }, now);

    const forgedBase64 = makeBaridiMobPdf({
      amountDzd: session.payableAmountDzd,
      recipientRip: MERCHANT_RIP,
      txId: '013199990001',
      dateStr: '30.12.2026 12:02:10',
      pdfDate: "D:20261230120215+01'00'",
      tamperAmount: true,
    });

    const { session: updated, report } = await engine.submitReceipt(
      session.id,
      { fileName: 'forged.pdf', bytesBase64: forgedBase64 },
      receiptTime
    );

    expect(updated.status).toBe('REJECTED');
    expect(report.verdict).toBe('LIKELY_FORGED');
    expect(deliveredWebhooks.some((w) => w.headers['X-WasslCheck-Event'] === 'payment.confirmed')).toBe(false);
  });

  it('completes full Dual Confirmation (Clean PDF -> RECEIPT_VERIFIED -> Algérie Poste Notification -> CONFIRMED + Signed HMAC Webhook)', async () => {
    const { engine, deliveredWebhooks } = makeEngine();
    const session = engine.createSession(
      { orderId: 'ORD-DUAL', baseAmountDzd: 3000, requireBankSignal: true },
      now
    );

    const cleanBase64 = makeBaridiMobPdf({
      amountDzd: session.payableAmountDzd,
      recipientRip: MERCHANT_RIP,
      txId: '013199990042',
      dateStr: '30.12.2026 12:02:20',
      pdfDate: "D:20261230120225+01'00'",
    });

    // Step 1: Customer uploads clean receipt -> RECEIPT_VERIFIED (still awaiting real bank notification!)
    const step1 = await engine.submitReceipt(
      session.id,
      { fileName: 'clean.pdf', bytesBase64: cleanBase64 },
      receiptTime
    );
    expect(step1.session.status).toBe('RECEIPT_VERIFIED');
    expect(step1.report.verdict).toBe('LIKELY_AUTHENTIC');

    // Step 2: Merchant phone forwards real Algérie Poste credit notification with exact unique amount -> CONFIRMED!
    const signalResult = await engine.ingestBankNotification(
      {
        source: 'android_notification',
        senderLabel: 'BaridiMob',
        messageText: `Algérie Poste: Vous avez reçu un virement de ${session.payableAmountDzd.toFixed(2)} DZD.`,
      },
      new Date('2026-12-30T12:04:00+01:00')
    );

    expect(signalResult.matched).toBe(true);
    expect(signalResult.session?.status).toBe('CONFIRMED');
    expect(signalResult.session?.confirmationMethod).toBe('dual_pdf_and_notification');

    // Verify signed HMAC-SHA256 webhook was delivered
    const confirmedWebhook = deliveredWebhooks.find(
      (w) => w.headers['X-WasslCheck-Event'] === 'payment.confirmed'
    );
    expect(confirmedWebhook).toBeDefined();
    const verify = verifyWebhookSignature(
      confirmedWebhook!.body,
      confirmedWebhook!.headers['X-WasslCheck-Signature'],
      'whsec_secret_999',
      300,
      Math.floor(new Date('2026-12-30T12:04:05+01:00').getTime() / 1000)
    );
    expect(verify.valid).toBe(true);

    // Step 3: Replaying the exact same clean PDF on a second order MUST be blocked!
    const session2 = engine.createSession(
      { orderId: 'ORD-REPLAY', baseAmountDzd: session.payableAmountDzd, useUniqueAmount: false },
      new Date('2026-12-30T12:05:00+01:00')
    );
    const replayAttempt = await engine.submitReceipt(
      session2.id,
      { fileName: 'reused.pdf', bytesBase64: cleanBase64 },
      new Date('2026-12-30T12:05:30+01:00')
    );
    expect(replayAttempt.session.status).toBe('REJECTED');
    expect(replayAttempt.report.findings.some((f) => f.code === 'RECEIPT_REPLAY_DETECTED')).toBe(true);
  });

  it('blocks three-way scams (wrong recipient RIP) and backdated old receipts predating checkout creation', async () => {
    const { engine } = makeEngine();
    const session = engine.createSession({ orderId: 'ORD-SCAM', baseAmountDzd: 1000, requireBankSignal: false }, now);

    // Wrong recipient RIP
    const wrongRipPdf = makeBaridiMobPdf({
      amountDzd: session.payableAmountDzd,
      recipientRip: OTHER_RIP,
      txId: '013199990077',
      dateStr: '30.12.2026 12:01:00',
      pdfDate: "D:20261230120105+01'00'",
    });
    const res1 = await engine.submitReceipt(session.id, { fileName: 'wrong_rip.pdf', bytesBase64: wrongRipPdf }, receiptTime);
    expect(res1.session.status).toBe('REJECTED');

    // Old receipt from 2 hours before checkout session was created!
    const session2 = engine.createSession({ orderId: 'ORD-OLD', baseAmountDzd: 1000, requireBankSignal: false }, now);
    const oldPdf = makeBaridiMobPdf({
      amountDzd: session2.payableAmountDzd,
      recipientRip: MERCHANT_RIP,
      txId: '013199990088',
      dateStr: '30.12.2026 09:30:00',
      pdfDate: "D:20261230093005+01'00'",
    });
    const res2 = await engine.submitReceipt(session2.id, { fileName: 'old.pdf', bytesBase64: oldPdf }, receiptTime);
    expect(res2.session.status).toBe('REJECTED');
  });

  it('auto-approves small low-risk orders when requireBankSignal is false and amount <= autoApproveMaxDzd', async () => {
    const { engine, deliveredWebhooks } = makeEngine();
    const session = engine.createSession(
      { orderId: 'ORD-SMALL', baseAmountDzd: 800, requireBankSignal: false, autoApproveMaxDzd: 1500 },
      now
    );
    const cleanPdf = makeBaridiMobPdf({
      amountDzd: session.payableAmountDzd,
      recipientRip: MERCHANT_RIP,
      txId: '013199990099',
      dateStr: '30.12.2026 12:02:00',
      pdfDate: "D:20261230120205+01'00'",
    });
    const res = await engine.submitReceipt(session.id, { fileName: 'small.pdf', bytesBase64: cleanPdf }, receiptTime);
    expect(res.session.status).toBe('CONFIRMED');
    expect(res.session.confirmationMethod).toBe('forensic_auto_approve');
    expect(deliveredWebhooks.some((w) => w.headers['X-WasslCheck-Event'] === 'payment.confirmed')).toBe(true);
  });

  it('validates returnUrl strictly (allows https:// and blocks javascript: XSS schemes)', () => {
    const { engine } = makeEngine();
    const ok = engine.createSession(
      { orderId: 'ORD-URL-OK', baseAmountDzd: 1200, returnUrl: 'https://store.dz/thanks?ok=1' },
      now
    );
    expect(ok.returnUrl).toBe('https://store.dz/thanks?ok=1');
    expect(ok.paymentPath).toBe(`/pay/${ok.id}`);

    expect(() =>
      engine.createSession(
        { orderId: 'ORD-URL-BAD', baseAmountDzd: 1200, returnUrl: 'javascript:alert(1)' },
        now
      )
    ).toThrow(/returnUrl/i);
  });
});

describe('HTTP Server — Hosted Payment Links (/pay/:id), Admin Panel (/admin) & Production Auth', () => {
  it('enforces X-WasslCheck-Admin-Key & X-WasslCheck-Signal-Secret and serves /admin, /pay/:id & widget aliases', async () => {
    const engine = new CheckoutEngine({
      merchantRip: MERCHANT_RIP,
      merchantName: 'DZ Pro Shop',
      webhookSecret: 'whsec_prod_123',
      signalSecret: 'sigsec_prod_456',
      adminApiKey: 'admin_prod_789',
      defaultRequireBankSignal: true,
    });

    const widgetPath = resolve(__dirname, '../../checkout-widget/dist/wasslcheck-checkout.js');
    const server = createCheckoutHttpServer({
      engine,
      widgetBundlePath: widgetPath,
      enableDemoEndpoints: false, // Production mode!
    });

    await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    try {
      // 1. /admin renders cleanly without exposing data
      const adminPage = await fetch(`${base}/admin`);
      expect(adminPage.status).toBe(200);
      expect(await adminPage.text()).toContain('WASSLCHECK_ADMIN_KEY');

      // 2. Unauthenticated POST /api/v1/sessions is blocked in production mode
      const unauth = await fetch(`${base}/api/v1/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: 'ORD-NOAUTH', baseAmountDzd: 2500 }),
      });
      expect(unauth.status).toBe(401);

      // 3. Authenticated POST /api/v1/sessions creates session & Hosted Payment Link
      const createdRes = await fetch(`${base}/api/v1/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-WasslCheck-Admin-Key': 'admin_prod_789',
        },
        body: JSON.stringify({
          orderId: 'ORD-HOSTED-1',
          baseAmountDzd: 2500,
          description: 'Pro Subscription',
          returnUrl: 'https://dzpro.example/done',
        }),
      });
      expect(createdRes.status).toBe(201);
      const { session } = (await createdRes.json()) as {
        session: { id: string; paymentPath: string; payableAmountDzd: number; merchantRip: string };
      };
      expect(session.paymentPath).toBe(`/pay/${session.id}`);

      // 4. GET /pay/:sessionId renders hosted mobile-first BaridiMob page with exact amount & RIP
      const payPage = await fetch(`${base}${session.paymentPath}`);
      expect(payPage.status).toBe(200);
      const payHtml = await payPage.text();
      expect(payHtml).toContain(session.merchantRip);
      expect(payHtml).toContain(session.payableAmountDzd.toFixed(2));
      expect(payHtml).not.toContain('data-demo='); // Sandbox buttons NEVER shown in production!

      // 5. Unknown session returns 404
      const missingPay = await fetch(`${base}/pay/wcs_does_not_exist`);
      expect(missingPay.status).toBe(404);

      // 6. Bank notification endpoint enforces X-WasslCheck-Signal-Secret
      const badSig = await fetch(`${base}/api/v1/signals/bank-notification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WasslCheck-Signal-Secret': 'wrong' },
        body: JSON.stringify({
          source: 'android_notification',
          messageText: `تم استلام تحويل بمبلغ ${session.payableAmountDzd} دج`,
        }),
      });
      expect(badSig.status).toBe(401);

      const goodSig = await fetch(`${base}/api/v1/signals/bank-notification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WasslCheck-Signal-Secret': 'sigsec_prod_456' },
        body: JSON.stringify({
          source: 'android_notification',
          messageText: `بريد الجزائر: تم استلام تحويل بمبلغ ${session.payableAmountDzd.toFixed(2)} دج`,
        }),
      });
      expect(goodSig.status).toBe(200);
      const sigJson = (await goodSig.json()) as { matched: boolean; session?: { status: string } };
      expect(sigJson.matched).toBe(true);
      expect(sigJson.session?.status).toBe('CONFIRMED');

      // 7. Both widget paths work + security headers present
      const w1 = await fetch(`${base}/wasslcheck-checkout.js`);
      const w2 = await fetch(`${base}/widget/wasslcheck-checkout.js`);
      expect(w1.status).toBe(200);
      expect(w2.status).toBe(200);
      expect(w1.headers.get('x-content-type-options')).toBe('nosniff');
      expect(w1.headers.get('x-frame-options')).toBe('DENY');

      // 8. Scannable QR Code SVG endpoint works cleanly
      const qrRes = await fetch(`${base}/api/v1/sessions/${session.id}/qr.svg`);
      expect(qrRes.status).toBe(200);
      expect(qrRes.headers.get('content-type')).toContain('image/svg+xml');
      expect(await qrRes.text()).toContain('<svg');
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
      engine.close();
    }
  });

  it('persists sessions durably across restarts in both SQLite WAL (.sqlite) and Atomic JSON (.json)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wasslcheck-storage-'));
    try {
      for (const fileName of ['checkout.sqlite', 'checkout.json']) {
        const dbPath = join(dir, fileName);
        const engine1 = new CheckoutEngine({
          merchantRip: MERCHANT_RIP,
          merchantName: 'Persist Test',
          webhookSecret: 'whsec_1',
          signalSecret: 'sigsec_1',
          adminApiKey: 'admin_1',
          storagePath: dbPath,
        });
        const created = engine1.createSession({ orderId: `ORD-${fileName}`, baseAmountDzd: 1800 });
        engine1.close();

        const engine2 = new CheckoutEngine({
          merchantRip: MERCHANT_RIP,
          merchantName: 'Persist Test',
          webhookSecret: 'whsec_1',
          signalSecret: 'sigsec_1',
          adminApiKey: 'admin_1',
          storagePath: dbPath,
        });
        const restored = engine2.getSession(created.id);
        expect(restored).not.toBeNull();
        expect(restored?.orderId).toBe(`ORD-${fileName}`);
        expect(restored?.payableAmountDzd).toBe(created.payableAmountDzd);
        engine2.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('automatically retries failed webhooks with exponential backoff and supports manual replay', async () => {
    let callCount = 0;
    const engine = new CheckoutEngine({
      merchantRip: MERCHANT_RIP,
      merchantName: 'Retry Test',
      webhookSecret: 'whsec_retry',
      signalSecret: 'sigsec_retry',
      adminApiKey: 'admin_retry',
      defaultWebhookUrl: 'https://merchant.example.dz/hook',
      webhookRetryDelaysMs: [15, 25],
      webhookDispatcher: async () => {
        callCount += 1;
        // Fail first 2 attempts with 503, succeed on 3rd!
        return callCount < 3 ? { ok: false, status: 503 } : { ok: true, status: 200 };
      },
    });

    const session = engine.createSession({ orderId: 'ORD-RETRY', baseAmountDzd: 2000 });
    await engine.approveSessionManually(session.id);

    // Wait briefly for the 15ms + 25ms exponential backoff retries to execute
    await new Promise((r) => setTimeout(r, 140));
    const logs = engine.getWebhookLogs();
    expect(logs[0]?.delivered).toBe(true);
    expect(logs[0]?.attempts).toBe(3);

    // Manual replay also increments attempts cleanly
    const replayed = await engine.retryWebhookDelivery(logs[0].id);
    expect(replayed.attempts).toBe(4);
    expect(replayed.delivered).toBe(true);
    engine.close();
  });

  it('enforces sliding-window rate limiting on public receipt submissions (HTTP 429)', async () => {
    const engine = new CheckoutEngine({
      merchantRip: MERCHANT_RIP,
      merchantName: 'Rate Test',
      webhookSecret: 'whsec_rate',
      signalSecret: 'sigsec_rate',
      adminApiKey: 'admin_rate',
    });
    const session = engine.createSession({ orderId: 'ORD-RATE', baseAmountDzd: 1000 });
    const server = createCheckoutHttpServer({
      engine,
      enableDemoEndpoints: false,
      receiptRateLimitPerMinute: 2,
    });
    await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    try {
      const sendReq = () =>
        fetch(`${base}/api/v1/sessions/${session.id}/receipt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: 'empty.pdf', bytesBase64: '' }),
        });

      const r1 = await sendReq();
      const r2 = await sendReq();
      const r3 = await sendReq();
      expect(r1.status).toBe(400); // Empty payload (allowed through limiter)
      expect(r2.status).toBe(400); // Allowed (2/2)
      expect(r3.status).toBe(429); // Rate limited!
      expect(r3.headers.get('retry-after')).toBeTruthy();
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
      engine.close();
    }
  });
});
