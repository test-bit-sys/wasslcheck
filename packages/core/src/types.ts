export type Locale = 'ar' | 'fr' | 'en';

export type ReceiptIssuer = 'baridimob' | 'eccp' | 'satim' | 'unknown';

export type ReceiptOperationType = 'TRANSFER' | 'PAYMENT' | 'ECOMMERCE' | 'UNKNOWN';

export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info' | 'pass';

export type FindingCategory =
  | 'pdf_structure'
  | 'metadata'
  | 'banking_math'
  | 'visual_forensics'
  | 'replay'
  | 'merchant_match'
  | 'profile';

export type ForensicVerdict =
  | 'LIKELY_AUTHENTIC'
  | 'NEEDS_MANUAL_CHECK'
  | 'SUSPICIOUS'
  | 'LIKELY_FORGED';

export interface LocalizedText {
  ar: string;
  fr: string;
  en: string;
}

export interface ForensicFinding {
  code: string;
  severity: FindingSeverity;
  category: FindingCategory;
  penalty: number;
  title: LocalizedText;
  detail: LocalizedText;
  evidence?: Record<string, string | number | boolean | string[]>;
}

export interface CcpValidationResult {
  valid: boolean;
  ccpNormalized: string;
  expectedKey: string;
  providedKey?: string;
  rip: string;
}

export interface RipValidationResult {
  valid: boolean;
  normalized: string;
  bankCode: string;
  bankName: string;
  agencyCode: string;
  ccpAccount: string;
  ccpKey: string;
  expectedRipKey: string;
  providedRipKey: string;
  isAlgeriePoste: boolean;
}

export interface BaridiMobFeeValidation {
  valid: boolean;
  amountDzd: number;
  expectedFeeDzd: number;
  providedFeeDzd?: number;
  withinDailyLimit: boolean;
  aboveClassicMin: boolean;
  aboveUpdatedMin: boolean;
  tierLabel: string;
}

export interface PdfTextRun {
  text: string;
  font?: string;
  fontSize?: number;
  x?: number;
  y?: number;
  streamIndex: number;
}

export interface WhiteoutBox {
  streamIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  colorOperator: string;
}

export interface PdfForensicInspection {
  pdfVersion: string | null;
  byteLength: number;
  isEncrypted: boolean;
  eofCount: number;
  startXrefCount: number;
  hasIncrementalUpdates: boolean;
  objectCount: number;
  streamCount: number;
  flateStreamCount: number;
  pageCount: number;
  pageDimensions?: { width: number; height: number };
  producer: string | null;
  creator: string | null;
  author: string | null;
  title: string | null;
  creationDateRaw: string | null;
  modDateRaw: string | null;
  creationDateIso: string | null;
  modDateIso: string | null;
  dateDeltaSeconds: number | null;
  xmpCreatorTool: string | null;
  xmpProducer: string | null;
  xmpModifyDate: string | null;
  matchedEditorSignatures: string[];
  matchedDiyGeneratorSignatures: string[];
  fonts: string[];
  uniqueFontFamilies: string[];
  duplicateFontSubsets: string[];
  fontAliasMap: Record<string, string>;
  annotationCount: number;
  freeTextAnnotationCount: number;
  hasAcroForm: boolean;
  whiteoutBoxes: WhiteoutBox[];
  extractedText: string;
  textRuns: PdfTextRun[];
}

export interface ImageHeatmap {
  gridWidth: number;
  gridHeight: number;
  cells: number[]; // Normalized 0..1 anomaly score per cell (row-major)
  maxScore: number;
  suspiciousCellCount: number;
  hotspots: Array<{
    gx: number;
    gy: number;
    score: number;
    zScore: number;
    reason: 'ela_residual' | 'flat_patch' | 'edge_discontinuity';
  }>;
}

export interface ImageForensicInspection {
  format: 'png' | 'jpeg' | 'webp' | 'unknown';
  byteLength: number;
  width: number | null;
  height: number | null;
  softwareTags: string[];
  matchedEditorSignatures: string[];
  hasPhotoshopIrb: boolean;
  hasExif: boolean;
  hasXmp: boolean;
  isProgressiveJpeg: boolean;
  jpegQuantizationTableCount: number;
  dHashHex: string | null;
  heatmap: ImageHeatmap | null;
  flatPatchCount: number;
}

export interface ExtractedReceiptFields {
  issuer: ReceiptIssuer;
  operationType: ReceiptOperationType;
  amountDzd: number | null;
  amountRaw: string | null;
  feeDzd: number | null;
  feeRaw: string | null;
  currency: string | null;
  timestampRaw: string | null;
  timestampIso: string | null;
  transactionId: string | null;
  orderNumber: string | null;
  authCode: string | null;
  senderRip: string | null;
  receiverRip: string | null;
  detectedRips: string[];
  detectedCcpAccounts: string[];
  maskedAccounts: string[];
  serviceProvider: string | null;
  containsSyntheticWatermark: boolean;
}

export interface ReceiptProfile {
  id: string;
  name: string;
  issuer: ReceiptIssuer;
  operationType: ReceiptOperationType;
  version: string;
  description: string;
  expectedProducers: string[];
  expectedFontFamilies: string[];
  maxFontFamilies: number;
  expectedPageCount: number;
  pageSizeRange?: {
    minWidth: number;
    maxWidth: number;
    minHeight: number;
    maxHeight: number;
  };
  requiredKeywords: string[];
  maxObjectCount?: number;
}

export interface AnonymizedPdfProfile {
  schemaVersion: '1.0';
  profileId: string;
  issuer: ReceiptIssuer;
  capturedAt: string;
  pdfVersion: string | null;
  pageCount: number;
  pageDimensions?: { width: number; height: number };
  producer: string | null;
  creator: string | null;
  xmpCreatorTool: string | null;
  xmpProducer: string | null;
  uniqueFontFamilies: string[];
  objectCount: number;
  streamCount: number;
  annotationCount: number;
  eofCount: number;
  privacyNote: string;
}

export interface ReplayRecord {
  hash: string;
  dHashHex?: string;
  firstSeenIso: string;
  lastSeenIso: string;
  seenCount: number;
  issuer: ReceiptIssuer;
  label?: string;
}

export interface ReplayCheckResult {
  checked: boolean;
  isReplay: boolean;
  matchType: 'none' | 'exact_transaction_hash' | 'file_sha256' | 'perceptual_dhash';
  hammingDistance?: number;
  previousRecord?: ReplayRecord;
  fingerprintHash: string;
  fileSha256: string;
  dHashHex?: string;
}

export interface ReplayStore {
  getAll(): Promise<ReplayRecord[]> | ReplayRecord[];
  save(record: ReplayRecord): Promise<void> | void;
  clear?(): Promise<void> | void;
}

export interface ImageRgbaData {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface ReceiptInput {
  fileName?: string;
  mimeType?: string;
  bytes: Uint8Array;
  /** Optional decoded RGBA pixels (browser Canvas or Node decoder) for deep ELA/dHash pixel forensics */
  rgba?: ImageRgbaData;
  /** Optional externally extracted OCR text (e.g., from Tesseract/PaddleOCR) for screenshot receipts */
  ocrText?: string;
}

export interface AnalyzeOptions {
  /** Expected merchant 20-digit RIP or CCP account to cross-verify destination */
  expectedReceiverRip?: string;
  /** Expected payment amount in DZD */
  expectedAmountDzd?: number;
  /** Optional replay store to detect reused receipts */
  replayStore?: ReplayStore;
  /** Whether to automatically record this receipt in replayStore if not already seen */
  recordInReplayStore?: boolean;
  /** Merchant salt for privacy-preserving replay hashing */
  replaySalt?: string;
  /** Custom label stored alongside replay hash (never PII) */
  replayLabel?: string;
  /** Reference "now" date for deterministic testing */
  now?: Date;
  /** Additional community profiles */
  customProfiles?: ReceiptProfile[];
}

export interface ForensicReport {
  engineVersion: string;
  analyzedAtIso: string;
  fileType: 'pdf' | 'image' | 'unknown';
  fileName: string;
  fileSha256: string;
  trustScore: number;
  verdict: ForensicVerdict;
  summary: LocalizedText;
  safetyNotice: LocalizedText;
  matchedProfileId: string | null;
  extractedFields: ExtractedReceiptFields;
  findings: ForensicFinding[];
  pdfInspection: PdfForensicInspection | null;
  imageInspection: ImageForensicInspection | null;
  replay: ReplayCheckResult | null;
  bankingChecks: {
    rips: RipValidationResult[];
    feeCheck: BaridiMobFeeValidation | null;
  };
}
