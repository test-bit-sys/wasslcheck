import {
  analyzeReceipt,
  ccpToRip,
  expectedBaridiMobFee,
  MemoryReplayStore,
  normalizeDigits,
  type ForensicReport,
} from '@wasslcheck/core';

export type SandboxSessionStatus = 'PENDING' | 'RECEIPT_VERIFIED' | 'CONFIRMED' | 'REJECTED';

export type SandboxConfirmationMethod =
  | 'none'
  | 'forensic_pdf_only'
  | 'dual_pdf_and_notification'
  | 'manual_merchant_override';

export interface SandboxCheckoutSession {
  id: string;
  orderId: string;
  productTitle: string;
  baseAmountDzd: number;
  uniqueOffsetDzd: number;
  expectedAmountDzd: number;
  merchantRip: string;
  requireBankSignal: boolean;
  status: SandboxSessionStatus;
  confirmationMethod: SandboxConfirmationMethod;
  createdAtIso: string;
  expiresAtIso: string;
  receiptFileName?: string;
  forensicReport?: ForensicReport;
  rejectionReason?: string;
  bankSignalRef?: string;
  lastCleanPdfBytes?: Uint8Array;
}

export interface SandboxWebhookEvent {
  id: string;
  event:
    | 'checkout.session.created'
    | 'checkout.receipt.verified'
    | 'checkout.receipt.rejected'
    | 'checkout.payment.confirmed';
  timestampIso: string;
  signatureHeader: string;
  verified: boolean;
  payloadJson: string;
}

const DEMO_WEBHOOK_SECRET = 'whsec_wasslcheck_sandbox_demo_key_2026';

async function signWebhookBrowserHmac(rawBody: string, secret: string): Promise<string> {
  const ts = Math.floor(Date.now() / 1000);
  const signedPayload = `${ts}.${rawBody}`;
  const enc = new TextEncoder();

  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const key = await crypto.subtle.importKey(
        'raw',
        enc.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(signedPayload));
      const hex = Array.from(new Uint8Array(sigBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `t=${ts},v1=${hex}`;
    }
  } catch {
    // Fallback for non-secure contexts
  }

  // Deterministic lightweight fallback only when Web Crypto subtle is unavailable
  let h1 = 0x811c9dc5;
  for (let i = 0; i < signedPayload.length; i += 1) {
    h1 ^= signedPayload.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `t=${ts},v1=${(h1 >>> 0).toString(16).padStart(64, '0')}`;
}

function escapePdfLiteral(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Generates an unmistakably watermarked in-memory SYNTHETIC TEST SPECIMEN PDF
 * tailored to a sandbox checkout session's dynamic unique amount & merchant RIP.
 * Never produces usable fraud artifacts: carries bright red SYNTHETIC TEST SPECIMEN header & title.
 */
export function buildSandboxTestReceiptPdf(options: {
  mode: 'clean' | 'forged' | 'wrong-rip';
  amountDzd: number;
  merchantRip: string;
  transactionId?: string;
}): { fileName: string; bytes: Uint8Array } {
  const senderRip = ccpToRip('1012344597').rip;
  const targetRip =
    options.mode === 'wrong-rip'
      ? ccpToRip('99887766').rip
      : options.merchantRip;

  const fee =
    options.mode === 'forged'
      ? 12
      : expectedBaridiMobFee(options.amountDzd).feeDzd;

  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const pdfDate = `D:${yyyy}${mm}${dd}${hh}${min}${ss}+01'00'`;
  const modDate =
    options.mode === 'forged'
      ? `D:${yyyy}${mm}${dd}${String((now.getHours() + 1) % 24).padStart(2, '0')}${min}${ss}+01'00'`
      : pdfDate;

  const txId =
    options.transactionId ??
    `0062${String(Math.floor(10000000 + Math.random() * 89999999))}`;

  const fonts = [
    { alias: 'F1', baseFont: 'ABCDEF+Helvetica' },
    { alias: 'F2', baseFont: 'ABCDEF+Helvetica-Bold' },
    ...(options.mode === 'forged' ? [{ alias: 'F9', baseFont: 'Courier-Bold' }] : []),
  ];

  const ops: string[] = [
    '0.86 0.14 0.14 rg 0 760 420 40 re f',
    '1 1 1 rg BT /F2 10 Tf 1 0 0 1 42 776 Tm (SYNTHETIC SANDBOX TEST SPECIMEN - NOT A REAL RECEIPT) Tj ET',
    '0.08 0.08 0.10 rg',
    'BT /F2 13 Tf 1 0 0 1 32 720 Tm (ALGERIE POSTE - BARIDIMOB) Tj ET',
    'BT /F1 11 Tf 1 0 0 1 32 686 Tm (Type operation : TRANSFER) Tj ET',
    `BT /F1 11 Tf 1 0 0 1 32 656 Tm (Date et heure : ${dd}.${mm}.${yyyy} ${hh}:${min}:${ss}) Tj ET`,
    `BT /F1 11 Tf 1 0 0 1 32 626 Tm (ID de transaction : ${txId}) Tj ET`,
    `BT /F1 11 Tf 1 0 0 1 32 596 Tm (De : ${senderRip}) Tj ET`,
    `BT /F1 11 Tf 1 0 0 1 32 566 Tm (Vers : ${targetRip}) Tj ET`,
  ];

  if (options.mode === 'forged') {
    ops.push('1 1 1 rg 86 528 150 20 re f');
    ops.push(
      `0.08 0.08 0.10 rg BT /F9 12.6 Tf 1 0 0 1 36 534 Tm (Montant : ${options.amountDzd.toFixed(2)} DZD) Tj ET`
    );
  } else {
    ops.push(
      `BT /F2 12 Tf 1 0 0 1 32 536 Tm (Montant : ${options.amountDzd.toFixed(2)} DZD) Tj ET`
    );
  }
  ops.push(`BT /F1 11 Tf 1 0 0 1 32 506 Tm (Frais de virement : ${fee.toFixed(2)} DZD) Tj ET`);
  ops.push(
    'BT /F1 8 Tf 1 0 0 1 32 80 Tm (BaridiMob Sandbox Specimen, Bab Ezzouar, Algerie) Tj ET'
  );

  const streamBody = ops.join('\n');
  const producer =
    options.mode === 'forged'
      ? 'iLovePDF Online Editor 4.2'
      : 'OpenPDF 1.3.30 (Algérie Poste BaridiMob)';
  const creator =
    options.mode === 'forged' ? 'Canva PDF Modifier' : 'BaridiMob Mobile Backend';

  const objects: string[] = [];
  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`);
  const fontObjStart = 6;
  const fontDictRefs = fonts.map((f, idx) => `/${f.alias} ${fontObjStart + idx} 0 R`).join(' ');
  objects.push(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 800] /Resources << /Font << ${fontDictRefs} >> >> /Contents 4 0 R >>\nendobj\n`
  );
  objects.push(
    `4 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`
  );
  objects.push(
    `5 0 obj\n<< /Producer (${escapePdfLiteral(producer)}) /Creator (${escapePdfLiteral(
      creator
    )}) /CreationDate (${pdfDate}) /ModDate (${modDate}) /Title (SYNTHETIC SANDBOX SPECIMEN) >>\nendobj\n`
  );
  fonts.forEach((f, idx) => {
    objects.push(
      `${fontObjStart + idx} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /${f.baseFont} >>\nendobj\n`
    );
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${offsets[i].toString().padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  if (options.mode === 'forged') {
    const revOffset = pdf.length;
    pdf += `5 0 obj\n<< /Producer (${escapePdfLiteral(producer)}) /Creator (${escapePdfLiteral(
      creator
    )}) /CreationDate (${pdfDate}) /ModDate (${modDate}) >>\nendobj\n`;
    const xref2 = pdf.length;
    pdf += `xref\n5 1\n${revOffset.toString().padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 5 0 R /Prev ${xrefOffset} >>\nstartxref\n${xref2}\n%%EOF\n`;
  }

  const fileName =
    options.mode === 'clean'
      ? `baridimob_clean_${Math.round(options.amountDzd)}dzd_specimen.pdf`
      : options.mode === 'forged'
        ? `baridimob_forged_ilovepdf_${Math.round(options.amountDzd)}dzd_specimen.pdf`
        : `baridimob_wrong_rip_${Math.round(options.amountDzd)}dzd_specimen.pdf`;

  return { fileName, bytes: new TextEncoder().encode(pdf) };
}

/**
 * Browser-compatible copy of Algérie Poste incoming credit notification parser
 * (rejects outgoing debits so merchant's own transfers never confirm buyer orders).
 */
export function parseBankNotificationBrowser(messageText: string): {
  isIncomingCredit: boolean;
  amountDzd: number | null;
  referenceId: string | null;
} {
  const text = messageText.replace(/\s+/g, ' ').trim();
  const normalized = text.replace(/[٠-٩۰-۹]/g, (d) => normalizeDigits(d));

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

export class BrowserCheckoutSandbox {
  public merchantRip: string;
  public autoApproveMaxDzd: number;
  public sessions: SandboxCheckoutSession[] = [];
  public webhooks: SandboxWebhookEvent[] = [];
  private readonly replayStore = new MemoryReplayStore();
  private orderSeq = 1041;

  constructor(merchantRip = '00799999000000020091', autoApproveMaxDzd = 1000) {
    this.merchantRip = this.normalizeMerchantRip(merchantRip);
    this.autoApproveMaxDzd = autoApproveMaxDzd;
  }

  normalizeMerchantRip(input: string): string {
    const digits = normalizeDigits(input);
    if (digits.length > 0 && digits.length <= 10) {
      return ccpToRip(digits).rip;
    }
    if (digits.length === 20) return digits;
    return '00799999000000020091';
  }

  private allocateUniqueOffset(baseAmountDzd: number): number {
    const usedTotals = new Set(
      this.sessions
        .filter((s) => s.status === 'PENDING' || s.status === 'RECEIPT_VERIFIED')
        .map((s) => s.expectedAmountDzd)
    );
    for (let attempt = 0; attempt < 99; attempt += 1) {
      const offset = 11 + ((this.orderSeq * 7 + attempt * 13) % 88);
      if (!usedTotals.has(baseAmountDzd + offset)) {
        return offset;
      }
    }
    return 17;
  }

  private async emitWebhook(
    event: SandboxWebhookEvent['event'],
    session: SandboxCheckoutSession,
    extra: Record<string, unknown> = {}
  ): Promise<void> {
    const payload = {
      id: `evt_${Math.random().toString(36).slice(2, 10)}`,
      event,
      createdAt: new Date().toISOString(),
      data: {
        sessionId: session.id,
        orderId: session.orderId,
        status: session.status,
        confirmationMethod: session.confirmationMethod,
        baseAmountDzd: session.baseAmountDzd,
        expectedAmountDzd: session.expectedAmountDzd,
        merchantRip: session.merchantRip,
        trustScore: session.forensicReport?.trustScore ?? null,
        ...extra,
      },
    };
    const rawBody = JSON.stringify(payload, null, 2);
    const signatureHeader = await signWebhookBrowserHmac(rawBody, DEMO_WEBHOOK_SECRET);
    this.webhooks.unshift({
      id: payload.id,
      event,
      timestampIso: payload.createdAt,
      signatureHeader,
      verified: true,
      payloadJson: rawBody,
    });
    if (this.webhooks.length > 15) {
      this.webhooks.length = 15;
    }
  }

  async createSession(input: {
    productTitle: string;
    baseAmountDzd: number;
    forceDualConfirm?: boolean;
  }): Promise<SandboxCheckoutSession> {
    const base = Math.max(500, Math.min(199900, Math.round(input.baseAmountDzd)));
    const offset = this.allocateUniqueOffset(base);
    const now = Date.now();
    const id = `wcs_${Math.random().toString(36).slice(2, 10)}`;
    const orderId = `ORD-2026-${this.orderSeq++}`;
    const requireBankSignal =
      input.forceDualConfirm !== undefined
        ? input.forceDualConfirm
        : base > this.autoApproveMaxDzd;

    const session: SandboxCheckoutSession = {
      id,
      orderId,
      productTitle: input.productTitle,
      baseAmountDzd: base,
      uniqueOffsetDzd: offset,
      expectedAmountDzd: base + offset,
      merchantRip: this.merchantRip,
      requireBankSignal,
      status: 'PENDING',
      confirmationMethod: 'none',
      createdAtIso: new Date(now).toISOString(),
      expiresAtIso: new Date(now + 45 * 60_000).toISOString(),
    };

    this.sessions.unshift(session);
    await this.emitWebhook('checkout.session.created', session);
    return session;
  }

  async submitReceipt(
    sessionId: string,
    file: { fileName: string; mimeType: string; bytes: Uint8Array; ocrText?: string }
  ): Promise<SandboxCheckoutSession | null> {
    const session = this.sessions.find((s) => s.id === sessionId);
    if (!session) return null;

    const report = await analyzeReceipt(
      {
        fileName: file.fileName,
        mimeType: file.mimeType,
        bytes: file.bytes,
        ocrText: file.ocrText,
      },
      {
        expectedReceiverRip: session.merchantRip,
        expectedAmountDzd: session.expectedAmountDzd,
        replayStore: this.replayStore,
        recordInReplayStore: false,
      }
    );

    session.receiptFileName = file.fileName;
    session.forensicReport = report;

    const extractedAmount = report.extractedFields.amountDzd;
    const extractedRip =
      report.extractedFields.receiverRip ?? report.extractedFields.maskedAccounts[0] ?? null;
    const hasReplay = report.findings.some(
      (f) => f.code === 'REPLAY_EXACT_MATCH' || f.code === 'REPLAY_VISUAL_MATCH'
    );
    const hasCriticalFailure =
      report.verdict === 'LIKELY_FORGED' ||
      report.verdict === 'SUSPICIOUS' ||
      report.trustScore < 85 ||
      hasReplay;

    if (extractedAmount === null || !extractedRip) {
      session.status = 'REJECTED';
      session.rejectionReason = 'missing_amount_or_rip';
      await this.emitWebhook('checkout.receipt.rejected', session, {
        reason: session.rejectionReason,
      });
      return session;
    }

    const amountMismatch = Math.abs(extractedAmount - session.expectedAmountDzd) > 0.01;
    const ripMismatch = report.findings.some((f) => f.code === 'MERCHANT_RIP_MISMATCH');

    if (hasCriticalFailure || amountMismatch || ripMismatch) {
      session.status = 'REJECTED';
      session.rejectionReason = hasReplay
        ? 'replay_attack_detected'
        : ripMismatch
          ? 'merchant_rip_mismatch'
          : amountMismatch
            ? 'amount_mismatch'
            : 'forensic_tampering_detected';
      await this.emitWebhook('checkout.receipt.rejected', session, {
        reason: session.rejectionReason,
        findings: report.findings.filter((f) => f.penalty > 0).map((f) => f.code),
      });
      return session;
    }

    // Record clean receipt hash in replay store so reusing it on another order gets blocked immediately!
    await analyzeReceipt(
      {
        fileName: file.fileName,
        mimeType: file.mimeType,
        bytes: file.bytes,
        ocrText: file.ocrText,
      },
      {
        expectedReceiverRip: session.merchantRip,
        expectedAmountDzd: session.expectedAmountDzd,
        replayStore: this.replayStore,
        recordInReplayStore: true,
        replayLabel: session.orderId,
      }
    );

    session.rejectionReason = undefined;
    session.lastCleanPdfBytes = file.bytes;

    if (!session.requireBankSignal) {
      session.status = 'CONFIRMED';
      session.confirmationMethod = 'forensic_pdf_only';
      await this.emitWebhook('checkout.payment.confirmed', session);
    } else {
      session.status = 'RECEIPT_VERIFIED';
      session.confirmationMethod = 'none';
      await this.emitWebhook('checkout.receipt.verified', session, {
        awaitingLayer2Notification: true,
      });
    }

    return session;
  }

  async ingestBankNotification(
    messageText: string
  ): Promise<{ matched: boolean; reason: string; session?: SandboxCheckoutSession }> {
    const parsed = parseBankNotificationBrowser(messageText);
    if (!parsed.isIncomingCredit) {
      return { matched: false, reason: 'ignored_not_incoming_credit' };
    }
    if (parsed.amountDzd === null) {
      return { matched: false, reason: 'no_amount_found' };
    }

    const match = this.sessions.find(
      (s) =>
        (s.status === 'RECEIPT_VERIFIED' || s.status === 'PENDING') &&
        Math.abs(s.expectedAmountDzd - parsed.amountDzd!) <= 0.01
    );

    if (!match) {
      return { matched: false, reason: 'no_matching_pending_session' };
    }

    match.status = 'CONFIRMED';
    match.confirmationMethod = 'dual_pdf_and_notification';
    match.bankSignalRef = parsed.referenceId ?? `AP-${Math.floor(100000 + Math.random() * 899999)}`;
    await this.emitWebhook('checkout.payment.confirmed', match, {
      bankSignalRef: match.bankSignalRef,
      notificationText: messageText,
    });

    return { matched: true, reason: 'confirmed', session: match };
  }

  async manualApprove(sessionId: string): Promise<SandboxCheckoutSession | null> {
    const session = this.sessions.find((s) => s.id === sessionId);
    if (!session) return null;
    session.status = 'CONFIRMED';
    session.confirmationMethod = 'manual_merchant_override';
    session.rejectionReason = undefined;
    await this.emitWebhook('checkout.payment.confirmed', session, {
      approvedManually: true,
    });
    return session;
  }

  getLastCleanPdf(): Uint8Array | null {
    const found = this.sessions.find((s) => s.lastCleanPdfBytes);
    return found?.lastCleanPdfBytes ?? null;
  }
}
