/**
 * 100% client-side, on-demand WebAssembly OCR for WhatsApp / Messenger receipt screenshots.
 * - Adds 0 KB to the initial page bundle.
 * - The user's screenshot NEVER leaves their browser (runs locally inside a WASM worker).
 * - Loaded strictly on explicit user click so offline inspection always works seamlessly.
 */
interface TesseractModule {
  recognize(
    image: Blob | HTMLCanvasElement,
    langs: string,
    options?: { logger?: (m: { status?: string; progress?: number }) => void }
  ): Promise<{ data?: { text?: string } }>;
}

let cachedTesseract: TesseractModule | null = null;

async function loadLocalWasmOcr(): Promise<TesseractModule> {
  if (cachedTesseract) return cachedTesseract;
  const cdnUrl = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js';
  const dynamicImport = new Function('u', 'return import(u)') as (url: string) => Promise<{
    default?: TesseractModule;
    recognize?: TesseractModule['recognize'];
  }>;
  const mod = await dynamicImport(cdnUrl);
  const api = (mod.default ?? mod) as TesseractModule;
  if (typeof api.recognize !== 'function') {
    throw new Error('OCR engine unavailable');
  }
  cachedTesseract = api;
  return api;
}

export async function runLocalScreenshotOcr(
  bytes: Uint8Array,
  mimeType: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  const ocr = await loadLocalWasmOcr();
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes.buffer], { type: mimeType || 'image/png' });
  const result = await ocr.recognize(blob, 'eng+fra', {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });
  return (result.data?.text ?? '').trim();
}
