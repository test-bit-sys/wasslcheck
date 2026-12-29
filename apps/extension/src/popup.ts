import {
  analyzeReceipt,
  LocalStorageReplayStore,
  type ForensicReport,
  type ImageRgbaData,
} from '@wasslcheck/core';

const replayStore = new LocalStorageReplayStore('wasslcheck:ext-replay:v1');

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function decodeBlobToRgba(blob: Blob): Promise<ImageRgbaData | undefined> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(32, Math.round(bitmap.width * scale));
    const height = Math.max(32, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return { width, height, data: ctx.getImageData(0, 0, width, height).data };
  } catch {
    return undefined;
  }
}

function renderReport(report: ForensicReport): void {
  const container = document.getElementById('ext-result');
  if (!container) return;

  const vClass =
    report.verdict === 'LIKELY_AUTHENTIC'
      ? 'v-ok'
      : report.verdict === 'NEEDS_MANUAL_CHECK'
        ? 'v-warn'
        : 'v-bad';

  container.innerHTML = `
    <div class="verdict ${vClass}">
      <strong>النتيجة: ${report.trustScore}/100 (${esc(report.verdict)})</strong>
      <div style="margin-top:4px;">${esc(report.summary.ar)}</div>
    </div>
    <div class="box">
      ${report.findings
        .slice(0, 6)
        .map(
          (f) => `
        <div class="finding">
          <strong>[${esc(f.severity.toUpperCase())}${f.penalty > 0 ? ` -${f.penalty}` : ''}] ${esc(f.title.ar)}</strong>
          <div class="muted">${esc(f.detail.ar)}</div>
        </div>
      `
        )
        .join('')}
      <div class="muted" style="margin-top:8px;">⚠️ ${esc(report.safetyNotice.ar)}</div>
    </div>
  `;
}

async function inspectBlob(blob: Blob, fileName: string): Promise<void> {
  const ripEl = document.getElementById('merchant-rip') as HTMLInputElement | null;
  const expectedReceiverRip = ripEl?.value.trim() || undefined;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const isImage = blob.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(fileName);
  const rgba = isImage ? await decodeBlobToRgba(blob) : undefined;

  const report = await analyzeReceipt(
    { fileName, mimeType: blob.type, bytes, rgba },
    {
      expectedReceiverRip,
      replayStore,
      recordInReplayStore: true,
      replayLabel: fileName,
    }
  );
  renderReport(report);
}

async function boot(): Promise<void> {
  const ripEl = document.getElementById('merchant-rip') as HTMLInputElement | null;
  if (ripEl) {
    ripEl.value = localStorage.getItem('wasslcheck:ext-merchant-rip') ?? '';
    ripEl.oninput = () => localStorage.setItem('wasslcheck:ext-merchant-rip', ripEl.value);
  }

  const dropEl = document.getElementById('ext-drop');
  const fileEl = document.getElementById('ext-file') as HTMLInputElement | null;

  if (dropEl && fileEl) {
    dropEl.onclick = () => fileEl.click();
    dropEl.ondragover = (e) => e.preventDefault();
    dropEl.ondrop = (e) => {
      e.preventDefault();
      const f = e.dataTransfer?.files?.[0];
      if (f) void inspectBlob(f, f.name);
    };
    fileEl.onchange = () => {
      const f = fileEl.files?.[0];
      if (f) void inspectBlob(f, f.name);
    };
  }

  window.addEventListener('paste', (e: ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) {
          e.preventDefault();
          void inspectBlob(f, f.name || 'whatsapp-screenshot.png');
          break;
        }
      }
    }
  });

  // If opened from right-click context menu with ?src=...
  const srcParam = new URLSearchParams(window.location.search).get('src');
  if (srcParam) {
    const resEl = document.getElementById('ext-result');
    if (resEl) {
      resEl.innerHTML = `<div class="box muted">جاري تحميل الوصل محلياً وفحصه جنائياً...</div>`;
    }
    try {
      const resp = await fetch(srcParam);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      await inspectBlob(blob, 'context-menu-receipt');
    } catch {
      if (resEl) {
        resEl.innerHTML = `<div class="box muted">تعذّر قراءة الصورة مباشرة بسبب حماية الصفحة (CORS/Blob). قم بنسخ الصورة (Copy Image) ثم اضغط <strong>Ctrl+V</strong> هنا للفحص الفوري محلياً!</div>`;
      }
    }
  }
}

void boot();
