import { describe, expect, it } from 'vitest';
import {
  analyzeReceipt,
  buildAnonymizedPdfProfile,
  calculateCcpKey,
  calculateRipKey,
  ccpToRip,
  compareMerchantRip,
  computeDHashHex,
  dHashHammingDistance,
  expectedBaridiMobFee,
  getSyntheticFixture,
  inspectPdfForensics,
  MemoryReplayStore,
  validateBaridiMobTransfer,
  validateCcp,
  validateRibOrRip,
} from '../src/index.js';

const FIXED_NOW = new Date('2026-12-29T12:00:00+01:00');

describe('Algerian Banking & Algérie Poste Math (dz-banking)', () => {
  it('computes classic CCP key accurately against known official reference vector', () => {
    expect(calculateCcpKey('1012344597')).toBe('34');
    expect(validateCcp('1012344597', '34').valid).toBe(true);
    expect(validateCcp('1012344597', '35').valid).toBe(false);
  });

  it('computes 20-digit RIP Mod-97 key accurately against Algérie Poste public CCP 200 reference', () => {
    expect(calculateRipKey('200')).toBe('91');
    const converted = ccpToRip('200');
    expect(converted.rip).toBe('00799999000000020091');
    const validated = validateRibOrRip('00799999000000020091');
    expect(validated.valid).toBe(true);
    expect(validated.isAlgeriePoste).toBe(true);
    expect(validated.ccpAccount).toBe('200');
    expect(validated.expectedRipKey).toBe('91');
  });

  it('rejects corrupted RIP/RIB check digits and Arabic-Indic digit tampering', () => {
    const corrupted = validateRibOrRip('00799999000000020095');
    expect(corrupted.valid).toBe(false);
    expect(corrupted.expectedRipKey).toBe('91');
    expect(corrupted.providedRipKey).toBe('95');

    // Supports Arabic-Indic numerals seamlessly
    const arabicDigits = validateRibOrRip('٠٠٧٩٩٩٩٩٠٠٠٠٠٠٠٢٠٠٩١');
    expect(arabicDigits.valid).toBe(true);
    expect(arabicDigits.normalized).toBe('00799999000000020091');
  });

  it('validates BaridiMob progressive fee brackets and daily ceiling (200,000 DZD)', () => {
    expect(expectedBaridiMobFee(5000).feeDzd).toBe(12);
    expect(expectedBaridiMobFee(10000).feeDzd).toBe(12);
    expect(expectedBaridiMobFee(10001).feeDzd).toBe(15);
    expect(expectedBaridiMobFee(20000).feeDzd).toBe(15);
    expect(expectedBaridiMobFee(25000).feeDzd).toBe(18);
    expect(expectedBaridiMobFee(35000).feeDzd).toBe(21);
    expect(expectedBaridiMobFee(45000).feeDzd).toBe(24);
    expect(expectedBaridiMobFee(200000).feeDzd).toBe(24);

    expect(validateBaridiMobTransfer(15000, 15).valid).toBe(true);
    expect(validateBaridiMobTransfer(45000, 12).valid).toBe(false);
    expect(validateBaridiMobTransfer(250000, 24).withinDailyLimit).toBe(false);
    expect(validateBaridiMobTransfer(200, 12).aboveClassicMin).toBe(false);
  });

  it('matches merchant RIP against exact and masked RIPs', () => {
    expect(compareMerchantRip('200', '00799999000000020091').matches).toBe(true);
    expect(compareMerchantRip('00799999000000020091', '00799999******020091').matches).toBe(true);
    expect(compareMerchantRip('00799999000000020091', '00799999******999999').matches).toBe(false);
  });
});

describe('PDF Structural Forensics & Algerian Receipt Analyzer', () => {
  it('verifies a genuine BaridiMob PDF with high trust score and exact extracted fields', async () => {
    const fixture = getSyntheticFixture('baridimob-genuine-pdf');
    const report = await analyzeReceipt(
      { fileName: fixture.fileName, mimeType: fixture.mimeType, bytes: fixture.bytes },
      {
        expectedReceiverRip: fixture.expectedReceiverRip,
        expectedAmountDzd: fixture.expectedAmountDzd,
        now: FIXED_NOW,
      }
    );

    expect(report.fileType).toBe('pdf');
    expect(report.verdict).toBe('LIKELY_AUTHENTIC');
    expect(report.trustScore).toBeGreaterThanOrEqual(90);
    expect(report.extractedFields.issuer).toBe('baridimob');
    expect(report.extractedFields.amountDzd).toBe(15000);
    expect(report.extractedFields.feeDzd).toBe(15);
    expect(report.extractedFields.transactionId).toBe('006245657211');
    expect(report.pdfInspection?.hasIncrementalUpdates).toBe(false);
    expect(report.pdfInspection?.whiteoutBoxes.length).toBe(0);
    expect(report.findings.some((f) => f.code === 'BARIDIMOB_FEE_VALID')).toBe(true);
    expect(report.findings.some((f) => f.code === 'MERCHANT_RIP_MATCHED')).toBe(true);
  });

  it('catches a forged BaridiMob PDF edited via iLovePDF (metadata, whiteout, incremental EOF, rogue font, wrong fee)', async () => {
    const fixture = getSyntheticFixture('baridimob-forged-ilovepdf');
    const report = await analyzeReceipt(
      { fileName: fixture.fileName, mimeType: fixture.mimeType, bytes: fixture.bytes },
      {
        expectedReceiverRip: fixture.expectedReceiverRip,
        expectedAmountDzd: fixture.expectedAmountDzd,
        now: FIXED_NOW,
      }
    );

    expect(report.verdict).toBe('LIKELY_FORGED');
    expect(report.trustScore).toBeLessThan(20);
    const codes = report.findings.map((f) => f.code);
    expect(codes).toContain('PDF_EDITOR_SIGNATURE');
    expect(codes).toContain('PDF_INCREMENTAL_UPDATE');
    expect(codes).toContain('PDF_WHITEOUT_COVERUP');
    expect(codes).toContain('PDF_ANNOTATION_OVERLAY');
    expect(codes).toContain('PDF_MODDATE_MISMATCH');
    expect(codes).toContain('PDF_AMOUNT_FONT_ANOMALY');
    expect(codes).toContain('BARIDIMOB_FEE_MISMATCH');
  });

  it('catches invalid Mod-97 RIP checksum and above-ceiling BaridiMob transfer amount', async () => {
    const fixture = getSyntheticFixture('baridimob-invalid-rip-pdf');
    const report = await analyzeReceipt(
      { fileName: fixture.fileName, mimeType: fixture.mimeType, bytes: fixture.bytes },
      { expectedReceiverRip: fixture.expectedReceiverRip, now: FIXED_NOW }
    );

    expect(report.verdict).toBe('LIKELY_FORGED');
    const codes = report.findings.map((f) => f.code);
    expect(codes).toContain('INVALID_RIP_CHECKSUM');
    expect(codes).toContain('BARIDIMOB_EXCEEDS_DAILY_LIMIT');
    expect(codes).toContain('MERCHANT_RIP_MISMATCH');
  });

  it('verifies a genuine SATIM CIB/Edahabia e-payment PDF receipt', async () => {
    const fixture = getSyntheticFixture('satim-genuine-pdf');
    const report = await analyzeReceipt(
      { fileName: fixture.fileName, mimeType: fixture.mimeType, bytes: fixture.bytes },
      { expectedAmountDzd: 8500, now: FIXED_NOW }
    );

    expect(report.verdict).toBe('LIKELY_AUTHENTIC');
    expect(report.extractedFields.issuer).toBe('satim');
    expect(report.extractedFields.orderNumber).toBe('CMD-DZ-2026-88412');
    expect(report.extractedFields.authCode).toBe('482915');
    expect(report.findings.some((f) => f.code === 'SATIM_FIELDS_COMPLETE')).toBe(true);
  });

  it('decompresses FlateDecode compressed PDF content streams and extracts receipt fields accurately', async () => {
    const { deflateSync } = await import('node:zlib');
    const streamText = [
      'BT /F1 11 Tf 1 0 0 1 32 700 Tm (ALGERIE POSTE - BARIDIMOB) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 660 Tm (Type operation : TRANSFER) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 630 Tm (Date et heure : 29.12.2026 11:10:00) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 600 Tm (ID de transaction : 009911223344) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 570 Tm (Vers : 00799999000000020091) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 540 Tm (Montant : 25000.00 DZD) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 510 Tm (Frais de virement : 18.00 DZD) Tj ET',
    ].join('\n');
    const compressed = deflateSync(Buffer.from(streamText, 'latin1'));
    const header = Buffer.from(
      `%PDF-1.5\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 800] /Resources << /Font << /F1 6 0 R >> >> /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`,
      'latin1'
    );
    const footer = Buffer.from(
      `\nendstream\nendobj\n5 0 obj\n<< /Producer (OpenPDF 1.3.30) /CreationDate (D:20261229111005+01'00') /ModDate (D:20261229111005+01'00') >>\nendobj\n6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\ntrailer\n<< /Size 7 /Root 1 0 R /Info 5 0 R >>\nstartxref\n0\n%%EOF\n`,
      'latin1'
    );
    const pdfBytes = new Uint8Array(Buffer.concat([header, compressed, footer]));

    const report = await analyzeReceipt(
      { fileName: 'flate_baridimob.pdf', mimeType: 'application/pdf', bytes: pdfBytes },
      { expectedReceiverRip: '00799999000000020091', expectedAmountDzd: 25000, now: FIXED_NOW }
    );
    expect(report.pdfInspection?.flateStreamCount).toBe(1);
    expect(report.extractedFields.amountDzd).toBe(25000);
    expect(report.extractedFields.feeDzd).toBe(18);
    expect(report.extractedFields.transactionId).toBe('009911223344');
    expect(report.verdict).toBe('LIKELY_AUTHENTIC');
  });

  it('extracts a PII-free anonymized community profile JSON from a PDF', async () => {
    const fixture = getSyntheticFixture('baridimob-genuine-pdf');
    const inspection = await inspectPdfForensics(fixture.bytes);
    const anon = buildAnonymizedPdfProfile(inspection, {
      profileId: 'baridimob-transfer-2026',
      issuer: 'baridimob',
    });
    const serialized = JSON.stringify(anon);

    expect(anon.schemaVersion).toBe('1.0');
    expect(anon.pageCount).toBe(1);
    expect(serialized).not.toContain('00799999');
    expect(serialized).not.toContain('006245657211');
    expect(serialized).not.toContain('15000');
  });
});

describe('Image Forensics (Metadata, ELA Heatmap, Flat Cover Patch & Perceptual dHash)', () => {
  it('accepts a clean screenshot PNG with no Photoshop metadata and uniform pixels', async () => {
    const fixture = getSyntheticFixture('screenshot-clean-png');
    const report = await analyzeReceipt(
      {
        fileName: fixture.fileName,
        mimeType: fixture.mimeType,
        bytes: fixture.bytes,
        rgba: fixture.rgba,
        ocrText: fixture.ocrText,
      },
      {
        expectedReceiverRip: fixture.expectedReceiverRip,
        expectedAmountDzd: fixture.expectedAmountDzd,
        now: FIXED_NOW,
      }
    );

    expect(report.fileType).toBe('image');
    expect(report.imageInspection?.matchedEditorSignatures).toEqual([]);
    expect(report.imageInspection?.dHashHex).toHaveLength(16);
    expect(report.verdict).toBe('LIKELY_AUTHENTIC');
  });

  it('detects Photoshop metadata, ELA residual anomaly, and wrong fee on tampered screenshot', async () => {
    const fixture = getSyntheticFixture('screenshot-tampered-photoshop-png');
    const report = await analyzeReceipt(
      {
        fileName: fixture.fileName,
        mimeType: fixture.mimeType,
        bytes: fixture.bytes,
        rgba: fixture.rgba,
        ocrText: fixture.ocrText,
      },
      {
        expectedReceiverRip: fixture.expectedReceiverRip,
        expectedAmountDzd: fixture.expectedAmountDzd,
        now: FIXED_NOW,
      }
    );

    expect(report.verdict).toBe('LIKELY_FORGED');
    expect(report.trustScore).toBeLessThan(30);
    const codes = report.findings.map((f) => f.code);
    expect(codes).toContain('IMAGE_EDITOR_METADATA');
    expect(codes).toContain('IMAGE_ELA_ANOMALY');
    expect(codes).toContain('BARIDIMOB_FEE_MISMATCH');
    expect((report.imageInspection?.heatmap?.hotspots.length ?? 0)).toBeGreaterThan(0);
  });

  it('computes resilient dHash with small Hamming distance under minor pixel perturbation', () => {
    const clean = getSyntheticFixture('screenshot-clean-png');
    const rgbaA = clean.rgba!;
    const perturbedData = new Uint8ClampedArray(rgbaA.data);
    // Mild brightness/compression perturbation (+/- 4)
    for (let i = 0; i < perturbedData.length; i += 4) {
      perturbedData[i] = Math.min(255, perturbedData[i] + 3);
      perturbedData[i + 1] = Math.max(0, perturbedData[i + 1] - 2);
      perturbedData[i + 2] = Math.min(255, perturbedData[i + 2] + 1);
    }
    const h1 = computeDHashHex(rgbaA);
    const h2 = computeDHashHex({ width: rgbaA.width, height: rgbaA.height, data: perturbedData });
    expect(dHashHammingDistance(h1, h2)).toBeLessThanOrEqual(4);
  });
});

describe('Privacy-Preserving Replay Guard', () => {
  it('flags a genuine receipt as LIKELY_FORGED / critical replay when submitted a second time', async () => {
    const store = new MemoryReplayStore();
    const fixture = getSyntheticFixture('baridimob-genuine-pdf');

    const first = await analyzeReceipt(
      { fileName: fixture.fileName, mimeType: fixture.mimeType, bytes: fixture.bytes },
      {
        expectedReceiverRip: fixture.expectedReceiverRip,
        expectedAmountDzd: fixture.expectedAmountDzd,
        replayStore: store,
        recordInReplayStore: true,
        now: FIXED_NOW,
      }
    );
    expect(first.verdict).toBe('LIKELY_AUTHENTIC');
    expect(first.replay?.isReplay).toBe(false);

    // Second submission 2 hours later
    const second = await analyzeReceipt(
      { fileName: 'renamed_copy.pdf', mimeType: fixture.mimeType, bytes: fixture.bytes },
      {
        expectedReceiverRip: fixture.expectedReceiverRip,
        expectedAmountDzd: fixture.expectedAmountDzd,
        replayStore: store,
        recordInReplayStore: true,
        now: new Date('2026-12-29T14:00:00+01:00'),
      }
    );
    expect(second.replay?.isReplay).toBe(true);
    expect(second.replay?.matchType).toBe('exact_transaction_hash');
    expect(second.findings.some((f) => f.code === 'RECEIPT_REPLAY_DETECTED')).toBe(true);
    expect(second.verdict).toBe('LIKELY_FORGED');
  });
});

describe('Additional Adversarial Edge Cases', () => {
  it('detects JPEG APP13 Photoshop IRB (8BIM) segment inside forged screenshots', async () => {
    // Minimal synthetic JPEG header with APP13 (0xFF 0xED) containing "Photoshop 3.0\08BIM" + EOI
    const psPayload = new TextEncoder().encode('Photoshop 3.0\x008BIM\x04\x04\x00\x00\x00\x00');
    const segLen = psPayload.length + 2;
    const jpeg = new Uint8Array(2 + 4 + psPayload.length + 2);
    jpeg[0] = 0xff;
    jpeg[1] = 0xd8; // SOI
    jpeg[2] = 0xff;
    jpeg[3] = 0xed; // APP13
    jpeg[4] = (segLen >> 8) & 0xff;
    jpeg[5] = segLen & 0xff;
    jpeg.set(psPayload, 6);
    jpeg[jpeg.length - 2] = 0xff;
    jpeg[jpeg.length - 1] = 0xd9; // EOI

    const report = await analyzeReceipt(
      { fileName: 'fake_baridimob.jpg', mimeType: 'image/jpeg', bytes: jpeg },
      { now: FIXED_NOW }
    );

    expect(report.fileType).toBe('image');
    expect(report.imageInspection?.format).toBe('jpeg');
    expect(report.imageInspection?.hasPhotoshopIrb).toBe(true);
    expect(report.findings.some((f) => f.code === 'IMAGE_EDITOR_METADATA')).toBe(true);
    expect(report.verdict).toBe('LIKELY_FORGED');
  });

  it('catches PDF whose CreationDate is earlier than the displayed transaction timestamp & future timestamps', async () => {
    const stream = [
      'BT /F1 11 Tf 1 0 0 1 32 700 Tm (ALGERIE POSTE BARIDIMOB) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 660 Tm (TRANSFER) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 630 Tm (Date et heure : 29.12.2026 15:30:00) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 600 Tm (ID de transaction : 007788991122) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 570 Tm (Vers : 00799999000000020091) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 540 Tm (Montant : 5000.00 DZD) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 32 510 Tm (Frais : 12.00 DZD) Tj ET',
    ].join('\n');
    const pdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 420 800] /Resources << /Font << /F1 6 0 R >> >> /Contents 4 0 R >> endobj\n4 0 obj << /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n5 0 obj << /Producer (OpenPDF) /CreationDate (D:20261228100000+01'00') /ModDate (D:20261228100000+01'00') >> endobj\n6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\ntrailer << /Size 7 /Root 1 0 R /Info 5 0 R >>\nstartxref\n0\n%%EOF\n`;

    const report = await analyzeReceipt(
      { fileName: 'backdated.pdf', mimeType: 'application/pdf', bytes: new TextEncoder().encode(pdf) },
      { now: FIXED_NOW }
    );

    const codes = report.findings.map((f) => f.code);
    expect(codes).toContain('TIMESTAMP_IN_FUTURE');
    expect(codes).toContain('PDF_CREATED_BEFORE_TRANSACTION');
    expect(report.verdict).toBe('LIKELY_FORGED');
  });

  it('parses Arabic-labeled BaridiMob receipts with masked merchant RIP accurately', async () => {
    const ocr = `بريد الجزائر - بريدي موب
تحويل من حساب إلى حساب
التاريخ: 29/12/2026 11:15:00
رقم العملية: 005544332211
إلى الحساب: 00799999******020091
المبلغ: 32000 دج
العمولة: 21 دج`;

    const clean = getSyntheticFixture('screenshot-clean-png');
    const report = await analyzeReceipt(
      {
        fileName: 'arabic_receipt.png',
        mimeType: 'image/png',
        bytes: clean.bytes,
        rgba: clean.rgba,
        ocrText: ocr,
      },
      {
        expectedReceiverRip: '200',
        expectedAmountDzd: 32000,
        now: FIXED_NOW,
      }
    );

    expect(report.extractedFields.issuer).toBe('baridimob');
    expect(report.extractedFields.amountDzd).toBe(32000);
    expect(report.extractedFields.feeDzd).toBe(21);
    expect(report.extractedFields.transactionId).toBe('005544332211');
    expect(report.findings.some((f) => f.code === 'BARIDIMOB_FEE_VALID')).toBe(true);
    expect(report.findings.some((f) => f.code === 'MERCHANT_RIP_MATCHED')).toBe(true);
    expect(report.verdict).toBe('LIKELY_AUTHENTIC');
  });

  it('parses real-world English BaridiMob receipt layout (Amount without DZD, Recipient, External id, Operation date)', async () => {
    const englishBaridiMobStream = [
      'BT /F1 11 Tf 1 0 0 1 160 760 Tm (Algeria Poste) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 110 742 Tm (Receipt for operation in the system BaridiMob) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 60 680 Tm (Amount) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 200 680 Tm (800.00) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 60 660 Tm (Operation date:) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 200 660 Tm (29.12.2026 11:06:26) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 60 640 Tm (Recipient:) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 200 640 Tm (00799999000000020091) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 60 620 Tm (Operation type:) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 200 620 Tm (TRANSFER) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 60 600 Tm (External id:) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 200 600 Tm (010000000001) Tj ET',
      'BT /F1 10 Tf 1 0 0 1 110 80 Tm (Quartier des affaires, 16024, Bab Ezzouar, Algeria) Tj ET',
    ].join('\n');
    const pdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 6 0 R >> >> /Contents 4 0 R >> endobj\n4 0 obj << /Length ${englishBaridiMobStream.length} >>\nstream\n${englishBaridiMobStream}\nendstream\nendobj\n5 0 obj << /Producer (OpenPDF) /CreationDate (D:20261229110630+01'00') /ModDate (D:20261229110630+01'00') >> endobj\n6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\ntrailer << /Size 7 /Root 1 0 R /Info 5 0 R >>\nstartxref\n0\n%%EOF\n`;

    const report = await analyzeReceipt(
      { fileName: 'baridimob_en.pdf', mimeType: 'application/pdf', bytes: new TextEncoder().encode(pdf) },
      { expectedReceiverRip: '00799999000000020091', expectedAmountDzd: 800, now: FIXED_NOW }
    );

    expect(report.extractedFields.issuer).toBe('baridimob');
    expect(report.extractedFields.operationType).toBe('TRANSFER');
    expect(report.extractedFields.amountDzd).toBe(800);
    expect(report.extractedFields.receiverRip).toBe('00799999000000020091');
    expect(report.extractedFields.transactionId).toBe('010000000001');
    expect(report.extractedFields.timestampRaw).toBe('29.12.2026 11:06:26');
    expect(report.verdict).toBe('LIKELY_AUTHENTIC');
  });

  it('catches subtle in-place number-only editing on a minimalist BaridiMob PDF (X-column shift, baseline drift, font-size mismatch, duplicate font subset, stripped metadata)', async () => {
    // Simulates a smart forger who took a minimalist 2-column BaridiMob PDF, stripped /Producer,
    // kept single %%EOF, and ONLY edited the Amount value (shifted 3.5pt X, 2.2pt Y, 11.6pt size, 2nd Helvetica subset!)
    const stream = [
      'BT /F1 11 Tf 1 0 0 1 255 760 Tm (Algeria Poste) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 175 742 Tm (Receipt for operation in the system BaridiMob) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 90 660 Tm (Amount) Tj ET',
      'BT /F3 11.6 Tf 1 0 0 1 253.5 662.2 Tm (8000.00) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 90 636 Tm (Operation date:) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 250 636 Tm (29.12.2026 11:06:26) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 90 612 Tm (Recipient:) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 250 612 Tm (00799999000000020091) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 90 588 Tm (Operation type:) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 250 588 Tm (TRANSFER) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 90 564 Tm (External id:) Tj ET',
      'BT /F1 11 Tf 1 0 0 1 250 564 Tm (010000000002) Tj ET',
      'BT /F1 10 Tf 1 0 0 1 160 70 Tm (Quartier des affaires, 16024, Bab Ezzouar, Algeria) Tj ET',
    ].join('\n');
    const pdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 6 0 R /F3 7 0 R >> >> /Contents 4 0 R >> endobj\n4 0 obj << /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n5 0 obj << >> endobj\n6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /ABCDEF+Helvetica >> endobj\n7 0 obj << /Type /Font /Subtype /Type1 /BaseFont /ZZZYYY+Helvetica >> endobj\ntrailer << /Size 8 /Root 1 0 R /Info 5 0 R >>\nstartxref\n0\n%%EOF\n`;

    const report = await analyzeReceipt(
      { fileName: 'subtle_number_edit.pdf', mimeType: 'application/pdf', bytes: new TextEncoder().encode(pdf) },
      { expectedReceiverRip: '00799999000000020091', expectedAmountDzd: 8000, now: FIXED_NOW }
    );

    const codes = report.findings.map((f) => f.code);
    expect(codes).toContain('PDF_DUPLICATE_FONT_SUBSET');
    expect(codes).toContain('PDF_VALUE_COLUMN_MISALIGNMENT');
    expect(codes).toContain('PDF_BASELINE_MISALIGNMENT');
    expect(codes).toContain('PDF_VALUE_FONTSIZE_MISMATCH');
    expect(codes).toContain('PDF_METADATA_STRIPPED');
    expect(report.verdict).toBe('LIKELY_FORGED');
    expect(report.trustScore).toBeLessThan(20);
  });

  it('decodes real-world Type0 / Identity-H CIDFont PDFs using compressed /ToUnicode CMap (hex glyph IDs)', async () => {
    const { deflateSync } = await import('node:zlib');

    // Build a custom non-ASCII GID mapping where GIDs are arbitrary 2-byte codes (0x0010, 0x0011, ...)
    const chars = 'Algeria PosteReceiptforpinsym«BM»Amunt0123456789.Oda:TNSFExdl,Qhqz ';
    const uniqueChars = Array.from(new Set(chars.split('')));
    const charToGid = new Map<string, number>();
    const bfLines: string[] = [];
    uniqueChars.forEach((ch, idx) => {
      const gid = 0x0010 + idx;
      charToGid.set(ch, gid);
      const gidHex = gid.toString(16).padStart(4, '0').toUpperCase();
      const uniHex = ch.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase();
      bfLines.push(`<${gidHex}> <${uniHex}>`);
    });

    const encodeAsCidHex = (str: string) =>
      '<' +
      str
        .split('')
        .map((c) => (charToGid.get(c) ?? 0x0010).toString(16).padStart(4, '0').toUpperCase())
        .join('') +
      '>';

    const cmapStream = deflateSync(
      Buffer.from(
        `/CIDInit /ProcSet findresource begin\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${bfLines.length} beginbfchar\n${bfLines.join('\n')}\nendbfchar\nend`,
        'latin1'
      )
    );

    const contentRaw = [
      `BT /F1 11 Tf 1 0 0 1 255 760 Tm ${encodeAsCidHex('Algeria Poste')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 90 660 Tm ${encodeAsCidHex('Amount')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 250 660 Tm ${encodeAsCidHex('800.00')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 90 636 Tm ${encodeAsCidHex('Operation date:')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 250 636 Tm ${encodeAsCidHex('29.12.2026 11:06:26')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 90 612 Tm ${encodeAsCidHex('Recipient:')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 250 612 Tm ${encodeAsCidHex('00799999000000020091')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 90 588 Tm ${encodeAsCidHex('Operation type:')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 250 588 Tm ${encodeAsCidHex('TRANSFER')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 90 564 Tm ${encodeAsCidHex('External id:')} Tj ET`,
      `BT /F1 11 Tf 1 0 0 1 250 564 Tm ${encodeAsCidHex('013165090818')} Tj ET`,
    ].join('\n');
    const contentCompressed = deflateSync(Buffer.from(contentRaw, 'latin1'));

    const parts = [
      Buffer.from(
        `%PDF-1.5\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 6 0 R >> >> /Contents 4 0 R >> endobj\n4 0 obj << /Filter [/FlateDecode] /DecodeParms << /Columns 1 >> /Length ${contentCompressed.length} >>\nstream\n`,
        'latin1'
      ),
      contentCompressed,
      Buffer.from(
        `\nendstream\nendobj\n5 0 obj << /Producer (OpenPDF 1.3.30) /CreationDate (D:20261229110630+01'00') /ModDate (D:20261229110630+01'00') >> endobj\n6 0 obj << /Type /Font /Subtype /Type0 /BaseFont /ABCDEF+ArialMT /Encoding /Identity-H /ToUnicode 7 0 R >> endobj\n7 0 obj << /Filter /FlateDecode /Length ${cmapStream.length} >>\nstream\n`,
        'latin1'
      ),
      cmapStream,
      Buffer.from(
        `\nendstream\nendobj\ntrailer << /Size 8 /Root 1 0 R /Info 5 0 R >>\nstartxref\n0\n%%EOF\n`,
        'latin1'
      ),
    ];

    const pdfBytes = new Uint8Array(Buffer.concat(parts));
    const report = await analyzeReceipt(
      { fileName: 'baridimob_cidfont.pdf', mimeType: 'application/pdf', bytes: pdfBytes },
      { expectedReceiverRip: '00799999000000020091', expectedAmountDzd: 800, now: FIXED_NOW }
    );

    expect(report.extractedFields.issuer).toBe('baridimob');
    expect(report.extractedFields.amountDzd).toBe(800);
    expect(report.extractedFields.receiverRip).toBe('00799999000000020091');
    expect(report.extractedFields.transactionId).toBe('013165090818');
    expect(report.verdict).toBe('LIKELY_AUTHENTIC');
  });
});

