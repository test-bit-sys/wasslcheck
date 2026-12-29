import { IMAGE_EDITOR_SIGNATURES, matchEditorSignatures } from './profiles.js';
import type { ImageForensicInspection, ImageHeatmap, ImageRgbaData } from './types.js';

export function detectImageFormat(bytes: Uint8Array): 'png' | 'jpeg' | 'webp' | 'unknown' {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  return 'unknown';
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function decodeAsciiSafe(bytes: Uint8Array): string {
  let out = '';
  const limit = Math.min(bytes.length, 65_536);
  for (let i = 0; i < limit; i += 1) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 10 || b === 13 || b === 9) {
      out += String.fromCharCode(b);
    } else {
      out += ' ';
    }
  }
  return out;
}

function inspectPngMetadata(bytes: Uint8Array): {
  width: number | null;
  height: number | null;
  softwareTags: string[];
  hasExif: boolean;
  hasXmp: boolean;
} {
  let width: number | null = null;
  let height: number | null = null;
  const softwareTags: string[] = [];
  let hasExif = false;
  let hasXmp = false;

  let offset = 8; // skip PNG signature
  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > bytes.length) break;

    if (type === 'IHDR' && length >= 8) {
      width = readUint32BE(bytes, dataStart);
      height = readUint32BE(bytes, dataStart + 4);
    } else if (type === 'tEXt' || type === 'iTXt') {
      const raw = decodeAsciiSafe(bytes.subarray(dataStart, dataEnd));
      if (/xmp|adobe:ns:meta/i.test(raw)) hasXmp = true;
      const cleaned = raw.replace(/\s+/g, ' ').trim();
      if (cleaned.length > 0 && cleaned.length < 600) {
        softwareTags.push(cleaned);
      } else if (cleaned.length >= 600) {
        // Extract CreatorTool / Software snippets from large XMP chunk
        const toolMatch = cleaned.match(/(?:CreatorTool|Software|Producer)[^A-Za-z0-9]{1,8}([A-Za-z0-9 ._-]{2,80})/i);
        if (toolMatch) softwareTags.push(toolMatch[0]);
      }
    } else if (type === 'eXIf') {
      hasExif = true;
      const raw = decodeAsciiSafe(bytes.subarray(dataStart, dataEnd));
      const softMatch = raw.match(/(?:Adobe Photoshop|Canva|PicsArt|PixelLab|GIMP|Snapseed|Lightroom|Figma)[A-Za-z0-9 ._-]{0,40}/i);
      if (softMatch) softwareTags.push(softMatch[0].trim());
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // skip CRC
  }

  return { width, height, softwareTags, hasExif, hasXmp };
}

function inspectJpegMetadata(bytes: Uint8Array): {
  width: number | null;
  height: number | null;
  softwareTags: string[];
  hasPhotoshopIrb: boolean;
  hasExif: boolean;
  hasXmp: boolean;
  isProgressiveJpeg: boolean;
  jpegQuantizationTableCount: number;
} {
  let width: number | null = null;
  let height: number | null = null;
  const softwareTags: string[] = [];
  let hasPhotoshopIrb = false;
  let hasExif = false;
  let hasXmp = false;
  let isProgressiveJpeg = false;
  let jpegQuantizationTableCount = 0;

  let offset = 2; // skip SOI (FFD8)
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;

    const marker = bytes[offset];
    offset += 1;

    // Standalone markers without length
    if (marker === 0xd9 || marker === 0xda) {
      break; // EOI or SOS (scan data starts)
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }

    if (offset + 2 > bytes.length) break;
    const segLen = readUint16BE(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.length) break;

    const segData = bytes.subarray(offset + 2, offset + segLen);

    if (marker === 0xc0 || marker === 0xc2) {
      if (marker === 0xc2) isProgressiveJpeg = true;
      if (segData.length >= 5) {
        height = readUint16BE(segData, 1);
        width = readUint16BE(segData, 3);
      }
    } else if (marker === 0xdb) {
      // DQT (Quantization tables)
      jpegQuantizationTableCount += 1;
    } else if (marker === 0xe1) {
      // APP1: EXIF or XMP
      const text = decodeAsciiSafe(segData);
      if (text.startsWith('Exif')) hasExif = true;
      if (/http:\/\/ns\.adobe\.com\/xap|xmpmeta/i.test(text)) hasXmp = true;

      const matches = text.match(
        /(?:Adobe Photoshop|Canva|PicsArt|PixelLab|GIMP|Snapseed|Lightroom|Figma|Paint\.NET|Affinity|Photopea|CapCut|InShot|ibisPaint)[A-Za-z0-9 ._-]{0,40}/gi
      );
      if (matches) {
        for (const m of matches) softwareTags.push(m.trim());
      }
    } else if (marker === 0xed) {
      // APP13: Photoshop IRB / 8BIM
      const text = decodeAsciiSafe(segData);
      if (text.includes('Photoshop') || text.includes('8BIM')) {
        hasPhotoshopIrb = true;
        softwareTags.push('Adobe Photoshop IRB (APP13/8BIM)');
      }
    } else if (marker === 0xfe) {
      // COM comment
      const comment = decodeAsciiSafe(segData).trim();
      if (comment.length > 0 && comment.length < 300) {
        softwareTags.push(`JPEG-Comment: ${comment}`);
      }
    }

    offset += segLen;
  }

  return {
    width,
    height,
    softwareTags: Array.from(new Set(softwareTags)),
    hasPhotoshopIrb,
    hasExif,
    hasXmp,
    isProgressiveJpeg,
    jpegQuantizationTableCount,
  };
}

/**
 * Compute a 64-bit Difference Perceptual Hash (dHash) from RGBA pixels.
 * Resistant to WhatsApp/Messenger compression, minor scaling, and brightness shifts.
 */
export function computeDHashHex(rgba: ImageRgbaData): string {
  const { width, height, data } = rgba;
  const cols = 9;
  const rows = 8;
  const gray = new Float64Array(cols * rows);

  for (let gy = 0; gy < rows; gy += 1) {
    const sy0 = Math.floor((gy * height) / rows);
    const sy1 = Math.max(sy0 + 1, Math.floor(((gy + 1) * height) / rows));
    for (let gx = 0; gx < cols; gx += 1) {
      const sx0 = Math.floor((gx * width) / cols);
      const sx1 = Math.max(sx0 + 1, Math.floor(((gx + 1) * width) / cols));
      let sum = 0;
      let count = 0;
      for (let y = sy0; y < sy1; y += 1) {
        for (let x = sx0; x < sx1; x += 1) {
          const idx = (y * width + x) * 4;
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          sum += lum;
          count += 1;
        }
      }
      gray[gy * cols + gx] = count > 0 ? sum / count : 0;
    }
  }

  let hash = 0n;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const left = gray[y * cols + x];
      const right = gray[y * cols + x + 1];
      hash = (hash << 1n) | (left > right ? 1n : 0n);
    }
  }

  return hash.toString(16).padStart(16, '0');
}

/**
 * Hamming distance between two 64-bit hex dHashes (0 = identical, <= 6 = likely same/recompressed screenshot).
 */
export function dHashHammingDistance(hexA: string, hexB: string): number {
  let xor = BigInt(`0x${hexA}`) ^ BigInt(`0x${hexB}`);
  let dist = 0;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  return dist;
}

/**
 * Pure TypeScript localized pixel-level forensic analyzer:
 *  1. High-pass Laplacian residual energy (approximates ELA / localized recompression noise mismatch).
 *  2. Sharp rectangular patch / cover-up detection (when a forger pastes a solid box over the amount/date).
 *  3. Produces a normalized 0..1 2D heatmap with z-score outlier hotspots for visual overlay.
 */
export function analyzeImagePixels(rgba: ImageRgbaData): {
  heatmap: ImageHeatmap;
  flatPatchCount: number;
  dHashHex: string;
} {
  const { width, height, data } = rgba;
  const dHashHex = computeDHashHex(rgba);

  const gridWidth = Math.min(32, Math.max(8, Math.floor(width / 16)));
  const gridHeight = Math.min(40, Math.max(8, Math.floor(height / 16)));
  const totalCells = gridWidth * gridHeight;

  const residualEnergies = new Float64Array(totalCells);
  const bgVariances = new Float64Array(totalCells);
  const borderSteps = new Float64Array(totalCells);
  const lightChromaRinging = new Float64Array(totalCells);

  // Convert luminance + chroma once
  const lum = new Float32Array(width * height);
  const cb = new Float32Array(width * height);
  const cr = new Float32Array(width * height);
  for (let i = 0, p = 0; p < width * height; p += 1, i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    lum[p] = 0.299 * r + 0.587 * g + 0.114 * b;
    cb[p] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    cr[p] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }

  for (let gy = 0; gy < gridHeight; gy += 1) {
    const y0 = Math.floor((gy * height) / gridHeight);
    const y1 = Math.min(height - 1, Math.floor(((gy + 1) * height) / gridHeight));
    for (let gx = 0; gx < gridWidth; gx += 1) {
      const x0 = Math.floor((gx * width) / gridWidth);
      const x1 = Math.min(width - 1, Math.floor(((gx + 1) * width) / gridWidth));
      const idx = gy * gridWidth + gx;

      let resSum = 0;
      let lightChromaSum = 0;
      let lumSum = 0;
      let lumSqSum = 0;
      let count = 0;
      let zeroDiffPixels = 0;

      for (let y = Math.max(1, y0); y < y1; y += 1) {
        const row = y * width;
        for (let x = Math.max(1, x0); x < x1; x += 1) {
          const p = row + x;
          // Discrete 4-neighbor Laplacian high-pass noise residual
          const lap = Math.abs(
            4 * lum[p] - lum[p - 1] - lum[p + 1] - lum[p - width] - lum[p + width]
          );
          const cLap =
            Math.abs(4 * cb[p] - cb[p - 1] - cb[p + 1] - cb[p - width] - cb[p + width]) +
            Math.abs(4 * cr[p] - cr[p - 1] - cr[p + 1] - cr[p - width] - cr[p + width]);

          resSum += lap;
          // Chroma ringing on bright/neutral pixels (normal crisp UI text has high luminance edges, NOT colorful high-freq ringing on white background!)
          if (lum[p] > 175 && cLap > lap * 0.45) {
            lightChromaSum += cLap;
          }
          if (lap < 0.01 && cLap < 0.01) {
            zeroDiffPixels += 1;
          }
          lumSum += lum[p];
          lumSqSum += lum[p] * lum[p];
          count += 1;
        }
      }

      if (count > 0) {
        const mean = lumSum / count;
        const variance = Math.max(0, lumSqSum / count - mean * mean);
        residualEnergies[idx] = resSum / count;
        lightChromaRinging[idx] = lightChromaSum / count;
        // Store flatness ratio negatively in bgVariances when a cell is unnaturally exact-flat
        bgVariances[idx] = zeroDiffPixels / count > 0.65 ? 0 : variance;
      }

      // Measure border discontinuity (detect pasted boxes with sudden flat boundary shift)
      let edgeSum = 0;
      let edgeCount = 0;
      if (y0 >= 2 && y0 < height - 2) {
        for (let x = x0; x < x1; x += 1) {
          edgeSum += Math.abs(lum[y0 * width + x] - lum[(y0 - 2) * width + x]);
          edgeCount += 1;
        }
      }
      if (x0 >= 2 && x0 < width - 2) {
        for (let y = y0; y < y1; y += 1) {
          edgeSum += Math.abs(lum[y * width + x0] - lum[y * width + (x0 - 2)]);
          edgeCount += 1;
        }
      }
      borderSteps[idx] = edgeCount > 0 ? edgeSum / edgeCount : 0;
    }
  }

  // Discount full-width horizontal chrome/banners (e.g. app header bars)
  const rowChromaMean = new Float64Array(gridHeight);
  for (let gy = 0; gy < gridHeight; gy += 1) {
    let rowSum = 0;
    for (let gx = 0; gx < gridWidth; gx += 1) {
      rowSum += lightChromaRinging[gy * gridWidth + gx];
    }
    rowChromaMean[gy] = rowSum / gridWidth;
  }

  const combined = new Float64Array(totalCells);
  for (let gy = 0; gy < gridHeight; gy += 1) {
    const isFullWidthBanner = rowChromaMean[gy] > 3.5;
    for (let gx = 0; gx < gridWidth; gx += 1) {
      const i = gy * gridWidth + gx;
      const localChromaExcess = isFullWidthBanner
        ? Math.max(0, lightChromaRinging[i] - rowChromaMean[gy])
        : lightChromaRinging[i];
      combined[i] = localChromaExcess * 1.8;
    }
  }

  const sorted = Array.from(combined).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] || 0;
  const absDevs = sorted.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = Math.max(absDevs[Math.floor(absDevs.length / 2)] || 0, 2.0);

  // Compute global background noise median for flat-patch comparison
  const nonZeroVars = Array.from(bgVariances).filter((v) => v > 0).sort((a, b) => a - b);
  const bgMedianVar =
    nonZeroVars.length > totalCells * 0.5
      ? nonZeroVars[Math.floor(nonZeroVars.length * 0.4)] || 0
      : 0;

  const cells: number[] = new Array(totalCells).fill(0);
  const hotspots: ImageHeatmap['hotspots'] = [];
  let maxScore = 0;
  let suspiciousCellCount = 0;
  let flatPatchCount = 0;

  for (let gy = 0; gy < gridHeight; gy += 1) {
    for (let gx = 0; gx < gridWidth; gx += 1) {
      const idx = gy * gridWidth + gx;
      const robustZ = (combined[idx] - median) / (1.4826 * mad);

      let neighborVarAvg = 0;
      let nCount = 0;
      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx >= 0 && nx < gridWidth && ny >= 0 && ny < gridHeight) {
          neighborVarAvg += bgVariances[ny * gridWidth + nx];
          nCount += 1;
        }
      }
      if (nCount > 0) neighborVarAvg /= nCount;

      // Exact zero-noise flat rectangle pasted over a naturally noisy screenshot
      const isFlatCoverPatch =
        bgMedianVar >= 2.0 &&
        bgVariances[idx] === 0 &&
        neighborVarAvg > bgMedianVar * 0.7 &&
        borderSteps[idx] > 2.0;

      if (isFlatCoverPatch) {
        flatPatchCount += 1;
      }

      const rawScore = isFlatCoverPatch
        ? Math.max(0.82, Math.min(1, robustZ / 6))
        : Math.max(0, Math.min(1, (robustZ - 2.0) / 5.0));

      cells[idx] = Number(rawScore.toFixed(3));
      if (rawScore > maxScore) maxScore = rawScore;

      if (robustZ > 3.8 || isFlatCoverPatch) {
        suspiciousCellCount += 1;
        hotspots.push({
          gx,
          gy,
          score: Number(rawScore.toFixed(3)),
          zScore: Number(Math.max(robustZ, isFlatCoverPatch ? 4.5 : 0).toFixed(2)),
          reason: isFlatCoverPatch
            ? 'flat_patch'
            : lightChromaRinging[idx] > 3.5
              ? 'ela_residual'
              : 'edge_discontinuity',
        });
      }
    }
  }

  hotspots.sort((a, b) => b.zScore - a.zScore);

  return {
    heatmap: {
      gridWidth,
      gridHeight,
      cells,
      maxScore: Number(maxScore.toFixed(3)),
      suspiciousCellCount,
      hotspots: hotspots.slice(0, 12),
    },
    flatPatchCount,
    dHashHex,
  };
}

/**
 * Full forensic inspection of an image receipt (PNG / JPEG / WebP).
 */
export function inspectImageForensics(
  bytes: Uint8Array,
  rgba?: ImageRgbaData
): ImageForensicInspection {
  const format = detectImageFormat(bytes);

  let width: number | null = rgba?.width ?? null;
  let height: number | null = rgba?.height ?? null;
  let softwareTags: string[] = [];
  let hasPhotoshopIrb = false;
  let hasExif = false;
  let hasXmp = false;
  let isProgressiveJpeg = false;
  let jpegQuantizationTableCount = 0;

  if (format === 'png') {
    const png = inspectPngMetadata(bytes);
    width = png.width ?? width;
    height = png.height ?? height;
    softwareTags = png.softwareTags;
    hasExif = png.hasExif;
    hasXmp = png.hasXmp;
  } else if (format === 'jpeg') {
    const jpg = inspectJpegMetadata(bytes);
    width = jpg.width ?? width;
    height = jpg.height ?? height;
    softwareTags = jpg.softwareTags;
    hasPhotoshopIrb = jpg.hasPhotoshopIrb;
    hasExif = jpg.hasExif;
    hasXmp = jpg.hasXmp;
    isProgressiveJpeg = jpg.isProgressiveJpeg;
    jpegQuantizationTableCount = jpg.jpegQuantizationTableCount;
  }

  const matchedEditorSignatures = matchEditorSignatures(softwareTags, IMAGE_EDITOR_SIGNATURES);

  let heatmap: ImageHeatmap | null = null;
  let flatPatchCount = 0;
  let dHashHex: string | null = null;

  if (rgba && rgba.width >= 32 && rgba.height >= 32) {
    const pixelReport = analyzeImagePixels(rgba);
    heatmap = pixelReport.heatmap;
    flatPatchCount = pixelReport.flatPatchCount;
    dHashHex = pixelReport.dHashHex;
  }

  return {
    format,
    byteLength: bytes.byteLength,
    width,
    height,
    softwareTags,
    matchedEditorSignatures,
    hasPhotoshopIrb,
    hasExif,
    hasXmp,
    isProgressiveJpeg,
    jpegQuantizationTableCount,
    dHashHex,
    heatmap,
    flatPatchCount,
  };
}
