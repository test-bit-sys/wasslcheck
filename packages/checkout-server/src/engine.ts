import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  analyzeReceipt,
  ccpToRip,
  isPdfBytes,
  MemoryReplayStore,
  normalizeDigits,
  type ForensicReport,
  type ReplayRecord,
  type ReplayStore,
} from '@wasslcheck/core';
import { parseAlgeriePosteNotification, signWebhookPayload } from './crypto-and-signals.js';
import { extractPdfTextWithPdfJs } from './pdfjs-fallback.js';
import { createCheckoutStorage, type CheckoutStorage } from './storage.js';
import type {
  BankNotificationSignalRequest,
  CheckoutEngineConfig,
  CheckoutSession,
  CreateSessionRequest,
  SubmitReceiptRequest,
  WebhookDeliveryLog,
  WebhookEventPayload,
  WebhookEventType,
} from './types.js';

class PersistedReplayAdapter implements ReplayStore {
  constructor(
    private readonly inner: MemoryReplayStore,
    private readonly onMutate: () => void
  ) {}

  getAll(): ReplayRecord[] {
    return this.inner.getAll();
  }

  save(record: ReplayRecord): void {
    this.inner.save(record);
    this.onMutate();
  }

  clear(): void {
    this.inner.clear();
    this.onMutate();
  }
}

export class CheckoutEngine {
  private readonly merchantRip: string;
  private readonly merchantName: string;
  private readonly webhookSecret: string;
  private readonly signalSecret: string;
  private readonly adminApiKey: string;
  private readonly defaultAutoApproveMaxDzd: number;
  private readonly defaultRequireBankSignal: boolean;
  private readonly defaultWebhookUrl?: string;
  private readonly allowLocalWebhookTargets: boolean;
  private readonly storage: CheckoutStorage;
  private readonly webhookRetryDelaysMs: number[];
  private readonly webhookDispatcher?: CheckoutEngineConfig['webhookDispatcher'];

  private readonly sessions = new Map<string, CheckoutSession>();
  private readonly memoryReplay = new MemoryReplayStore();
  private readonly replayStore: ReplayStore;
  private readonly webhookLogs: WebhookDeliveryLog[] = [];
  private readonly retryTimers = new Set<ReturnType<typeof setTimeout>>();

  constructor(config: CheckoutEngineConfig) {
    const rawDigits = normalizeDigits(config.merchantRip);
    this.merchantRip =
      rawDigits.length > 0 && rawDigits.length <= 10 ? ccpToRip(rawDigits).rip : rawDigits;
    if (this.merchantRip.length !== 20) {
      throw new Error(`Invalid merchantRip: expected 20-digit RIP or <=10-digit CCP, got "${config.merchantRip}"`);
    }

    this.merchantName = config.merchantName;
    this.webhookSecret = config.webhookSecret;
    this.signalSecret = config.signalSecret;
    this.adminApiKey = config.adminApiKey;
    this.defaultAutoApproveMaxDzd = config.defaultAutoApproveMaxDzd ?? 2000;
    this.defaultRequireBankSignal = config.defaultRequireBankSignal ?? true;
    this.defaultWebhookUrl = config.defaultWebhookUrl;
    this.allowLocalWebhookTargets = config.allowLocalWebhookTargets ?? false;
    this.storage = createCheckoutStorage(config.storagePath);
    this.webhookRetryDelaysMs = config.webhookRetryDelaysMs ?? [2000, 8000, 30000];
    this.webhookDispatcher = config.webhookDispatcher;

    this.replayStore = new PersistedReplayAdapter(this.memoryReplay, () => this.persist());
    this.loadPersistedState();
  }

  getStorageKind(): CheckoutStorage['kind'] {
    return this.storage.kind;
  }

  close(): void {
    for (const timer of this.retryTimers) {
      clearTimeout(timer);
    }
    this.retryTimers.clear();
    this.storage.close();
  }

  getMerchantPublicInfo(): { merchantName: string; merchantRip: string } {
    return {
      merchantName: this.merchantName,
      merchantRip: this.merchantRip,
    };
  }

  private safeSecretEquals(provided: string | undefined, expected: string): boolean {
    if (!provided) return false;
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  isAdminAuthorized(apiKey: string | undefined): boolean {
    return this.safeSecretEquals(apiKey, this.adminApiKey);
  }

  isSignalAuthorized(secret: string | undefined): boolean {
    return this.safeSecretEquals(secret, this.signalSecret);
  }

  private loadPersistedState(): void {
    const parsed = this.storage.load();
    if (!parsed) return;
    for (const s of parsed.sessions ?? []) {
      if (!s.paymentPath) s.paymentPath = `/pay/${s.id}`;
      this.sessions.set(s.id, s);
    }
    for (const r of parsed.replayRecords ?? []) {
      this.memoryReplay.save(r);
    }
    for (const log of parsed.webhookLogs ?? []) {
      if (typeof log.attempts !== 'number') log.attempts = 1;
      this.webhookLogs.push(log);
    }
  }

  private persist(): void {
    this.storage.save({
      sessions: Array.from(this.sessions.values()),
      replayRecords: this.memoryReplay.getAll(),
      webhookLogs: this.webhookLogs.slice(0, 200),
    });
  }

  private expireStaleSessions(now = new Date()): void {
    const nowMs = now.getTime();
    let changed = false;
    for (const s of this.sessions.values()) {
      if (
        (s.status === 'PENDING' || s.status === 'RECEIPT_VERIFIED') &&
        Date.parse(s.expiresAtIso) < nowMs
      ) {
        s.status = 'EXPIRED';
        s.updatedAtIso = now.toISOString();
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  /**
   * Allocate a unique payable DZD amount (baseAmount + 1..99) guaranteed unique among all active checkout sessions.
   */
  private allocateUniqueOffset(baseAmountDzd: number, now = new Date()): number {
    this.expireStaleSessions(now);
    const activePayables = new Set<number>();
    for (const s of this.sessions.values()) {
      if (s.status === 'PENDING' || s.status === 'RECEIPT_VERIFIED') {
        activePayables.add(Math.round(s.payableAmountDzd));
      }
    }

    // Try random offsets 1..99 first so amounts aren't trivially predictable
    const candidates: number[] = [];
    for (let offset = 1; offset <= 99; offset += 1) {
      if (!activePayables.has(Math.round(baseAmountDzd + offset))) {
        candidates.push(offset);
      }
    }
    if (candidates.length === 0) {
      throw new Error('Too many concurrent checkout sessions for this exact base amount. Retry shortly.');
    }
    const randIndex = randomBytes(1)[0] % candidates.length;
    return candidates[randIndex];
  }

  private sanitizeReturnUrl(raw?: string): string | undefined {
    if (!raw || raw.trim().length === 0) return undefined;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('returnUrl must use http:// or https://');
      }
      return parsed.toString();
    } catch {
      throw new Error('Invalid returnUrl: must be a valid http:// or https:// URL');
    }
  }

  createSession(req: CreateSessionRequest, now = new Date()): CheckoutSession {
    this.expireStaleSessions(now);

    if (!req.orderId || req.orderId.trim().length === 0) {
      throw new Error('orderId is required');
    }
    if (!Number.isFinite(req.baseAmountDzd) || req.baseAmountDzd < 500 || req.baseAmountDzd > 200_000) {
      throw new Error('baseAmountDzd must be between 500 DZD and 200,000 DZD (BaridiMob limits)');
    }

    const useUnique = req.useUniqueAmount ?? true;
    const uniqueOffsetDzd = useUnique ? this.allocateUniqueOffset(req.baseAmountDzd, now) : 0;
    const payableAmountDzd = Math.round((req.baseAmountDzd + uniqueOffsetDzd) * 100) / 100;
    const ttlMinutes = Math.min(180, Math.max(5, req.ttlMinutes ?? 30));
    const id = `wcs_${randomBytes(9).toString('hex')}`;
    const safeReturnUrl = this.sanitizeReturnUrl(req.returnUrl);

    const session: CheckoutSession = {
      id,
      paymentPath: `/pay/${id}`,
      orderId: req.orderId.trim(),
      description: req.description?.trim() || `Order ${req.orderId.trim()}`,
      customerEmail: req.customerEmail?.trim() || undefined,
      returnUrl: safeReturnUrl,
      merchantRip: this.merchantRip,
      baseAmountDzd: req.baseAmountDzd,
      uniqueOffsetDzd,
      payableAmountDzd,
      currency: 'DZD',
      status: 'PENDING',
      confirmationMethod: 'none',
      requireBankSignal: req.requireBankSignal ?? this.defaultRequireBankSignal,
      autoApproveMaxDzd: req.autoApproveMaxDzd ?? this.defaultAutoApproveMaxDzd,
      webhookUrl: req.webhookUrl ?? this.defaultWebhookUrl,
      createdAtIso: now.toISOString(),
      expiresAtIso: new Date(now.getTime() + ttlMinutes * 60_000).toISOString(),
      updatedAtIso: now.toISOString(),
    };

    this.sessions.set(session.id, session);
    this.persist();
    return session;
  }

  getSession(sessionId: string, now = new Date()): CheckoutSession | null {
    this.expireStaleSessions(now);
    return this.sessions.get(sessionId) ?? null;
  }

  listSessions(now = new Date()): CheckoutSession[] {
    this.expireStaleSessions(now);
    return Array.from(this.sessions.values()).sort(
      (a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso)
    );
  }

  getWebhookLogs(): WebhookDeliveryLog[] {
    return [...this.webhookLogs];
  }

  /**
   * Customer submits a BaridiMob receipt PDF/image for automated forensic verification & smart routing.
   */
  async submitReceipt(
    sessionId: string,
    req: SubmitReceiptRequest,
    now = new Date()
  ): Promise<{ session: CheckoutSession; report: ForensicReport }> {
    this.expireStaleSessions(now);
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Checkout session "${sessionId}" not found`);
    }
    if (session.status === 'CONFIRMED') {
      throw new Error('Checkout session is already confirmed');
    }
    if (session.status === 'EXPIRED') {
      throw new Error('Checkout session has expired. Please create a new checkout session.');
    }

    const bytes = new Uint8Array(Buffer.from(req.bytesBase64, 'base64'));
    if (bytes.byteLength === 0) {
      throw new Error('Empty receipt payload');
    }

    // 1. Run fast zero-dependency raw binary PDF/image forensics first
    let fallbackText = req.ocrText;
    let report = await analyzeReceipt(
      {
        fileName: req.fileName || 'baridimob-receipt.pdf',
        mimeType: req.mimeType,
        bytes,
        ocrText: fallbackText,
      },
      {
        expectedReceiverRip: session.merchantRip,
        expectedAmountDzd: session.payableAmountDzd,
        replayStore: this.replayStore,
        recordInReplayStore: false, // Record only once accepted as verified/confirmed!
        replaySalt: `wasslcheck-checkout-${this.merchantRip}`,
        replayLabel: `${session.orderId} (${session.id})`,
        now,
      }
    );

    // 2. If PDF is encrypted (empty user password) or uses exotic CIDFont encodings that prevented field extraction,
    // lazily invoke Adobe-spec PDF.js text fallback and re-score with the full extracted text!
    if (
      isPdfBytes(bytes) &&
      (report.extractedFields.amountDzd === null || !report.extractedFields.receiverRip)
    ) {
      const pdfJsText = await extractPdfTextWithPdfJs(bytes);
      if (pdfJsText) {
        fallbackText = fallbackText ? `${pdfJsText}\n${fallbackText}` : pdfJsText;
        report = await analyzeReceipt(
          {
            fileName: req.fileName || 'baridimob-receipt.pdf',
            mimeType: req.mimeType,
            bytes,
            ocrText: fallbackText,
          },
          {
            expectedReceiverRip: session.merchantRip,
            expectedAmountDzd: session.payableAmountDzd,
            replayStore: this.replayStore,
            recordInReplayStore: false,
            replaySalt: `wasslcheck-checkout-${this.merchantRip}`,
            replayLabel: `${session.orderId} (${session.id})`,
            now,
          }
        );
      }
    }

    const findingCodes = report.findings.map((f) => f.code);
    session.receiptSummary = {
      fileName: report.fileName,
      trustScore: report.trustScore,
      verdict: report.verdict,
      transactionId: report.extractedFields.transactionId,
      extractedAmountDzd: report.extractedFields.amountDzd,
      extractedReceiverRip: report.extractedFields.receiverRip,
      findingCodes,
    };

    // 1. Temporal order window check: receipt timestamp must not predate session creation by > 3 minutes!
    let predatesSession = false;
    if (report.extractedFields.timestampIso) {
      const txMs = Date.parse(report.extractedFields.timestampIso);
      const createdMs = Date.parse(session.createdAtIso);
      if (createdMs - txMs > 3 * 60_000) {
        predatesSession = true;
      }
    }

    // 2. Hard rejection checks
    const missingKeyFields =
      report.extractedFields.amountDzd === null || !report.extractedFields.receiverRip;
    const hasHardFail =
      report.verdict === 'LIKELY_FORGED' ||
      report.verdict === 'SUSPICIOUS' ||
      report.trustScore < 75 ||
      findingCodes.includes('RECEIPT_REPLAY_DETECTED') ||
      findingCodes.includes('MERCHANT_RIP_MISMATCH') ||
      findingCodes.includes('MERCHANT_AMOUNT_MISMATCH') ||
      predatesSession ||
      missingKeyFields;

    if (hasHardFail) {
      session.status = 'REJECTED';
      session.updatedAtIso = now.toISOString();
      if (findingCodes.includes('RECEIPT_REPLAY_DETECTED')) {
        session.rejectionReasonAr = 'تم استخدام هذا الوصل في طلبية سابقة بالفعل (محاولة تكرار).';
        session.rejectionReasonEn = 'This receipt has already been used for a previous order (replay detected).';
      } else if (findingCodes.includes('MERCHANT_RIP_MISMATCH')) {
        session.rejectionReasonAr = 'رقم RIP المستلم داخل الوصل لا يطابق حساب التاجر.';
        session.rejectionReasonEn = 'Recipient RIP inside the receipt does not match the merchant account.';
      } else if (findingCodes.includes('MERCHANT_AMOUNT_MISMATCH')) {
        session.rejectionReasonAr = `المبلغ داخل الوصل لا يطابق المبلغ المطلوب (${session.payableAmountDzd} دج).`;
        session.rejectionReasonEn = `Receipt amount does not match required amount (${session.payableAmountDzd} DZD).`;
      } else if (predatesSession) {
        session.rejectionReasonAr = 'توقيت العملية داخل الوصل أقدم من وقت إنشاء هذه الطلبية.';
        session.rejectionReasonEn = 'Receipt operation timestamp predates this checkout session.';
      } else if (missingKeyFields) {
        session.rejectionReasonAr = 'تعذّر قراءة المبلغ أو رقم RIP المستلم — يرجى رفع ملف PDF الأصلي من BaridiMob.';
        session.rejectionReasonEn = 'Could not extract amount or recipient RIP — please upload the native BaridiMob PDF.';
      } else {
        session.rejectionReasonAr = `تم رصد مؤشرات تعديل أو تزوير في الوصل (درجة الثقة ${report.trustScore}/100).`;
        session.rejectionReasonEn = `Forensic tampering indicators detected (trust score ${report.trustScore}/100).`;
      }

      this.persist();
      await this.dispatchWebhook('payment.receipt_rejected', session, now);
      return { session, report };
    }

    // 3. Receipt passed forensic checks! Record its salted fingerprint in ReplayStore so it cannot be reused.
    await analyzeReceipt(
      {
        fileName: req.fileName || 'baridimob-receipt.pdf',
        mimeType: req.mimeType,
        bytes,
        ocrText: fallbackText,
      },
      {
        expectedReceiverRip: session.merchantRip,
        expectedAmountDzd: session.payableAmountDzd,
        replayStore: this.replayStore,
        recordInReplayStore: true,
        replaySalt: `wasslcheck-checkout-${this.merchantRip}`,
        replayLabel: `${session.orderId} (${session.id})`,
        now,
      }
    );

    session.rejectionReasonAr = undefined;
    session.rejectionReasonEn = undefined;
    session.updatedAtIso = now.toISOString();

    // 4. Smart confirmation routing!
    if (session.bankSignal && Math.abs(session.bankSignal.matchedAmountDzd - session.payableAmountDzd) < 0.01) {
      // Bank signal already arrived earlier -> Dual Confirmation!
      session.status = 'CONFIRMED';
      session.confirmationMethod = 'dual_pdf_and_notification';
      session.confirmedAtIso = now.toISOString();
      this.persist();
      await this.dispatchWebhook('payment.confirmed', session, now);
    } else if (!session.requireBankSignal && session.payableAmountDzd <= session.autoApproveMaxDzd) {
      // Merchant enabled instant forensic auto-approve for small orders
      session.status = 'CONFIRMED';
      session.confirmationMethod = 'forensic_auto_approve';
      session.confirmedAtIso = now.toISOString();
      this.persist();
      await this.dispatchWebhook('payment.confirmed', session, now);
    } else {
      // Awaiting Layer-2 Algérie Poste phone/email notification OR 1-click merchant confirmation
      session.status = 'RECEIPT_VERIFIED';
      this.persist();
      await this.dispatchWebhook('payment.receipt_verified', session, now);
    }

    return { session, report };
  }

  /**
   * Layer-2 Bank Signal Ingestion (Android NotificationListenerService / IMAP email watcher).
   * Parses incoming Algérie Poste credit notifications and auto-confirms the matching unique-amount session!
   */
  async ingestBankNotification(
    req: BankNotificationSignalRequest,
    now = new Date()
  ): Promise<{
    matched: boolean;
    parsed: ReturnType<typeof parseAlgeriePosteNotification>;
    session: CheckoutSession | null;
  }> {
    this.expireStaleSessions(now);
    const parsed = parseAlgeriePosteNotification(req.messageText);

    if (!parsed.isIncomingCredit || parsed.amountDzd === null) {
      return { matched: false, parsed, session: null };
    }

    // Prefer a RECEIPT_VERIFIED session with exact unique amount match; fallback to PENDING session with exact unique amount
    const candidates = Array.from(this.sessions.values())
      .filter(
        (s) =>
          (s.status === 'RECEIPT_VERIFIED' || s.status === 'PENDING') &&
          Math.abs(s.payableAmountDzd - parsed.amountDzd!) < 0.01
      )
      .sort((a, b) => {
        if (a.status === 'RECEIPT_VERIFIED' && b.status !== 'RECEIPT_VERIFIED') return -1;
        if (b.status === 'RECEIPT_VERIFIED' && a.status !== 'RECEIPT_VERIFIED') return 1;
        return Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso);
      });

    const target = candidates[0];
    if (!target) {
      return { matched: false, parsed, session: null };
    }

    target.bankSignal = {
      receivedAtIso: req.receivedAtIso ?? now.toISOString(),
      source: req.source,
      matchedAmountDzd: parsed.amountDzd,
      senderLabel: req.senderLabel ?? 'Algérie Poste / BaridiMob',
      rawSnippet: req.messageText.slice(0, 180),
    };
    target.status = 'CONFIRMED';
    target.confirmationMethod = target.receiptSummary
      ? 'dual_pdf_and_notification'
      : 'bank_notification_only';
    target.confirmedAtIso = now.toISOString();
    target.updatedAtIso = now.toISOString();

    this.persist();
    await this.dispatchWebhook('payment.confirmed', target, now);
    return { matched: true, parsed, session: target };
  }

  /**
   * Merchant 1-click manual approval (for high-value orders reviewed via dashboard or Telegram bot).
   */
  async approveSessionManually(sessionId: string, now = new Date()): Promise<CheckoutSession> {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Session "${sessionId}" not found`);
    session.status = 'CONFIRMED';
    session.confirmationMethod = 'manual_merchant_approval';
    session.confirmedAtIso = now.toISOString();
    session.updatedAtIso = now.toISOString();
    this.persist();
    await this.dispatchWebhook('payment.confirmed', session, now);
    return session;
  }

  async rejectSessionManually(
    sessionId: string,
    reason = 'Rejected by merchant after ledger review',
    now = new Date()
  ): Promise<CheckoutSession> {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Session "${sessionId}" not found`);
    session.status = 'REJECTED';
    session.rejectionReasonAr = reason;
    session.rejectionReasonEn = reason;
    session.updatedAtIso = now.toISOString();
    this.persist();
    await this.dispatchWebhook('payment.receipt_rejected', session, now);
    return session;
  }

  private isSafeWebhookTarget(urlStr: string): boolean {
    try {
      const parsed = new URL(urlStr);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      if (this.allowLocalWebhookTargets) return true;
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      ) {
        return false;
      }
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  private async deliverOnce(logEntry: WebhookDeliveryLog, now: Date): Promise<void> {
    const rawBody = JSON.stringify(logEntry.payload);
    logEntry.signatureHeader = signWebhookPayload(
      rawBody,
      this.webhookSecret,
      Math.floor(now.getTime() / 1000)
    );
    logEntry.attempts += 1;
    logEntry.sentAtIso = now.toISOString();
    logEntry.nextRetryAtIso = undefined;

    if (logEntry.targetUrl.startsWith('local://')) {
      logEntry.delivered = true;
      logEntry.httpStatus = 200;
      logEntry.error = undefined;
      return;
    }

    if (!this.isSafeWebhookTarget(logEntry.targetUrl)) {
      logEntry.delivered = false;
      logEntry.error = 'Blocked unsafe/non-HTTPS webhook URL (set allowLocalWebhookTargets in dev)';
      return;
    }

    const headers = {
      'Content-Type': 'application/json',
      'X-WasslCheck-Event': logEntry.eventType,
      'X-WasslCheck-Delivery': logEntry.id,
      'X-WasslCheck-Attempt': String(logEntry.attempts),
      'X-WasslCheck-Signature': logEntry.signatureHeader,
    };

    try {
      if (this.webhookDispatcher) {
        const res = await this.webhookDispatcher(logEntry.targetUrl, rawBody, headers);
        logEntry.delivered = res.ok;
        logEntry.httpStatus = res.status;
        logEntry.error = res.ok ? undefined : `HTTP ${res.status}`;
      } else {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const resp = await fetch(logEntry.targetUrl, {
            method: 'POST',
            headers,
            body: rawBody,
            signal: controller.signal,
          });
          logEntry.delivered = resp.ok;
          logEntry.httpStatus = resp.status;
          logEntry.error = resp.ok ? undefined : `HTTP ${resp.status}`;
        } finally {
          clearTimeout(timer);
        }
      }
    } catch (err) {
      logEntry.delivered = false;
      logEntry.error = err instanceof Error ? err.message : String(err);
    }
  }

  private scheduleRetryIfNeeded(logEntry: WebhookDeliveryLog): void {
    if (logEntry.delivered || logEntry.targetUrl.startsWith('local://')) return;
    if (!this.isSafeWebhookTarget(logEntry.targetUrl)) return;

    const retryIndex = logEntry.attempts - 1;
    if (retryIndex < 0 || retryIndex >= this.webhookRetryDelaysMs.length) return;

    const delayMs = this.webhookRetryDelaysMs[retryIndex];
    logEntry.nextRetryAtIso = new Date(Date.now() + delayMs).toISOString();
    this.persist();

    const timer = setTimeout(() => {
      this.retryTimers.delete(timer);
      if (logEntry.delivered) return;
      void this.deliverOnce(logEntry, new Date()).then(() => {
        this.persist();
        this.scheduleRetryIfNeeded(logEntry);
      });
    }, delayMs);
    timer.unref?.();
    this.retryTimers.add(timer);
  }

  /**
   * Manually replay a logged webhook delivery (1-click retry from /admin dashboard).
   */
  async retryWebhookDelivery(deliveryId: string, now = new Date()): Promise<WebhookDeliveryLog> {
    const entry = this.webhookLogs.find((w) => w.id === deliveryId);
    if (!entry) throw new Error(`Webhook delivery "${deliveryId}" not found`);
    await this.deliverOnce(entry, now);
    this.persist();
    return entry;
  }

  private async dispatchWebhook(
    eventType: WebhookEventType,
    session: CheckoutSession,
    now: Date
  ): Promise<void> {
    const targetUrl = session.webhookUrl || 'local://merchant-webhook-log';
    const eventId = `evt_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const payload: WebhookEventPayload = {
      id: eventId,
      type: eventType,
      createdAtIso: now.toISOString(),
      session: structuredClone(session),
    };

    const logEntry: WebhookDeliveryLog = {
      id: `dlv_${randomBytes(6).toString('hex')}`,
      eventId,
      eventType,
      targetUrl,
      signatureHeader: '',
      payload,
      delivered: false,
      attempts: 0,
      sentAtIso: now.toISOString(),
    };

    await this.deliverOnce(logEntry, now);
    this.webhookLogs.unshift(logEntry);
    if (this.webhookLogs.length > 200) this.webhookLogs.length = 200;
    this.persist();
    this.scheduleRetryIfNeeded(logEntry);
  }
}
