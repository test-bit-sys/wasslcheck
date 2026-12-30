import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

/**
 * 100% client-side browser PDF.js text extractor fallback for complex/encrypted/CIDFont BaridiMob PDFs.
 */
export async function extractBrowserPdfText(bytes: Uint8Array): Promise<string | null> {
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(bytes),
      verbosity: 0,
    });
    const doc = await loadingTask.promise;
    const allLines: string[] = [];

    const maxPages = Math.min(doc.numPages, 3);
    for (let p = 1; p <= maxPages; p += 1) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();

      type Item = { str: string; x: number; y: number };
      const items: Item[] = [];
      for (const raw of content.items) {
        if ('str' in raw && typeof raw.str === 'string' && raw.str.trim().length > 0) {
          const tx = Array.isArray(raw.transform) ? raw.transform : [1, 0, 0, 1, 0, 0];
          items.push({ str: raw.str.trim(), x: Number(tx[4]) || 0, y: Number(tx[5]) || 0 });
        }
      }

      const rows: Array<{ y: number; items: Item[] }> = [];
      for (const item of items) {
        const row = rows.find((r) => Math.abs(r.y - item.y) <= 3.5);
        if (row) row.items.push(item);
        else rows.push({ y: item.y, items: [item] });
      }
      rows.sort((a, b) => b.y - a.y);

      for (const row of rows) {
        row.items.sort((a, b) => a.x - b.x);
        allLines.push(row.items.map((it) => it.str).join(' '));
      }
    }

    await loadingTask.destroy();
    const joined = allLines.join('\n').trim();
    return joined.length > 0 ? joined : null;
  } catch {
    return null;
  }
}
