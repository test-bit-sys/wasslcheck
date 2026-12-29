import type {
  BaridiMobFeeValidation,
  CcpValidationResult,
  RipValidationResult,
} from './types.js';

/**
 * Official 3-digit Algerian RIB bank prefixes (Bank of Algeria / SATIM / Algérie Poste).
 */
export const ALGERIAN_BANK_CODES: Readonly<Record<string, string>> = {
  '001': "Banque Nationale d'Algérie (BNA)",
  '002': "Banque Extérieure d'Algérie (BEA)",
  '003': "Banque de l'Agriculture et du Développement Rural (BADR)",
  '004': "Crédit Populaire d'Algérie (CPA)",
  '005': 'Banque de Développement Local (BDL)',
  '006': "Banque Al Baraka d'Algérie",
  '007': 'Algérie Poste (CCP / BaridiMob)',
  '011': "Caisse Nationale d'Épargne et de Prévoyance (CNEP-Banque)",
  '012': 'Citibank N.A. Algeria',
  '014': 'Arab Banking Corporation Algeria (ABC)',
  '016': 'Natixis Algérie',
  '021': 'Société Générale Algérie (SGA)',
  '026': 'Trust Bank Algeria',
  '027': 'The Housing Bank for Trade and Finance Algeria',
  '029': 'Algeria Gulf Bank (AGB)',
  '031': 'Fransabank El Djazaïr',
  '032': 'Al Salam Bank Algeria',
  '035': 'HSBC Algeria',
  '036': 'BNP Paribas El Djazaïr',
};

export const ALGERIE_POSTE_RIP_PREFIX = '00799999';
export const BARIDIMOB_CLASSIC_MIN_DZD = 500;
export const BARIDIMOB_UPDATED_MIN_DZD = 1000;
export const BARIDIMOB_DAILY_MAX_DZD = 200_000;

/**
 * Strip spaces, dashes, slashes, and normalize Arabic-Indic digits (٠-٩) to ASCII digits.
 */
export function normalizeDigits(input: string): string {
  const arabicIndicMap: Record<string, string> = {
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
    '۰': '0',
    '۱': '1',
    '۲': '2',
    '۳': '3',
    '۴': '4',
    '۵': '5',
    '۶': '6',
    '۷': '7',
    '۸': '8',
    '۹': '9',
  };

  let out = '';
  for (const ch of input) {
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (arabicIndicMap[ch] !== undefined) {
      out += arabicIndicMap[ch];
    }
  }
  return out;
}

/**
 * Calculate the classic 2-digit Algérie Poste CCP key (clé CCP).
 * Right-to-left weighted sum with coefficients 4, 5, 6, ..., 13, modulo 100.
 * Reference vector: CCP 1012344597 -> key "34".
 */
export function calculateCcpKey(ccpAccount: string): string {
  const digits = normalizeDigits(ccpAccount);
  if (digits.length === 0 || digits.length > 10) {
    throw new Error(`Invalid CCP account length: expected 1..10 digits, got "${ccpAccount}"`);
  }

  let sum = 0;
  let weight = 4;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    sum += Number(digits[i]) * weight;
    weight += 1;
  }

  const key = sum % 100;
  return key.toString().padStart(2, '0');
}

/**
 * Calculate the 2-digit Bank of Algeria Modulo 97 RIB/RIP check key.
 * Per Bank of Algeria Regulation: the 17-digit integer (agency5 + account10 + key2) must be divisible by 97.
 * Accepts either the 15-digit (agency5 + account10) or the 18-digit (bank3 + agency5 + account10) prefix.
 *
 * Reference vector (Algérie Poste public CCP 200):
 *   agency5 = "99999", account10 = "0000000200" -> key = 97 - ((999990000000200 * 100) % 97) = "91"
 *   Full RIP = "00799999000000020091" (note: 99999000000020091 % 97 === 0).
 */
export function calculateMod97RibKey(base15Or18Digits: string): string {
  const digits = normalizeDigits(base15Or18Digits);
  let agencyAndAccount15: string;
  if (digits.length === 18) {
    agencyAndAccount15 = digits.slice(3, 18);
  } else if (digits.length === 15) {
    agencyAndAccount15 = digits;
  } else {
    throw new Error(`Expected 15 or 18 digits for Algerian RIB/RIP base, got ${digits.length}`);
  }
  const value = BigInt(agencyAndAccount15);
  const remainder = (value * 100n) % 97n;
  const key = Number(97n - remainder);
  return key.toString().padStart(2, '0');
}

/**
 * Calculate the 2-digit RIP key for a given CCP account number.
 */
export function calculateRipKey(ccpAccount: string): string {
  const digits = normalizeDigits(ccpAccount);
  if (digits.length === 0 || digits.length > 10) {
    throw new Error(`Invalid CCP account length: expected 1..10 digits, got "${ccpAccount}"`);
  }
  const ccp10 = digits.padStart(10, '0');
  return calculateMod97RibKey(`${ALGERIE_POSTE_RIP_PREFIX}${ccp10}`);
}

/**
 * Convert a classic CCP account number into its full 20-digit Algérie Poste RIP.
 */
export function ccpToRip(ccpAccount: string): {
  ccpNormalized: string;
  ccpPadded: string;
  ccpKey: string;
  ripKey: string;
  rip: string;
} {
  const digits = normalizeDigits(ccpAccount).replace(/^0+/, '') || '0';
  if (digits.length > 10) {
    throw new Error(`CCP account exceeds 10 digits: "${ccpAccount}"`);
  }
  const ccpPadded = digits.padStart(10, '0');
  const ccpKey = calculateCcpKey(ccpPadded);
  const ripKey = calculateRipKey(ccpPadded);
  const rip = `${ALGERIE_POSTE_RIP_PREFIX}${ccpPadded}${ripKey}`;
  return {
    ccpNormalized: digits,
    ccpPadded,
    ccpKey,
    ripKey,
    rip,
  };
}

/**
 * Validate a CCP account and optional 2-digit CCP key.
 */
export function validateCcp(ccpAccount: string, providedKey?: string): CcpValidationResult {
  const digits = normalizeDigits(ccpAccount);
  if (digits.length === 0 || digits.length > 10) {
    return {
      valid: false,
      ccpNormalized: digits,
      expectedKey: '',
      providedKey,
      rip: '',
    };
  }
  const { ccpPadded, ccpKey, rip } = ccpToRip(digits);
  const normKey = providedKey !== undefined ? normalizeDigits(providedKey).padStart(2, '0') : undefined;
  const valid = normKey === undefined ? true : normKey === ccpKey;

  return {
    valid,
    ccpNormalized: ccpPadded.replace(/^0+/, '') || '0',
    expectedKey: ccpKey,
    providedKey: normKey,
    rip,
  };
}

/**
 * Validate any 20-digit Algerian RIB or Algérie Poste RIP.
 */
export function validateRibOrRip(input: string): RipValidationResult {
  const digits = normalizeDigits(input);
  if (digits.length !== 20) {
    return {
      valid: false,
      normalized: digits,
      bankCode: digits.slice(0, 3),
      bankName: ALGERIAN_BANK_CODES[digits.slice(0, 3)] ?? 'Unknown Algerian Institution',
      agencyCode: digits.slice(3, 8),
      ccpAccount: digits.slice(8, 18),
      ccpKey: '',
      expectedRipKey: '',
      providedRipKey: digits.slice(18, 20),
      isAlgeriePoste: digits.startsWith(ALGERIE_POSTE_RIP_PREFIX),
    };
  }

  const bankCode = digits.slice(0, 3);
  const agencyCode = digits.slice(3, 8);
  const account10 = digits.slice(8, 18);
  const providedKey = digits.slice(18, 20);
  const expectedKey = calculateMod97RibKey(digits.slice(0, 18));
  const isAlgeriePoste = bankCode === '007' && agencyCode === '99999';
  const ccpKey = isAlgeriePoste ? calculateCcpKey(account10) : '';
  const bankName = ALGERIAN_BANK_CODES[bankCode] ?? `Unknown Bank Code (${bankCode})`;

  // For Algérie Poste, bankCode 007 must use agency 99999
  const agencyValid = bankCode !== '007' || agencyCode === '99999';
  const valid = providedKey === expectedKey && agencyValid && account10 !== '0000000000';

  return {
    valid,
    normalized: digits,
    bankCode,
    bankName,
    agencyCode,
    ccpAccount: account10.replace(/^0+/, '') || '0',
    ccpKey,
    expectedRipKey: expectedKey,
    providedRipKey: providedKey,
    isAlgeriePoste,
  };
}

/**
 * Official Algérie Poste BaridiMob P2P transfer commission schedule (DZD):
 * - 0 .. 10,000 DZD       -> 12 DZD
 * - 10,001 .. 20,000 DZD  -> 15 DZD
 * - 20,001 .. 30,000 DZD  -> 18 DZD
 * - 30,001 .. 40,000 DZD  -> 21 DZD
 * - > 40,000 DZD          -> 24 DZD (daily ceiling 200,000 DZD)
 */
export function expectedBaridiMobFee(amountDzd: number): { feeDzd: number; tierLabel: string } {
  if (amountDzd <= 10_000) {
    return { feeDzd: 12, tierLabel: '0 – 10,000 DZD' };
  }
  if (amountDzd <= 20_000) {
    return { feeDzd: 15, tierLabel: '10,001 – 20,000 DZD' };
  }
  if (amountDzd <= 30_000) {
    return { feeDzd: 18, tierLabel: '20,001 – 30,000 DZD' };
  }
  if (amountDzd <= 40_000) {
    return { feeDzd: 21, tierLabel: '30,001 – 40,000 DZD' };
  }
  return { feeDzd: 24, tierLabel: '> 40,000 DZD' };
}

/**
 * Validate a BaridiMob P2P transfer amount and optional fee against Algérie Poste rules.
 */
export function validateBaridiMobTransfer(
  amountDzd: number,
  providedFeeDzd?: number
): BaridiMobFeeValidation {
  const { feeDzd, tierLabel } = expectedBaridiMobFee(amountDzd);
  const withinDailyLimit = amountDzd > 0 && amountDzd <= BARIDIMOB_DAILY_MAX_DZD;
  const aboveClassicMin = amountDzd >= BARIDIMOB_CLASSIC_MIN_DZD;
  const aboveUpdatedMin = amountDzd >= BARIDIMOB_UPDATED_MIN_DZD;

  const feeMatches =
    providedFeeDzd === undefined ? true : Math.abs(providedFeeDzd - feeDzd) < 0.01;

  return {
    valid: withinDailyLimit && aboveClassicMin && feeMatches,
    amountDzd,
    expectedFeeDzd: feeDzd,
    providedFeeDzd,
    withinDailyLimit,
    aboveClassicMin,
    aboveUpdatedMin,
    tierLabel,
  };
}

/**
 * Compare two RIPs or a merchant RIP against a masked RIP (e.g. 00799999****123491).
 */
export function compareMerchantRip(
  expectedRipOrCcp: string,
  candidateRipOrMasked: string
): { matches: boolean; mode: 'exact' | 'masked_suffix' | 'mismatch'; normalizedExpected: string } {
  const expectedDigits = normalizeDigits(expectedRipOrCcp);
  const normalizedExpected =
    expectedDigits.length > 0 && expectedDigits.length <= 10
      ? ccpToRip(expectedDigits).rip
      : expectedDigits;

  const candidateDigits = normalizeDigits(candidateRipOrMasked);
  if (candidateDigits.length === 20 && normalizedExpected.length === 20) {
    return {
      matches: candidateDigits === normalizedExpected,
      mode: candidateDigits === normalizedExpected ? 'exact' : 'mismatch',
      normalizedExpected,
    };
  }

  // Handle masked RIP formats such as 00799999******020091 or ****020091
  if (/[*xX•]/.test(candidateRipOrMasked) && normalizedExpected.length === 20) {
    const cleanPattern = candidateRipOrMasked.replace(/\s+/g, '');
    const trailingDigitsMatch = cleanPattern.match(/(\d{4,8})$/);
    if (trailingDigitsMatch) {
      const suffix = trailingDigitsMatch[1];
      const matches = normalizedExpected.endsWith(suffix);
      return {
        matches,
        mode: matches ? 'masked_suffix' : 'mismatch',
        normalizedExpected,
      };
    }
  }

  return {
    matches: false,
    mode: 'mismatch',
    normalizedExpected,
  };
}
