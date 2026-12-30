import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeDigits } from '@wasslcheck/core';

/**
 * Build a Stripe-style HMAC-SHA256 webhook signature header:
 *   `t=<unix_seconds>,v1=<hex_hmac_sha256>`
 */
export function signWebhookPayload(
  rawBody: string,
  secret: string,
  timestampSeconds = Math.floor(Date.now() / 1000)
): string {
  const signedPayload = `${timestampSeconds}.${rawBody}`;
  const sig = createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return `t=${timestampSeconds},v1=${sig}`;
}

/**
 * Constant-time HMAC-SHA256 webhook signature verification (protects against timing & replay attacks).
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string,
  toleranceSeconds = 300,
  nowSeconds = Math.floor(Date.now() / 1000)
): { valid: boolean; reason?: string } {
  const parts = Object.fromEntries(
    signatureHeader
      .split(',')
      .map((kv) => kv.trim().split('='))
      .filter((pair) => pair.length === 2)
  );
  const ts = Number(parts.t);
  const v1 = parts.v1;

  if (!Number.isFinite(ts) || !v1) {
    return { valid: false, reason: 'malformed_signature_header' };
  }
  if (Math.abs(nowSeconds - ts) > toleranceSeconds) {
    return { valid: false, reason: 'timestamp_outside_tolerance' };
  }

  const expectedHex = createHmac('sha256', secret)
    .update(`${ts}.${rawBody}`, 'utf8')
    .digest('hex');

  const a = Buffer.from(v1, 'utf8');
  const b = Buffer.from(expectedHex, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { valid: false, reason: 'signature_mismatch' };
  }
  return { valid: true };
}

/**
 * Parse an incoming Algérie Poste / BaridiMob credit notification (Android push / SMS / IMAP email)
 * in French, Arabic, or English, strictly ensuring it represents an INCOMING CREDIT (not an outgoing debit!).
 */
export function parseAlgeriePosteNotification(messageText: string): {
  isIncomingCredit: boolean;
  amountDzd: number | null;
  referenceId: string | null;
} {
  const text = messageText.replace(/\s+/g, ' ').trim();
  const normalized = text.replace(/[٠-٩۰-۹]/g, (d) => normalizeDigits(d));

  // Explicitly reject outgoing debit notifications so a merchant's own outgoing transfer never confirms a buyer's order!
  const isOutgoingDebit =
    /d[eé]bit[eé]|envoy[eé]\s+un\s+virement|virement\s+effectu[eé]|تم\s+خصم|تم\s+إرسال\s+تحويل|debited|sent\s+a\s+transfer/i.test(
      normalized
    );

  const isIncomingCredit =
    !isOutgoingDebit &&
    /(?:vous\s+avez\s+re[çc]u|virement\s+re[çc]u|cr[eé]dit[eé]|compte\s+cr[eé]dit[eé]|received\s+(?:a\s+)?(?:transfer|payment)|credited|تم\s+استلام|استلمت\s+تحويل|إضافة\s+مبلغ|رصيدك\s+بمبلغ|تحويل\s+وارد)/i.test(
      normalized
    );

  let amountDzd: number | null = null;
  const amountMatch = normalized.match(
    /(?:de|montant|amount|بمبلغ|مبلغ|of)?\s*([0-9][0-9\s.,]{1,14})\s*(?:DZD|DA|دج|د\.ج\.?)/i
  );
  if (amountMatch) {
    const rawNum = amountMatch[1].replace(/\s+/g, '');
    let clean = rawNum;
    if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(rawNum)) {
      clean = rawNum.replace(/\./g, '').replace(',', '.');
    } else if (/^\d+,\d{1,2}$/.test(rawNum)) {
      clean = rawNum.replace(',', '.');
    } else {
      clean = rawNum.replace(/,/g, '');
    }
    const parsed = Number.parseFloat(clean);
    if (Number.isFinite(parsed) && parsed > 0) {
      amountDzd = parsed;
    }
  }

  let referenceId: string | null = null;
  const refMatch = normalized.match(/(?:ref|r[eé]f|id|مرجع|رقم)\s*[:#\-]?\s*(\d{6,16})/i);
  if (refMatch) referenceId = refMatch[1];

  return { isIncomingCredit, amountDzd, referenceId };
}
