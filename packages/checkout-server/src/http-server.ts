import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import QRCode from 'qrcode';
import { ccpToRip } from '@wasslcheck/core';
import type { CheckoutEngine } from './engine.js';
import { renderAdminDashboardHtml, renderHostedPaymentPageHtml } from './hosted-pages.js';
import type {
  BankNotificationSignalRequest,
  CreateSessionRequest,
  SubmitReceiptRequest,
} from './types.js';

const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export interface HttpServerOptions {
  engine: CheckoutEngine;
  widgetBundlePath?: string;
  demoHtmlPath?: string;
  enableDemoEndpoints?: boolean;
  corsOrigin?: string;
  /** Max receipt uploads per IP per minute (default: 20) */
  receiptRateLimitPerMinute?: number;
  /** Max admin/auth requests per IP per minute (default: 120) */
  adminRateLimitPerMinute?: number;
}

class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();

  check(key: string, maxRequests: number, windowMs = 60_000): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - windowMs;
    const list = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (list.length >= maxRequests) {
      const oldest = list[0] ?? now;
      this.hits.set(key, list);
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)) };
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) {
        if (v.length === 0 || v[v.length - 1] <= cutoff) this.hits.delete(k);
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  }
}

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim().length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function getPublicOrigin(req: IncomingMessage): string {
  const proto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : 'http';
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'].split(',')[0].trim() : '') ||
    req.headers.host ||
    '127.0.0.1:4242';
  return `${proto}://${host}`;
}

function sendJson(res: ServerResponse, status: number, payload: unknown, corsOrigin: string, extraHeaders: Record<string, string> = {}): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Headers': 'Content-Type, X-WasslCheck-Admin-Key, X-WasslCheck-Signal-Secret',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('Request payload exceeds 10 MB limit');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf-8');
  return (raw ? JSON.parse(raw) : {}) as T;
}

/**
 * Generate a clearly watermarked synthetic PDF specimen for the sandbox demo storefront
 * matching a specific session's unique amount and current timestamp (never usable as a real receipt!).
 */
function buildSandboxTestSpecimenPdf(params: {
  amountDzd: number;
  recipientRip: string;
  tampered: boolean;
  now: Date;
}): Uint8Array {
  const pad = (n: number) => String(n).padStart(2, '0');
  const d = params.now;
  const dateStr = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const pdfDate = `D:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}+01'00'`;
  const txId = `0199${String(Math.floor(d.getTime() / 100) % 100_000_000).padStart(8, '0')}`;
  const senderRip = ccpToRip('1012344597').rip;

  const lines = [
    '0.86 0.14 0.14 rg 0 806 595 36 re f',
    '1 1 1 rg BT /F2 11 Tf 1 0 0 1 108 820 Tm (SYNTHETIC CHECKOUT SANDBOX SPECIMEN - NOT REAL) Tj ET',
    '0.08 0.08 0.10 rg',
    'BT /F1 11 Tf 1 0 0 1 255 760 Tm (Algeria Poste) Tj ET',
    'BT /F1 11 Tf 1 0 0 1 175 742 Tm (Receipt for operation in the system BaridiMob) Tj ET',
    'BT /F1 11 Tf 1 0 0 1 90 660 Tm (Amount) Tj ET',
    params.tampered
      ? `1 1 1 rg 248 654 90 17 re f\n0.08 0.08 0.10 rg BT /F3 11.7 Tf 1 0 0 1 254.2 662.4 Tm (${params.amountDzd.toFixed(2)}) Tj ET`
      : `BT /F1 11 Tf 1 0 0 1 250 660 Tm (${params.amountDzd.toFixed(2)}) Tj ET`,
    'BT /F1 11 Tf 1 0 0 1 90 636 Tm (Operation date:) Tj ET',
    `BT /F1 11 Tf 1 0 0 1 250 636 Tm (${dateStr}) Tj ET`,
    'BT /F1 11 Tf 1 0 0 1 90 612 Tm (Recipient:) Tj ET',
    `BT /F1 11 Tf 1 0 0 1 250 612 Tm (${params.recipientRip}) Tj ET`,
    'BT /F1 11 Tf 1 0 0 1 90 588 Tm (Operation type:) Tj ET',
    'BT /F1 11 Tf 1 0 0 1 250 588 Tm (TRANSFER) Tj ET',
    'BT /F1 11 Tf 1 0 0 1 90 564 Tm (External id:) Tj ET',
    `BT /F1 11 Tf 1 0 0 1 250 564 Tm (${txId}) Tj ET`,
    `BT /F1 10 Tf 1 0 0 1 90 540 Tm (From: ${senderRip}) Tj ET`,
    'BT /F1 10 Tf 1 0 0 1 162 70 Tm (Quartier des affaires, 16024, Bab Ezzouar, Algeria) Tj ET',
  ].join('\n');

  const producer = params.tampered ? 'iLovePDF Online Editor 4.2' : 'OpenPDF 1.3.30 (BaridiMob Sandbox)';
  const fontRefs = params.tampered ? '/F1 6 0 R /F2 7 0 R /F3 8 0 R' : '/F1 6 0 R /F2 7 0 R';
  const extraFontObj = params.tampered
    ? '8 0 obj << /Type /Font /Subtype /Type1 /BaseFont /ZZZYYY+Helvetica >> endobj\n'
    : '';
  const extraEof = params.tampered ? '\nstartxref\n0\n%%EOF\n' : '';

  const pdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << ${fontRefs} >> >> /Contents 4 0 R >> endobj\n4 0 obj << /Length ${lines.length} >>\nstream\n${lines}\nendstream\nendobj\n5 0 obj << /Producer (${producer}) /CreationDate (${pdfDate}) /ModDate (${pdfDate}) >> endobj\n6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /ABCDEF+Helvetica >> endobj\n7 0 obj << /Type /Font /Subtype /Type1 /BaseFont /ABCDEF+Helvetica-Bold >> endobj\n${extraFontObj}trailer << /Size ${params.tampered ? 9 : 8} /Root 1 0 R /Info 5 0 R >>\nstartxref\n0\n%%EOF\n${extraEof}`;
  return new TextEncoder().encode(pdf);
}

export function createCheckoutHttpServer(options: HttpServerOptions): Server {
  const { engine, widgetBundlePath, demoHtmlPath, enableDemoEndpoints = false } = options;
  const corsOrigin = options.corsOrigin ?? '*';
  const receiptLimit = options.receiptRateLimitPerMinute ?? 20;
  const adminLimit = options.adminRateLimitPerMinute ?? 120;
  const limiter = new SlidingWindowLimiter();

  return createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const path = url.pathname;
    const clientIp = getClientIp(req);

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        ...SECURITY_HEADERS,
        'Access-Control-Allow-Origin': corsOrigin,
        'Access-Control-Allow-Headers': 'Content-Type, X-WasslCheck-Admin-Key, X-WasslCheck-Signal-Secret',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      });
      res.end();
      return;
    }

    try {
      // Static Demo Storefront HTML (in demo mode) or redirect to /admin in production
      if (method === 'GET' && path === '/') {
        if (enableDemoEndpoints && demoHtmlPath && existsSync(demoHtmlPath)) {
          res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
          res.end(readFileSync(demoHtmlPath, 'utf-8'));
          return;
        }
        res.writeHead(302, { ...SECURITY_HEADERS, Location: '/admin' });
        res.end();
        return;
      }

      // Production-ready Merchant Admin Dashboard & Payment Link Generator
      if (method === 'GET' && (path === '/admin' || path === '/admin/')) {
        const info = engine.getMerchantPublicInfo();
        res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderAdminDashboardHtml({
            merchantName: info.merchantName,
            merchantRip: info.merchantRip,
            demoMode: enableDemoEndpoints,
          })
        );
        return;
      }

      // Hosted No-Code BaridiMob Payment Page: GET /pay/:sessionId
      const payMatch = path.match(/^\/pay\/([A-Za-z0-9_-]+)$/);
      if (method === 'GET' && payMatch) {
        const session = engine.getSession(payMatch[1]);
        if (!session) {
          res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<!doctype html><html lang="ar" dir="rtl"><body style="font-family:system-ui;padding:48px;text-align:center;"><h2>رابط الدفع غير موجود أو منتهي الصلاحية</h2><p>تواصل مع التاجر للحصول على رابط دفع جديد.</p></body></html>'
          );
          return;
        }
        const { webhookUrl: _hidden, ...publicSession } = session;
        res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderHostedPaymentPageHtml({
            session: publicSession,
            merchantName: engine.getMerchantPublicInfo().merchantName,
            sandboxMode: enableDemoEndpoints,
          })
        );
        return;
      }

      // Serve embeddable Shadow-DOM Checkout Widget JS bundle (supports both /wasslcheck-checkout.js & /widget/wasslcheck-checkout.js)
      if (
        method === 'GET' &&
        (path === '/wasslcheck-checkout.js' || path === '/widget/wasslcheck-checkout.js') &&
        widgetBundlePath &&
        existsSync(widgetBundlePath)
      ) {
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'application/javascript; charset=utf-8',
          'Access-Control-Allow-Origin': corsOrigin,
        });
        res.end(readFileSync(widgetBundlePath, 'utf-8'));
        return;
      }

      // Health
      if (method === 'GET' && path === '/health') {
        sendJson(
          res,
          200,
          {
            ok: true,
            service: 'wasslcheck-checkout-server',
            storage: engine.getStorageKind(),
            ...engine.getMerchantPublicInfo(),
          },
          corsOrigin
        );
        return;
      }

      const adminKey = req.headers['x-wasslcheck-admin-key'] as string | undefined;
      const signalSecret = req.headers['x-wasslcheck-signal-secret'] as string | undefined;

      // Admin authentication check for /admin login screen
      if (method === 'GET' && path === '/api/v1/auth-check') {
        const rate = limiter.check(`admin:${clientIp}`, adminLimit);
        if (!rate.allowed) {
          sendJson(res, 429, { ok: false, error: 'Too many requests' }, corsOrigin, {
            'Retry-After': String(rate.retryAfterSec),
          });
          return;
        }
        if (!enableDemoEndpoints && !engine.isAdminAuthorized(adminKey)) {
          sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid X-WasslCheck-Admin-Key' }, corsOrigin);
          return;
        }
        sendJson(res, 200, { ok: true, storage: engine.getStorageKind(), ...engine.getMerchantPublicInfo() }, corsOrigin);
        return;
      }

      // POST /api/v1/sessions (Create checkout session)
      if (method === 'POST' && path === '/api/v1/sessions') {
        if (!enableDemoEndpoints && !engine.isAdminAuthorized(adminKey)) {
          sendJson(res, 401, { error: 'Unauthorized: invalid X-WasslCheck-Admin-Key' }, corsOrigin);
          return;
        }
        const body = await readJsonBody<CreateSessionRequest>(req);
        const session = engine.createSession(body);
        sendJson(res, 201, { session }, corsOrigin);
        return;
      }

      // GET /api/v1/sessions (Merchant dashboard list)
      if (method === 'GET' && path === '/api/v1/sessions') {
        if (!enableDemoEndpoints && !engine.isAdminAuthorized(adminKey)) {
          sendJson(res, 401, { error: 'Unauthorized: invalid X-WasslCheck-Admin-Key' }, corsOrigin);
          return;
        }
        sendJson(res, 200, { sessions: engine.listSessions() }, corsOrigin);
        return;
      }

      // GET /api/v1/webhooks/log (Merchant webhook delivery inspector)
      if (method === 'GET' && path === '/api/v1/webhooks/log') {
        if (!enableDemoEndpoints && !engine.isAdminAuthorized(adminKey)) {
          sendJson(res, 401, { error: 'Unauthorized: invalid X-WasslCheck-Admin-Key' }, corsOrigin);
          return;
        }
        sendJson(res, 200, { deliveries: engine.getWebhookLogs() }, corsOrigin);
        return;
      }

      // POST /api/v1/signals/bank-notification (Layer-2 Android / IMAP bank signal ingestion)
      if (method === 'POST' && path === '/api/v1/signals/bank-notification') {
        if (!enableDemoEndpoints && !engine.isSignalAuthorized(signalSecret)) {
          sendJson(res, 401, { error: 'Unauthorized: invalid X-WasslCheck-Signal-Secret' }, corsOrigin);
          return;
        }
        const body = await readJsonBody<BankNotificationSignalRequest>(req);
        const result = await engine.ingestBankNotification(body);
        sendJson(res, 200, result, corsOrigin);
        return;
      }

      // POST /api/v1/webhooks/:deliveryId/retry (Manual 1-click webhook replay)
      const webhookRetryMatch = path.match(/^\/api\/v1\/webhooks\/([A-Za-z0-9_-]+)\/retry$/);
      if (method === 'POST' && webhookRetryMatch) {
        if (!enableDemoEndpoints && !engine.isAdminAuthorized(adminKey)) {
          sendJson(res, 401, { error: 'Unauthorized: invalid X-WasslCheck-Admin-Key' }, corsOrigin);
          return;
        }
        const delivery = await engine.retryWebhookDelivery(webhookRetryMatch[1]);
        sendJson(res, 200, { delivery }, corsOrigin);
        return;
      }

      // GET /api/v1/sessions/:id/qr.svg (Scannable QR Code for counter/mobile handoff)
      const qrMatch = path.match(/^\/api\/v1\/sessions\/([A-Za-z0-9_-]+)\/qr\.svg$/);
      if (method === 'GET' && qrMatch) {
        const session = engine.getSession(qrMatch[1]);
        if (!session) {
          sendJson(res, 404, { error: 'Session not found' }, corsOrigin);
          return;
        }
        const payUrl = `${getPublicOrigin(req)}${session.paymentPath}`;
        const svg = await QRCode.toString(payUrl, {
          type: 'svg',
          margin: 1,
          width: 196,
          color: { dark: '#0B5D47', light: '#FFFFFF' },
        });
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          'Access-Control-Allow-Origin': corsOrigin,
        });
        res.end(svg);
        return;
      }

      // Match /api/v1/sessions/:id and sub-actions
      const sessionMatch = path.match(/^\/api\/v1\/sessions\/([A-Za-z0-9_-]+)(?:\/([a-z-]+))?$/);
      if (sessionMatch) {
        const [, sessionId, action] = sessionMatch;

        if (method === 'GET' && !action) {
          const session = engine.getSession(sessionId);
          if (!session) {
            sendJson(res, 404, { error: 'Session not found' }, corsOrigin);
            return;
          }
          // Return public safe session fields for the customer checkout widget
          const { webhookUrl: _hidden, ...publicSession } = session;
          sendJson(res, 200, { session: publicSession, merchantName: engine.getMerchantPublicInfo().merchantName }, corsOrigin);
          return;
        }

        if (method === 'POST' && action === 'receipt') {
          const rate = limiter.check(`receipt:${clientIp}`, receiptLimit);
          if (!rate.allowed) {
            sendJson(
              res,
              429,
              { error: 'Too many receipt submissions. Please wait a moment and try again.' },
              corsOrigin,
              { 'Retry-After': String(rate.retryAfterSec) }
            );
            return;
          }
          const body = await readJsonBody<SubmitReceiptRequest>(req);
          const result = await engine.submitReceipt(sessionId, body);
          const { webhookUrl: _hidden, ...publicSession } = result.session;
          sendJson(
            res,
            200,
            {
              session: publicSession,
              report: {
                trustScore: result.report.trustScore,
                verdict: result.report.verdict,
                summary: result.report.summary,
                findings: result.report.findings,
                extractedFields: result.report.extractedFields,
              },
            },
            corsOrigin
          );
          return;
        }

        if (method === 'POST' && action === 'approve') {
          if (!enableDemoEndpoints && !engine.isAdminAuthorized(adminKey)) {
            sendJson(res, 401, { error: 'Unauthorized' }, corsOrigin);
            return;
          }
          const session = await engine.approveSessionManually(sessionId);
          sendJson(res, 200, { session }, corsOrigin);
          return;
        }

        if (method === 'POST' && action === 'reject') {
          if (!enableDemoEndpoints && !engine.isAdminAuthorized(adminKey)) {
            sendJson(res, 401, { error: 'Unauthorized' }, corsOrigin);
            return;
          }
          const body = await readJsonBody<{ reason?: string }>(req);
          const session = await engine.rejectSessionManually(sessionId, body.reason);
          sendJson(res, 200, { session }, corsOrigin);
          return;
        }

        // Sandbox-only helper to submit clearly-watermarked synthetic specimen PDF for instant browser testing
        if (enableDemoEndpoints && method === 'POST' && action === 'demo-submit') {
          const session = engine.getSession(sessionId);
          if (!session) {
            sendJson(res, 404, { error: 'Session not found' }, corsOrigin);
            return;
          }
          const body = await readJsonBody<{ mode: 'clean' | 'tampered' | 'wrong_rip' }>(req);
          const recipientRip =
            body.mode === 'wrong_rip' ? ccpToRip('1012344597').rip : session.merchantRip;
          const pdfBytes = buildSandboxTestSpecimenPdf({
            amountDzd: session.payableAmountDzd,
            recipientRip,
            tampered: body.mode === 'tampered',
            now: new Date(),
          });
          const result = await engine.submitReceipt(sessionId, {
            fileName: `sandbox_${body.mode}_specimen.pdf`,
            mimeType: 'application/pdf',
            bytesBase64: Buffer.from(pdfBytes).toString('base64'),
          });
          const { webhookUrl: _hidden, ...publicSession } = result.session;
          sendJson(
            res,
            200,
            {
              session: publicSession,
              report: {
                trustScore: result.report.trustScore,
                verdict: result.report.verdict,
                summary: result.report.summary,
                findings: result.report.findings,
                extractedFields: result.report.extractedFields,
              },
            },
            corsOrigin
          );
          return;
        }
      }

      sendJson(res, 404, { error: `Route not found: ${method} ${path}` }, corsOrigin);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) }, corsOrigin);
    }
  });
}

export function resolveDefaultAssetPaths(baseDir: string): {
  widgetBundlePath: string;
  demoHtmlPath: string;
} {
  return {
    widgetBundlePath: resolve(baseDir, '../../checkout-widget/dist/wasslcheck-checkout.js'),
    demoHtmlPath: resolve(baseDir, '../demo/storefront.html'),
  };
}
