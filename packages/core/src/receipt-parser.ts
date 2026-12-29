import { normalizeDigits } from './dz-banking.js';
import type {
  ExtractedReceiptFields,
  ReceiptIssuer,
  ReceiptOperationType,
} from './types.js';

/**
 * Parse numeric DZD string such as "15 000.00", "15,000.00", "15000,50", "15.000,00".
 */
export function parseAmountNumber(raw: string): number | null {
  const ascii = raw
    .replace(/[٠-٩۰-۹]/g, (d) => normalizeDigits(d))
    .replace(/\u00a0/g, ' ')
    .trim();

  // Remove currency tokens
  const stripped = ascii.replace(/(?:DZD|DA|دج|د\.ج\.?)/gi, '').trim();
  const cleaned = stripped.replace(/\s+/g, '');
  if (!cleaned) return null;

  // Handle European/French decimal comma vs thousands separators
  let normalized = cleaned;
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(cleaned)) {
    normalized = cleaned.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(',', '.');
  } else {
    normalized = cleaned.replace(/,/g, '');
  }

  const value = Number.parseFloat(normalized);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Parse typical Algerian receipt timestamps:
 *  - DD.MM.YYYY HH:MM:SS
 *  - DD/MM/YYYY HH:MM:SS
 *  - YYYY-MM-DD HH:MM:SS
 */
export function parseAlgerianTimestamp(raw: string): string | null {
  const ascii = raw.replace(/[٠-٩۰-۹]/g, (d) => normalizeDigits(d)).trim();

  // DD.MM.YYYY HH:MM(:SS)? or DD/MM/YYYY HH:MM(:SS)?
  const dmy = ascii.match(
    /(\d{2})[./-](\d{2})[./-](\d{4})[\sTàa-]{1,4}(\d{2}):(\d{2})(?::(\d{2}))?/
  );
  if (dmy) {
    const [, dd, mm, yyyy, hh, mi, ss = '00'] = dmy;
    const day = Number(dd);
    const month = Number(mm);
    const year = Number(yyyy);
    if (year >= 2015 && year <= 2099 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      // Algeria is UTC+01:00 (CET, no DST)
      const iso = `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+01:00`;
      const parsed = new Date(iso);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    }
  }

  // YYYY-MM-DD HH:MM(:SS)?
  const ymd = ascii.match(
    /(\d{4})[./-](\d{2})[./-](\d{2})[\sT]{1,3}(\d{2}):(\d{2})(?::(\d{2}))?/
  );
  if (ymd) {
    const [, yyyy, mm, dd, hh, mi, ss = '00'] = ymd;
    const iso = `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+01:00`;
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }

  return null;
}

/**
 * Detect issuer and extract structured Algerian payment fields from French/Arabic/English receipt text.
 */
export function parseAlgerianReceiptText(rawText: string): ExtractedReceiptFields {
  const text = rawText.replace(/\r\n/g, '\n');
  const lower = text.toLowerCase();

  // 1. Detect synthetic specimen watermark (used by tests & demo lab)
  const containsSyntheticWatermark =
    /synthetic\s+test\s+specimen|specimen\s+de\s+test|نموذج\s+اختبار\s+اصطناعي/i.test(text);

  // 2. Detect issuer
  let issuer: ReceiptIssuer = 'unknown';
  if (
    /baridimob|quartier des affaires|16024.*bab ezzouar|receipt\s+for\s+operation\s+in\s+the\s+system|بريدي\s*موب/i.test(text) ||
    (/(?:alg[eé]rie|algeria)\s*poste|بريد\s*الجزائر/i.test(text) && /00799999|transfer|virement|تحويل/i.test(text))
  ) {
    issuer = 'baridimob';
  } else if (/satim|code\s*d['’]?autorisation|n°?\s*d['’]?autorisation|cib\s*\/\s*edahabia|e-paiement|carte\s*cib/i.test(text)) {
    issuer = 'satim';
  } else if (/eccp|centre\s+des\s+ch[eè]ques\s+postaux/i.test(text)) {
    issuer = 'eccp';
  } else if (/00799999\d{12}/.test(text.replace(/\s+/g, ''))) {
    issuer = 'baridimob';
  }

  // 3. Detect operation type
  let operationType: ReceiptOperationType = 'UNKNOWN';
  if (issuer === 'satim') {
    operationType = 'ECOMMERCE';
  } else if (/\bpayment\b|paiement\s+de\s+facture|recharge|mobilis|djezzy|ooredoo|sonelgaz|idoom|دفع\s+فاتورة|تعبئة/i.test(text)) {
    operationType = 'PAYMENT';
  } else if (/\btransfer\b|virement|compte\s+[àa]\s+compte|تحويل|من\s+حساب/i.test(text)) {
    operationType = 'TRANSFER';
  }

  // 4. Extract 20-digit RIP/RIB numbers (allowing spaces inside digits)
  const ripSet = new Set<string>();
  const ripRegex = /\b(0\d{2}[\s-]?\d{5}[\s-]?\d{10}[\s-]?\d{2})\b/g;
  let rm: RegExpExecArray | null;
  while ((rm = ripRegex.exec(text)) !== null) {
    const clean = normalizeDigits(rm[1]);
    if (clean.length === 20) ripSet.add(clean);
  }
  const detectedRips = Array.from(ripSet);

  // Detect masked RIP/Card accounts (e.g., 00799999******020091 or **** **** **** 4512)
  const maskedSet = new Set<string>();
  const maskedRegex = /(?:00799999[*xX•\s-]{2,10}\d{4,8}|\*{4}[\s-]?\*{4}[\s-]?\*{4}[\s-]?\d{4})/g;
  let mm: RegExpExecArray | null;
  while ((mm = maskedRegex.exec(text)) !== null) {
    maskedSet.add(mm[0].trim());
  }
  const maskedAccounts = Array.from(maskedSet);

  // Determine sender vs receiver RIP from contextual labels
  let senderRip: string | null = null;
  let receiverRip: string | null = null;

  const senderMatch = text.match(
    /(?:de|from|exp[eé]diteur|compte\s+d[eé]bit[eé]|من\s+الحساب|المرسل)\s*[:\-]?\s*([0-9*xX•\s-]{12,26})/i
  );
  if (senderMatch) {
    const norm = normalizeDigits(senderMatch[1]);
    if (norm.length === 20) senderRip = norm;
  }

  const receiverMatch = text.match(
    /(?:vers|to|recipient|destinataire|b[eé]n[eé]ficiaire|compte\s+cr[eé]dit[eé]|إلى\s+الحساب|المستلم|المستفيد)\s*[:\-]?\s*([0-9*xX•\s-]{12,26})/i
  );
  if (receiverMatch) {
    const norm = normalizeDigits(receiverMatch[1]);
    if (norm.length === 20) {
      receiverRip = norm;
    } else if (/[*xX•]/.test(receiverMatch[1])) {
      receiverRip = receiverMatch[1].trim();
    }
  }

  if (!senderRip && !receiverRip && detectedRips.length >= 2) {
    senderRip = detectedRips[0];
    receiverRip = detectedRips[1];
  } else if (!receiverRip && detectedRips.length === 1) {
    receiverRip = detectedRips[0];
  }

  // Extract classic CCP accounts (e.g., "CCP: 12345678 Clé 42" or "CCP 12345678 / 42")
  const ccpSet = new Set<string>();
  const ccpRegex = /\bccp\s*[:#n°-]?\s*(\d{3,10})(?:\s*(?:cl[eé]|\/|-)\s*(\d{2}))?/gi;
  let cm: RegExpExecArray | null;
  while ((cm = ccpRegex.exec(text)) !== null) {
    ccpSet.add(cm[2] ? `${cm[1]}/${cm[2]}` : cm[1]);
  }
  const detectedCcpAccounts = Array.from(ccpSet);

  // 5. Extract Fee / Commission first so we don't confuse it with principal amount
  let feeRaw: string | null = null;
  let feeDzd: number | null = null;
  const feeRegex =
    /(?:frais(?:\s+de\s+virement|\s+d['’]op[eé]ration)?|commission|taxe\s+virement|العمولة|رسوم(?:\s+التحويل)?)\s*[:\-]?\s*([0-9٠-٩.,\s]{1,12})\s*(DZD|DA|دج|د\.ج\.?)?/i;
  const feeMatch = text.match(feeRegex);
  if (feeMatch) {
    feeRaw = `${feeMatch[1].trim()}${feeMatch[2] ? ` ${feeMatch[2]}` : ''}`;
    feeDzd = parseAmountNumber(feeMatch[1]);
  }

  // 6. Extract Principal Amount
  let amountRaw: string | null = null;
  let amountDzd: number | null = null;
  let currency: string | null = null;

  const labeledAmountRegex =
    /(?:montant(?:\s+de\s+la\s+transaction|\s+total|\s+transf[eé]r[eé])?|amount|المبلغ(?:\s+المحول)?)\s*[:\-]?\s*([0-9٠-٩][0-9٠-٩\s.,]{0,16})\s*(DZD|DA|دج|د\.ج\.?)?/i;
  const labeledAmount = text.match(labeledAmountRegex);
  if (labeledAmount) {
    amountRaw = `${labeledAmount[1].trim()}${labeledAmount[2] ? ` ${labeledAmount[2]}` : ''}`;
    amountDzd = parseAmountNumber(labeledAmount[1]);
    currency = labeledAmount[2] ? labeledAmount[2].toUpperCase() : null;
  }

  if (amountDzd === null) {
    // Fallback: largest DZD/DA value that is not the fee
    const fallbackAmountRegex = /([0-9٠-٩][0-9٠-٩\s.,]{1,16})\s*(DZD|DA|دج|د\.ج\.?)/gi;
    let bestAmount: number | null = null;
    let bestRaw: string | null = null;
    let bestCur: string | null = null;
    let am: RegExpExecArray | null;
    while ((am = fallbackAmountRegex.exec(text)) !== null) {
      const val = parseAmountNumber(am[1]);
      if (val !== null && (feeDzd === null || Math.abs(val - feeDzd) > 0.001)) {
        if (bestAmount === null || val > bestAmount) {
          bestAmount = val;
          bestRaw = `${am[1].trim()} ${am[2]}`;
          bestCur = am[2].toUpperCase();
        }
      }
    }
    if (bestAmount !== null) {
      amountDzd = bestAmount;
      amountRaw = bestRaw;
      currency = bestCur;
    }
  }

  if (!currency && /\bDZD\b/i.test(text)) currency = 'DZD';
  else if (!currency && /\bDA\b|دج|د\.ج/.test(text)) currency = 'DA';

  // 7. Extract Timestamp
  let timestampRaw: string | null = null;
  let timestampIso: string | null = null;
  const tsRegex =
    /(\d{2}[./-]\d{2}[./-]\d{4}[\sTàa-]{1,4}\d{2}:\d{2}(?::\d{2})?|\d{4}[./-]\d{2}[./-]\d{2}[\sT]{1,3}\d{2}:\d{2}(?::\d{2})?)/;
  const tsMatch = text.match(tsRegex);
  if (tsMatch) {
    timestampRaw = tsMatch[1].trim();
    timestampIso = parseAlgerianTimestamp(timestampRaw);
  }

  // 8. Extract Transaction / External ID
  let transactionId: string | null = null;
  const txRegex =
    /(?:external\s*id|id(?:entifiant)?(?:\s+externe|\s+de\s+(?:la\s+)?transaction)?|transaction\s*id|n°?\s*op[eé]ration|r[eé]f[eé]rence|رقم\s+(?:العملية|المعاملة|المرجع))\s*[:#\-]?\s*([A-Za-z0-9_-]{6,32})/i;
  const txMatch = text.match(txRegex);
  if (txMatch) {
    transactionId = txMatch[1].trim();
  }

  // 9. SATIM Order Number & 6-digit Auth Code
  let orderNumber: string | null = null;
  const orderMatch = text.match(
    /(?:num[eé]ro\s+de\s+commande|n°?\s*commande|order\s*(?:id|number)|رقم\s+الطلب)\s*[:#\-]?\s*([A-Za-z0-9_-]{4,36})/i
  );
  if (orderMatch) orderNumber = orderMatch[1].trim();

  let authCode: string | null = null;
  const authMatch = text.match(
    /(?:code\s+d['’]?autorisation|n°?\s*d['’]?autorisation|auth(?:orization)?\s*code|رمز\s+التفويض)\s*[:#\-]?\s*(\d{4,8})/i
  );
  if (authMatch) authCode = authMatch[1].trim();

  // 10. Service provider (for PAYMENT receipts)
  let serviceProvider: string | null = null;
  const providers = ['Mobilis', 'Djezzy', 'Ooredoo', 'Algérie Télécom', 'Sonelgaz', 'SEAAL', 'ADE', 'Air Algérie'];
  for (const p of providers) {
    if (lower.includes(p.toLowerCase())) {
      serviceProvider = p;
      break;
    }
  }

  return {
    issuer,
    operationType,
    amountDzd,
    amountRaw,
    feeDzd,
    feeRaw,
    currency,
    timestampRaw,
    timestampIso,
    transactionId,
    orderNumber,
    authCode,
    senderRip,
    receiverRip,
    detectedRips,
    detectedCcpAccounts,
    maskedAccounts,
    serviceProvider,
    containsSyntheticWatermark,
  };
}
