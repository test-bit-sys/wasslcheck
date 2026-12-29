import { dHashHammingDistance } from './image-forensics.js';
import type {
  ExtractedReceiptFields,
  ReplayCheckResult,
  ReplayRecord,
  ReplayStore,
} from './types.js';

const PERCEPTUAL_REPLAY_MAX_HAMMING = 6;

/**
 * Isomorphic SHA-256 hex digest using standard Web Crypto API (works in Node >= 20, Browsers, Extensions).
 */
export async function sha256Hex(input: Uint8Array | string): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const payload = new Uint8Array(bytes.byteLength);
  payload.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', payload);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Build a privacy-preserving salted transaction fingerprint hash (contains zero recoverable PII).
 */
export async function buildReplayFingerprint(
  fields: ExtractedReceiptFields,
  fileSha256: string,
  salt = 'wasslcheck-local-v1'
): Promise<{ hash: string; isSemantic: boolean }> {
  const semanticParts = [
    fields.issuer,
    fields.transactionId?.toUpperCase() ?? '',
    fields.orderNumber?.toUpperCase() ?? '',
    fields.authCode ?? '',
    fields.amountDzd !== null ? fields.amountDzd.toFixed(2) : '',
    fields.timestampIso ?? fields.timestampRaw ?? '',
    fields.receiverRip ?? '',
  ];

  // Use semantic fingerprint whenever we have a strong identifier (transactionId or orderNumber+authCode)
  const hasStrongId = Boolean(
    fields.transactionId || (fields.orderNumber && fields.authCode) || (fields.amountDzd && fields.timestampIso && fields.receiverRip)
  );

  if (hasStrongId) {
    const hash = await sha256Hex(`${salt}|SEMANTIC|${semanticParts.join('|')}`);
    return { hash, isSemantic: true };
  }

  const hash = await sha256Hex(`${salt}|FILE|${fileSha256}`);
  return { hash, isSemantic: false };
}

/**
 * Check a receipt against a ReplayStore and optionally record it.
 */
export async function checkAndRecordReplay(params: {
  store: ReplayStore;
  fields: ExtractedReceiptFields;
  fileSha256: string;
  dHashHex?: string | null;
  salt?: string;
  label?: string;
  recordIfNew?: boolean;
  now?: Date;
}): Promise<ReplayCheckResult> {
  const {
    store,
    fields,
    fileSha256,
    dHashHex,
    salt = 'wasslcheck-local-v1',
    label,
    recordIfNew = false,
    now = new Date(),
  } = params;

  const { hash: fingerprintHash, isSemantic } = await buildReplayFingerprint(
    fields,
    fileSha256,
    salt
  );
  const existing = await store.getAll();

  // 1. Exact transaction / semantic hash match
  const exactMatch = existing.find((rec) => rec.hash === fingerprintHash);
  if (exactMatch) {
    const updated: ReplayRecord = {
      ...exactMatch,
      lastSeenIso: now.toISOString(),
      seenCount: exactMatch.seenCount + 1,
    };
    if (recordIfNew) await store.save(updated);
    return {
      checked: true,
      isReplay: true,
      matchType: isSemantic ? 'exact_transaction_hash' : 'file_sha256',
      previousRecord: exactMatch,
      fingerprintHash,
      fileSha256,
      dHashHex: dHashHex ?? undefined,
    };
  }

  // 2. Perceptual visual dHash match (catches WhatsApp/Messenger re-compressed duplicate screenshots!)
  if (dHashHex) {
    let bestMatch: ReplayRecord | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const rec of existing) {
      if (!rec.dHashHex) continue;
      const dist = dHashHammingDistance(dHashHex, rec.dHashHex);
      if (dist <= PERCEPTUAL_REPLAY_MAX_HAMMING && dist < bestDist) {
        bestDist = dist;
        bestMatch = rec;
      }
    }
    if (bestMatch) {
      const updated: ReplayRecord = {
        ...bestMatch,
        lastSeenIso: now.toISOString(),
        seenCount: bestMatch.seenCount + 1,
      };
      if (recordIfNew) await store.save(updated);
      return {
        checked: true,
        isReplay: true,
        matchType: 'perceptual_dhash',
        hammingDistance: bestDist,
        previousRecord: bestMatch,
        fingerprintHash,
        fileSha256,
        dHashHex,
      };
    }
  }

  // 3. Not previously seen -> optionally persist salted fingerprint
  if (recordIfNew) {
    await store.save({
      hash: fingerprintHash,
      dHashHex: dHashHex ?? undefined,
      firstSeenIso: now.toISOString(),
      lastSeenIso: now.toISOString(),
      seenCount: 1,
      issuer: fields.issuer,
      label,
    });
  }

  return {
    checked: true,
    isReplay: false,
    matchType: 'none',
    fingerprintHash,
    fileSha256,
    dHashHex: dHashHex ?? undefined,
  };
}

/**
 * Simple in-memory ReplayStore (ideal for tests, ephemeral sessions, serverless).
 */
export class MemoryReplayStore implements ReplayStore {
  private readonly records = new Map<string, ReplayRecord>();

  constructor(initial: ReplayRecord[] = []) {
    for (const r of initial) {
      this.records.set(r.hash, r);
    }
  }

  getAll(): ReplayRecord[] {
    return Array.from(this.records.values());
  }

  save(record: ReplayRecord): void {
    this.records.set(record.hash, record);
  }

  clear(): void {
    this.records.clear();
  }
}

/**
 * Browser localStorage-backed ReplayStore (100% client-side, zero PII stored).
 */
export class LocalStorageReplayStore implements ReplayStore {
  constructor(private readonly storageKey = 'wasslcheck:replay-ledger:v1') {}

  getAll(): ReplayRecord[] {
    if (typeof globalThis.localStorage === 'undefined') return [];
    try {
      const raw = globalThis.localStorage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ReplayRecord[]) : [];
    } catch {
      return [];
    }
  }

  save(record: ReplayRecord): void {
    if (typeof globalThis.localStorage === 'undefined') return;
    const all = this.getAll();
    const idx = all.findIndex((r) => r.hash === record.hash);
    if (idx >= 0) {
      all[idx] = record;
    } else {
      all.unshift(record);
    }
    // Keep most recent 1000 hashed receipts
    globalThis.localStorage.setItem(this.storageKey, JSON.stringify(all.slice(0, 1000)));
  }

  clear(): void {
    if (typeof globalThis.localStorage === 'undefined') return;
    globalThis.localStorage.removeItem(this.storageKey);
  }
}
