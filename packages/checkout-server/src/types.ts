import type { ForensicReport } from '@wasslcheck/core';

export type CheckoutStatus =
  | 'PENDING'
  | 'RECEIPT_VERIFIED'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'EXPIRED';

export type ConfirmationMethod =
  | 'none'
  | 'forensic_auto_approve'
  | 'dual_pdf_and_notification'
  | 'bank_notification_only'
  | 'manual_merchant_approval';

export interface CheckoutSession {
  id: string;
  paymentPath: string;
  orderId: string;
  description: string;
  customerEmail?: string;
  returnUrl?: string;
  merchantRip: string;
  baseAmountDzd: number;
  uniqueOffsetDzd: number;
  payableAmountDzd: number;
  currency: 'DZD';
  status: CheckoutStatus;
  confirmationMethod: ConfirmationMethod;
  requireBankSignal: boolean;
  autoApproveMaxDzd: number;
  webhookUrl?: string;
  createdAtIso: string;
  expiresAtIso: string;
  updatedAtIso: string;
  confirmedAtIso?: string;
  rejectionReasonAr?: string;
  rejectionReasonEn?: string;
  receiptSummary?: {
    fileName: string;
    trustScore: number;
    verdict: ForensicReport['verdict'];
    transactionId: string | null;
    extractedAmountDzd: number | null;
    extractedReceiverRip: string | null;
    findingCodes: string[];
  };
  bankSignal?: {
    receivedAtIso: string;
    source: string;
    matchedAmountDzd: number;
    senderLabel: string;
    rawSnippet: string;
  };
}

export interface CreateSessionRequest {
  orderId: string;
  baseAmountDzd: number;
  description?: string;
  customerEmail?: string;
  returnUrl?: string;
  useUniqueAmount?: boolean;
  requireBankSignal?: boolean;
  autoApproveMaxDzd?: number;
  ttlMinutes?: number;
  webhookUrl?: string;
}

export interface SubmitReceiptRequest {
  fileName: string;
  mimeType?: string;
  bytesBase64: string;
  ocrText?: string;
}

export interface BankNotificationSignalRequest {
  source: 'android_notification' | 'imap_email' | 'sms_forwarder' | 'simulator';
  senderLabel?: string;
  messageText: string;
  receivedAtIso?: string;
}

export type WebhookEventType =
  | 'payment.receipt_rejected'
  | 'payment.receipt_verified'
  | 'payment.confirmed';

export interface WebhookEventPayload {
  id: string;
  type: WebhookEventType;
  createdAtIso: string;
  session: CheckoutSession;
}

export interface WebhookDeliveryLog {
  id: string;
  eventId: string;
  eventType: WebhookEventType;
  targetUrl: string;
  signatureHeader: string;
  payload: WebhookEventPayload;
  delivered: boolean;
  attempts: number;
  httpStatus?: number;
  error?: string;
  nextRetryAtIso?: string;
  sentAtIso: string;
}

export interface CheckoutEngineConfig {
  merchantRip: string;
  merchantName: string;
  webhookSecret: string;
  signalSecret: string;
  adminApiKey: string;
  defaultAutoApproveMaxDzd?: number;
  defaultRequireBankSignal?: boolean;
  defaultWebhookUrl?: string;
  allowLocalWebhookTargets?: boolean;
  storagePath?: string;
  /** Retry backoff delays in ms for failed HTTP webhooks (default: [2000, 8000, 30000]). Set [] to disable auto-retries. */
  webhookRetryDelaysMs?: number[];
  webhookDispatcher?: (
    url: string,
    body: string,
    headers: Record<string, string>
  ) => Promise<{ ok: boolean; status: number }>;
}
