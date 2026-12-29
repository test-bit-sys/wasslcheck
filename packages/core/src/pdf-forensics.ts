import {
  DIY_OR_BROWSER_PDF_SIGNATURES,
  matchEditorSignatures,
  PDF_EDITOR_SIGNATURES,
} from './profiles.js';
import type { PdfForensicInspection, PdfTextRun, WhiteoutBox } from './types.js';

const MAX_INFLATED_BYTES_PER_STREAM = 5 * 1024 * 1024; // 5 MB anti-zip-bomb cap

/**
 * Decode bytes as Latin-1 (1-to-1 byte-to-char mapping, safe for binary PDF streams).
 */
export function bytesToLatin1(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let result = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    result += String.fromCharCode(...slice);
  }
  return result;
}

/**
 * Check if a buffer begins with the standard PDF magic header (%PDF-).
 */
export function isPdfBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  // Allow small leading whitespace/BOM up to 1024 bytes per PDF spec
  const limit = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= limit; i += 1) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Safe, zero-dependency RFC 1950 (zlib/FlateDecode) stream decompressor using Web Streams API
 * (natively available in Node >= 20 and all modern browsers).
 */
async function safeFlateDecompress(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') {
    return null;
  }

  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      // Copy into a standalone ArrayBuffer-backed view for strict TypeScript DOM typing
      const payload = new Uint8Array(compressed.byteLength);
      payload.set(compressed);
      const writePromise = writer.write(payload).then(() => writer.close());

      const reader = ds.readable.getReader();
      const chunks: Uint8Array[] = [];
      let totalLength = 0;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          totalLength += value.byteLength;
          if (totalLength > MAX_INFLATED_BYTES_PER_STREAM) {
            await reader.cancel();
            return null;
          }
          chunks.push(value);
        }
      }

      await writePromise.catch(() => undefined);

      const merged = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return merged;
    } catch {
      // Try fallback format
    }
  }

  return null;
}

/**
 * Decode a PDF literal string `(...)` or hex string `<...>`, including UTF-16BE BOM (\xFE\xFF).
 */
export function decodePdfString(raw: string): string {
  const trimmed = raw.trim();

  if (trimmed.startsWith('<') && trimmed.endsWith('>') && !trimmed.startsWith('<<')) {
    const hex = trimmed.slice(1, -1).replace(/\s+/g, '');
    const padded = hex.length % 2 === 1 ? `${hex}0` : hex;
    const outBytes = new Uint8Array(padded.length / 2);
    for (let i = 0; i < outBytes.length; i += 1) {
      outBytes[i] = Number.parseInt(padded.slice(i * 2, i * 2 + 2), 16) || 0;
    }
    return decodePdfRawBytesToText(outBytes);
  }

  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    const inner = trimmed.slice(1, -1);
    const bytes: number[] = [];
    for (let i = 0; i < inner.length; i += 1) {
      const ch = inner[i];
      if (ch === '\\' && i + 1 < inner.length) {
        const next = inner[i + 1];
        if (next === 'n') {
          bytes.push(0x0a);
          i += 1;
        } else if (next === 'r') {
          bytes.push(0x0d);
          i += 1;
        } else if (next === 't') {
          bytes.push(0x09);
          i += 1;
        } else if (next === 'b') {
          bytes.push(0x08);
          i += 1;
        } else if (next === 'f') {
          bytes.push(0x0c);
          i += 1;
        } else if (next === '(' || next === ')' || next === '\\') {
          bytes.push(next.charCodeAt(0));
          i += 1;
        } else if (next >= '0' && next <= '7') {
          const octMatch = inner.slice(i + 1, i + 4).match(/^[0-7]{1,3}/);
          if (octMatch) {
            bytes.push(Number.parseInt(octMatch[0], 8) & 0xff);
            i += octMatch[0].length;
          }
        } else if (next === '\r' || next === '\n') {
          i += 1;
        } else {
          bytes.push(next.charCodeAt(0));
          i += 1;
        }
      } else {
        bytes.push(ch.charCodeAt(0) & 0xff);
      }
    }
    return decodePdfRawBytesToText(new Uint8Array(bytes));
  }

  return trimmed;
}

function decodePdfRawBytesToText(bytes: Uint8Array): string {
  // UTF-16BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let str = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      str += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return str;
  }
  // UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(3));
  }
  // Try UTF-8 if valid multi-byte, else Latin-1
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return bytesToLatin1(bytes);
  }
}

/**
 * Parse a standard PDF Date string `D:YYYYMMDDHHmmSSOHH'mm'` into ISO-8601.
 */
export function parsePdfDate(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^D:/i, '');
  const match = cleaned.match(
    /^(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Z+-])?(\d{2})?'?(\d{2})?'?/
  );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2] ?? '01');
  const day = Number(match[3] ?? '01');
  const hour = Number(match[4] ?? '00');
  const minute = Number(match[5] ?? '00');
  const second = Number(match[6] ?? '00');
  const tzSign = match[7] ?? 'Z';
  const tzHour = Number(match[8] ?? '00');
  const tzMin = Number(match[9] ?? '00');

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  let offsetMs = 0;
  if (tzSign === '+') {
    offsetMs = (tzHour * 60 + tzMin) * 60_000;
  } else if (tzSign === '-') {
    offsetMs = -(tzHour * 60 + tzMin) * 60_000;
  }

  const date = new Date(utcMs - offsetMs);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Extract a dictionary value for a given key like `/Producer (...)` or `/Producer <...>`.
 */
function extractPdfDictString(latin1: string, key: string): string | null {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`/${escapedKey}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]+>)`, 'g');
  let lastValue: string | null = null;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(latin1)) !== null) {
    lastValue = decodePdfString(match[1]).trim();
  }
  return lastValue;
}

/**
 * Extract an XML tag value from embedded XMP metadata packets.
 */
function extractXmpTag(latin1: string, tagName: string): string | null {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const direct = new RegExp(`<${escaped}[^>]*>([^<]+)</${escaped}>`, 'i').exec(latin1);
  if (direct) return direct[1].trim();

  const attr = new RegExp(`${escaped}\\s*=\\s*"([^"]+)"`, 'i').exec(latin1);
  if (attr) return attr[1].trim();

  return null;
}

/**
 * Normalize PDF font names by stripping subset prefixes (`ABCDEF+Helvetica-Bold` -> `Helvetica`).
 */
export function normalizeFontFamily(rawFont: string): string {
  const withoutSlash = rawFont.replace(/^\//, '').trim();
  const withoutSubset = withoutSlash.replace(/^[A-Z]{6}\+/, '');
  const base = withoutSubset.split(/[-,_]/)[0] || withoutSubset;
  return base.trim();
}

/**
 * Parse a single PDF content stream for text runs (`BT ... ET`) and suspicious whiteout cover-up rectangles.
 */
function inspectContentStream(
  streamText: string,
  streamIndex: number
): { runs: PdfTextRun[]; whiteouts: WhiteoutBox[] } {
  const runs: PdfTextRun[] = [];
  const whiteouts: WhiteoutBox[] = [];

  // 1. Detect white/near-white filled cover-up rectangles (classic iLovePDF/Sejda/Smallpdf erasure trick)
  // Patterns:
  //   1 1 1 rg ... x y w h re f / f* / B
  //   0.98 0.98 0.98 rg ... x y w h re f
  //   1 g ... x y w h re f
  const hasTextBlock = /\bBT\b/.test(streamText);
  if (hasTextBlock) {
    const whiteRectRegex =
      /((?:0?\.9[5-9]\d*|1(?:\.0+)?)\s+(?:0?\.9[5-9]\d*|1(?:\.0+)?)\s+(?:0?\.9[5-9]\d*|1(?:\.0+)?)\s+rg|(?:0?\.9[5-9]\d*|1(?:\.0+)?)\s+g)[^A-Za-z]{0,40}?(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+re\s+(?:f\*?|B\*?)\b/g;

    let rectMatch: RegExpExecArray | null;
    while ((rectMatch = whiteRectRegex.exec(streamText)) !== null) {
      const colorOperator = rectMatch[1].trim();
      const x = Number(rectMatch[2]);
      const y = Number(rectMatch[3]);
      const width = Math.abs(Number(rectMatch[4]));
      const height = Math.abs(Number(rectMatch[5]));

      // Ignore full-page white backgrounds (e.g. > 350pt wide & > 450pt tall); focus on field-sized cover patches!
      const isFullPageBackground = width > 350 && height > 450;
      const isFieldPatch = width >= 12 && width <= 350 && height >= 6 && height <= 120;
      if (!isFullPageBackground && isFieldPatch) {
        whiteouts.push({ streamIndex, x, y, width, height, colorOperator });
      }
    }
  }

  // 2. Extract text runs from BT ... ET blocks with font, size, and coordinates
  const btRegex = /\bBT\b([\s\S]*?)\bET\b/g;
  let btMatch: RegExpExecArray | null;
  while ((btMatch = btRegex.exec(streamText)) !== null) {
    const block = btMatch[1];
    let currentFont: string | undefined;
    let currentFontSize: number | undefined;
    let currentX: number | undefined;
    let currentY: number | undefined;

    // Tokenize key PDF text operators in order
    const opRegex =
      /(\/[A-Za-z0-9_+.-]+)\s+(-?\d+(?:\.\d+)?)\s+Tf|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+T[dD]|(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]+>)\s+Tj|(\[[\s\S]*?\])\s+TJ/g;

    let opMatch: RegExpExecArray | null;
    while ((opMatch = opRegex.exec(block)) !== null) {
      if (opMatch[1] && opMatch[2]) {
        currentFont = opMatch[1].replace(/^\//, '');
        currentFontSize = Number(opMatch[2]);
      } else if (opMatch[7] !== undefined && opMatch[8] !== undefined) {
        currentX = Number(opMatch[7]);
        currentY = Number(opMatch[8]);
      } else if (opMatch[9] !== undefined && opMatch[10] !== undefined) {
        currentX = (currentX ?? 0) + Number(opMatch[9]);
        currentY = (currentY ?? 0) + Number(opMatch[10]);
      } else if (opMatch[11]) {
        const text = decodePdfString(opMatch[11]).trim();
        if (text.length > 0) {
          runs.push({
            text,
            font: currentFont,
            fontSize: currentFontSize,
            x: currentX,
            y: currentY,
            streamIndex,
          });
        }
      } else if (opMatch[12]) {
        const arrayInner = opMatch[12];
        const parts: string[] = [];
        const strRegex = /(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]+>)/g;
        let sm: RegExpExecArray | null;
        while ((sm = strRegex.exec(arrayInner)) !== null) {
          parts.push(decodePdfString(sm[1]));
        }
        const text = parts.join('').trim();
        if (text.length > 0) {
          runs.push({
            text,
            font: currentFont,
            fontSize: currentFontSize,
            x: currentX,
            y: currentY,
            streamIndex,
          });
        }
      }
    }
  }

  return { runs, whiteouts };
}

/**
 * Perform deep raw-byte forensic inspection of a PDF receipt.
 */
export async function inspectPdfForensics(bytes: Uint8Array): Promise<PdfForensicInspection> {
  const latin1 = bytesToLatin1(bytes);

  const versionMatch = latin1.match(/%PDF-(\d+\.\d+)/);
  const pdfVersion = versionMatch ? versionMatch[1] : null;

  const eofMatches = latin1.match(/%%EOF/g) ?? [];
  const startXrefMatches = latin1.match(/\bstartxref\b/g) ?? [];
  const eofCount = eofMatches.length;
  const startXrefCount = startXrefMatches.length;
  const hasIncrementalUpdates = eofCount > 1 || startXrefCount > 1;

  const objMatches = latin1.match(/\b\d+\s+\d+\s+obj\b/g) ?? [];
  const objectCount = objMatches.length;

  // Count pages accurately (exclude /Type /Pages parent catalog)
  const pageMatches = latin1.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? [];
  const pageCount = Math.max(pageMatches.length, 0);

  // Page dimensions from /MediaBox [0 0 W H]
  let pageDimensions: { width: number; height: number } | undefined;
  const mediaBoxMatch = latin1.match(
    /\/MediaBox\s*\[\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\]/
  );
  if (mediaBoxMatch) {
    const x1 = Number(mediaBoxMatch[1]);
    const y1 = Number(mediaBoxMatch[2]);
    const x2 = Number(mediaBoxMatch[3]);
    const y2 = Number(mediaBoxMatch[4]);
    pageDimensions = {
      width: Math.round(Math.abs(x2 - x1)),
      height: Math.round(Math.abs(y2 - y1)),
    };
  }

  // Extract /Info metadata
  const producer = extractPdfDictString(latin1, 'Producer');
  const creator = extractPdfDictString(latin1, 'Creator');
  const author = extractPdfDictString(latin1, 'Author');
  const title = extractPdfDictString(latin1, 'Title');
  const creationDateRaw = extractPdfDictString(latin1, 'CreationDate');
  const modDateRaw = extractPdfDictString(latin1, 'ModDate');
  const creationDateIso = parsePdfDate(creationDateRaw);
  const modDateIso = parsePdfDate(modDateRaw);

  let dateDeltaSeconds: number | null = null;
  if (creationDateIso && modDateIso) {
    dateDeltaSeconds = Math.round(
      (Date.parse(modDateIso) - Date.parse(creationDateIso)) / 1000
    );
  }

  // Extract embedded XMP XML metadata
  const xmpCreatorTool = extractXmpTag(latin1, 'xmp:CreatorTool');
  const xmpProducer = extractXmpTag(latin1, 'pdf:Producer');
  const xmpModifyDate = extractXmpTag(latin1, 'xmp:ModifyDate');

  // Check against known PDF editor signatures & DIY/browser print-to-PDF generators
  const matchedEditorSignatures = matchEditorSignatures(
    [producer, creator, author, xmpCreatorTool, xmpProducer],
    PDF_EDITOR_SIGNATURES
  );
  const matchedDiyGeneratorSignatures = matchEditorSignatures(
    [producer, creator, xmpCreatorTool, xmpProducer],
    DIY_OR_BROWSER_PDF_SIGNATURES
  );

  // Fonts, font families & alias -> BaseFont resolution (e.g. /F2 9 0 R -> /BaseFont /Helvetica-Bold)
  const objBaseFont = new Map<string, string>();
  const fontObjRegex = /(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g;
  let objMatch: RegExpExecArray | null;
  while ((objMatch = fontObjRegex.exec(latin1)) !== null) {
    const bf = objMatch[2].match(/\/BaseFont\s*\/([A-Za-z0-9_+.-]+)/);
    if (bf) {
      objBaseFont.set(objMatch[1], bf[1]);
    }
  }

  const fontAliasMap: Record<string, string> = {};
  const fontDictRegex = /\/Font\s*<<([\s\S]*?)>>/g;
  let fdMatch: RegExpExecArray | null;
  while ((fdMatch = fontDictRegex.exec(latin1)) !== null) {
    const entryRegex = /\/([A-Za-z0-9_+.-]+)\s+(\d+)\s+\d+\s+R/g;
    let em: RegExpExecArray | null;
    while ((em = entryRegex.exec(fdMatch[1])) !== null) {
      const resolved = objBaseFont.get(em[2]);
      if (resolved) {
        fontAliasMap[em[1]] = resolved;
      }
    }
  }

  const fontSet = new Set<string>(objBaseFont.values());
  const baseFontRegex = /\/BaseFont\s*\/([A-Za-z0-9_+.-]+)/g;
  let fontMatch: RegExpExecArray | null;
  while ((fontMatch = baseFontRegex.exec(latin1)) !== null) {
    fontSet.add(fontMatch[1]);
  }
  const fonts = Array.from(fontSet);
  const uniqueFontFamilies = Array.from(new Set(fonts.map(normalizeFontFamily)));

  // Detect duplicate font subsets of the exact same PostScript style name (e.g. ABCDEF+ArialMT & XYZQRS+ArialMT,
  // or ABCDEF+Helvetica & un-subsetted Helvetica) — classic tell of editing a single number in-place!
  const styleToRawFonts = new Map<string, Set<string>>();
  for (const rawFont of fonts) {
    const exactStyle = rawFont.replace(/^\//, '').replace(/^[A-Z]{6}\+/, '');
    const bucket = styleToRawFonts.get(exactStyle) ?? new Set<string>();
    bucket.add(rawFont);
    styleToRawFonts.set(exactStyle, bucket);
  }
  const duplicateFontSubsets: string[] = [];
  for (const [styleName, rawSet] of styleToRawFonts.entries()) {
    if (rawSet.size >= 2) {
      duplicateFontSubsets.push(`${styleName} (${Array.from(rawSet).join(' vs ')})`);
    }
  }

  // Annotations & AcroForm overlays
  const annotMatches = latin1.match(/\/Type\s*\/Annot\b|\/Annots\s*\[/g) ?? [];
  const freeTextMatches =
    latin1.match(/\/Subtype\s*\/(FreeText|Stamp|Square|Redact|Ink|Widget)\b/g) ?? [];
  const annotationCount = Math.max(annotMatches.length, freeTextMatches.length);
  const freeTextAnnotationCount = freeTextMatches.length;
  const hasAcroForm = /\/AcroForm\b/.test(latin1);

  // Extract & inspect all streams (both raw and FlateDecode compressed)
  const textRuns: PdfTextRun[] = [];
  const whiteoutBoxes: WhiteoutBox[] = [];
  let streamCount = 0;
  let flateStreamCount = 0;

  // Locate stream...endstream blocks using byte indices on Latin-1 string (1:1 with byte offset)
  const streamHeaderRegex = /(<<[\s\S]*?>>)\s*stream(\r\n|\n|\r)/g;
  let sm: RegExpExecArray | null;
  while ((sm = streamHeaderRegex.exec(latin1)) !== null) {
    const dict = sm[1];
    const dataStart = sm.index + sm[0].length;
    const endIdx = latin1.indexOf('endstream', dataStart);
    if (endIdx === -1) break;

    streamCount += 1;
    let dataEnd = endIdx;
    // Trim trailing CR/LF right before endstream
    if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0a) dataEnd -= 1;
    if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0d) dataEnd -= 1;

    const rawStreamBytes = bytes.subarray(dataStart, dataEnd);
    const isImageStream = /\/Subtype\s*\/Image\b/.test(dict);
    const isFlate = /\/FlateDecode\b/.test(dict);

    if (isFlate) {
      flateStreamCount += 1;
    }

    if (!isImageStream && rawStreamBytes.byteLength > 0) {
      let contentText: string | null = null;
      if (isFlate) {
        const inflated = await safeFlateDecompress(rawStreamBytes);
        if (inflated) {
          contentText = bytesToLatin1(inflated);
        }
      } else {
        contentText = bytesToLatin1(rawStreamBytes);
      }

      if (contentText) {
        const inspected = inspectContentStream(contentText, streamCount);
        textRuns.push(...inspected.runs);
        whiteoutBoxes.push(...inspected.whiteouts);
      }
    }

    streamHeaderRegex.lastIndex = endIdx + 'endstream'.length;
  }

  // Reconstruct readable extracted text ordered by line
  const extractedText = textRuns.map((r) => r.text).join('\n');

  return {
    pdfVersion,
    byteLength: bytes.byteLength,
    eofCount,
    startXrefCount,
    hasIncrementalUpdates,
    objectCount,
    streamCount,
    flateStreamCount,
    pageCount,
    pageDimensions,
    producer,
    creator,
    author,
    title,
    creationDateRaw,
    modDateRaw,
    creationDateIso,
    modDateIso,
    dateDeltaSeconds,
    xmpCreatorTool,
    xmpProducer,
    xmpModifyDate,
    matchedEditorSignatures,
    matchedDiyGeneratorSignatures,
    fonts,
    uniqueFontFamilies,
    duplicateFontSubsets,
    fontAliasMap,
    annotationCount,
    freeTextAnnotationCount,
    hasAcroForm,
    whiteoutBoxes,
    extractedText,
    textRuns,
  };
}
