/**
 * WasslCheck Self-Hosted BaridiMob Checkout — Next.js App Router / Node.js Integration
 *
 * Environment variables required on your app backend:
 *   WASSLCHECK_SERVER_URL=https://pay.yourstore.dz
 *   WASSLCHECK_ADMIN_KEY=your_admin_key_from_env
 *   WASSLCHECK_WEBHOOK_SECRET=your_webhook_secret_from_env
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

const SERVER_URL = (process.env.WASSLCHECK_SERVER_URL ?? 'http://127.0.0.1:4242').replace(/\/$/, '');
const ADMIN_KEY = process.env.WASSLCHECK_ADMIN_KEY ?? '';
const WEBHOOK_SECRET = process.env.WASSLCHECK_WEBHOOK_SECRET ?? '';

export interface CreatedPaymentLink {
  sessionId: string;
  paymentUrl: string;
  payableAmountDzd: number;
  merchantRip: string;
}

/**
 * 1. Call from your backend checkout API route (e.g. POST /api/checkout/baridimob)
 */
export async function createBaridiMobCheckout(params: {
  orderId: string;
  baseAmountDzd: number;
  description: string;
  returnUrl: string;
  webhookUrl: string;
}): Promise<CreatedPaymentLink> {
  const res = await fetch(`${SERVER_URL}/api/v1/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-WasslCheck-Admin-Key': ADMIN_KEY,
    },
    body: JSON.stringify({
      ...params,
      useUniqueAmount: true,
      requireBankSignal: true,
    }),
  });

  if (!res.ok) {
    throw new Error(`WasslCheck session failed: HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    session: { id: string; paymentPath: string; payableAmountDzd: number; merchantRip: string };
  };

  return {
    sessionId: data.session.id,
    paymentUrl: `${SERVER_URL}${data.session.paymentPath}`,
    payableAmountDzd: data.session.payableAmountDzd,
    merchantRip: data.session.merchantRip,
  };
}

/**
 * 2. Constant-time HMAC-SHA256 webhook verification (protects against spoofing & replay)
 */
export function verifyWasslCheckWebhook(
  rawBody: string,
  signatureHeader: string,
  secret = WEBHOOK_SECRET,
  toleranceSeconds = 300
): boolean {
  const parts = Object.fromEntries(
    signatureHeader
      .split(',')
      .map((kv) => kv.trim().split('='))
      .filter((pair) => pair.length === 2)
  );
  const ts = Number(parts.t);
  const v1 = parts.v1;
  if (!Number.isFinite(ts) || !v1) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > toleranceSeconds) return false;

  const expected = createHmac('sha256', secret).update(`${ts}.${rawBody}`, 'utf8').digest('hex');
  const a = Buffer.from(v1, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * 3. Drop-in Next.js App Router Webhook Handler (`app/api/webhooks/wasslcheck/route.ts`)
 */
export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const signature = request.headers.get('x-wasslcheck-signature') ?? '';

  if (!verifyWasslCheckWebhook(rawBody, signature)) {
    return Response.json({ error: 'Invalid HMAC signature' }, { status: 401 });
  }

  const event = JSON.parse(rawBody) as {
    type: 'payment.confirmed' | 'payment.receipt_verified' | 'payment.receipt_rejected';
    session: { id: string; orderId: string; payableAmountDzd: number; confirmationMethod: string };
  };

  if (event.type === 'payment.confirmed') {
    // TODO: Idempotently mark event.session.orderId as PAID in your DB & unlock access!
    console.log(`[WasslCheck] Order ${event.session.orderId} CONFIRMED (${event.session.confirmationMethod})`);
  }

  return Response.json({ received: true });
}
