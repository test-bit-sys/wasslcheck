import type {
  AnonymizedPdfProfile,
  PdfForensicInspection,
  ReceiptIssuer,
  ReceiptProfile,
} from './types.js';

/**
 * Known PDF editing / graphic design / spoofing software signatures.
 * Genuine bank/postal server-generated PDF receipts are NEVER produced by consumer graphic or online PDF editors.
 */
export const PDF_EDITOR_SIGNATURES: ReadonlyArray<{ id: string; label: string; pattern: RegExp }> = [
  { id: 'ilovepdf', label: 'iLovePDF', pattern: /ilovepdf/i },
  { id: 'sejda', label: 'Sejda PDF Editor', pattern: /sejda/i },
  { id: 'smallpdf', label: 'Smallpdf', pattern: /smallpdf/i },
  { id: 'canva', label: 'Canva', pattern: /canva/i },
  { id: 'photoshop', label: 'Adobe Photoshop', pattern: /photoshop/i },
  { id: 'illustrator', label: 'Adobe Illustrator', pattern: /illustrator/i },
  { id: 'acrobat_editor', label: 'Adobe Acrobat / PDF Library Editor', pattern: /adobe acrobat|acrobat pro|acrobat dc/i },
  { id: 'pdf24', label: 'PDF24 Creator', pattern: /pdf24/i },
  { id: 'foxit', label: 'Foxit PDF Editor', pattern: /foxit/i },
  { id: 'nitro', label: 'Nitro PDF', pattern: /nitro/i },
  { id: 'wps', label: 'WPS Office', pattern: /wps office|kingsoft/i },
  { id: 'libreoffice', label: 'LibreOffice / OpenOffice', pattern: /libreoffice|openoffice/i },
  { id: 'msword', label: 'Microsoft Word / Office', pattern: /microsoft.*word|microsoft® word/i },
  { id: 'figma', label: 'Figma', pattern: /figma/i },
  { id: 'gimp', label: 'GIMP', pattern: /gimp/i },
  { id: 'pdfescape', label: 'PDFescape', pattern: /pdfescape/i },
  { id: 'sodapdf', label: 'Soda PDF', pattern: /soda\s*pdf/i },
  { id: 'pdfelement', label: 'Wondershare PDFelement', pattern: /pdfelement|wondershare/i },
  { id: 'camscanner', label: 'CamScanner', pattern: /camscanner/i },
  { id: 'picsart', label: 'PicsArt', pattern: /picsart/i },
  { id: 'pixellab', label: 'PixelLab', pattern: /pixellab/i },
  { id: 'snapseed', label: 'Snapseed', pattern: /snapseed/i },
  { id: 'fake_receipt_gen', label: 'Fake Receipt Generator Signature', pattern: /fake.*receipt|baridi.*fake|generateur.*recu/i },
  { id: 'pdf_xchange', label: 'PDF-XChange Editor', pattern: /pdf-xchange|tracker software/i },
  { id: 'pdf_expert', label: 'PDF Expert / Readdle', pattern: /pdf expert|readdle/i },
  { id: 'master_pdf', label: 'Master PDF Editor', pattern: /master pdf/i },
  { id: 'phantom_pdf', label: 'Foxit PhantomPDF', pattern: /phantompdf/i },
];

/**
 * Browser Print-to-PDF & DIY script generators that should NEVER produce a genuine BaridiMob server PDF.
 */
export const DIY_OR_BROWSER_PDF_SIGNATURES: ReadonlyArray<{ id: string; label: string; pattern: RegExp }> = [
  { id: 'skia_chrome', label: 'Chrome / Skia Print-to-PDF', pattern: /skia\/pdf|chromium|google chrome|headlesschrome/i },
  { id: 'firefox_cairo', label: 'Firefox / Cairo Print-to-PDF', pattern: /mozilla|cairo\s+\d/i },
  { id: 'pdf_lib', label: 'pdf-lib (JS Script)', pattern: /pdf-lib/i },
  { id: 'jspdf', label: 'jsPDF (JS Script)', pattern: /jspdf/i },
  { id: 'pypdf', label: 'PyPDF / ReportLab / FPDF (Python Script)', pattern: /pypdf|pypdf2|reportlab|fpdf|pymupdf|fitz/i },
  { id: 'ghostscript', label: 'Ghostscript / qpdf (PDF Re-writer)', pattern: /ghostscript|gpl ghostscript|qpdf/i },
  { id: 'weasyprint', label: 'WeasyPrint / Puppeteer', pattern: /weasyprint|puppeteer|playwright/i },
];

/**
 * Software tags inside PNG/JPEG/XMP metadata that strongly indicate screenshot tampering.
 */
export const IMAGE_EDITOR_SIGNATURES: ReadonlyArray<{ id: string; label: string; pattern: RegExp }> = [
  { id: 'photoshop', label: 'Adobe Photoshop', pattern: /photoshop|adobe image/i },
  { id: 'canva', label: 'Canva', pattern: /canva/i },
  { id: 'picsart', label: 'PicsArt', pattern: /picsart/i },
  { id: 'pixellab', label: 'PixelLab', pattern: /pixellab/i },
  { id: 'gimp', label: 'GIMP', pattern: /gimp/i },
  { id: 'figma', label: 'Figma', pattern: /figma/i },
  { id: 'snapseed', label: 'Snapseed', pattern: /snapseed/i },
  { id: 'lightroom', label: 'Adobe Lightroom', pattern: /lightroom/i },
  { id: 'paintnet', label: 'Paint.NET', pattern: /paint\.net/i },
  { id: 'mspaint', label: 'Microsoft Paint', pattern: /microsoft paint|mspaint/i },
  { id: 'affinity', label: 'Affinity Photo', pattern: /affinity/i },
  { id: 'capcut', label: 'CapCut', pattern: /capcut/i },
  { id: 'inshot', label: 'InShot', pattern: /inshot/i },
  { id: 'ibispaint', label: 'ibisPaint', pattern: /ibispaint/i },
  { id: 'photopea', label: 'Photopea', pattern: /photopea/i },
  { id: 'polish', label: 'Polish Photo Editor', pattern: /inshot.*polish|photo editor pro/i },
];

/**
 * Community-maintained Allowlist Profiles for genuine Algerian payment receipts.
 * Anyone can submit updated anonymized profiles via `wasslcheck fingerprint <file.pdf>` PRs.
 */
export const BUILTIN_RECEIPT_PROFILES: ReadonlyArray<ReceiptProfile> = [
  {
    id: 'baridimob-transfer-v1',
    name: 'BaridiMob P2P Transfer Receipt (Algérie Poste)',
    issuer: 'baridimob',
    operationType: 'TRANSFER',
    version: '2026.1',
    description:
      'Standard BaridiMob account-to-account (RIP-to-RIP) transfer PDF receipt issued by Algérie Poste mobile backend.',
    expectedProducers: ['itext', 'jasperreports', 'openpdf', 'fop', 'pdfbox', 'baridimob', 'algerie poste', 'quartz', 'skia/pdf'],
    expectedFontFamilies: ['Helvetica', 'Arial', 'Roboto', 'DejaVuSans', 'LiberationSans', 'Times'],
    maxFontFamilies: 3,
    expectedPageCount: 1,
    pageSizeRange: {
      minWidth: 200,
      maxWidth: 650,
      minHeight: 300,
      maxHeight: 900,
    },
    requiredKeywords: ['baridimob', 'dzd'],
    maxObjectCount: 60,
  },
  {
    id: 'baridimob-payment-v1',
    name: 'BaridiMob Bill / Service Payment Receipt',
    issuer: 'baridimob',
    operationType: 'PAYMENT',
    version: '2026.1',
    description:
      'BaridiMob invoice/telecom recharge payment PDF receipt (Mobilis, Djezzy, Ooredoo, Algérie Télécom, Sonelgaz).',
    expectedProducers: ['itext', 'jasperreports', 'openpdf', 'fop', 'pdfbox', 'baridimob', 'algerie poste', 'quartz', 'skia/pdf'],
    expectedFontFamilies: ['Helvetica', 'Arial', 'Roboto', 'DejaVuSans', 'LiberationSans'],
    maxFontFamilies: 3,
    expectedPageCount: 1,
    requiredKeywords: ['baridimob', 'payment'],
    maxObjectCount: 60,
  },
  {
    id: 'satim-epayment-v1',
    name: 'SATIM E-Payment Receipt (CIB / Edahabia)',
    issuer: 'satim',
    operationType: 'ECOMMERCE',
    version: '2026.1',
    description:
      'SATIM interbank e-payment receipt for CIB and Edahabia cards with order number, transaction ID, and 6-digit auth code.',
    expectedProducers: ['itext', 'openpdf', 'wkhtmltopdf', 'dompdf', 'tcpdf', 'fpdf', 'mpdf', 'jspdf', 'pdfkit', 'satim', 'reportlab'],
    expectedFontFamilies: ['Helvetica', 'Arial', 'DejaVuSans', 'Times', 'Courier'],
    maxFontFamilies: 4,
    expectedPageCount: 1,
    requiredKeywords: ['autorisation'],
    maxObjectCount: 80,
  },
  {
    id: 'eccp-receipt-v1',
    name: 'ECCP Algérie Poste Receipt',
    issuer: 'eccp',
    operationType: 'TRANSFER',
    version: '2026.1',
    description: 'Algérie Poste ECCP web portal receipt PDF.',
    expectedProducers: ['itext', 'openpdf', 'fpdf', 'tcpdf', 'dompdf', 'jasperreports', 'algerie poste'],
    expectedFontFamilies: ['Helvetica', 'Arial', 'DejaVuSans', 'Times'],
    maxFontFamilies: 4,
    expectedPageCount: 1,
    requiredKeywords: ['eccp'],
    maxObjectCount: 80,
  },
];

export function matchEditorSignatures(
  values: Array<string | null | undefined>,
  table: ReadonlyArray<{ id: string; label: string; pattern: RegExp }>
): string[] {
  const matched = new Set<string>();
  for (const val of values) {
    if (!val) continue;
    for (const sig of table) {
      if (sig.pattern.test(val)) {
        matched.add(sig.label);
      }
    }
  }
  return Array.from(matched);
}

/**
 * Create a privacy-safe, PII-free structural fingerprint JSON from a PDF inspection
 * so community members can safely contribute updated Algerian receipt profiles via GitHub PR.
 */
export function buildAnonymizedPdfProfile(
  inspection: PdfForensicInspection,
  options: { profileId: string; issuer: ReceiptIssuer }
): AnonymizedPdfProfile {
  return {
    schemaVersion: '1.0',
    profileId: options.profileId,
    issuer: options.issuer,
    capturedAt: new Date().toISOString().slice(0, 10),
    pdfVersion: inspection.pdfVersion,
    pageCount: inspection.pageCount,
    pageDimensions: inspection.pageDimensions,
    producer: inspection.producer,
    creator: inspection.creator,
    xmpCreatorTool: inspection.xmpCreatorTool,
    xmpProducer: inspection.xmpProducer,
    uniqueFontFamilies: inspection.uniqueFontFamilies,
    objectCount: inspection.objectCount,
    streamCount: inspection.streamCount,
    annotationCount: inspection.annotationCount,
    eofCount: inspection.eofCount,
    privacyNote:
      'Zero PII included. Contains strictly technical PDF structural metadata for community allowlist verification.',
  };
}
