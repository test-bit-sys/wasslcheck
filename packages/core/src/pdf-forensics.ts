import {
  DIY_OR_BROWSER_PDF_SIGNATURES,
  matchEditorSignatures,
  PDF_EDITOR_SIGNATURES,
} from './profiles.js';
import type { PdfForensicInspection, PdfTextRun, WhiteoutBox } from './types.js';

const MAX_INFLATED_BYTES_PER_STREAM = 6 * 1024 * 1024; // 6 MB anti-zip-bomb cap

interface ParsedPdfObject {
  objNum: number;
  genNum: number;
  body: string;
  dict: string;
  streamRaw?: Uint8Array;
  streamDecoded?: Uint8Array | null;
}

interface FontDecoder {
  rawBaseFont?: string;
  toUnicode?: Map<number, string>;
  codeByteLength: 1 | 2;
  differences?: Map<number, string>;
}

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
 * Safe, zero-dependency RFC 1950 (zlib/FlateDecode) stream decompressor using Web Streams API.
 * Tolerates minor trailing padding bytes found in some PDF generators.
 */
async function safeFlateDecompress(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined' || compressed.byteLength < 2) {
    return null;
  }

  // Try full slice first, then trimmed trailing whitespace slices if generator added CR/LF after zlib footer
  const candidateSlices: Uint8Array[] = [compressed];
  let end = compressed.byteLength;
  while (
    end > 2 &&
    (compressed[end - 1] === 0x0a ||
      compressed[end - 1] === 0x0d ||
      compressed[end - 1] === 0x20 ||
      compressed[end - 1] === 0x00)
  ) {
    end -= 1;
    candidateSlices.push(compressed.subarray(0, end));
  }

  for (const slice of candidateSlices) {
    for (const format of ['deflate', 'deflate-raw'] as const) {
      try {
        const ds = new DecompressionStream(format);
        const writer = ds.writable.getWriter();
        const payload = new Uint8Array(slice.byteLength);
        payload.set(slice);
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
        if (totalLength > 0) {
          const merged = new Uint8Array(totalLength);
          let offset = 0;
          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.byteLength;
          }
          return merged;
        }
      } catch {
        // try next format/trim
      }
    }
  }

  return null;
}

/**
 * Decode PDF PNG-predicted Flate streams (used in PDF 1.5+ /XRef and some /ObjStm streams).
 */
function undoPngPredictor(data: Uint8Array, columns: number): Uint8Array {
  const rowWidth = columns + 1;
  if (columns <= 0 || data.length < rowWidth) return data;
  const rows = Math.floor(data.length / rowWidth);
  const out = new Uint8Array(rows * columns);
  for (let r = 0; r < rows; r += 1) {
    const filter = data[r * rowWidth];
    const srcOff = r * rowWidth + 1;
    const dstOff = r * columns;
    for (let c = 0; c < columns; c += 1) {
      const raw = data[srcOff + c];
      const left = c > 0 ? out[dstOff + c - 1] : 0;
      const up = r > 0 ? out[dstOff - columns + c] : 0;
      const upLeft = r > 0 && c > 0 ? out[dstOff - columns + c - 1] : 0;
      let val = raw;
      if (filter === 1) val = (raw + left) & 0xff;
      else if (filter === 2) val = (raw + up) & 0xff;
      else if (filter === 3) val = (raw + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        val = (raw + pr) & 0xff;
      }
      out[dstOff + c] = val;
    }
  }
  return out;
}

/**
 * Extract the outermost balanced PDF dictionary `<< ... >>` starting at or after `startPos`.
 */
function extractBalancedDict(text: string, startPos = 0): { dict: string; endIndex: number } | null {
  const first = text.indexOf('<<', startPos);
  if (first === -1) return null;
  let depth = 0;
  let inString = false;
  for (let i = first; i < text.length - 1; i += 1) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === ')') {
        inString = false;
      }
      continue;
    }
    if (ch === '(') {
      inString = true;
      continue;
    }
    if (ch === '<' && text[i + 1] === '<') {
      depth += 1;
      i += 1;
    } else if (ch === '>' && text[i + 1] === '>') {
      depth -= 1;
      i += 1;
      if (depth === 0) {
        return { dict: text.slice(first, i + 1), endIndex: i + 1 };
      }
    }
  }
  return null;
}

/**
 * Parse raw bytes of a PDF literal `(...)` or hex `<...>` string into a Uint8Array.
 */
function parsePdfStringRawBytes(raw: string): { bytes: Uint8Array; isHex: boolean } {
  const trimmed = raw.trim();
  if (trimmed.startsWith('<') && trimmed.endsWith('>') && !trimmed.startsWith('<<')) {
    const hex = trimmed.slice(1, -1).replace(/\s+/g, '');
    const padded = hex.length % 2 === 1 ? `${hex}0` : hex;
    const out = new Uint8Array(padded.length / 2);
    for (let i = 0; i < out.length; i += 1) {
      out[i] = Number.parseInt(padded.slice(i * 2, i * 2 + 2), 16) || 0;
    }
    return { bytes: out, isHex: true };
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
        } else if (next === '\r') {
          i += inner[i + 2] === '\n' ? 2 : 1;
        } else if (next === '\n') {
          i += 1;
        } else {
          bytes.push(next.charCodeAt(0) & 0xff);
          i += 1;
        }
      } else {
        bytes.push(ch.charCodeAt(0) & 0xff);
      }
    }
    return { bytes: new Uint8Array(bytes), isHex: false };
  }

  return { bytes: new TextEncoder().encode(trimmed), isHex: false };
}

function decodePdfRawBytesToText(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let str = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      str += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return str;
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(3));
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return bytesToLatin1(bytes);
  }
}

/**
 * Decode a PDF literal string `(...)` or hex string `<...>` (used for /Info metadata & plain fonts).
 */
export function decodePdfString(raw: string): string {
  const { bytes } = parsePdfStringRawBytes(raw);
  return decodePdfRawBytesToText(bytes);
}

/**
 * Decode a hex string representing UTF-16BE Unicode code units (used in /ToUnicode CMap targets).
 */
function decodeCMapUnicodeHex(hexStr: string): string {
  const hex = hexStr.replace(/\s+/g, '');
  if (hex.length === 0) return '';
  const padded = hex.length % 2 === 1 ? `0${hex}` : hex;
  if (padded.length === 2) {
    return String.fromCharCode(Number.parseInt(padded, 16));
  }
  let out = '';
  for (let i = 0; i + 3 < padded.length; i += 4) {
    out += String.fromCharCode(Number.parseInt(padded.slice(i, i + 4), 16));
  }
  return out;
}

/**
 * Parse a PDF `/ToUnicode` CMap stream (`beginbfchar` and `beginbfrange`) into a GID -> Unicode table.
 */
function parseToUnicodeCMap(cmapText: string): { map: Map<number, string>; codeByteLength: 1 | 2 } {
  const map = new Map<number, string>();
  let codeByteLength: 1 | 2 = 2;

  // Detect codespace range byte width (<00> <FF> -> 1 byte, <0000> <FFFF> -> 2 bytes)
  const csMatch = cmapText.match(/begincodespacerange([\s\S]*?)endcodespacerange/);
  if (csMatch) {
    const firstHex = csMatch[1].match(/<([0-9A-Fa-f]+)>/);
    if (firstHex && firstHex[1].length <= 2) {
      codeByteLength = 1;
    }
  }

  // 1. beginbfchar ... endbfchar
  const bfCharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let cm: RegExpExecArray | null;
  while ((cm = bfCharRegex.exec(cmapText)) !== null) {
    const pairRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let pm: RegExpExecArray | null;
    while ((pm = pairRegex.exec(cm[1])) !== null) {
      if (pm[1].length > 2) codeByteLength = 2;
      const src = Number.parseInt(pm[1], 16);
      map.set(src, decodeCMapUnicodeHex(pm[2]));
    }
  }

  // 2. beginbfrange ... endbfrange
  const bfRangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  let rm: RegExpExecArray | null;
  while ((rm = bfRangeRegex.exec(cmapText)) !== null) {
    const block = rm[1];
    const lineRegex =
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([\s\S]*?)\])/g;
    let lm: RegExpExecArray | null;
    while ((lm = lineRegex.exec(block)) !== null) {
      if (lm[1].length > 2) codeByteLength = 2;
      const start = Number.parseInt(lm[1], 16);
      const end = Number.parseInt(lm[2], 16);
      if (end < start || end - start > 4096) continue;

      if (lm[3]) {
        const dstBaseHex = lm[3];
        if (dstBaseHex.length <= 4) {
          const dstStart = Number.parseInt(dstBaseHex, 16);
          for (let code = start; code <= end; code += 1) {
            map.set(code, String.fromCharCode(dstStart + (code - start)));
          }
        } else {
          // Multi-code-unit UTF-16BE prefix + incrementing last 16-bit code unit
          const prefix = decodeCMapUnicodeHex(dstBaseHex.slice(0, -4));
          const lastBase = Number.parseInt(dstBaseHex.slice(-4), 16);
          for (let code = start; code <= end; code += 1) {
            map.set(code, prefix + String.fromCharCode(lastBase + (code - start)));
          }
        }
      } else if (lm[4]) {
        const arrMatches = lm[4].match(/<([0-9A-Fa-f]+)>/g) ?? [];
        for (let i = 0; i < arrMatches.length && start + i <= end; i += 1) {
          map.set(start + i, decodeCMapUnicodeHex(arrMatches[i].slice(1, -1)));
        }
      }
    }
  }

  return { map, codeByteLength };
}

/**
 * Fallback TrueType `/FontFile2` `cmap` reverse GID -> Unicode table builder (Format 4 & Format 12).
 * Handles Identity-H PDFs generated by Android/Skia/iText even when `/ToUnicode` is omitted.
 */
function parseTrueTypeCmapReverse(ttfBytes: Uint8Array): Map<number, string> | null {
  if (ttfBytes.byteLength < 64) return null;
  const view = new DataView(ttfBytes.buffer, ttfBytes.byteOffset, ttfBytes.byteLength);
  const numTables = view.getUint16(4, false);
  if (numTables === 0 || numTables > 100 || 12 + numTables * 16 > ttfBytes.byteLength) return null;

  let cmapOffset = -1;
  for (let i = 0; i < numTables; i += 1) {
    const entry = 12 + i * 16;
    const tag = String.fromCharCode(
      ttfBytes[entry],
      ttfBytes[entry + 1],
      ttfBytes[entry + 2],
      ttfBytes[entry + 3]
    );
    if (tag === 'cmap') {
      cmapOffset = view.getUint32(entry + 8, false);
      break;
    }
  }
  if (cmapOffset < 0 || cmapOffset + 4 > ttfBytes.byteLength) return null;

  const numSubtables = view.getUint16(cmapOffset + 2, false);
  const reverse = new Map<number, string>();

  for (let i = 0; i < numSubtables; i += 1) {
    const rec = cmapOffset + 4 + i * 8;
    if (rec + 8 > ttfBytes.byteLength) break;
    const subOff = cmapOffset + view.getUint32(rec + 4, false);
    if (subOff + 14 > ttfBytes.byteLength) continue;
    const format = view.getUint16(subOff, false);

    if (format === 4) {
      const segCount = view.getUint16(subOff + 6, false) / 2;
      const endCodeBase = subOff + 14;
      const startCodeBase = endCodeBase + segCount * 2 + 2;
      const idDeltaBase = startCodeBase + segCount * 2;
      const idRangeOffBase = idDeltaBase + segCount * 2;
      if (idRangeOffBase + segCount * 2 > ttfBytes.byteLength) continue;

      for (let s = 0; s < segCount; s += 1) {
        const endCode = view.getUint16(endCodeBase + s * 2, false);
        const startCode = view.getUint16(startCodeBase + s * 2, false);
        const idDelta = view.getInt16(idDeltaBase + s * 2, false);
        const idRangeOffset = view.getUint16(idRangeOffBase + s * 2, false);
        if (startCode === 0xffff) break;
        if (endCode - startCode > 4096) continue;

        for (let cp = startCode; cp <= endCode; cp += 1) {
          let gid = 0;
          if (idRangeOffset === 0) {
            gid = (cp + idDelta) & 0xffff;
          } else {
            const addr = idRangeOffBase + s * 2 + idRangeOffset + (cp - startCode) * 2;
            if (addr + 2 <= ttfBytes.byteLength) {
              const rawGid = view.getUint16(addr, false);
              if (rawGid !== 0) gid = (rawGid + idDelta) & 0xffff;
            }
          }
          if (gid > 0 && !reverse.has(gid)) {
            reverse.set(gid, String.fromCharCode(cp));
          }
        }
      }
      if (reverse.size > 0) return reverse;
    } else if (format === 12 && subOff + 16 <= ttfBytes.byteLength) {
      const nGroups = view.getUint32(subOff + 12, false);
      for (let g = 0; g < nGroups && g < 2000; g += 1) {
        const gOff = subOff + 16 + g * 12;
        if (gOff + 12 > ttfBytes.byteLength) break;
        const startChar = view.getUint32(gOff, false);
        const endChar = view.getUint32(gOff + 4, false);
        const startGid = view.getUint32(gOff + 8, false);
        const span = Math.min(endChar - startChar, 2048);
        for (let d = 0; d <= span; d += 1) {
          const gid = startGid + d;
          if (gid > 0 && !reverse.has(gid)) {
            reverse.set(gid, String.fromCodePoint(startChar + d));
          }
        }
      }
      if (reverse.size > 0) return reverse;
    }
  }

  return reverse.size > 0 ? reverse : null;
}

const COMMON_GLYPH_NAMES: Readonly<Record<string, string>> = {
  space: ' ',
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  period: '.',
  comma: ',',
  colon: ':',
  semicolon: ';',
  hyphen: '-',
  minus: '-',
  slash: '/',
  parenleft: '(',
  parenright: ')',
  guillemotleft: '«',
  guillemotright: '»',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  ccedilla: 'ç',
};

function parseEncodingDifferences(dict: string): Map<number, string> | undefined {
  const diffMatch = dict.match(/\/Differences\s*\[([\s\S]*?)\]/);
  if (!diffMatch) return undefined;
  const map = new Map<number, string>();
  let code = 0;
  const tokRegex = /(\d+)|\/([A-Za-z0-9_.]+)/g;
  let tm: RegExpExecArray | null;
  while ((tm = tokRegex.exec(diffMatch[1])) !== null) {
    if (tm[1]) {
      code = Number(tm[1]);
    } else if (tm[2]) {
      const gName = tm[2];
      if (COMMON_GLYPH_NAMES[gName]) {
        map.set(code, COMMON_GLYPH_NAMES[gName]);
      } else if (gName.length === 1) {
        map.set(code, gName);
      } else if (/^uni[0-9A-Fa-f]{4}$/.test(gName)) {
        map.set(code, String.fromCharCode(Number.parseInt(gName.slice(3), 16)));
      }
      code += 1;
    }
  }
  return map.size > 0 ? map : undefined;
}

/**
 * Decode a PDF content-stream text operand using the active font's `/ToUnicode` CMap or encoding.
 */
function decodeTextOperandWithFont(rawOperand: string, decoder?: FontDecoder): string {
  const { bytes, isHex } = parsePdfStringRawBytes(rawOperand);
  if (bytes.length === 0) return '';

  // 1. Apply /ToUnicode or TrueType cmap if available
  if (decoder?.toUnicode && decoder.toUnicode.size > 0) {
    const map = decoder.toUnicode;
    // Try 2-byte CID lookup when codeByteLength === 2 and even length
    if (decoder.codeByteLength === 2 && bytes.length % 2 === 0) {
      let out = '';
      let hits = 0;
      const total = bytes.length / 2;
      for (let i = 0; i + 1 < bytes.length; i += 2) {
        const gid = (bytes[i] << 8) | bytes[i + 1];
        const mapped = map.get(gid);
        if (mapped !== undefined) {
          out += mapped;
          hits += 1;
        } else if (gid >= 0x20 && gid <= 0x7e) {
          out += String.fromCharCode(gid);
        }
      }
      if (hits > 0 || total === 0) return out;
    }

    // Try 1-byte lookup
    let out1 = '';
    let hits1 = 0;
    for (let i = 0; i < bytes.length; i += 1) {
      const mapped = map.get(bytes[i]);
      if (mapped !== undefined) {
        out1 += mapped;
        hits1 += 1;
      } else if (bytes[i] >= 0x20 && bytes[i] <= 0x7e) {
        out1 += String.fromCharCode(bytes[i]);
      }
    }
    if (hits1 > 0) return out1;
  }

  // 2. Apply /Differences custom encoding if present
  if (decoder?.differences && decoder.differences.size > 0) {
    let out = '';
    for (let i = 0; i < bytes.length; i += 1) {
      out += decoder.differences.get(bytes[i]) ?? String.fromCharCode(bytes[i]);
    }
    return out;
  }

  // 3. Detect UTF-16BE / big-endian 2-byte ASCII (e.g. <0041006D006F0075006E0074> without BOM)
  if ((isHex || bytes.length >= 4) && bytes.length % 2 === 0) {
    let zeroHighBytes = 0;
    let printablePairs = 0;
    for (let i = 0; i < bytes.length; i += 2) {
      if (bytes[i] === 0x00) zeroHighBytes += 1;
      const cp = (bytes[i] << 8) | bytes[i + 1];
      if ((cp >= 0x20 && cp <= 0x7e) || (cp >= 0x00a0 && cp <= 0x00ff) || (cp >= 0x0600 && cp <= 0x06ff)) {
        printablePairs += 1;
      }
    }
    if (zeroHighBytes >= bytes.length / 4 && printablePairs >= bytes.length / 2 - 1) {
      let out = '';
      for (let i = 0; i < bytes.length; i += 2) {
        out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      }
      return out;
    }
  }

  return decodePdfRawBytesToText(bytes);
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

function extractPdfDictString(text: string, key: string): string | null {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`/${escapedKey}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]+>)`, 'g');
  let lastValue: string | null = null;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    lastValue = decodePdfString(match[1]).trim();
  }
  return lastValue;
}

function extractXmpTag(text: string, tagName: string): string | null {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const direct = new RegExp(`<${escaped}[^>]*>([^<]+)</${escaped}>`, 'i').exec(text);
  if (direct) return direct[1].trim();

  const attr = new RegExp(`${escaped}\\s*=\\s*"([^"]+)"`, 'i').exec(text);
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
 * Parse all top-level PDF indirect objects (`N M obj ... endobj`), properly handling nested `<< ... >>`
 * dictionaries and exact `/Length` stream slicing, then unpack any PDF 1.5+ compressed `/ObjStm` objects.
 */
async function parseAllPdfObjects(
  bytes: Uint8Array,
  latin1: string
): Promise<{
  objects: Map<number, ParsedPdfObject>;
  allObjectBodies: string;
  streamCount: number;
  flateStreamCount: number;
}> {
  const objects = new Map<number, ParsedPdfObject>();
  let streamCount = 0;
  let flateStreamCount = 0;

  const objStartRegex = /(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = objStartRegex.exec(latin1)) !== null) {
    const objNum = Number(m[1]);
    const genNum = Number(m[2]);
    const bodyStart = m.index + m[0].length;
    const endObjIdx = latin1.indexOf('endobj', bodyStart);
    if (endObjIdx === -1) break;

    const dictRes = extractBalancedDict(latin1.slice(bodyStart, endObjIdx), 0);
    const dict = dictRes ? dictRes.dict : '';

    // Check if a `stream` keyword follows the balanced dictionary inside this object
    let streamRaw: Uint8Array | undefined;
    let streamDecoded: Uint8Array | null | undefined;
    const afterDictRel = dictRes ? dictRes.endIndex : 0;
    const afterDictAbs = bodyStart + afterDictRel;
    const streamCheckSlice = latin1.slice(afterDictAbs, Math.min(endObjIdx, afterDictAbs + 32));
    const streamKw = streamCheckSlice.match(/^\s*stream(\r\n|\n|\r)/);

    if (streamKw) {
      streamCount += 1;
      const dataStart = afterDictAbs + streamKw[0].length;
      const endStreamIdx = latin1.indexOf('endstream', dataStart);
      if (endStreamIdx !== -1 && endStreamIdx <= endObjIdx) {
        // Respect literal integer /Length N when valid to avoid trailing CR/LF breaking DecompressionStream
        let dataEnd = endStreamIdx;
        const lenMatch = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
        if (lenMatch) {
          const declaredLen = Number(lenMatch[1]);
          if (declaredLen >= 0 && dataStart + declaredLen <= endStreamIdx) {
            dataEnd = dataStart + declaredLen;
          }
        }
        if (dataEnd === endStreamIdx) {
          if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0a) dataEnd -= 1;
          if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0d) dataEnd -= 1;
        }

        streamRaw = bytes.subarray(dataStart, dataEnd);
        const isFlate = /\/FlateDecode\b/.test(dict);
        const isImage = /\/Subtype\s*\/Image\b/.test(dict);

        if (isFlate) flateStreamCount += 1;

        if (!isImage && streamRaw.byteLength > 0) {
          if (isFlate) {
            let inflated = await safeFlateDecompress(streamRaw);
            if (inflated) {
              const predMatch = dict.match(/\/Predictor\s+(\d+)/);
              const colMatch = dict.match(/\/Columns\s+(\d+)/);
              if (predMatch && Number(predMatch[1]) >= 10 && colMatch) {
                inflated = undoPngPredictor(inflated, Number(colMatch[1]));
              }
            }
            streamDecoded = inflated;
          } else {
            streamDecoded = streamRaw;
          }
        }
      }
    }

    const bodyText = dict || latin1.slice(bodyStart, endObjIdx);
    objects.set(objNum, {
      objNum,
      genNum,
      body: bodyText,
      dict,
      streamRaw,
      streamDecoded,
    });

    objStartRegex.lastIndex = endObjIdx + 6;
  }

  // Unpack PDF 1.5+ compressed Object Streams (`/Type /ObjStm`) so /Info, /Font, /Page inside ObjStm are visible!
  const unpackedBodies: string[] = [];
  for (const obj of Array.from(objects.values())) {
    if (/\/Type\s*\/ObjStm\b/.test(obj.dict) && obj.streamDecoded) {
      const nMatch = obj.dict.match(/\/N\s+(\d+)/);
      const firstMatch = obj.dict.match(/\/First\s+(\d+)/);
      if (!nMatch || !firstMatch) continue;
      const count = Number(nMatch[1]);
      const first = Number(firstMatch[1]);
      const decodedStr = bytesToLatin1(obj.streamDecoded);
      const headerPart = decodedStr.slice(0, first).trim();
      const nums = headerPart.split(/\s+/).map(Number);

      for (let i = 0; i < count && i * 2 + 1 < nums.length; i += 1) {
        const innerObjNum = nums[i * 2];
        const relOff = nums[i * 2 + 1];
        const nextRelOff = i + 1 < count && (i + 1) * 2 + 1 < nums.length ? nums[(i + 1) * 2 + 1] : decodedStr.length - first;
        const innerBody = decodedStr.slice(first + relOff, first + nextRelOff).trim();
        const innerDict = extractBalancedDict(innerBody, 0)?.dict ?? '';
        unpackedBodies.push(innerBody);
        if (!objects.has(innerObjNum)) {
          objects.set(innerObjNum, {
            objNum: innerObjNum,
            genNum: 0,
            body: innerBody,
            dict: innerDict,
          });
        }
      }
    }
  }

  const allObjectBodies =
    unpackedBodies.length > 0 ? `${latin1}\n${unpackedBodies.join('\n')}` : latin1;

  return { objects, allObjectBodies, streamCount, flateStreamCount };
}

/**
 * Build per-font decoders (resolving `/Font` aliases, `/ToUnicode` CMaps, `/DescendantFonts` TrueType cmaps, and `/Differences`).
 */
function buildFontDecoders(objects: Map<number, ParsedPdfObject>): {
  fontAliasMap: Record<string, string>;
  fontDecodersByAlias: Map<string, FontDecoder>;
  fonts: string[];
} {
  const fontDecodersByObj = new Map<number, FontDecoder>();
  const fontSet = new Set<string>();

  for (const obj of objects.values()) {
    const isFontObj = /\/Type\s*\/Font\b/.test(obj.dict) || /\/BaseFont\s*\//.test(obj.dict);
    if (!isFontObj) continue;

    const bfMatch = obj.dict.match(/\/BaseFont\s*\/([A-Za-z0-9_+.-]+)/);
    const rawBaseFont = bfMatch ? bfMatch[1] : undefined;
    if (rawBaseFont) fontSet.add(rawBaseFont);

    let toUnicode: Map<number, string> | undefined;
    let codeByteLength: 1 | 2 = /\/Encoding\s*\/Identity-[HV]\b/.test(obj.dict) ? 2 : 1;

    // 1. Resolve /ToUnicode N 0 R
    const tuRef = obj.dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
    if (tuRef) {
      const tuObj = objects.get(Number(tuRef[1]));
      if (tuObj?.streamDecoded) {
        const parsed = parseToUnicodeCMap(bytesToLatin1(tuObj.streamDecoded));
        if (parsed.map.size > 0) {
          toUnicode = parsed.map;
          codeByteLength = parsed.codeByteLength;
        }
      }
    }

    // 2. Fallback: inspect /DescendantFonts [M 0 R] -> /FontDescriptor -> /FontFile2 TrueType cmap!
    const descMatch = obj.dict.match(/\/DescendantFonts\s*\[\s*(\d+)\s+\d+\s+R/);
    if (descMatch) {
      const descObj = objects.get(Number(descMatch[1]));
      if (descObj) {
        const descBf = descObj.dict.match(/\/BaseFont\s*\/([A-Za-z0-9_+.-]+)/);
        if (descBf) fontSet.add(descBf[1]);
        if (!toUnicode) {
          const fdRef = descObj.dict.match(/\/FontDescriptor\s+(\d+)\s+\d+\s+R/);
          const fdObj = fdRef ? objects.get(Number(fdRef[1])) : undefined;
          const ff2Ref = fdObj?.dict.match(/\/FontFile2\s+(\d+)\s+\d+\s+R/);
          const ff2Obj = ff2Ref ? objects.get(Number(ff2Ref[1])) : undefined;
          if (ff2Obj?.streamDecoded) {
            const ttfMap = parseTrueTypeCmapReverse(ff2Obj.streamDecoded);
            if (ttfMap && ttfMap.size > 0) {
              toUnicode = ttfMap;
              codeByteLength = 2;
            }
          }
        }
      }
    }

    // 3. Direct /FontDescriptor -> /FontFile2 fallback for simple TrueType fonts
    if (!toUnicode) {
      const fdRef = obj.dict.match(/\/FontDescriptor\s+(\d+)\s+\d+\s+R/);
      const fdObj = fdRef ? objects.get(Number(fdRef[1])) : undefined;
      const ff2Ref = fdObj?.dict.match(/\/FontFile2\s+(\d+)\s+\d+\s+R/);
      const ff2Obj = ff2Ref ? objects.get(Number(ff2Ref[1])) : undefined;
      if (ff2Obj?.streamDecoded && /\/Encoding\s*\/Identity-[HV]\b/.test(obj.dict)) {
        const ttfMap = parseTrueTypeCmapReverse(ff2Obj.streamDecoded);
        if (ttfMap && ttfMap.size > 0) {
          toUnicode = ttfMap;
          codeByteLength = 2;
        }
      }
    }

    // 4. Optional /Encoding /Differences
    let differences = parseEncodingDifferences(obj.dict);
    if (!differences) {
      const encRef = obj.dict.match(/\/Encoding\s+(\d+)\s+\d+\s+R/);
      const encObj = encRef ? objects.get(Number(encRef[1])) : undefined;
      if (encObj) differences = parseEncodingDifferences(encObj.dict);
    }

    fontDecodersByObj.set(obj.objNum, {
      rawBaseFont,
      toUnicode,
      codeByteLength,
      differences,
    });
  }

  // Resolve `/Font << /F1 8 0 R ... >>` or indirect `/Font 12 0 R` inside Page / Resources / Form XObjects
  const fontAliasMap: Record<string, string> = {};
  const fontDecodersByAlias = new Map<string, FontDecoder>();

  const registerFontDictEntries = (dictInner: string) => {
    const entryRegex = /\/([A-Za-z0-9_+.-]+)\s+(\d+)\s+\d+\s+R/g;
    let em: RegExpExecArray | null;
    while ((em = entryRegex.exec(dictInner)) !== null) {
      const alias = em[1];
      const targetNum = Number(em[2]);
      const dec = fontDecodersByObj.get(targetNum);
      if (dec) {
        if (dec.rawBaseFont) fontAliasMap[alias] = dec.rawBaseFont;
        fontDecodersByAlias.set(alias, dec);
      }
    }
  };

  for (const obj of objects.values()) {
    const inlineFontIdx = obj.dict.indexOf('/Font');
    if (inlineFontIdx !== -1) {
      const afterFont = obj.dict.slice(inlineFontIdx + 5).trimStart();
      if (afterFont.startsWith('<<')) {
        const balanced = extractBalancedDict(afterFont, 0);
        if (balanced) registerFontDictEntries(balanced.dict);
      } else {
        const indRef = afterFont.match(/^(\d+)\s+\d+\s+R/);
        if (indRef) {
          const fontDictObj = objects.get(Number(indRef[1]));
          if (fontDictObj) registerFontDictEntries(fontDictObj.dict);
        }
      }
    }
  }

  return {
    fontAliasMap,
    fontDecodersByAlias,
    fonts: Array.from(fontSet),
  };
}

/**
 * Parse a single PDF content stream for text runs (`BT ... ET`) using real font CMaps
 * AND detect suspicious whiteout cover-up rectangles.
 */
function inspectContentStream(
  streamText: string,
  streamIndex: number,
  fontDecodersByAlias: Map<string, FontDecoder>
): { runs: PdfTextRun[]; whiteouts: WhiteoutBox[] } {
  const runs: PdfTextRun[] = [];
  const whiteouts: WhiteoutBox[] = [];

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

      const isFullPageBackground = width > 350 && height > 450;
      const isFieldPatch = width >= 12 && width <= 350 && height >= 6 && height <= 120;
      if (!isFullPageBackground && isFieldPatch) {
        whiteouts.push({ streamIndex, x, y, width, height, colorOperator });
      }
    }
  }

  // Track CTM scaling/translation outside BT..ET if simple single-level cm exists
  const btRegex = /\bBT\b([\s\S]*?)\bET\b/g;
  let btMatch: RegExpExecArray | null;
  while ((btMatch = btRegex.exec(streamText)) !== null) {
    const block = btMatch[1];
    let currentFont: string | undefined;
    let currentFontSize: number | undefined;
    let currentX = 0;
    let currentY = 0;
    let hasPosition = false;
    let leading = 14;

    const opRegex =
      /(\/[A-Za-z0-9_+.-]+)\s+(-?\d+(?:\.\d+)?)\s+Tf|(-?\d+(?:\.\d+)?)\s+TL|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(T[dD])|\bT\*|(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]+>)\s+(Tj|'|")|(\[[\s\S]*?\])\s+TJ/g;

    let opMatch: RegExpExecArray | null;
    while ((opMatch = opRegex.exec(block)) !== null) {
      if (opMatch[1] && opMatch[2]) {
        currentFont = opMatch[1].replace(/^\//, '');
        currentFontSize = Math.abs(Number(opMatch[2]));
      } else if (opMatch[3]) {
        leading = Number(opMatch[3]);
      } else if (opMatch[8] !== undefined && opMatch[9] !== undefined) {
        const scaleY = Math.hypot(Number(opMatch[4]), Number(opMatch[7]));
        if (scaleY > 0.1 && scaleY !== 1 && currentFontSize === 1) {
          currentFontSize = Number(scaleY.toFixed(2));
        }
        currentX = Number(opMatch[8]);
        currentY = Number(opMatch[9]);
        hasPosition = true;
      } else if (opMatch[10] !== undefined && opMatch[11] !== undefined) {
        currentX += Number(opMatch[10]);
        currentY += Number(opMatch[11]);
        if (opMatch[12] === 'TD') leading = -Number(opMatch[11]);
        hasPosition = true;
      } else if (opMatch[0] === 'T*') {
        currentY -= leading;
        hasPosition = true;
      } else if (opMatch[13]) {
        if (opMatch[14] === "'" || opMatch[14] === '"') {
          currentY -= leading;
        }
        const decoder = currentFont ? fontDecodersByAlias.get(currentFont) : undefined;
        const text = decodeTextOperandWithFont(opMatch[13], decoder).trim();
        if (text.length > 0) {
          runs.push({
            text,
            font: currentFont,
            fontSize: currentFontSize,
            x: hasPosition ? currentX : undefined,
            y: hasPosition ? currentY : undefined,
            streamIndex,
          });
        }
      } else if (opMatch[15]) {
        const decoder = currentFont ? fontDecodersByAlias.get(currentFont) : undefined;
        const arrayInner = opMatch[15];
        const parts: string[] = [];
        const tokenRegex = /(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]+>)|(-?\d+(?:\.\d+)?)/g;
        let tm: RegExpExecArray | null;
        while ((tm = tokenRegex.exec(arrayInner)) !== null) {
          if (tm[1]) {
            parts.push(decodeTextOperandWithFont(tm[1], decoder));
          } else if (tm[2] && Number(tm[2]) < -140) {
            // Large negative kerning adjustment inside TJ array represents a visible word space
            parts.push(' ');
          }
        }
        const text = parts.join('').replace(/\s{2,}/g, ' ').trim();
        if (text.length > 0) {
          runs.push({
            text,
            font: currentFont,
            fontSize: currentFontSize,
            x: hasPosition ? currentX : undefined,
            y: hasPosition ? currentY : undefined,
            streamIndex,
          });
        }
      }
    }
  }

  return { runs, whiteouts };
}

/**
 * Group visually co-linear text runs (same Y within ±3pt, sorted left-to-right by X)
 * so split glyph/word chunks reconstruct cleanly into readable receipt lines!
 */
function reconstructReadableLines(runs: PdfTextRun[]): string {
  const withPos = runs.filter((r) => typeof r.y === 'number' && typeof r.x === 'number');
  if (withPos.length < runs.length * 0.5) {
    return runs.map((r) => r.text).join('\n');
  }

  const lines: Array<{ y: number; items: PdfTextRun[] }> = [];
  for (const run of runs) {
    const ry = run.y ?? 0;
    const existing = lines.find((l) => Math.abs(l.y - ry) <= 3.5);
    if (existing) {
      existing.items.push(run);
    } else {
      lines.push({ y: ry, items: [run] });
    }
  }

  // Sort top-to-bottom (higher PDF Y is higher on page), and left-to-right within each line
  lines.sort((a, b) => b.y - a.y);
  return lines
    .map((line) => {
      line.items.sort((a, b) => (a.x ?? 0) - (b.x ?? 0));
      let merged = '';
      for (let i = 0; i < line.items.length; i += 1) {
        const cur = line.items[i];
        if (i > 0) {
          const prev = line.items[i - 1];
          const gap = (cur.x ?? 0) - (prev.x ?? 0);
          // Avoid inserting spaces inside single-character/tightly-packed glyph runs if gap is tiny
          if (gap > 3 || prev.text.length > 1) {
            merged += ' ';
          }
        }
        merged += cur.text;
      }
      return merged.trim();
    })
    .filter((l) => l.length > 0)
    .join('\n');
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

  // Parse all indirect objects & unpack any PDF 1.5+ /ObjStm containers
  const { objects, allObjectBodies, streamCount, flateStreamCount } = await parseAllPdfObjects(
    bytes,
    latin1
  );

  const objectCount = Math.max(objects.size, (latin1.match(/\b\d+\s+\d+\s+obj\b/g) ?? []).length);

  // Count pages accurately (exclude /Type /Pages parent catalog)
  const pageMatches = allObjectBodies.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? [];
  const pageCount = Math.max(pageMatches.length, 0);

  // Page dimensions from /MediaBox [0 0 W H]
  let pageDimensions: { width: number; height: number } | undefined;
  const mediaBoxMatch = allObjectBodies.match(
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

  // Extract /Info metadata (from both raw PDF and unpacked /ObjStm)
  const producer = extractPdfDictString(allObjectBodies, 'Producer');
  const creator = extractPdfDictString(allObjectBodies, 'Creator');
  const author = extractPdfDictString(allObjectBodies, 'Author');
  const title = extractPdfDictString(allObjectBodies, 'Title');
  const creationDateRaw = extractPdfDictString(allObjectBodies, 'CreationDate');
  const modDateRaw = extractPdfDictString(allObjectBodies, 'ModDate');
  const creationDateIso = parsePdfDate(creationDateRaw);
  const modDateIso = parsePdfDate(modDateRaw);

  let dateDeltaSeconds: number | null = null;
  if (creationDateIso && modDateIso) {
    dateDeltaSeconds = Math.round((Date.parse(modDateIso) - Date.parse(creationDateIso)) / 1000);
  }

  // Extract embedded XMP XML metadata
  const xmpCreatorTool = extractXmpTag(allObjectBodies, 'xmp:CreatorTool');
  const xmpProducer = extractXmpTag(allObjectBodies, 'pdf:Producer');
  const xmpModifyDate = extractXmpTag(allObjectBodies, 'xmp:ModifyDate');

  // Check against known PDF editor signatures & DIY/browser print-to-PDF generators
  const matchedEditorSignatures = matchEditorSignatures(
    [producer, creator, author, xmpCreatorTool, xmpProducer],
    PDF_EDITOR_SIGNATURES
  );
  const matchedDiyGeneratorSignatures = matchEditorSignatures(
    [producer, creator, xmpCreatorTool, xmpProducer],
    DIY_OR_BROWSER_PDF_SIGNATURES
  );

  // Resolve all fonts & /ToUnicode CMaps
  const { fontAliasMap, fontDecodersByAlias, fonts } = buildFontDecoders(objects);
  const uniqueFontFamilies = Array.from(new Set(fonts.map(normalizeFontFamily)));

  // Detect duplicate font subsets of the exact same PostScript style name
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
  const annotMatches = allObjectBodies.match(/\/Type\s*\/Annot\b|\/Annots\s*\[/g) ?? [];
  const freeTextMatches =
    allObjectBodies.match(/\/Subtype\s*\/(FreeText|Stamp|Square|Redact|Ink|Widget)\b/g) ?? [];
  const annotationCount = Math.max(annotMatches.length, freeTextMatches.length);
  const freeTextAnnotationCount = freeTextMatches.length;
  const hasAcroForm = /\/AcroForm\b/.test(allObjectBodies);

  // Inspect every content stream (excluding /ObjStm, /XRef, /Metadata, /ToUnicode, /FontFile*)
  const toUnicodeObjNums = new Set<number>();
  const fontFileObjNums = new Set<number>();
  for (const obj of objects.values()) {
    const tu = obj.dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
    if (tu) toUnicodeObjNums.add(Number(tu[1]));
    const ff = obj.dict.match(/\/FontFile[23]?\s+(\d+)\s+\d+\s+R/);
    if (ff) fontFileObjNums.add(Number(ff[1]));
  }

  const textRuns: PdfTextRun[] = [];
  const whiteoutBoxes: WhiteoutBox[] = [];
  let contentStreamIdx = 0;

  for (const obj of objects.values()) {
    if (!obj.streamDecoded || obj.streamDecoded.byteLength === 0) continue;
    if (toUnicodeObjNums.has(obj.objNum) || fontFileObjNums.has(obj.objNum)) continue;
    if (/\/Type\s*\/(ObjStm|XRef|Metadata)\b|\/Subtype\s*\/(Image|XML)\b/.test(obj.dict)) continue;

    const contentText = bytesToLatin1(obj.streamDecoded);
    if (!/\bBT\b/.test(contentText)) continue;

    contentStreamIdx += 1;
    const inspected = inspectContentStream(contentText, contentStreamIdx, fontDecodersByAlias);
    textRuns.push(...inspected.runs);
    whiteoutBoxes.push(...inspected.whiteouts);
  }

  const extractedText = reconstructReadableLines(textRuns);

  const isEncrypted = /\/Encrypt\b/.test(allObjectBodies);

  return {
    pdfVersion,
    byteLength: bytes.byteLength,
    isEncrypted,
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
