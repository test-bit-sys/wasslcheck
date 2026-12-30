import {
  analyzeReceipt,
  buildAnonymizedPdfProfile,
  ccpToRip,
  expectedBaridiMobFee,
  getSyntheticFixture,
  LocalStorageReplayStore,
  MemoryReplayStore,
  normalizeDigits,
  validateRibOrRip,
  type ForensicFinding,
  type ForensicReport,
  type ImageHeatmap,
  type ImageRgbaData,
  type Locale,
  type SyntheticFixtureId,
} from '@wasslcheck/core';
import { ICONS } from './icons.js';
import { UI_STRINGS } from './i18n.js';
import {
  BrowserCheckoutSandbox,
  buildSandboxTestReceiptPdf,
  type SandboxCheckoutSession,
} from './checkout-sandbox.js';
import { runLocalScreenshotOcr } from './ocr-browser.js';
import './styles.css';

type TabId = 'inspector' | 'checkout' | 'banking' | 'ledger' | 'guide';

let pdfjsModulePromise: Promise<typeof import('./pdfjs-browser.js')> | null = null;
async function lazyExtractPdfText(bytes: Uint8Array): Promise<string | null> {
  if (!pdfjsModulePromise) {
    pdfjsModulePromise = import('./pdfjs-browser.js');
  }
  const mod = await pdfjsModulePromise;
  return mod.extractBrowserPdfText(bytes);
}

interface LoadedFileState {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  rgba?: ImageRgbaData;
  ocrText?: string;
}

const replayStore = new LocalStorageReplayStore('wasslcheck:replay-ledger:v1');
const savedMerchantRip = loadSavedSetting('wasslcheck:merchant-rip', '00799999000000020091');
const checkoutSandbox = new BrowserCheckoutSandbox(savedMerchantRip, 1000);

const state: {
  locale: Locale;
  theme: 'light' | 'dark';
  tab: TabId;
  expectedRip: string;
  expectedAmount: string;
  recordReplay: boolean;
  ocrText: string;
  loadedFile: LoadedFileState | null;
  report: ForensicReport | null;
  showElaOverlay: boolean;
  elaOpacity: number;
  bankingInput: string;
  feeAmountInput: string;
  toastMessage: string | null;
  activeCheckoutSessionId: string | null;
  checkoutMerchantRipInput: string;
  checkoutAutoLimitInput: string;
  checkoutCustomAmountInput: string;
  checkoutNotifyText: string;
  checkoutSnippetTab: 'link' | 'widget' | 'php' | 'nextjs' | 'telegram' | 'n8n' | 'docker' | 'woocommerce';
  checkoutBusy: boolean;
  ocrBusy: boolean;
  ocrProgress: number;
} = {
  locale: 'ar',
  theme: (loadSavedSetting('wasslcheck:theme', 'light') as 'light' | 'dark') === 'dark' ? 'dark' : 'light',
  tab: 'inspector',
  expectedRip: savedMerchantRip,
  expectedAmount: loadSavedSetting('wasslcheck:expected-amount', ''),
  recordReplay: false,
  ocrText: '',
  loadedFile: null,
  report: null,
  showElaOverlay: true,
  elaOpacity: 0.65,
  bankingInput: '00799999000000020091',
  feeAmountInput: '15000',
  toastMessage: null,
  activeCheckoutSessionId: null,
  checkoutMerchantRipInput: savedMerchantRip,
  checkoutAutoLimitInput: '1000',
  checkoutCustomAmountInput: '4500',
  checkoutNotifyText: '',
  checkoutSnippetTab: 'link',
  checkoutBusy: false,
  ocrBusy: false,
  ocrProgress: 0,
};

function loadSavedSetting(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore private browsing quota errors
  }
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg: string): void {
  state.toastMessage = msg;
  render();
  window.setTimeout(() => {
    if (state.toastMessage === msg) {
      state.toastMessage = null;
      render();
    }
  }, 2400);
}

async function decodeImageFileToRgba(file: Blob): Promise<ImageRgbaData | undefined> {
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(32, Math.round(bitmap.width * scale));
    const height = Math.max(32, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const imgData = ctx.getImageData(0, 0, width, height);
    return { width, height, data: imgData.data };
  } catch {
    return undefined;
  }
}

async function runAnalysis(): Promise<void> {
  if (!state.loadedFile) return;

  const expectedAmtNum =
    state.expectedAmount.trim().length > 0 ? Number(state.expectedAmount) : undefined;

  state.report = await analyzeReceipt(
    {
      fileName: state.loadedFile.fileName,
      mimeType: state.loadedFile.mimeType,
      bytes: state.loadedFile.bytes,
      rgba: state.loadedFile.rgba,
      ocrText: state.ocrText.trim() || state.loadedFile.ocrText,
    },
    {
      expectedReceiverRip: state.expectedRip.trim() || undefined,
      expectedAmountDzd:
        expectedAmtNum !== undefined && Number.isFinite(expectedAmtNum) && expectedAmtNum > 0
          ? expectedAmtNum
          : undefined,
      replayStore,
      recordInReplayStore: state.recordReplay,
      replayLabel: state.loadedFile.fileName,
    }
  );
  render();
}

async function handleFileSelect(file: File): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isImage =
    file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const rgba = isImage ? await decodeImageFileToRgba(file) : undefined;
  state.loadedFile = {
    fileName: file.name || 'pasted-receipt.png',
    mimeType: file.type || (isImage ? 'image/png' : 'application/pdf'),
    bytes,
    rgba,
    ocrText: undefined,
  };
  await runAnalysis();

  // Only lazy-load PDF.js chunk when raw parser missed amount or receiver RIP (e.g. encrypted/CIDFont BaridiMob PDFs)
  if (
    isPdf &&
    state.report &&
    (state.report.extractedFields.amountDzd === null || !state.report.extractedFields.receiverRip)
  ) {
    const pdfFallbackText = await lazyExtractPdfText(bytes);
    if (pdfFallbackText && state.loadedFile) {
      state.loadedFile.ocrText = pdfFallbackText;
      await runAnalysis();
    }
  }
}

async function loadSyntheticDemo(id: SyntheticFixtureId): Promise<void> {
  const fixture = getSyntheticFixture(id);
  state.expectedRip = fixture.expectedReceiverRip;
  state.expectedAmount = fixture.expectedAmountDzd ? String(fixture.expectedAmountDzd) : '';
  state.ocrText = fixture.ocrText ?? '';
  state.loadedFile = {
    fileName: fixture.fileName,
    mimeType: fixture.mimeType,
    bytes: fixture.bytes,
    rgba: fixture.rgba,
    ocrText: fixture.ocrText,
  };
  await runAnalysis();
}

async function simulateReplayAttackDemo(): Promise<void> {
  const demoStore = new MemoryReplayStore();
  const fixture = getSyntheticFixture('baridimob-genuine-pdf');
  state.expectedRip = fixture.expectedReceiverRip;
  state.expectedAmount = String(fixture.expectedAmountDzd);
  state.ocrText = '';
  state.loadedFile = {
    fileName: fixture.fileName,
    mimeType: fixture.mimeType,
    bytes: fixture.bytes,
  };

  await analyzeReceipt(
    { fileName: 'order_101_receipt.pdf', mimeType: fixture.mimeType, bytes: fixture.bytes },
    {
      expectedReceiverRip: fixture.expectedReceiverRip,
      expectedAmountDzd: fixture.expectedAmountDzd,
      replayStore: demoStore,
      recordInReplayStore: true,
      replayLabel: 'Order #101',
      now: new Date(Date.now() - 2 * 3600_000),
    }
  );

  state.report = await analyzeReceipt(
    { fileName: 'order_108_reused_receipt.pdf', mimeType: fixture.mimeType, bytes: fixture.bytes },
    {
      expectedReceiverRip: fixture.expectedReceiverRip,
      expectedAmountDzd: fixture.expectedAmountDzd,
      replayStore: demoStore,
      recordInReplayStore: true,
      replayLabel: 'Order #108',
    }
  );
  render();
}

function resetInspector(): void {
  state.loadedFile = null;
  state.report = null;
  state.ocrText = '';
  render();
}

function downloadJson(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function drawElaCanvas(): void {
  const canvas = document.getElementById('ela-canvas') as HTMLCanvasElement | null;
  if (!canvas || !state.loadedFile?.rgba || !state.report?.imageInspection?.heatmap) return;

  const { width, height, data } = state.loadedFile.rgba;
  const heatmap: ImageHeatmap = state.report.imageInspection.heatmap;

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const imgData = new ImageData(new Uint8ClampedArray(data), width, height);
  ctx.putImageData(imgData, 0, 0);

  if (!state.showElaOverlay) return;

  const cellW = width / heatmap.gridWidth;
  const cellH = height / heatmap.gridHeight;

  ctx.save();
  for (let gy = 0; gy < heatmap.gridHeight; gy += 1) {
    for (let gx = 0; gx < heatmap.gridWidth; gx += 1) {
      const score = heatmap.cells[gy * heatmap.gridWidth + gx];
      if (score <= 0.08) continue;

      const alpha = Math.min(0.88, score * state.elaOpacity);
      const r = 230;
      const g = Math.round(Math.max(24, 190 * (1 - score)));
      const b = Math.round(28 * (1 - score));
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.fillRect(gx * cellW, gy * cellH, Math.ceil(cellW), Math.ceil(cellH));

      if (score >= 0.72) {
        ctx.strokeStyle = `rgba(200, 30, 30, ${Math.min(1, state.elaOpacity + 0.2)})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(gx * cellW + 0.5, gy * cellH + 0.5, cellW - 1, cellH - 1);
      }
    }
  }
  ctx.restore();
}

function findingIconSvg(sev: ForensicFinding['severity']): string {
  if (sev === 'critical' || sev === 'high') return ICONS.alertCircle;
  if (sev === 'medium' || sev === 'low') return ICONS.alertTriangle;
  if (sev === 'pass') return ICONS.checkCircle;
  return ICONS.infoCircle;
}

function renderEntryView(): string {
  const t = UI_STRINGS[state.locale];
  return `
    <section class="entry-shell">
      <div class="entry-header">
        <h1>${esc(t.entryTitle)}</h1>
        <p>${esc(t.entrySubtitle)}</p>
      </div>

      <div class="dropzone-card" id="dropzone" role="button" tabindex="0">
        <div class="dropzone-icon-box">${ICONS.uploadReceipt}</div>
        <div>
          <h2>${esc(t.dropTitle)}</h2>
          <p>${esc(t.dropSubtitle)}</p>
        </div>
        <input type="file" id="file-input" accept=".pdf,image/png,image/jpeg,image/webp" hidden />
        <button type="button" class="btn btn-primary" id="btn-pick-file">${esc(t.dropButton)}</button>
      </div>

      <div class="merchant-bar">
        <div class="merchant-grid">
          <div class="field">
            <label for="input-expected-rip">${esc(t.expectedRipLabel)}</label>
            <input type="text" id="input-expected-rip" class="mono" value="${esc(state.expectedRip)}" placeholder="${esc(t.expectedRipPlaceholder)}" />
          </div>
          <div class="field">
            <label for="input-expected-amount">${esc(t.expectedAmountLabel)}</label>
            <input type="number" id="input-expected-amount" class="mono" value="${esc(state.expectedAmount)}" placeholder="${esc(t.expectedAmountPlaceholder)}" />
          </div>
        </div>

        <div class="merchant-options">
          <label class="check-toggle">
            <input type="checkbox" id="chk-record-replay" ${state.recordReplay ? 'checked' : ''} />
            <span>${esc(t.recordReplayLabel)}</span>
          </label>
          <details style="font-size:0.78rem; color:var(--text-secondary);">
            <summary style="cursor:pointer;">${esc(t.ocrOptionalLabel)}</summary>
            <textarea id="input-ocr-text" rows="2" style="margin-top:8px; min-width:260px;" placeholder="${esc(t.ocrPlaceholder)}">${esc(state.ocrText)}</textarea>
          </details>
        </div>
      </div>

      <div class="samples-strip">
        <span class="samples-label">${esc(t.samplesHeading)}</span>
        <div class="sample-pills">
          <button type="button" class="sample-pill" data-demo-id="baridimob-genuine-pdf"><span class="dot dot-ok"></span>${esc(t.sampleCleanBaridi)}</button>
          <button type="button" class="sample-pill" data-demo-id="satim-genuine-pdf"><span class="dot dot-ok"></span>${esc(t.sampleCleanSatim)}</button>
          <button type="button" class="sample-pill pill-danger" data-demo-id="baridimob-subtle-number-edit-pdf"><span class="dot dot-danger"></span>${esc(t.sampleSubtleEdit)}</button>
          <button type="button" class="sample-pill pill-danger" data-demo-id="baridimob-forged-ilovepdf"><span class="dot dot-danger"></span>${esc(t.sampleForgedPdf)}</button>
          <button type="button" class="sample-pill pill-danger" data-demo-id="baridimob-invalid-rip-pdf"><span class="dot dot-danger"></span>${esc(t.sampleBadRip)}</button>
          <button type="button" class="sample-pill pill-danger" data-demo-id="screenshot-tampered-photoshop-png"><span class="dot dot-danger"></span>${esc(t.sampleTamperedPng)}</button>
          <button type="button" class="sample-pill pill-danger" id="btn-demo-replay"><span class="dot dot-danger"></span>${esc(t.sampleReplay)}</button>
        </div>
      </div>

      <div class="trust-strip">
        <span class="trust-item">${ICONS.fileSearch}<span>${esc(t.trust1)}</span></span>
        <span class="trust-item">${ICONS.calculator}<span>${esc(t.trust2)}</span></span>
        <span class="trust-item">${ICONS.lock}<span>${esc(t.trust3)}</span></span>
      </div>
    </section>
  `;
}

function renderDossierView(report: ForensicReport): string {
  const t = UI_STRINGS[state.locale];
  const f = report.extractedFields;
  const pdf = report.pdfInspection;
  const img = report.imageInspection;

  const isOk = report.verdict === 'LIKELY_AUTHENTIC';
  const isWarn = report.verdict === 'NEEDS_MANUAL_CHECK';
  const scoreClass = isOk ? 'score-ok' : isWarn ? 'score-warn' : 'score-danger';
  const cardBorder = isOk ? 'border-ok' : isWarn ? 'border-warn' : 'border-danger';
  const pillClass = isOk ? 'pill-ok' : isWarn ? 'pill-warn' : 'pill-bad';
  const meterColor = isOk
    ? 'var(--brand-primary)'
    : isWarn
      ? 'var(--status-warn)'
      : 'var(--status-danger)';
  const meterWidth = Math.max(report.trustScore, 4);

  const issueCount = report.findings.filter((x) => x.penalty > 0).length;
  const passCount = report.findings.filter((x) => x.severity === 'pass').length;

  const feeFlagged = report.findings.some((x) => x.code === 'BARIDIMOB_FEE_MISMATCH');
  const ripFlagged = report.findings.some(
    (x) => x.code === 'INVALID_RIP_CHECKSUM' || x.code === 'MERCHANT_RIP_MISMATCH'
  );

  const slipRows: Array<{ label: string; value: string; mono?: boolean; tone?: string }> = [
    {
      label: state.locale === 'ar' ? 'المبلغ المصرح به' : state.locale === 'fr' ? 'Montant déclaré' : 'Declared Amount',
      value: f.amountDzd !== null ? `${f.amountDzd.toLocaleString('en-US', { minimumFractionDigits: 2 })} DZD` : '—',
      mono: true,
    },
    {
      label: state.locale === 'ar' ? 'عمولة التحويل' : state.locale === 'fr' ? 'Commission' : 'Transfer Fee',
      value: f.feeDzd !== null ? `${f.feeDzd.toFixed(2)} DZD` : '—',
      mono: true,
      tone: feeFlagged ? 'var(--status-danger)' : undefined,
    },
    {
      label: state.locale === 'ar' ? 'توقيت العملية' : state.locale === 'fr' ? 'Horodatage' : 'Timestamp',
      value: f.timestampRaw ?? '—',
      mono: true,
    },
    {
      label: state.locale === 'ar' ? 'رقم المرجع / العملية' : state.locale === 'fr' ? 'ID Transaction' : 'Transaction ID',
      value: f.transactionId ?? '—',
      mono: true,
    },
    ...(f.orderNumber
      ? [{ label: 'SATIM Order #', value: f.orderNumber, mono: true }]
      : []),
    ...(f.authCode
      ? [{ label: 'SATIM Auth Code', value: f.authCode, mono: true }]
      : []),
    {
      label: state.locale === 'ar' ? 'RIP المستلم' : state.locale === 'fr' ? 'RIP Destinataire' : 'Receiver RIP',
      value: f.receiverRip ?? f.maskedAccounts[0] ?? '—',
      mono: true,
      tone: ripFlagged ? 'var(--status-danger)' : f.receiverRip ? 'var(--brand-primary)' : undefined,
    },
    {
      label: state.locale === 'ar' ? 'RIP المرسل' : state.locale === 'fr' ? 'RIP Expéditeur' : 'Sender RIP',
      value: f.senderRip ?? '—',
      mono: true,
    },
  ];

  const pdfXrayCard = pdf
    ? `
      <div class="surface-card">
        <div class="card-head">
          <h3>${esc(t.pdfXrayTitle)}</h3>
          <span class="mono" style="font-size:0.74rem; color:var(--text-muted);">PDF ${esc(pdf.pdfVersion ?? '?')} • ${pdf.objectCount} objs</span>
        </div>
        <div class="xray-grid">
          <div class="xray-cell ${pdf.matchedEditorSignatures.length ? 'flagged' : ''}">
            <small>/Producer</small>
            <strong>${esc(pdf.producer ?? '—')}</strong>
          </div>
          <div class="xray-cell ${pdf.matchedEditorSignatures.length ? 'flagged' : ''}">
            <small>/Creator</small>
            <strong>${esc(pdf.creator ?? '—')}</strong>
          </div>
          <div class="xray-cell ${pdf.hasIncrementalUpdates ? 'flagged' : ''}">
            <small>%%EOF Revisions</small>
            <strong>${pdf.eofCount}</strong>
          </div>
          <div class="xray-cell ${pdf.whiteoutBoxes.length > 0 ? 'flagged' : ''}">
            <small>Whiteout Boxes</small>
            <strong>${pdf.whiteoutBoxes.length}</strong>
          </div>
          <div class="xray-cell ${pdf.annotationCount > 0 ? 'flagged' : ''}">
            <small>Annotations / FreeText</small>
            <strong>${pdf.annotationCount} (${pdf.freeTextAnnotationCount})</strong>
          </div>
          <div class="xray-cell ${pdf.uniqueFontFamilies.length > 4 ? 'flagged' : ''}">
            <small>Font Families (${pdf.uniqueFontFamilies.length})</small>
            <strong>${esc(pdf.uniqueFontFamilies.join(', ') || '—')}</strong>
          </div>
          <div class="xray-cell">
            <small>CreationDate</small>
            <strong>${esc(pdf.creationDateIso?.slice(0, 19).replace('T', ' ') ?? '—')}</strong>
          </div>
          <div class="xray-cell ${pdf.dateDeltaSeconds && Math.abs(pdf.dateDeltaSeconds) > 120 ? 'flagged' : ''}">
            <small>ModDate (Δ ${pdf.dateDeltaSeconds ?? 0}s)</small>
            <strong>${esc(pdf.modDateIso?.slice(0, 19).replace('T', ' ') ?? '—')}</strong>
          </div>
          <div class="xray-cell">
            <small>Encryption / Streams</small>
            <strong>${pdf.isEncrypted ? 'Encrypted (Empty PW)' : 'Unencrypted'}</strong>
          </div>
        </div>
        ${
          (pdf.extractedText || state.loadedFile?.ocrText)
            ? `
          <details class="xray-text-details">
            <summary>${esc(t.extractedTextToggle)}</summary>
            <pre class="xray-text-pre">${esc(pdf.extractedText || state.loadedFile?.ocrText || '')}</pre>
          </details>
        `
            : ''
        }
      </div>
    `
    : '';

  const imageElaCard =
    img && state.loadedFile?.rgba
      ? `
      <div class="surface-card">
        <div class="card-head">
          <h3>${esc(t.imageElaTitle)}</h3>
          <span class="mono" style="font-size:0.74rem; color:var(--text-muted);">dHash: ${esc(img.dHashHex ?? '—')}</span>
        </div>
        <div class="ela-toolbar">
          <label class="check-toggle">
            <input type="checkbox" id="chk-ela-overlay" ${state.showElaOverlay ? 'checked' : ''} />
            <span>${esc(t.elaOverlayToggle)}</span>
          </label>
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <label style="display:inline-flex; align-items:center; gap:8px;">
              <span>${esc(t.elaOpacityLabel)}</span>
              <input type="range" id="range-ela-opacity" min="0.15" max="0.95" step="0.05" value="${state.elaOpacity}" />
            </label>
            <button type="button" class="btn btn-xs" id="btn-run-local-ocr" ${state.ocrBusy ? 'disabled' : ''}>
              ${ICONS.fileSearch}<span>${
                state.ocrBusy
                  ? state.locale === 'ar'
                    ? `جارٍ القراءة (${state.ocrProgress}%)...`
                    : `Reading OCR (${state.ocrProgress}%)...`
                  : state.locale === 'ar'
                    ? 'قراءة النص تلقائياً (OCR محلي)'
                    : state.locale === 'fr'
                      ? 'Extraire le texte (OCR local)'
                      : 'Auto-Read Text (Local OCR)'
              }</span>
            </button>
          </div>
        </div>
        <div class="ela-stage">
          <canvas id="ela-canvas"></canvas>
        </div>
        <div class="xray-grid">
          <div class="xray-cell">
            <small>Format &amp; Resolution</small>
            <strong>${img.format.toUpperCase()} • ${img.width ?? '?'}×${img.height ?? '?'}</strong>
          </div>
          <div class="xray-cell ${img.matchedEditorSignatures.length ? 'flagged' : ''}">
            <small>Editor Metadata</small>
            <strong>${esc(img.matchedEditorSignatures.join(', ') || 'None')}</strong>
          </div>
          <div class="xray-cell ${(img.heatmap?.suspiciousCellCount ?? 0) >= 4 ? 'flagged' : ''}">
            <small>ELA Hotspots</small>
            <strong>${img.heatmap?.suspiciousCellCount ?? 0} cells</strong>
          </div>
          <div class="xray-cell ${img.flatPatchCount >= 2 ? 'flagged' : ''}">
            <small>Flat Cover Patches</small>
            <strong>${img.flatPatchCount}</strong>
          </div>
        </div>
      </div>
    `
      : '';

  return `
    <div class="dossier-toolbar">
      <div class="file-meta-chip">
        ${ICONS.file}
        <strong class="mono">${esc(report.fileName)}</strong>
        <span>•</span>
        <span class="mono">${report.fileType.toUpperCase()}${pdf?.pdfVersion ? ` ${pdf.pdfVersion}` : ''}</span>
        <span>•</span>
        <span class="mono">SHA-256: ${esc(report.fileSha256.slice(0, 14))}…</span>
      </div>

      <div class="toolbar-actions">
        ${
          pdf
            ? `<button type="button" class="btn" id="btn-export-profile">${ICONS.download}<span>${esc(t.exportProfileBtn)}</span></button>`
            : ''
        }
        <button type="button" class="btn" id="btn-download-json">${ICONS.download}<span>${esc(t.exportJsonBtn)}</span></button>
        <button type="button" class="btn btn-primary" id="btn-new-scan">${ICONS.refresh}<span>${esc(t.newScanBtn)}</span></button>
      </div>
    </div>

    <div class="dossier-grid">
      <aside class="dossier-rail">
        <div class="surface-card ${cardBorder}">
          <div class="score-header">
            <div class="score-figure">
              <strong class="mono ${scoreClass}">${report.trustScore}</strong>
              <span class="mono">/ 100</span>
            </div>
            <span class="status-pill ${pillClass}">${esc(t.verdictLabels[report.verdict])}</span>
          </div>

          <div class="score-meter">
            <div class="score-meter-fill" style="width:${meterWidth}%; background:${meterColor};"></div>
          </div>

          <p class="verdict-summary">${esc(report.summary[state.locale])}</p>
          <div class="safety-strip">${esc(report.safetyNotice[state.locale])}</div>
        </div>

        <div class="surface-card">
          <div class="card-head">
            <h3>${esc(t.receiptSlipTitle)}</h3>
            <span class="mono" style="font-size:0.74rem; font-weight:600; color:var(--brand-primary);">${esc(f.issuer.toUpperCase())}</span>
          </div>
          <div class="ledger-rows">
            ${slipRows
              .map(
                (row) => `
              <div class="ledger-row">
                <span class="row-label">${esc(row.label)}</span>
                <strong class="row-val ${row.mono ? 'mono' : ''}" ${row.tone ? `style="color:${row.tone};"` : ''}>${esc(row.value)}</strong>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="surface-card">
          <details>
            <summary style="cursor:pointer; font-size:0.84rem; font-weight:600; display:flex; align-items:center; gap:7px;">
              ${ICONS.sliders}<span>${esc(t.merchantQuickTitle)}</span>
            </summary>
            <div style="display:flex; flex-direction:column; gap:10px; margin-top:12px;">
              <div class="field">
                <label for="input-expected-rip">${esc(t.expectedRipLabel)}</label>
                <input type="text" id="input-expected-rip" class="mono" value="${esc(state.expectedRip)}" />
              </div>
              <div class="field">
                <label for="input-expected-amount">${esc(t.expectedAmountLabel)}</label>
                <input type="number" id="input-expected-amount" class="mono" value="${esc(state.expectedAmount)}" />
              </div>
              <label class="check-toggle">
                <input type="checkbox" id="chk-record-replay" ${state.recordReplay ? 'checked' : ''} />
                <span>${esc(t.recordReplayLabel)}</span>
              </label>
              <button type="button" class="btn btn-primary" id="btn-reanalyze">${esc(t.reanalyzeBtn)}</button>
            </div>
          </details>
        </div>
      </aside>

      <div class="dossier-main">
        <div class="surface-card">
          <div class="card-head">
            <h3>${esc(t.findingsTitle)}</h3>
            <span class="status-pill ${issueCount > 0 ? 'pill-bad' : 'pill-ok'}">
              ${issueCount} ${state.locale === 'ar' ? 'ملاحظات' : state.locale === 'fr' ? 'alertes' : 'alerts'} • ${passCount} ${esc(t.passLabel)}
            </span>
          </div>

          <div class="finding-list">
            ${report.findings
              .map((item) => {
                const chipClass =
                  item.penalty > 0
                    ? item.severity === 'critical' || item.severity === 'high'
                      ? 'pill-bad'
                      : 'pill-warn'
                    : item.severity === 'pass'
                      ? 'pill-ok'
                      : 'pill-info';
                const chipText =
                  item.penalty > 0
                    ? `-${item.penalty}`
                    : item.severity === 'pass'
                      ? t.passLabel
                      : 'INFO';

                return `
                <div class="finding-row">
                  <span class="finding-icon sev-${item.severity}">${findingIconSvg(item.severity)}</span>
                  <div class="finding-body">
                    <strong>${esc(item.title[state.locale])}</strong>
                    <p>${esc(item.detail[state.locale])}</p>
                  </div>
                  <span class="penalty-chip ${chipClass} ${item.penalty > 0 ? 'mono' : ''}">${esc(chipText)}</span>
                </div>
              `;
              })
              .join('')}
          </div>
        </div>

        ${imageElaCard}
        ${pdfXrayCard}
      </div>
    </div>
  `;
}

function renderBankingTab(): string {
  const t = UI_STRINGS[state.locale];
  const digits = normalizeDigits(state.bankingInput);
  let accountResultHtml = '';

  if (digits.length > 0 && digits.length <= 10) {
    const conv = ccpToRip(digits);
    accountResultHtml = `
      <div class="status-banner ok">
        <span>${state.locale === 'ar' ? 'تم توليد رقم RIP الرسمي — بريد الجزائر' : 'Algérie Poste RIP Generated'}</span>
        <span class="mono">MOD-97 VALID</span>
      </div>
      <div class="ledger-rows">
        <div class="ledger-row"><span class="row-label">CCP</span><strong class="row-val mono">${esc(conv.ccpNormalized)} / Clé ${esc(conv.ccpKey)}</strong></div>
        <div class="ledger-row"><span class="row-label">RIP (20 digits)</span><strong class="row-val mono" style="color:var(--brand-primary);">${esc(conv.rip)}</strong></div>
        <div class="ledger-row"><span class="row-label">RIP Check Key</span><strong class="row-val mono">${esc(conv.ripKey)}</strong></div>
      </div>
      <div style="margin-top:14px;">
        <button type="button" class="btn" id="btn-copy-rip" data-copy="${esc(conv.rip)}">${ICONS.copy}<span>${esc(t.copyBtn)}</span></button>
      </div>
    `;
  } else if (digits.length > 10) {
    const v = validateRibOrRip(digits);
    accountResultHtml = `
      <div class="status-banner ${v.valid ? 'ok' : 'bad'}">
        <span>${
          v.valid
            ? state.locale === 'ar'
              ? `رقم RIP/RIB صحيح — ${v.bankName}`
              : `Valid RIP/RIB — ${v.bankName}`
            : state.locale === 'ar'
              ? 'مفتاح التحقق غير صالح رياضياً (Mod 97)'
              : 'Invalid Modulo 97 Checksum'
        }</span>
        <span class="mono">${v.valid ? 'MOD-97 VALID' : 'INVALID KEY'}</span>
      </div>
      <div class="ledger-rows">
        <div class="ledger-row"><span class="row-label">${state.locale === 'ar' ? 'المؤسسة المالية' : 'Institution'}</span><strong class="row-val mono">${esc(v.bankCode)} — ${esc(v.bankName)}</strong></div>
        <div class="ledger-row"><span class="row-label">${state.locale === 'ar' ? 'الحساب / CCP' : 'Account / CCP'}</span><strong class="row-val mono">${esc(v.ccpAccount)}${v.ccpKey ? ` / Clé ${esc(v.ccpKey)}` : ''}</strong></div>
        <div class="ledger-row"><span class="row-label">${state.locale === 'ar' ? 'مفتاح التحقق (المكتوب / الصحيح)' : 'Provided / Expected Key'}</span><strong class="row-val mono" style="color:${v.valid ? 'var(--brand-primary)' : 'var(--status-danger)'};">${esc(v.providedRipKey)} / ${esc(v.expectedRipKey)}</strong></div>
      </div>
    `;
  }

  const feeAmt = Number(state.feeAmountInput);
  const feeInfo = Number.isFinite(feeAmt) && feeAmt > 0 ? expectedBaridiMobFee(feeAmt) : null;

  const brackets: Array<{ range: string; min: number; max: number; fee: number }> = [
    { range: '500 – 10,000 DZD', min: 500, max: 10000, fee: 12 },
    { range: '10,001 – 20,000 DZD', min: 10001, max: 20000, fee: 15 },
    { range: '20,001 – 30,000 DZD', min: 20001, max: 30000, fee: 18 },
    { range: '30,001 – 40,000 DZD', min: 30001, max: 40000, fee: 21 },
    { range: '40,001 – 200,000 DZD', min: 40001, max: 200000, fee: 24 },
  ];

  return `
    <div class="page-head">
      <h1>${esc(t.bankingTitle)}</h1>
      <p>${esc(t.bankingSubtitle)}</p>
    </div>

    <div class="two-col-equal">
      <div class="surface-card">
        <div class="card-head"><h3>${esc(t.ripCardTitle)}</h3></div>
        <div class="field">
          <label for="input-banking-acct">${esc(t.ccpInputLabel)}</label>
          <input type="text" id="input-banking-acct" class="mono" value="${esc(state.bankingInput)}" placeholder="${esc(t.ccpInputPlaceholder)}" />
        </div>
        ${accountResultHtml}
      </div>

      <div class="surface-card">
        <div class="card-head"><h3>${esc(t.feeCardTitle)}</h3></div>
        <div class="field">
          <label for="input-fee-amount">${esc(t.feeInputLabel)}</label>
          <input type="number" id="input-fee-amount" class="mono" value="${esc(state.feeAmountInput)}" />
        </div>

        ${
          feeInfo
            ? `
          <div class="fee-preview-box">
            <span class="mono" style="font-size:1rem; font-weight:700;">${feeAmt.toLocaleString('en-US')} DZD</span>
            <span style="font-size:0.86rem; font-weight:600; color:${feeAmt > 200000 || feeAmt < 500 ? 'var(--status-danger)' : 'var(--brand-primary)'};">
              ${
                feeAmt > 200000
                  ? state.locale === 'ar'
                    ? 'يتجاوز السقف اليومي (200,000 دج)'
                    : 'Exceeds 200,000 DZD ceiling'
                  : feeAmt < 500
                    ? state.locale === 'ar'
                      ? 'أقل من الحد الأدنى (500 دج)'
                      : 'Below 500 DZD min'
                    : `${state.locale === 'ar' ? 'العمولة الرسمية' : 'Official Fee'}: ${feeInfo.feeDzd} DZD`
              }
            </span>
          </div>
        `
            : ''
        }

        <table class="fee-table">
          <thead>
            <tr>
              <th>${state.locale === 'ar' ? 'شريحة المبلغ' : 'Amount Bracket'}</th>
              <th>${state.locale === 'ar' ? 'العمولة' : 'Commission'}</th>
            </tr>
          </thead>
          <tbody>
            ${brackets
              .map((b) => {
                const active = feeInfo && feeAmt >= b.min && feeAmt <= b.max;
                return `<tr class="${active ? 'active-row' : ''}"><td class="mono">${b.range}</td><td class="mono"><strong>${b.fee} DZD</strong></td></tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderLedgerTab(): string {
  const t = UI_STRINGS[state.locale];
  const records = replayStore.getAll();

  return `
    <div class="page-head" style="display:flex; flex-wrap:wrap; align-items:flex-end; justify-content:space-between; gap:12px;">
      <div>
        <h1>${esc(t.ledgerTitle)} (${records.length})</h1>
        <p>${esc(t.ledgerSubtitle)}</p>
      </div>
      <div class="toolbar-actions">
        <button type="button" class="btn" id="btn-ledger-export">${ICONS.download}<span>${esc(t.ledgerExportBtn)}</span></button>
        <button type="button" class="btn btn-danger-ghost" id="btn-ledger-clear">${ICONS.trash}<span>${esc(t.ledgerClearBtn)}</span></button>
      </div>
    </div>

    <div class="surface-card">
      ${
        records.length === 0
          ? `<div style="padding:36px 16px; text-align:center; color:var(--text-muted); font-size:0.88rem;">${esc(t.ledgerEmpty)}</div>`
          : `
        <div style="overflow-x:auto;">
          <table class="fee-table">
            <thead>
              <tr>
                <th>Salted SHA-256</th>
                <th>Visual dHash</th>
                <th>Issuer</th>
                <th>Seen</th>
                <th>First Seen</th>
                <th>Label</th>
              </tr>
            </thead>
            <tbody>
              ${records
                .map(
                  (r) => `
                <tr>
                  <td class="mono">${esc(r.hash.slice(0, 20))}…</td>
                  <td class="mono">${esc(r.dHashHex ?? '—')}</td>
                  <td class="mono">${esc(r.issuer.toUpperCase())}</td>
                  <td class="mono"><strong>${r.seenCount}×</strong></td>
                  <td class="mono">${esc(r.firstSeenIso.slice(0, 19).replace('T', ' '))}</td>
                  <td>${esc(r.label ?? '—')}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
      }
    </div>
  `;
}

function renderGuideTab(): string {
  const t = UI_STRINGS[state.locale];
  return `
    <div class="page-head">
      <h1>${esc(t.guideTitle)}</h1>
      <p>${esc(t.guideSubtitle)}</p>
    </div>

    <div class="guide-grid">
      <div class="guide-step">
        <span class="guide-step-num">01 / PDF</span>
        <h4>${state.locale === 'ar' ? 'التحليل الجنائي للبايتات الخام' : 'Raw PDF Structural Forensics'}</h4>
        <p>${state.locale === 'ar' ? 'فحص /Producer وXMP، تعدد مراجعات %%EOF، مربعات التغطية البيضاء، وحقن الخطوط الغريبة في خانة المبلغ.' : 'Inspects /Producer & XMP packets, multiple %%EOF revisions, whiteout cover boxes, and rogue injected fonts.'}</p>
      </div>
      <div class="guide-step">
        <span class="guide-step-num">02 / BANKING</span>
        <h4>${state.locale === 'ar' ? 'الرياضيات المصرفية الجزائرية' : 'Algerian Banking Math'}</h4>
        <p>${state.locale === 'ar' ? 'تدقيق مفاتيح RIP/RIB وفق بنك الجزائر (Mod 97)، ومطابقة عمولة BaridiMob (12–24 دج) وسقف 200,000 دج.' : 'Validates Bank of Algeria Mod-97 RIP/RIB check keys, BaridiMob progressive commissions (12–24 DZD), and ceilings.'}</p>
      </div>
      <div class="guide-step">
        <span class="guide-step-num">03 / ELA</span>
        <h4>${state.locale === 'ar' ? 'الخريطة الحرارية للقطات الشاشة' : 'Screenshot ELA Heatmap'}</h4>
        <p>${state.locale === 'ar' ? 'كشف بصمات Photoshop APP13 وPNG tEXt وتحديد رقع التغطية المسطحة وتفاوت ضوضاء البكسلات.' : 'Detects Photoshop APP13/tEXt metadata, flat cover-up patches, and localized pixel residual outliers.'}</p>
      </div>
      <div class="guide-step">
        <span class="guide-step-num">04 / REPLAY</span>
        <h4>${state.locale === 'ar' ? 'سجل منع التكرار (Zero PII)' : 'Zero-PII Replay Guard'}</h4>
        <p>${state.locale === 'ar' ? 'بصمات SHA-256 مشفّرة وبصمة dHash بصرية لاكتشاف نفس الوصل الحقيقي عند إرساله في طلبية ثانية.' : 'Combines salted SHA-256 hashes with 64-bit dHash perceptual matching to catch reused genuine receipts.'}</p>
      </div>
    </div>

    <div class="surface-card">
      <div class="card-head">
        <h3>${state.locale === 'ar' ? 'إضافة Chrome / Edge لـ WhatsApp Web وMessenger' : 'Chrome / Edge Extension & CLI'}</h3>
      </div>
      <p style="margin:0 0 10px; font-size:0.86rem; color:var(--text-secondary);">
        ${
          state.locale === 'ar'
            ? 'لتحميل الإضافة محلياً: افتح chrome://extensions ← فعّل Developer mode ← اضغط Load unpacked واختر المجلد apps/extension/dist.'
            : 'Open chrome://extensions, enable Developer mode, click Load unpacked, and select apps/extension/dist.'
        }
      </p>
      <pre class="cli-block"># Inspect a receipt PDF from CLI or merchant bot (exit code 0 = clean, 2 = suspicious/forged)
npm run cli -- inspect ./receipt.pdf --expected-rip 00799999000000020091 --expected-amount 15000 --replay-db ./seen.json --record

# Validate RIP / convert CCP & check BaridiMob fee
npm run cli -- rip 200 --amount 15000

# Export a PII-free community PDF fingerprint for GitHub PRs
npm run cli -- fingerprint ./genuine-baridimob.pdf --issuer baridimob</pre>
    </div>
  `;
}

function getIntegrationSnippet(
  tab: 'link' | 'widget' | 'php' | 'nextjs' | 'telegram' | 'n8n' | 'docker' | 'woocommerce'
): string {
  if (tab === 'telegram') {
    return `# Zero-Dependency Telegram Store & VIP Channel Bot (examples/telegram-bot/bot.mjs)
export TELEGRAM_BOT_TOKEN="123456:ABC..."
export WASSLCHECK_SERVER_URL="https://pay.yourdomain.dz"
export WASSLCHECK_ADMIN_KEY="<from .env>"
export WASSLCHECK_WEBHOOK_SECRET="<from .env>"
export TELEGRAM_VIP_CHANNEL_ID="-1001234567890" # Auto-generates 1-use VIP invite link!
node examples/telegram-bot/bot.mjs`;
  }
  if (tab === 'n8n') {
    return `# Ready-to-Import n8n No-Code Automation Workflow
1. In n8n: Workflows -> Import from File -> examples/n8n/wasslcheck-baridimob-workflow.json
2. Add WASSLCHECK_WEBHOOK_SECRET in your n8n environment variables
3. Verifies HMAC-SHA256 automatically and routes confirmed orders to Google Sheets / Telegram / Email!`;
  }
  if (tab === 'link') {
    return `# Zero-Code Hosted Payment Links (WhatsApp / Instagram / YouCan / Shopify)
1. Open your self-hosted Merchant Admin Panel: https://pay.yourdomain.dz/admin
2. Click "توليد رابط الدفع الآلي" -> Instant hosted URL:
   https://pay.yourdomain.dz/pay/wcs_a1b2c3d4
3. Share via WhatsApp or link it to any "Pay with BaridiMob" button — zero JS needed!`;
  }
  if (tab === 'php') {
    return `<?php // Laravel / PHP — Create Session & Redirect to Hosted Page
$ch = curl_init("https://pay.yourdomain.dz/api/v1/sessions");
curl_setopt_array($ch, [
  CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    "Content-Type: application/json",
    "X-WasslCheck-Admin-Key: " . getenv("WASSLCHECK_ADMIN_KEY")
  ],
  CURLOPT_POSTFIELDS => json_encode([
    "orderId" => "ORD-2026-501",
    "baseAmountDzd" => 2500,
    "returnUrl" => "https://yourstore.dz/thanks"
  ])
]);
$res = json_decode(curl_exec($ch), true);
header("Location: https://pay.yourdomain.dz" . $res["session"]["paymentPath"]);`;
  }
  if (tab === 'nextjs') {
    return `// Next.js App Router / Node.js — Create Payment Link (see examples/nextjs-node/route.ts)
const res = await fetch("https://pay.yourdomain.dz/api/v1/sessions", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-WasslCheck-Admin-Key": process.env.WASSLCHECK_ADMIN_KEY!,
  },
  body: JSON.stringify({
    orderId: "ORD-2026-501",
    baseAmountDzd: 2500,
    returnUrl: "https://yourstore.dz/thanks",
  }),
});
const { session } = await res.json();
const hostedUrl = "https://pay.yourdomain.dz" + session.paymentPath;`;
  }
  if (tab === 'docker') {
    return `# 1. Clone WasslCheck & configure your RIP + secrets
git clone https://github.com/test-bit-sys/wasslcheck.git
cd wasslcheck
cp .env.example .env

# 2. Launch self-hosted BaridiMob Checkout Server + /admin + /pay/:id
docker compose up -d --build

# 3. Open Admin Dashboard -> https://pay.yourdomain.dz/admin
curl http://127.0.0.1:4242/health`;
  }
  if (tab === 'woocommerce') {
    return `# WordPress / WooCommerce Automatic BaridiMob Gateway
1. Generate ready-to-upload ZIP: npm run package:woo (dist/wasslcheck-woocommerce.zip)
2. WP Admin -> Plugins -> Add New -> Upload Plugin -> Activate
3. WooCommerce -> Settings -> Payments -> WasslCheck BaridiMob:
   - Checkout Server URL: https://pay.yourdomain.dz
   - Admin API Key:       (WASSLCHECK_ADMIN_KEY from your .env)
   - Webhook Secret:      (WASSLCHECK_WEBHOOK_SECRET from your .env)
4. Automatic Webhook Endpoint:
   https://yourstore.dz/wp-json/wasslcheck/v1/webhook`;
  }
  return `<!-- Include Shadow-DOM Widget from your self-hosted WasslCheck server -->
<script src="https://pay.yourdomain.dz/wasslcheck-checkout.js"></script>

<button onclick="payWithBaridiMob()">Pay 2,500 DZD via BaridiMob</button>

<script>
function payWithBaridiMob() {
  // Created server-side via POST /api/v1/sessions
  WasslCheckCheckout.open({
    apiBase: 'https://pay.yourdomain.dz',
    sessionId: 'wcs_your_session_id',
    locale: 'ar',
    onConfirmed: (session) => {
      window.location.href = '/order-success?order=' + session.orderId;
    }
  });
}
</script>`;
}

function sessionStatusLabel(status: SandboxCheckoutSession['status']): { text: string; pill: string } {
  if (status === 'CONFIRMED') {
    return {
      text: state.locale === 'ar' ? 'مؤكّد (CONFIRMED)' : status,
      pill: 'pill-ok',
    };
  }
  if (status === 'RECEIPT_VERIFIED') {
    return {
      text: state.locale === 'ar' ? 'وصل سليم — بانتظار الإشعار' : 'RECEIPT VERIFIED',
      pill: 'pill-warn',
    };
  }
  if (status === 'REJECTED') {
    return {
      text: state.locale === 'ar' ? 'مرفوض جنائياً' : status,
      pill: 'pill-bad',
    };
  }
  return {
    text: state.locale === 'ar' ? 'بانتظار الوصل' : status,
    pill: 'pill-info',
  };
}

function renderCheckoutModal(): string {
  if (!state.activeCheckoutSessionId) return '';
  const session = checkoutSandbox.sessions.find((s) => s.id === state.activeCheckoutSessionId);
  if (!session) return '';

  const t = UI_STRINGS[state.locale];
  const st = sessionStatusLabel(session.status);
  const report = session.forensicReport;

  let resultBannerHtml = '';
  if (session.status === 'CONFIRMED') {
    const methodText =
      session.confirmationMethod === 'dual_pdf_and_notification'
        ? state.locale === 'ar'
          ? `تأكيد مزدوج 100% (فحص جنائي للوصل + إشعار بريد الجزائر ${session.bankSignalRef ?? ''})`
          : `100% Dual Confirmed (Forensic PDF + Algérie Poste Signal ${session.bankSignalRef ?? ''})`
        : session.confirmationMethod === 'forensic_pdf_only'
          ? state.locale === 'ar'
            ? 'تأكيد فوري بعد اجتياز الفحص الجنائي الكامل للوصل (ضمن حد الفتح التلقائي).'
            : 'Instantly confirmed via clean forensic PDF verification.'
          : state.locale === 'ar'
            ? 'تم الاعتماد يدوياً من لوحة التاجر وإرسال Webhook موقّع.'
            : 'Approved manually by merchant and signed webhook fired.';

    resultBannerHtml = `
      <div class="modal-result-box ok">
        <strong style="display:flex; align-items:center; gap:7px;">${ICONS.checkCircle}<span>${
          state.locale === 'ar' ? 'تم تأكيد الدفع بنجاح وتفعيل الطلب!' : 'Payment Confirmed & Order Unlocked!'
        }</span></strong>
        <span>${esc(methodText)}</span>
        ${
          report
            ? `<span class="mono" style="font-size:0.74rem;">Trust Score: ${report.trustScore}/100 • ${esc(
                session.receiptFileName ?? ''
              )}</span>`
            : ''
        }
      </div>
    `;
  } else if (session.status === 'RECEIPT_VERIFIED') {
    resultBannerHtml = `
      <div class="modal-result-box warn">
        <strong style="display:flex; align-items:center; gap:7px;">${ICONS.shieldCheck}<span>${
          state.locale === 'ar'
            ? `الوصل اجتاز الفحص الجنائي (${report?.trustScore ?? 100}/100) — بانتظار إشعار بريد الجزائر`
            : `Receipt Passed Forensics (${report?.trustScore ?? 100}/100) — Awaiting Layer-2 Credit Alert`
        }</span></strong>
        <span>${
          state.locale === 'ar'
            ? 'حماية المبالغ فوق الحد التلقائي: لن يُفعّل الطلب حتى يلتقط جهاز التاجر إشعار وصول المبلغ الدقيق من بريد الجزائر.'
            : 'High-value guard active: order unlocks as soon as the merchant phone forwards the matching Algérie Poste credit notification.'
        }</span>
        <div>
          <button type="button" class="btn btn-primary btn-xs" id="btn-modal-sim-notify" data-session-id="${esc(
            session.id
          )}">${ICONS.bell}<span>${esc(t.checkoutSimNotifyBtn)} (+${session.expectedAmountDzd.toFixed(2)} DZD)</span></button>
        </div>
      </div>
    `;
  } else if (session.status === 'REJECTED') {
    const topFindings = (report?.findings ?? [])
      .filter((f) => f.penalty > 0)
      .slice(0, 3)
      .map((f) => `• ${esc(f.title[state.locale])} (-${f.penalty})`)
      .join('<br/>');
    resultBannerHtml = `
      <div class="modal-result-box bad">
        <strong style="display:flex; align-items:center; gap:7px;">${ICONS.alertCircle}<span>${
          state.locale === 'ar'
            ? `تم رفض الوصل تلقائياً (${report?.trustScore ?? 0}/100)`
            : `Receipt Automatically Rejected (${report?.trustScore ?? 0}/100)`
        }</span></strong>
        ${topFindings ? `<div style="line-height:1.55;">${topFindings}</div>` : ''}
        <span style="font-size:0.75rem;">${
          state.locale === 'ar'
            ? 'يرجى رفع وصل BaridiMob PDF الأصلي المطابق للمبلغ الدقيق ورقم RIP التاجر.'
            : 'Please upload the original unmodified BaridiMob PDF matching the exact amount and merchant RIP.'
        }</span>
      </div>
    `;
  }

  return `
    <div class="modal-backdrop" id="checkout-modal-backdrop" role="dialog" aria-modal="true">
      <div class="modal-sheet">
        <div class="modal-head">
          <div>
            <h3>${esc(t.checkoutModalTitle)}</h3>
            <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">
              ${esc(session.productTitle)} • <span class="mono">${esc(session.orderId)}</span>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="status-pill ${st.pill}">${esc(st.text)}</span>
            <button type="button" class="icon-btn" id="btn-close-modal" aria-label="Close">${ICONS.close}</button>
          </div>
        </div>

        <div class="transfer-card">
          <div class="transfer-row">
            <div>
              <div style="font-size:0.74rem; color:var(--text-secondary);">${esc(t.checkoutModalAmountLabel)}</div>
              <div class="transfer-amount mono">${session.expectedAmountDzd.toLocaleString('en-US', {
                minimumFractionDigits: 2,
              })} DZD</div>
              <div style="font-size:0.72rem; color:var(--text-muted);">${esc(t.checkoutModalOffsetHint)} (${session.baseAmountDzd} + ${session.uniqueOffsetDzd} DZD)</div>
            </div>
            <button type="button" class="btn btn-xs" data-copy-text="${session.expectedAmountDzd.toFixed(2)}">${ICONS.copy}</button>
          </div>

          <div style="border-top:1px solid var(--border-default); padding-top:10px;" class="transfer-row">
            <div style="min-width:0;">
              <div style="font-size:0.74rem; color:var(--text-secondary);">${esc(t.checkoutModalRipLabel)}</div>
              <div class="transfer-rip mono">${esc(session.merchantRip)}</div>
            </div>
            <button type="button" class="btn btn-xs" data-copy-text="${esc(session.merchantRip)}">${ICONS.copy}</button>
          </div>
        </div>

        ${resultBannerHtml}

        ${
          session.status !== 'CONFIRMED'
            ? `
          <div class="modal-dropzone" id="modal-dropzone" role="button" tabindex="0">
            <div style="color:var(--brand-primary); margin-bottom:6px;">${ICONS.uploadReceipt}</div>
            <div style="font-size:0.86rem; font-weight:600;">${esc(t.checkoutModalUploadTitle)}</div>
            <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:3px;">${esc(t.checkoutModalUploadSub)}</div>
            <input type="file" id="modal-file-input" accept=".pdf,image/png,image/jpeg,image/webp" hidden />
          </div>

          <div>
            <div style="font-size:0.75rem; color:var(--text-muted); margin-bottom:8px;">${esc(
              t.checkoutModalQuickTests
            )}</div>
            <div class="sample-pills" style="justify-content:flex-start;">
              <button type="button" class="sample-pill" data-sandbox-receipt="clean" ${
                state.checkoutBusy ? 'disabled' : ''
              }><span class="dot dot-ok"></span>${esc(t.checkoutTestClean)}</button>
              <button type="button" class="sample-pill pill-danger" data-sandbox-receipt="forged" ${
                state.checkoutBusy ? 'disabled' : ''
              }><span class="dot dot-danger"></span>${esc(t.checkoutTestForged)}</button>
              <button type="button" class="sample-pill pill-danger" data-sandbox-receipt="wrong-rip" ${
                state.checkoutBusy ? 'disabled' : ''
              }><span class="dot dot-danger"></span>${esc(t.checkoutTestWrongRip)}</button>
              ${
                checkoutSandbox.getLastCleanPdf()
                  ? `<button type="button" class="sample-pill pill-danger" data-sandbox-receipt="replay" ${
                      state.checkoutBusy ? 'disabled' : ''
                    }><span class="dot dot-danger"></span>${esc(t.checkoutTestReplay)}</button>`
                  : ''
              }
            </div>
          </div>
        `
            : ''
        }
      </div>
    </div>
  `;
}

function renderCheckoutTab(): string {
  const t = UI_STRINGS[state.locale];
  const pendingCount = checkoutSandbox.sessions.filter(
    (s) => s.status === 'PENDING' || s.status === 'RECEIPT_VERIFIED'
  ).length;
  const confirmedCount = checkoutSandbox.sessions.filter((s) => s.status === 'CONFIRMED').length;
  const rejectedCount = checkoutSandbox.sessions.filter((s) => s.status === 'REJECTED').length;
  const snippetCode = getIntegrationSnippet(state.checkoutSnippetTab);

  return `
    <div class="checkout-head-row">
      <div class="page-head" style="margin-bottom:0; max-width:780px;">
        <h1>${esc(t.checkoutTitle)}</h1>
        <p>${esc(t.checkoutSubtitle)}</p>
      </div>
      <span class="privacy-badge">${ICONS.shieldCheck}<span>${esc(t.checkoutBadgeLive)}</span></span>
    </div>

    <div class="flow-strip">
      <div class="flow-step-card">
        <span>${esc(t.checkoutFlow1Title)}</span>
        <p>${esc(t.checkoutFlow1Desc)}</p>
      </div>
      <div class="flow-step-card">
        <span>${esc(t.checkoutFlow2Title)}</span>
        <p>${esc(t.checkoutFlow2Desc)}</p>
      </div>
      <div class="flow-step-card">
        <span>${esc(t.checkoutFlow3Title)}</span>
        <p>${esc(t.checkoutFlow3Desc)}</p>
      </div>
    </div>

    <div class="checkout-split">
      <div class="checkout-col">
        <div class="surface-card">
          <div class="card-head">
            <h3 style="display:flex; align-items:center; gap:7px;">${ICONS.store}<span>${esc(
              t.checkoutStoreTitle
            )}</span></h3>
            <span class="mono" style="font-size:0.73rem; color:var(--brand-primary);">${esc(
              checkoutSandbox.merchantRip
            )}</span>
          </div>

          <div class="merchant-grid" style="margin-bottom:16px;">
            <div class="field">
              <label for="input-checkout-rip">${esc(t.checkoutMerchantRipLabel)}</label>
              <input type="text" id="input-checkout-rip" class="mono" value="${esc(
                state.checkoutMerchantRipInput
              )}" placeholder="00799999000000020091 or 200" />
            </div>
            <div class="field">
              <label for="input-checkout-limit">${esc(t.checkoutAutoLimitLabel)}</label>
              <input type="number" id="input-checkout-limit" class="mono" value="${esc(
                state.checkoutAutoLimitInput
              )}" />
            </div>
          </div>

          <div style="display:flex; flex-direction:column; gap:12px;">
            <div class="product-card">
              <div class="product-card-top">
                <h4>${esc(t.checkoutProd1Title)}</h4>
                <span class="product-price">2,500 DZD</span>
              </div>
              <p>${esc(t.checkoutProd1Desc)}</p>
              <div class="product-card-foot">
                <span class="status-pill pill-warn">${esc(t.checkoutProd1Tag)}</span>
                <button type="button" class="btn btn-primary" data-create-order="prod1">${ICONS.creditCard}<span>${esc(
                  t.checkoutPayBtn
                )}</span></button>
              </div>
            </div>

            <div class="product-card">
              <div class="product-card-top">
                <h4>${esc(t.checkoutProd2Title)}</h4>
                <span class="product-price">900 DZD</span>
              </div>
              <p>${esc(t.checkoutProd2Desc)}</p>
              <div class="product-card-foot">
                <span class="status-pill pill-ok">${esc(t.checkoutProd2Tag)}</span>
                <button type="button" class="btn btn-primary" data-create-order="prod2">${ICONS.creditCard}<span>${esc(
                  t.checkoutPayBtn
                )}</span></button>
              </div>
            </div>

            <div class="product-card">
              <div class="field">
                <label for="input-checkout-custom">${esc(t.checkoutCustomLabel)}</label>
                <div class="custom-order-row">
                  <input type="number" id="input-checkout-custom" class="mono" min="500" max="199900" value="${esc(
                    state.checkoutCustomAmountInput
                  )}" />
                  <button type="button" class="btn" id="btn-create-custom-order">${esc(
                    t.checkoutCustomBtn
                  )}</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="checkout-col">
        <div class="surface-card">
          <div class="card-head">
            <h3 style="display:flex; align-items:center; gap:7px;">${ICONS.layers}<span>${esc(
              t.checkoutDashboardTitle
            )}</span></h3>
            <span class="mono" style="font-size:0.74rem; color:var(--text-muted);">${
              checkoutSandbox.sessions.length
            } sessions</span>
          </div>

          <div class="kpi-strip">
            <div class="kpi-cell">
              <span>${esc(t.checkoutKpiPending)}</span>
              <strong class="mono">${pendingCount}</strong>
            </div>
            <div class="kpi-cell">
              <span>${esc(t.checkoutKpiConfirmed)}</span>
              <strong class="mono" style="color:var(--brand-primary);">${confirmedCount}</strong>
            </div>
            <div class="kpi-cell">
              <span>${esc(t.checkoutKpiRejected)}</span>
              <strong class="mono" style="color:var(--status-danger);">${rejectedCount}</strong>
            </div>
          </div>

          ${
            checkoutSandbox.sessions.length === 0
              ? `<div style="padding:26px 12px; text-align:center; color:var(--text-muted); font-size:0.84rem; border:1px dashed var(--border-default); border-radius:var(--radius-sm);">${esc(
                  t.checkoutEmptySessions
                )}</div>`
              : `
            <div class="session-list">
              ${checkoutSandbox.sessions
                .map((s) => {
                  const st = sessionStatusLabel(s.status);
                  return `
                  <div class="session-item">
                    <div class="session-item-top">
                      <div>
                        <strong class="mono" style="font-size:0.84rem;">${esc(s.orderId)}</strong>
                        <span style="font-size:0.8rem; color:var(--text-secondary); margin-inline-start:6px;">${esc(
                          s.productTitle
                        )}</span>
                      </div>
                      <span class="status-pill ${st.pill}">${esc(st.text)}</span>
                    </div>
                    <div class="session-item-meta">
                      <span class="mono" style="font-weight:700; color:var(--text-primary);">${s.expectedAmountDzd.toFixed(
                        2
                      )} DZD</span>
                      <span class="mono">(+${s.uniqueOffsetDzd} DZD)</span>
                      ${
                        s.forensicReport
                          ? `<span class="mono">Trust: <strong>${s.forensicReport.trustScore}/100</strong></span>`
                          : ''
                      }
                      ${
                        s.bankSignalRef
                          ? `<span class="mono" style="color:var(--brand-primary);">Ref: ${esc(s.bankSignalRef)}</span>`
                          : ''
                      }
                    </div>
                    <div class="session-item-actions">
                      <button type="button" class="btn btn-xs" data-open-session="${esc(s.id)}">${esc(
                        t.checkoutOpenModalBtn
                      )}</button>
                      ${
                        s.status !== 'CONFIRMED'
                          ? `<button type="button" class="btn btn-primary btn-xs" data-sim-notify-session="${esc(
                              s.id
                            )}">${ICONS.bell}<span>${esc(t.checkoutSimNotifyBtn)}</span></button>
                             <button type="button" class="btn btn-xs" data-approve-session="${esc(s.id)}">${esc(
                               t.checkoutManualApproveBtn
                             )}</button>`
                          : ''
                      }
                    </div>
                  </div>
                `;
                })
                .join('')}
            </div>
          `
          }
        </div>

        <div class="surface-card">
          <div class="card-head">
            <h3 style="display:flex; align-items:center; gap:7px;">${ICONS.bell}<span>${esc(
              t.checkoutNotifyBoxTitle
            )}</span></h3>
          </div>
          <div class="field" style="margin-bottom:10px;">
            <input type="text" id="input-notify-text" value="${esc(
              state.checkoutNotifyText
            )}" placeholder="${esc(t.checkoutNotifyPlaceholder)}" />
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            <button type="button" class="btn btn-primary btn-xs" id="btn-send-custom-notify">${ICONS.bell}<span>${esc(
              t.checkoutNotifySendBtn
            )}</span></button>
            <button type="button" class="btn btn-danger-ghost btn-xs" id="btn-test-debit-notify">${esc(
              t.checkoutNotifyDebitBtn
            )}</button>
          </div>
        </div>

        <div class="surface-card">
          <div class="card-head">
            <h3 style="display:flex; align-items:center; gap:7px;">${ICONS.webhook}<span>${esc(
              t.checkoutWebhookTitle
            )}</span></h3>
            <span class="mono" style="font-size:0.72rem; color:var(--brand-primary);">SHA-256 HMAC</span>
          </div>
          ${
            checkoutSandbox.webhooks.length === 0
              ? `<div style="padding:18px 10px; text-align:center; color:var(--text-muted); font-size:0.8rem;">${esc(
                  t.checkoutWebhookEmpty
                )}</div>`
              : `
            <div class="webhook-list">
              ${checkoutSandbox.webhooks
                .map(
                  (w, idx) => `
                <details class="webhook-entry" ${idx === 0 ? 'open' : ''}>
                  <summary>
                    <span>${esc(w.event)}</span>
                    <span class="status-pill pill-ok" style="padding:2px 8px; font-size:0.68rem;">HMAC VERIFIED</span>
                  </summary>
                  <div class="webhook-sig">X-WasslCheck-Signature: ${esc(w.signatureHeader)}</div>
                  <pre class="xray-text-pre" style="max-height:150px;">${esc(w.payloadJson)}</pre>
                </details>
              `
                )
                .join('')}
            </div>
          `
          }
        </div>
      </div>
    </div>

    <div class="surface-card">
      <div class="card-head" style="flex-wrap:wrap;">
        <div>
          <h3 style="display:flex; align-items:center; gap:7px;">${ICONS.code}<span>${esc(
            t.checkoutEmbedTitle
          )}</span></h3>
          <p style="margin:4px 0 0; font-size:0.82rem; color:var(--text-secondary);">${esc(
            t.checkoutEmbedSubtitle
          )}</p>
        </div>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <div class="snippet-tabs" role="tablist">
            <button type="button" class="snippet-tab ${
              state.checkoutSnippetTab === 'link' ? 'active' : ''
            }" data-snippet-tab="link">Hosted Link</button>
            <button type="button" class="snippet-tab ${
              state.checkoutSnippetTab === 'widget' ? 'active' : ''
            }" data-snippet-tab="widget">JS Widget</button>
            <button type="button" class="snippet-tab ${
              state.checkoutSnippetTab === 'php' ? 'active' : ''
            }" data-snippet-tab="php">Laravel / PHP</button>
            <button type="button" class="snippet-tab ${
              state.checkoutSnippetTab === 'nextjs' ? 'active' : ''
            }" data-snippet-tab="nextjs">Next.js</button>
            <button type="button" class="snippet-tab ${
              state.checkoutSnippetTab === 'telegram' ? 'active' : ''
            }" data-snippet-tab="telegram">Telegram Bot</button>
            <button type="button" class="snippet-tab ${
              state.checkoutSnippetTab === 'n8n' ? 'active' : ''
            }" data-snippet-tab="n8n">n8n</button>
            <button type="button" class="snippet-tab ${
              state.checkoutSnippetTab === 'docker' ? 'active' : ''
            }" data-snippet-tab="docker">Docker</button>
            <button type="button" class="snippet-tab ${
              state.checkoutSnippetTab === 'woocommerce' ? 'active' : ''
            }" data-snippet-tab="woocommerce">WooCommerce</button>
          </div>
          <button type="button" class="btn btn-xs" id="btn-copy-snippet">${ICONS.copy}<span>${esc(
            t.checkoutCopyCode
          )}</span></button>
        </div>
      </div>
      <pre class="cli-block">${esc(snippetCode)}</pre>
    </div>
  `;
}

function render(): void {
  const t = UI_STRINGS[state.locale];
  document.documentElement.lang = state.locale;
  document.documentElement.dir = state.locale === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.setAttribute('data-theme', state.theme);

  const root = document.getElementById('app');
  if (!root) return;

  let mainContent = '';
  if (state.tab === 'inspector') {
    mainContent = state.report ? renderDossierView(state.report) : renderEntryView();
  } else if (state.tab === 'checkout') {
    mainContent = renderCheckoutTab();
  } else if (state.tab === 'banking') {
    mainContent = renderBankingTab();
  } else if (state.tab === 'ledger') {
    mainContent = renderLedgerTab();
  } else {
    mainContent = renderGuideTab();
  }

  root.innerHTML = `
    <header class="navbar">
      <div class="navbar-inner">
        <div class="brand" id="brand-home" role="button" tabindex="0">
          ${ICONS.logo}
          <div class="brand-wordmark">
            <strong>${esc(t.brandAr)}</strong>
            <span>WasslCheck</span>
          </div>
        </div>

        <nav class="nav-links" role="tablist">
          <button type="button" class="nav-tab ${state.tab === 'inspector' ? 'active' : ''}" data-tab="inspector">
            ${ICONS.fileSearch}<span>${esc(t.tabInspector)}</span>
          </button>
          <button type="button" class="nav-tab ${state.tab === 'checkout' ? 'active' : ''}" data-tab="checkout">
            ${ICONS.creditCard}<span>${esc(t.tabCheckout)}</span>
          </button>
          <button type="button" class="nav-tab ${state.tab === 'banking' ? 'active' : ''}" data-tab="banking">
            ${ICONS.calculator}<span>${esc(t.tabBanking)}</span>
          </button>
          <button type="button" class="nav-tab ${state.tab === 'ledger' ? 'active' : ''}" data-tab="ledger">
            ${ICONS.lock}<span>${esc(t.tabLedger)}</span>
          </button>
          <button type="button" class="nav-tab ${state.tab === 'guide' ? 'active' : ''}" data-tab="guide">
            ${ICONS.puzzle}<span>${esc(t.tabGuide)}</span>
          </button>
        </nav>

        <div class="nav-utilities">
          <span class="privacy-badge"><span class="privacy-dot"></span>${esc(t.privacyBadge)}</span>
          <div class="lang-switch" role="group" aria-label="Language">
            <button type="button" class="lang-btn ${state.locale === 'ar' ? 'active' : ''}" data-lang="ar">عربي</button>
            <button type="button" class="lang-btn ${state.locale === 'fr' ? 'active' : ''}" data-lang="fr">FR</button>
            <button type="button" class="lang-btn ${state.locale === 'en' ? 'active' : ''}" data-lang="en">EN</button>
          </div>
          <a class="nav-github-link" href="https://github.com/test-bit-sys/wasslcheck" target="_blank" rel="noopener noreferrer" aria-label="GitHub Repository" title="GitHub">
            ${ICONS.github}
          </a>
          <button type="button" class="icon-btn" id="btn-theme" aria-label="Toggle theme">
            ${state.theme === 'dark' ? ICONS.sun : ICONS.moon}
          </button>
        </div>
      </div>
    </header>

    <main class="page-shell">${mainContent}</main>
    ${renderCheckoutModal()}
    ${state.toastMessage ? `<div class="toast">${esc(state.toastMessage)}</div>` : ''}
  `;

  bindEvents();
  drawElaCanvas();
}

function bindEvents(): void {
  const brandHome = document.getElementById('brand-home');
  if (brandHome) {
    brandHome.onclick = () => {
      state.tab = 'inspector';
      resetInspector();
    };
  }

  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
    btn.onclick = () => {
      state.locale = (btn.dataset.lang as Locale) ?? 'ar';
      render();
    };
  });

  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
    btn.onclick = () => {
      state.tab = (btn.dataset.tab as TabId) ?? 'inspector';
      window.scrollTo({ top: 0 });
      render();
    };
  });

  const themeBtn = document.getElementById('btn-theme');
  if (themeBtn) {
    themeBtn.onclick = () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      saveSetting('wasslcheck:theme', state.theme);
      render();
    };
  }

  // Dropzone & file picker
  const fileInput = document.getElementById('file-input') as HTMLInputElement | null;
  const pickBtn = document.getElementById('btn-pick-file');
  const dropzone = document.getElementById('dropzone');

  if (pickBtn && fileInput) {
    pickBtn.onclick = (e) => {
      e.stopPropagation();
      fileInput.click();
    };
  }
  if (dropzone && fileInput) {
    dropzone.onclick = () => fileInput.click();
    dropzone.ondragover = (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    };
    dropzone.ondragleave = () => dropzone.classList.remove('dragover');
    dropzone.ondrop = (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      const dropped = e.dataTransfer?.files?.[0];
      if (dropped) void handleFileSelect(dropped);
    };
  }
  if (fileInput) {
    fileInput.onchange = () => {
      const f = fileInput.files?.[0];
      if (f) void handleFileSelect(f);
    };
  }

  // Merchant inputs
  const ripInput = document.getElementById('input-expected-rip') as HTMLInputElement | null;
  if (ripInput) {
    ripInput.oninput = () => {
      state.expectedRip = ripInput.value;
      saveSetting('wasslcheck:merchant-rip', state.expectedRip);
    };
  }
  const amtInput = document.getElementById('input-expected-amount') as HTMLInputElement | null;
  if (amtInput) {
    amtInput.oninput = () => {
      state.expectedAmount = amtInput.value;
      saveSetting('wasslcheck:expected-amount', state.expectedAmount);
    };
  }
  const chkRecord = document.getElementById('chk-record-replay') as HTMLInputElement | null;
  if (chkRecord) {
    chkRecord.onchange = () => {
      state.recordReplay = chkRecord.checked;
    };
  }
  const ocrInput = document.getElementById('input-ocr-text') as HTMLTextAreaElement | null;
  if (ocrInput) {
    ocrInput.oninput = () => {
      state.ocrText = ocrInput.value;
    };
  }

  const reanalyzeBtn = document.getElementById('btn-reanalyze');
  if (reanalyzeBtn) {
    reanalyzeBtn.onclick = () => void runAnalysis();
  }

  const newScanBtn = document.getElementById('btn-new-scan');
  if (newScanBtn) {
    newScanBtn.onclick = () => resetInspector();
  }

  // Synthetic quick samples
  document.querySelectorAll<HTMLButtonElement>('[data-demo-id]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.demoId as SyntheticFixtureId;
      void loadSyntheticDemo(id);
    };
  });

  const demoReplayBtn = document.getElementById('btn-demo-replay');
  if (demoReplayBtn) {
    demoReplayBtn.onclick = () => void simulateReplayAttackDemo();
  }

  // Report exports
  const dlJsonBtn = document.getElementById('btn-download-json');
  if (dlJsonBtn && state.report) {
    dlJsonBtn.onclick = () => {
      downloadJson(`wasslcheck-report-${Date.now()}.json`, state.report);
    };
  }

  const exportProfileBtn = document.getElementById('btn-export-profile');
  if (exportProfileBtn && state.report?.pdfInspection) {
    exportProfileBtn.onclick = () => {
      const profile = buildAnonymizedPdfProfile(state.report!.pdfInspection!, {
        profileId: `${state.report!.extractedFields.issuer}-community-profile`,
        issuer: state.report!.extractedFields.issuer,
      });
      downloadJson(`${profile.profileId}.json`, profile);
    };
  }

  // ELA controls
  const chkEla = document.getElementById('chk-ela-overlay') as HTMLInputElement | null;
  if (chkEla) {
    chkEla.onchange = () => {
      state.showElaOverlay = chkEla.checked;
      drawElaCanvas();
    };
  }
  const rangeEla = document.getElementById('range-ela-opacity') as HTMLInputElement | null;
  if (rangeEla) {
    rangeEla.oninput = () => {
      state.elaOpacity = Number(rangeEla.value);
      drawElaCanvas();
    };
  }
  const runOcrBtn = document.getElementById('btn-run-local-ocr');
  if (runOcrBtn && state.loadedFile) {
    runOcrBtn.onclick = async () => {
      if (!state.loadedFile || state.ocrBusy) return;
      state.ocrBusy = true;
      state.ocrProgress = 0;
      render();
      try {
        const text = await runLocalScreenshotOcr(
          state.loadedFile.bytes,
          state.loadedFile.mimeType,
          (pct) => {
            state.ocrProgress = pct;
            const btn = document.getElementById('btn-run-local-ocr');
            if (btn) {
              btn.textContent =
                state.locale === 'ar' ? `جارٍ القراءة (${pct}%)...` : `Reading OCR (${pct}%)...`;
            }
          }
        );
        if (text.length > 0) {
          state.ocrText = text;
          state.loadedFile.ocrText = text;
          await runAnalysis();
          showToast(
            state.locale === 'ar'
              ? 'تمت قراءة النص محلياً وتحديث التقرير المصرفي'
              : 'Local OCR extracted text & updated banking checks'
          );
        } else {
          showToast(
            state.locale === 'ar'
              ? 'لم يُعثر على نص واضح في هذه الصورة'
              : 'No readable text detected in this screenshot'
          );
        }
      } catch {
        showToast(
          state.locale === 'ar'
            ? 'تعذّر تحميل محرك OCR (تحقق من الاتصال أو الصق النص يدوياً)'
            : 'Could not load WASM OCR worker (check internet or paste OCR manually)'
        );
      } finally {
        state.ocrBusy = false;
        render();
      }
    };
  }

  // Banking tab controls
  const bankInput = document.getElementById('input-banking-acct') as HTMLInputElement | null;
  if (bankInput) {
    bankInput.oninput = () => {
      const pos = bankInput.selectionStart;
      state.bankingInput = bankInput.value;
      render();
      const el = document.getElementById('input-banking-acct') as HTMLInputElement | null;
      if (el && pos !== null) {
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    };
  }
  const feeInput = document.getElementById('input-fee-amount') as HTMLInputElement | null;
  if (feeInput) {
    feeInput.oninput = () => {
      const pos = feeInput.selectionStart;
      state.feeAmountInput = feeInput.value;
      render();
      const el = document.getElementById('input-fee-amount') as HTMLInputElement | null;
      if (el && pos !== null) {
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    };
  }

  const copyRipBtn = document.getElementById('btn-copy-rip');
  if (copyRipBtn) {
    copyRipBtn.onclick = () => {
      const val = copyRipBtn.dataset.copy ?? '';
      void navigator.clipboard?.writeText(val);
      showToast(UI_STRINGS[state.locale].copySuccess);
    };
  }

  // Ledger controls
  const ledgerClear = document.getElementById('btn-ledger-clear');
  if (ledgerClear) {
    ledgerClear.onclick = () => {
      replayStore.clear();
      render();
    };
  }
  const ledgerExport = document.getElementById('btn-ledger-export');
  if (ledgerExport) {
    ledgerExport.onclick = () => {
      downloadJson('wasslcheck-replay-ledger.json', replayStore.getAll());
    };
  }

  // Checkout Sandbox Tab Controls
  const chkRipInput = document.getElementById('input-checkout-rip') as HTMLInputElement | null;
  if (chkRipInput) {
    chkRipInput.oninput = () => {
      state.checkoutMerchantRipInput = chkRipInput.value;
      const digits = normalizeDigits(chkRipInput.value);
      if ((digits.length > 0 && digits.length <= 10) || digits.length === 20) {
        checkoutSandbox.merchantRip = checkoutSandbox.normalizeMerchantRip(chkRipInput.value);
      }
    };
    chkRipInput.onblur = () => render();
  }

  const chkLimitInput = document.getElementById('input-checkout-limit') as HTMLInputElement | null;
  if (chkLimitInput) {
    chkLimitInput.oninput = () => {
      state.checkoutAutoLimitInput = chkLimitInput.value;
      const n = Number(chkLimitInput.value);
      if (Number.isFinite(n) && n >= 0) {
        checkoutSandbox.autoApproveMaxDzd = n;
      }
    };
  }

  const chkCustomInput = document.getElementById('input-checkout-custom') as HTMLInputElement | null;
  if (chkCustomInput) {
    chkCustomInput.oninput = () => {
      state.checkoutCustomAmountInput = chkCustomInput.value;
    };
  }

  document.querySelectorAll<HTMLButtonElement>('[data-create-order]').forEach((btn) => {
    btn.onclick = async () => {
      const t = UI_STRINGS[state.locale];
      const kind = btn.dataset.createOrder;
      const session =
        kind === 'prod1'
          ? await checkoutSandbox.createSession({
              productTitle: t.checkoutProd1Title,
              baseAmountDzd: 2500,
            })
          : await checkoutSandbox.createSession({
              productTitle: t.checkoutProd2Title,
              baseAmountDzd: 900,
            });
      state.activeCheckoutSessionId = session.id;
      state.checkoutNotifyText =
        state.locale === 'ar'
          ? `بريد الجزائر: تم استلام تحويل بريدي موب بمبلغ ${session.expectedAmountDzd.toFixed(2)} دج مرجع 88429104`
          : `Algérie Poste: Vous avez reçu un virement BaridiMob de ${session.expectedAmountDzd.toFixed(2)} DZD. Réf: 88429104`;
      render();
    };
  });

  const btnCreateCustom = document.getElementById('btn-create-custom-order');
  if (btnCreateCustom) {
    btnCreateCustom.onclick = async () => {
      const amt = Number(state.checkoutCustomAmountInput);
      if (!Number.isFinite(amt) || amt < 500 || amt > 199900) {
        showToast(
          state.locale === 'ar'
            ? 'أدخل مبلغاً بين 500 و199,900 دج'
            : 'Enter an amount between 500 and 199,900 DZD'
        );
        return;
      }
      const session = await checkoutSandbox.createSession({
        productTitle: state.locale === 'ar' ? 'طلب مخصص (معاينة)' : 'Custom Order (Preview)',
        baseAmountDzd: amt,
      });
      state.activeCheckoutSessionId = session.id;
      state.checkoutNotifyText =
        state.locale === 'ar'
          ? `بريد الجزائر: تم استلام تحويل بريدي موب بمبلغ ${session.expectedAmountDzd.toFixed(2)} دج مرجع 88429104`
          : `Algérie Poste: Vous avez reçu un virement BaridiMob de ${session.expectedAmountDzd.toFixed(2)} DZD. Réf: 88429104`;
      render();
    };
  }

  document.querySelectorAll<HTMLButtonElement>('[data-open-session]').forEach((btn) => {
    btn.onclick = () => {
      state.activeCheckoutSessionId = btn.dataset.openSession ?? null;
      render();
    };
  });

  const handleSimNotifyForSession = async (sessionId: string) => {
    const s = checkoutSandbox.sessions.find((x) => x.id === sessionId);
    if (!s) return;
    const msg =
      state.locale === 'ar'
        ? `بريد الجزائر: تم استلام تحويل بريدي موب بمبلغ ${s.expectedAmountDzd.toFixed(2)} دج مرجع ${Math.floor(
            10000000 + Math.random() * 89999999
          )}`
        : `Algérie Poste: Vous avez reçu un virement BaridiMob de ${s.expectedAmountDzd.toFixed(2)} DZD. Réf: ${Math.floor(
            10000000 + Math.random() * 89999999
          )}`;
    const res = await checkoutSandbox.ingestBankNotification(msg);
    if (res.matched) {
      showToast(
        state.locale === 'ar'
          ? `تمت المطابقة وتأكيد ${s.orderId} تلقائياً!`
          : `Matched & Confirmed ${s.orderId}!`
      );
    }
    render();
  };

  document.querySelectorAll<HTMLButtonElement>('[data-sim-notify-session]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.simNotifySession;
      if (id) void handleSimNotifyForSession(id);
    };
  });

  const modalSimNotify = document.getElementById('btn-modal-sim-notify');
  if (modalSimNotify) {
    modalSimNotify.onclick = () => {
      const id = modalSimNotify.dataset.sessionId;
      if (id) void handleSimNotifyForSession(id);
    };
  }

  document.querySelectorAll<HTMLButtonElement>('[data-approve-session]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.approveSession;
      if (!id) return;
      await checkoutSandbox.manualApprove(id);
      showToast(state.locale === 'ar' ? 'تم اعتماد الجلسة وإرسال Webhook' : 'Approved & Webhook Fired');
      render();
    };
  });

  const notifyInput = document.getElementById('input-notify-text') as HTMLInputElement | null;
  if (notifyInput) {
    notifyInput.oninput = () => {
      state.checkoutNotifyText = notifyInput.value;
    };
  }

  const sendCustomNotify = document.getElementById('btn-send-custom-notify');
  if (sendCustomNotify) {
    sendCustomNotify.onclick = async () => {
      const text = state.checkoutNotifyText.trim();
      if (!text) return;
      const res = await checkoutSandbox.ingestBankNotification(text);
      if (res.matched && res.session) {
        showToast(
          state.locale === 'ar'
            ? `تم تأكيد ${res.session.orderId} عبر إشعار بريد الجزائر`
            : `Confirmed ${res.session.orderId} via credit alert`
        );
      } else {
        showToast(
          state.locale === 'ar'
            ? `تم تجاهل الإشعار (${res.reason})`
            : `Notification ignored (${res.reason})`
        );
      }
      render();
    };
  }

  const testDebitBtn = document.getElementById('btn-test-debit-notify');
  if (testDebitBtn) {
    testDebitBtn.onclick = async () => {
      const active = checkoutSandbox.sessions.find((s) => s.status !== 'CONFIRMED');
      const amt = active ? active.expectedAmountDzd.toFixed(2) : '2547.00';
      const debitMsg =
        state.locale === 'ar'
          ? `بريد الجزائر: تم خصم مبلغ ${amt} دج من حسابك (تحويل صادر)`
          : `Algérie Poste: Votre compte a été débité de ${amt} DZD (virement effectué)`;
      state.checkoutNotifyText = debitMsg;
      const res = await checkoutSandbox.ingestBankNotification(debitMsg);
      showToast(
        state.locale === 'ar'
          ? `حماية فعّالة: تم تجاهل إشعار الخصم الصادر (${res.reason})`
          : `Protected: outgoing debit ignored (${res.reason})`
      );
      render();
    };
  }

  // Snippet switcher & copy
  document.querySelectorAll<HTMLButtonElement>('[data-snippet-tab]').forEach((btn) => {
    btn.onclick = () => {
      const tab = btn.dataset.snippetTab as
        | 'link'
        | 'widget'
        | 'php'
        | 'nextjs'
        | 'telegram'
        | 'n8n'
        | 'docker'
        | 'woocommerce';
      state.checkoutSnippetTab = tab;
      render();
    };
  });

  const copySnippetBtn = document.getElementById('btn-copy-snippet');
  if (copySnippetBtn) {
    copySnippetBtn.onclick = () => {
      void navigator.clipboard?.writeText(getIntegrationSnippet(state.checkoutSnippetTab));
      showToast(UI_STRINGS[state.locale].copySuccess);
    };
  }

  // Generic copy buttons (inside modal)
  document.querySelectorAll<HTMLButtonElement>('[data-copy-text]').forEach((btn) => {
    btn.onclick = () => {
      const val = btn.dataset.copyText ?? '';
      void navigator.clipboard?.writeText(val);
      showToast(UI_STRINGS[state.locale].copySuccess);
    };
  });

  // Checkout Modal events
  const closeModalBtn = document.getElementById('btn-close-modal');
  if (closeModalBtn) {
    closeModalBtn.onclick = () => {
      state.activeCheckoutSessionId = null;
      render();
    };
  }
  const modalBackdrop = document.getElementById('checkout-modal-backdrop');
  if (modalBackdrop) {
    modalBackdrop.onclick = (e) => {
      if (e.target === modalBackdrop) {
        state.activeCheckoutSessionId = null;
        render();
      }
    };
  }

  const submitModalFile = async (file: File) => {
    const sid = state.activeCheckoutSessionId;
    if (!sid) return;
    state.checkoutBusy = true;
    render();
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const ocrText = isPdf ? (await lazyExtractPdfText(bytes)) ?? undefined : undefined;
      await checkoutSandbox.submitReceipt(sid, {
        fileName: file.name,
        mimeType: file.type || (isPdf ? 'application/pdf' : 'image/png'),
        bytes,
        ocrText,
      });
    } finally {
      state.checkoutBusy = false;
      render();
    }
  };

  const modalDropzone = document.getElementById('modal-dropzone');
  const modalFileInput = document.getElementById('modal-file-input') as HTMLInputElement | null;
  if (modalDropzone && modalFileInput) {
    modalDropzone.onclick = () => modalFileInput.click();
    modalDropzone.ondragover = (e) => {
      e.preventDefault();
    };
    modalDropzone.ondrop = (e) => {
      e.preventDefault();
      const f = e.dataTransfer?.files?.[0];
      if (f) void submitModalFile(f);
    };
    modalFileInput.onchange = () => {
      const f = modalFileInput.files?.[0];
      if (f) void submitModalFile(f);
    };
  }

  document.querySelectorAll<HTMLButtonElement>('[data-sandbox-receipt]').forEach((btn) => {
    btn.onclick = async () => {
      const sid = state.activeCheckoutSessionId;
      if (!sid) return;
      const session = checkoutSandbox.sessions.find((s) => s.id === sid);
      if (!session) return;

      const mode = btn.dataset.sandboxReceipt as 'clean' | 'forged' | 'wrong-rip' | 'replay';
      state.checkoutBusy = true;
      render();
      try {
        if (mode === 'replay') {
          const prevBytes = checkoutSandbox.getLastCleanPdf();
          if (prevBytes) {
            await checkoutSandbox.submitReceipt(sid, {
              fileName: 'reused_previous_receipt_specimen.pdf',
              mimeType: 'application/pdf',
              bytes: prevBytes,
            });
          }
        } else {
          const sample = buildSandboxTestReceiptPdf({
            mode,
            amountDzd: session.expectedAmountDzd,
            merchantRip: session.merchantRip,
          });
          await checkoutSandbox.submitReceipt(sid, {
            fileName: sample.fileName,
            mimeType: 'application/pdf',
            bytes: sample.bytes,
          });
        }
      } finally {
        state.checkoutBusy = false;
        render();
      }
    };
  });
}

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'Escape' && state.activeCheckoutSessionId) {
    state.activeCheckoutSessionId = null;
    render();
  }
});

window.addEventListener('paste', (event: ClipboardEvent) => {
  if (state.tab !== 'inspector') return;
  const items = event.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.kind === 'file') {
      const file = item.getAsFile();
      if (file) {
        event.preventDefault();
        void handleFileSelect(file);
        break;
      }
    }
  }
});

render();
