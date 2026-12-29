import { ccpToRip } from './dz-banking.js';
import type { ImageRgbaData } from './types.js';

export type SyntheticFixtureId =
  | 'baridimob-genuine-pdf'
  | 'baridimob-forged-ilovepdf'
  | 'baridimob-subtle-number-edit-pdf'
  | 'baridimob-invalid-rip-pdf'
  | 'satim-genuine-pdf'
  | 'screenshot-clean-png'
  | 'screenshot-tampered-photoshop-png';

export interface SyntheticFixture {
  id: SyntheticFixtureId;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  rgba?: ImageRgbaData;
  ocrText?: string;
  expectedReceiverRip: string;
  expectedAmountDzd: number;
  descriptionAr: string;
  descriptionFr: string;
  descriptionEn: string;
}

function escapePdfLiteral(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Build a minimal, 100% spec-compliant binary PDF file with exact metadata, fonts,
 * text streams, and optional tampering artifacts (whiteout boxes, rogue fonts, incremental updates).
 */
function buildSyntheticPdf(config: {
  producer: string;
  creator: string;
  creationDate: string;
  modDate: string;
  xmpCreatorTool?: string;
  minimalistWhiteLayout?: boolean;
  lines: Array<{ text: string; x: number; y: number; font?: string; size?: number; color?: string }>;
  extraFonts?: Array<{ alias: string; baseFont: string }>;
  whiteoutRect?: { x: number; y: number; w: number; h: number; replacementText?: string; replacementSize?: number; replacementX?: number; replacementY?: number };
  addFreeTextAnnot?: boolean;
  addIncrementalRevision?: boolean;
}): Uint8Array {
  const fonts = [
    { alias: 'F1', baseFont: 'ABCDEF+Helvetica' },
    { alias: 'F2', baseFont: 'ABCDEF+Helvetica-Bold' },
    ...(config.extraFonts ?? []),
  ];

  const ops: string[] = [];
  if (config.minimalistWhiteLayout) {
    // Minimalist white A4 BaridiMob-style test specimen layout (with unmistakable red watermark banner!)
    ops.push('0.86 0.14 0.14 rg 0 806 595 36 re f');
    ops.push('1 1 1 rg BT /F2 11 Tf 1 0 0 1 115 820 Tm (SYNTHETIC TEST SPECIMEN - NOT A REAL RECEIPT) Tj ET');
    ops.push('0.1 0.1 0.1 RG 0.8 w 40 706 m 555 706 l S');
  } else {
    ops.push('0.08 0.16 0.25 rg');
    ops.push('0 740 420 60 re f');
  }

  for (const line of config.lines) {
    const font = line.font ?? 'F1';
    const size = line.size ?? 11;
    const isHeader = !config.minimalistWhiteLayout && line.y >= 750;
    ops.push(line.color ?? (isHeader ? '1 1 1 rg' : '0.08 0.08 0.10 rg'));
    ops.push(`BT /${font} ${size} Tf 1 0 0 1 ${line.x} ${line.y} Tm (${escapePdfLiteral(line.text)}) Tj ET`);
  }

  if (config.whiteoutRect) {
    const r = config.whiteoutRect;
    const repText = r.replacementText ?? '45000.00 DZD';
    const repSize = r.replacementSize ?? 12;
    const repX = r.replacementX ?? r.x + 2;
    const repY = r.replacementY ?? r.y + 4;
    ops.push(`1 1 1 rg ${r.x} ${r.y} ${r.w} ${r.h} re f`);
    ops.push(`0.08 0.08 0.10 rg BT /${fonts[fonts.length - 1].alias} ${repSize} Tf 1 0 0 1 ${repX} ${repY} Tm (${escapePdfLiteral(repText)}) Tj ET`);
  }

  const streamBody = ops.join('\n');

  const objects: string[] = [];
  // 1: Catalog
  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R${config.xmpCreatorTool ? ' /Metadata 7 0 R' : ''} >>\nendobj\n`);
  // 2: Pages
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`);

  const fontObjStart = 8;
  const fontDictRefs = fonts
    .map((f, idx) => `/${f.alias} ${fontObjStart + idx} 0 R`)
    .join(' ');

  const mediaBox = config.minimalistWhiteLayout ? '[0 0 595 842]' : '[0 0 420 800]';
  // 3: Page
  objects.push(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox ${mediaBox} /Resources << /Font << ${fontDictRefs} >> >> /Contents 4 0 R${
      config.addFreeTextAnnot ? ' /Annots [6 0 R]' : ''
    } >>\nendobj\n`
  );

  // 4: Content stream
  objects.push(
    `4 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`
  );

  // 5: Info dictionary
  objects.push(
    `5 0 obj\n<< /Producer (${escapePdfLiteral(config.producer)}) /Creator (${escapePdfLiteral(
      config.creator
    )}) /CreationDate (${config.creationDate}) /ModDate (${config.modDate}) /Title (SYNTHETIC TEST SPECIMEN) >>\nendobj\n`
  );

  // 6: Optional FreeText annotation (or dummy obj)
  if (config.addFreeTextAnnot) {
    objects.push(
      `6 0 obj\n<< /Type /Annot /Subtype /FreeText /Rect [180 510 340 535] /Contents (45000.00 DZD) >>\nendobj\n`
    );
  } else {
    objects.push(`6 0 obj\n<< /Note (clean) >>\nendobj\n`);
  }

  // 7: Optional XMP Metadata packet
  if (config.xmpCreatorTool) {
    const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><xmp:CreatorTool>${config.xmpCreatorTool}</xmp:CreatorTool><pdf:Producer>${config.producer}</pdf:Producer></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
    objects.push(
      `7 0 obj\n<< /Type /Metadata /Subtype /XML /Length ${xmp.length} >>\nstream\n${xmp}\nendstream\nendobj\n`
    );
  } else {
    objects.push(`7 0 obj\n<< /Note (no-xmp) >>\nendobj\n`);
  }

  // Font objects
  fonts.forEach((f, idx) => {
    objects.push(
      `${fontObjStart + idx} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /${f.baseFont} >>\nendobj\n`
    );
  });

  // Assemble PDF with valid xref offsets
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

  if (config.addIncrementalRevision) {
    const revOffset = pdf.length;
    pdf += `5 0 obj\n<< /Producer (${escapePdfLiteral(config.producer)}) /Creator (${escapePdfLiteral(
      config.creator
    )}) /CreationDate (${config.creationDate}) /ModDate (${config.modDate}) >>\nendobj\n`;
    const xref2 = pdf.length;
    pdf += `xref\n5 1\n${revOffset.toString().padStart(10, '0')} 00000 n \n`;
    pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 5 0 R /Prev ${xrefOffset} >>\nstartxref\n${xref2}\n%%EOF\n`;
  }

  return new TextEncoder().encode(pdf);
}

// ============================================================================
// Pure TypeScript spec-compliant PNG encoder (uncompressed DEFLATE stored blocks)
// Works identically in Node.js and Browsers with zero dependencies!
// ============================================================================
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return out;
}

export function encodeRgbaToPng(
  rgba: ImageRgbaData,
  textChunks: Record<string, string> = {}
): Uint8Array {
  const { width, height, data } = rgba;
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Build raw scanlines (1 filter byte 0x00 per row + 4*width bytes)
  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    const dst = y * (stride + 1);
    raw[dst] = 0; // filter None
    raw.set(data.subarray(y * stride, (y + 1) * stride), dst + 1);
  }

  // Wrap raw scanlines in valid RFC 1950 zlib stream with uncompressed stored blocks (max 65535 bytes/block)
  const maxBlock = 65535;
  const blockCount = Math.ceil(raw.length / maxBlock);
  const zlibOut = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
  zlibOut[0] = 0x78; // CMF
  zlibOut[1] = 0x01; // FLG (no preset dict, FCHECK valid: (0x78*256+0x01)%31 === 0)
  let pos = 2;
  for (let offset = 0; offset < raw.length; offset += maxBlock) {
    const len = Math.min(maxBlock, raw.length - offset);
    const isFinal = offset + len >= raw.length ? 1 : 0;
    zlibOut[pos++] = isFinal; // BFINAL + BTYPE=00 (stored)
    zlibOut[pos++] = len & 0xff;
    zlibOut[pos++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    zlibOut[pos++] = nlen & 0xff;
    zlibOut[pos++] = (nlen >>> 8) & 0xff;
    zlibOut.set(raw.subarray(offset, offset + len), pos);
    pos += len;
  }
  const adler = adler32(raw);
  zlibOut[pos++] = (adler >>> 24) & 0xff;
  zlibOut[pos++] = (adler >>> 16) & 0xff;
  zlibOut[pos++] = (adler >>> 8) & 0xff;
  zlibOut[pos++] = adler & 0xff;

  const chunks: Uint8Array[] = [sig, makePngChunk('IHDR', ihdr)];
  for (const [k, v] of Object.entries(textChunks)) {
    const textBytes = new TextEncoder().encode(`${k}\0${v}`);
    chunks.push(makePngChunk('tEXt', textBytes));
  }
  chunks.push(makePngChunk('IDAT', zlibOut));
  chunks.push(makePngChunk('IEND', new Uint8Array(0)));

  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return out;
}

/**
 * Render a deterministic synthetic receipt screenshot (RGBA pixel buffer) with natural subtle UI gradient
 * and optional tampered flat cover-up patch + high-frequency chroma editing artifacts over the amount box.
 */
function buildSyntheticScreenshotRgba(tampered: boolean): ImageRgbaData {
  const width = 320;
  const height = 480;
  const data = new Uint8ClampedArray(width * height * 4);

  // Deterministic PRNG for realistic mild screenshot sensor/compression texture
  let seed = 133742;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed & 0xff) / 255;
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      let r = 244;
      let g = 247;
      let b = 250;

      // Top navy/gold BaridiMob-inspired header bar
      if (y < 72) {
        r = 16;
        g = 42;
        b = 88;
      } else if (y >= 72 && y < 78) {
        r = 234;
        g = 179;
        b = 8;
      } else if (x >= 20 && x <= 300 && y >= 100 && y <= 430) {
        // Card body
        r = 252;
        g = 253;
        b = 255;
        // Subtle horizontal divider rows
        if (y === 165 || y === 225 || y === 285 || y === 345) {
          r = 225;
          g = 231;
          b = 239;
        }
        // Subtle simulated text strokes (clean uniform stroke profile across rows)
        const inLabelCol = x >= 36 && x <= 116 && ((y >= 132 && y <= 140) || (y >= 192 && y <= 200) || (y >= 252 && y <= 260) || (y >= 312 && y <= 320));
        const inValueCol = x >= 152 && x <= 278 && ((y >= 132 && y <= 140) || (y >= 192 && y <= 200) || (y >= 252 && y <= 260) || (y >= 312 && y <= 320));
        if ((inLabelCol || inValueCol) && ((x + y) % 3 !== 0)) {
          r = 42;
          g = 52;
          b = 68;
        }
      }

      // Uniform mild screenshot noise across entire image
      const noise = Math.round((nextRand() - 0.5) * 8);
      data[idx] = Math.max(0, Math.min(255, r + noise));
      data[idx + 1] = Math.max(0, Math.min(255, g + noise));
      data[idx + 2] = Math.max(0, Math.min(255, b + noise));
      data[idx + 3] = 255;
    }
  }

  if (tampered) {
    // 1. Paint a suspiciously flat zero-noise solid patch over the Amount value region (x: 144..288, y: 176..218)
    for (let y = 176; y <= 218; y += 1) {
      for (let x = 144; x <= 288; x += 1) {
        const idx = (y * width + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = 255;
      }
    }
    // 2. Overlay high-chroma / sharp re-rendered forged digits with mismatched compression noise right inside that box
    for (let y = 186; y <= 208; y += 1) {
      for (let x = 160; x <= 272; x += 1) {
        const idx = (y * width + x) * 4;
        const stripe = ((x * 7 + y * 5) % 4 === 0);
        if (stripe) {
          data[idx] = 18;
          data[idx + 1] = 24;
          data[idx + 2] = 48;
        } else if ((x + y) % 2 === 0) {
          // Chroma ringing artifact typical of pasted/re-saved JPEG text
          data[idx] = 255;
          data[idx + 1] = 232;
          data[idx + 2] = 246;
        }
      }
    }
  }

  return { width, height, data };
}

/**
 * Generate all built-in synthetic test specimens (clearly watermarked as test fixtures, zero real PII).
 */
export function getSyntheticFixture(id: SyntheticFixtureId): SyntheticFixture {
  const merchantRip = ccpToRip('200').rip; // Official public Algérie Poste solidarity example CCP 200 -> 00799999000000020091
  const senderRip = ccpToRip('1012344597').rip; // Public test vector CCP 1012344597

  switch (id) {
    case 'baridimob-genuine-pdf': {
      const bytes = buildSyntheticPdf({
        producer: 'OpenPDF 1.3.30 (Algérie Poste BaridiMob)',
        creator: 'BaridiMob Mobile Backend',
        creationDate: "D:20261229114500+01'00'",
        modDate: "D:20261229114500+01'00'",
        lines: [
          { text: 'ALGERIE POSTE - BARIDIMOB', x: 32, y: 768, font: 'F2', size: 15 },
          { text: 'SYNTHETIC TEST SPECIMEN - SPECIMEN DE TEST', x: 32, y: 748, font: 'F1', size: 8 },
          { text: 'RECU DE VIREMENT (TRANSFER)', x: 32, y: 700, font: 'F2', size: 13 },
          { text: 'Type operation : TRANSFER', x: 32, y: 660 },
          { text: 'Date et heure : 29.12.2026 11:44:52', x: 32, y: 630 },
          { text: 'ID de transaction : 006245657211', x: 32, y: 600 },
          { text: `De : ${senderRip}`, x: 32, y: 570 },
          { text: `Vers : ${merchantRip}`, x: 32, y: 540 },
          { text: 'Montant : 15000.00 DZD', x: 32, y: 510, font: 'F2', size: 12 },
          { text: 'Frais de virement : 15.00 DZD', x: 32, y: 480 },
          { text: 'BaridiMob, Quartier des affaires, 16024, Bab Ezzouar, Algerie', x: 32, y: 80, size: 8 },
        ],
      });
      return {
        id,
        fileName: 'baridimob_transfer_genuine_specimen.pdf',
        mimeType: 'application/pdf',
        bytes,
        expectedReceiverRip: merchantRip,
        expectedAmountDzd: 15000,
        descriptionAr: 'وصل BaridiMob PDF سليم (بنية أصلية، RIP صحيح رياضياً، وعمولة 15 دج مطابقة لمبلغ 15,000 دج)',
        descriptionFr: 'Reçu PDF BaridiMob authentique (structure intacte, RIP valide, frais 15 DZD conformes)',
        descriptionEn: 'Clean synthetic BaridiMob PDF (single revision, valid Mod-97 RIP, matching 15 DZD fee)',
      };
    }

    case 'baridimob-forged-ilovepdf': {
      const bytes = buildSyntheticPdf({
        producer: 'iLovePDF Online Editor 4.2',
        creator: 'Canva PDF Modifier',
        xmpCreatorTool: 'iLovePDF Web Editor',
        creationDate: "D:20261229100000+01'00'",
        modDate: "D:20261229115000+01'00'",
        extraFonts: [{ alias: 'F9', baseFont: 'Courier-Bold' }],
        whiteoutRect: { x: 90, y: 505, w: 145, h: 18 },
        addFreeTextAnnot: true,
        addIncrementalRevision: true,
        lines: [
          { text: 'ALGERIE POSTE - BARIDIMOB', x: 32, y: 768, font: 'F2', size: 15 },
          { text: 'SYNTHETIC TEST SPECIMEN - FORGERY SIMULATION', x: 32, y: 748, font: 'F1', size: 8 },
          { text: 'RECU DE VIREMENT (TRANSFER)', x: 32, y: 700, font: 'F2', size: 13 },
          { text: 'Type operation : TRANSFER', x: 32, y: 660 },
          { text: 'Date et heure : 29.12.2026 11:48:10', x: 32, y: 630 },
          { text: 'ID de transaction : 006245659999', x: 32, y: 600 },
          { text: `De : ${senderRip}`, x: 32, y: 570 },
          { text: `Vers : ${merchantRip}`, x: 32, y: 540 },
          // Forger changed amount to 45,000 DZD using rogue font F9 & forgot fee is still 12 DZD (for <=10,000 DZD)!
          { text: 'Montant : 45000.00 DZD', x: 32, y: 510, font: 'F9', size: 12 },
          { text: 'Frais de virement : 12.00 DZD', x: 32, y: 480 },
          { text: 'BaridiMob, Quartier des affaires, 16024, Bab Ezzouar, Algerie', x: 32, y: 80, size: 8 },
        ],
      });
      return {
        id,
        fileName: 'baridimob_forged_ilovepdf_specimen.pdf',
        mimeType: 'application/pdf',
        bytes,
        expectedReceiverRip: merchantRip,
        expectedAmountDzd: 45000,
        descriptionAr: 'وصل مزوّر عبر iLovePDF: مربع تغطية أبيض، مراجعتان %%EOF، خط محقون مختلف، وعمولة 12 دج لا تطابق 45,000 دج!',
        descriptionFr: 'Reçu falsifié via iLovePDF : rectangle blanc, double %%EOF, police injectée et commission 12 DZD erronée !',
        descriptionEn: 'Forged BaridiMob PDF: iLovePDF metadata, whiteout patch, 2 %%EOF revisions, rogue font, wrong 12 DZD fee!',
      };
    }

    case 'baridimob-subtle-number-edit-pdf': {
      // Clearly watermarked minimalist 2-column A4 BaridiMob test specimen simulating a smart in-place number-only edit
      const bytes = buildSyntheticPdf({
        producer: 'Skia/PDF m131 Google Chrome',
        creator: '',
        creationDate: "D:20261229110630+01'00'",
        modDate: "D:20261229110630+01'00'",
        minimalistWhiteLayout: true,
        extraFonts: [{ alias: 'F3', baseFont: 'ZZZYYY+Helvetica' }],
        whiteoutRect: {
          x: 248,
          y: 654,
          w: 88,
          h: 17,
          replacementText: '8000.00',
          replacementSize: 11.6,
          replacementX: 253.5,
          replacementY: 662.2,
        },
        lines: [
          { text: 'Algeria Poste', x: 255, y: 760, font: 'F1', size: 11 },
          { text: 'Receipt for operation in the system BaridiMob', x: 175, y: 742, font: 'F1', size: 11 },
          { text: 'Amount', x: 90, y: 660, font: 'F1', size: 11 },
          { text: 'Operation date:', x: 90, y: 636, font: 'F1', size: 11 },
          { text: '29.12.2026 11:06:26', x: 250, y: 636, font: 'F1', size: 11 },
          { text: 'Recipient:', x: 90, y: 612, font: 'F1', size: 11 },
          { text: merchantRip, x: 250, y: 612, font: 'F1', size: 11 },
          { text: 'Operation type:', x: 90, y: 588, font: 'F1', size: 11 },
          { text: 'TRANSFER', x: 250, y: 588, font: 'F1', size: 11 },
          { text: 'External id:', x: 90, y: 564, font: 'F1', size: 11 },
          { text: '010000000009', x: 250, y: 564, font: 'F1', size: 11 },
          { text: 'Baridimob', x: 268, y: 88, font: 'F1', size: 10 },
          { text: 'Quartier des affaires, 16024, Bab Ezzouar, Algeria', x: 162, y: 70, font: 'F1', size: 10 },
        ],
      });
      return {
        id,
        fileName: 'baridimob_subtle_number_edit_specimen.pdf',
        mimeType: 'application/pdf',
        bytes,
        expectedReceiverRip: merchantRip,
        expectedAmountDzd: 8000,
        descriptionAr: 'نموذج اختبار (بلا عمولة، تصميم جدولي بسيط) تم تعديل خانة المبلغ فيه فقط: انحراف عمود 3.5pt، حجم خط 11.6pt، ونسخة خط مزدوجة!',
        descriptionFr: 'Spécimen minimaliste à 2 colonnes où seul le montant a été modifié : décalage 3.5pt, taille 11.6pt et double sous-ensemble de police !',
        descriptionEn: 'Watermarked minimalist 2-column specimen with subtle Amount-only edit: 3.5pt column shift, 11.6pt size drift, duplicate font subset & Skia/PDF re-export!',
      };
    }

    case 'baridimob-invalid-rip-pdf': {
      // Corrupt last digit of merchant RIP (91 -> 95) so Mod-97 checksum fails!
      const badRip = `${merchantRip.slice(0, 18)}95`;
      const bytes = buildSyntheticPdf({
        producer: 'OpenPDF 1.3.30',
        creator: 'BaridiMob Mobile Backend',
        creationDate: "D:20261229113000+01'00'",
        modDate: "D:20261229113000+01'00'",
        lines: [
          { text: 'ALGERIE POSTE - BARIDIMOB', x: 32, y: 768, font: 'F2', size: 15 },
          { text: 'SYNTHETIC TEST SPECIMEN - BAD RIP CHECKSUM', x: 32, y: 748, font: 'F1', size: 8 },
          { text: 'Type operation : TRANSFER', x: 32, y: 660 },
          { text: 'Date et heure : 29.12.2026 11:29:40', x: 32, y: 630 },
          { text: 'ID de transaction : 006245658844', x: 32, y: 600 },
          { text: `De : ${senderRip}`, x: 32, y: 570 },
          { text: `Vers : ${badRip}`, x: 32, y: 540 },
          { text: 'Montant : 250000.00 DZD', x: 32, y: 510, font: 'F2', size: 12 },
          { text: 'Frais de virement : 24.00 DZD', x: 32, y: 480 },
          { text: 'BaridiMob, Quartier des affaires, 16024, Bab Ezzouar, Algerie', x: 32, y: 80, size: 8 },
        ],
      });
      return {
        id,
        fileName: 'baridimob_bad_rip_overlimit_specimen.pdf',
        mimeType: 'application/pdf',
        bytes,
        expectedReceiverRip: merchantRip,
        expectedAmountDzd: 250000,
        descriptionAr: 'وصل يحتوي رقم RIP خاطئ رياضياً (Mod 97) ومبلغ 250,000 دج يتجاوز السقف اليومي لبريدي موب!',
        descriptionFr: 'Reçu avec clé RIP Modulo 97 invalide et montant 250 000 DZD dépassant le plafond BaridiMob !',
        descriptionEn: 'Receipt with invalid Mod-97 RIP checksum and 250,000 DZD amount exceeding daily BaridiMob limit!',
      };
    }

    case 'satim-genuine-pdf': {
      const bytes = buildSyntheticPdf({
        producer: 'OpenPDF 1.3.30 (SATIM E-Payment)',
        creator: 'SATIM Interbank Gateway',
        creationDate: "D:20261229111500+01'00'",
        modDate: "D:20261229111500+01'00'",
        lines: [
          { text: 'SATIM - RECU DE PAIEMENT ELECTRONIQUE', x: 32, y: 768, font: 'F2', size: 14 },
          { text: 'SYNTHETIC TEST SPECIMEN - CIB / EDAHABIA', x: 32, y: 748, font: 'F1', size: 8 },
          { text: 'Mode de paiement : Carte CIB / Edahabia', x: 32, y: 660 },
          { text: 'Date et heure : 29/12/2026 11:14:55', x: 32, y: 630 },
          { text: 'Numero de commande : CMD-DZ-2026-88412', x: 32, y: 600 },
          { text: 'Identifiant de la transaction : SATIM99482716A', x: 32, y: 570 },
          { text: "Code d'autorisation : 482915", x: 32, y: 540 },
          { text: 'Montant : 8500.00 DZD', x: 32, y: 510, font: 'F2', size: 12 },
          { text: 'Statut : Paiement accepte', x: 32, y: 480 },
        ],
      });
      return {
        id,
        fileName: 'satim_cib_edahabia_genuine_specimen.pdf',
        mimeType: 'application/pdf',
        bytes,
        expectedReceiverRip: '',
        expectedAmountDzd: 8500,
        descriptionAr: 'وصل دفع إلكتروني SATIM (بطاقة CIB/الذهبية) سليم برقم طلب ورمز تفويض بنكي من 6 أرقام',
        descriptionFr: 'Reçu e-paiement SATIM CIB/Edahabia authentique avec code d’autorisation 6 chiffres',
        descriptionEn: 'Clean synthetic SATIM CIB/Edahabia e-payment PDF with valid 6-digit auth code',
      };
    }

    case 'screenshot-clean-png': {
      const rgba = buildSyntheticScreenshotRgba(false);
      const bytes = encodeRgbaToPng(rgba);
      return {
        id,
        fileName: 'baridimob_clean_screenshot_specimen.png',
        mimeType: 'image/png',
        bytes,
        rgba,
        ocrText: `ALGERIE POSTE BARIDIMOB\nSYNTHETIC TEST SPECIMEN\nTRANSFER\nDate: 29.12.2026 11:20:00\nID: 006245650011\nVers: ${merchantRip}\nMontant: 15000.00 DZD\nFrais: 15.00 DZD`,
        expectedReceiverRip: merchantRip,
        expectedAmountDzd: 15000,
        descriptionAr: 'لقطة شاشة سليمة بدون بصمة برامج تصميم وبتوزيع ضوضاء بكسل طبيعي ومتجانس',
        descriptionFr: 'Capture d’écran propre sans métadonnées de retouche ni anomalie ELA',
        descriptionEn: 'Clean screenshot PNG with no editor metadata and uniform pixel noise distribution',
      };
    }

    case 'screenshot-tampered-photoshop-png': {
      const rgba = buildSyntheticScreenshotRgba(true);
      const bytes = encodeRgbaToPng(rgba, {
        Software: 'Adobe Photoshop 2026 (Windows)',
        Comment: 'SYNTHETIC TEST SPECIMEN',
      });
      return {
        id,
        fileName: 'baridimob_tampered_photoshop_specimen.png',
        mimeType: 'image/png',
        bytes,
        rgba,
        ocrText: `ALGERIE POSTE BARIDIMOB\nSYNTHETIC TEST SPECIMEN\nTRANSFER\nDate: 29.12.2026 11:22:00\nID: 006245650099\nVers: ${merchantRip}\nMontant: 35000.00 DZD\nFrais: 12.00 DZD`,
        expectedReceiverRip: merchantRip,
        expectedAmountDzd: 35000,
        descriptionAr: 'لقطة شاشة معدّلة بـ Photoshop مع رقعة تغطية مسطحة وتشويه بكسل ELA فوق خانة المبلغ وعمولة خاطئة!',
        descriptionFr: 'Capture retouchée sous Photoshop avec zone de masquage ELA visible sur le montant et commission fausse !',
        descriptionEn: 'Photoshop-tampered screenshot with visible ELA heatmap anomaly, flat cover patch, and wrong 12 DZD fee!',
      };
    }
  }
}

export const ALL_SYNTHETIC_FIXTURE_IDS: ReadonlyArray<SyntheticFixtureId> = [
  'baridimob-genuine-pdf',
  'baridimob-forged-ilovepdf',
  'baridimob-subtle-number-edit-pdf',
  'baridimob-invalid-rip-pdf',
  'satim-genuine-pdf',
  'screenshot-clean-png',
  'screenshot-tampered-photoshop-png',
];
