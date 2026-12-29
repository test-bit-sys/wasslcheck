import {
  ALL_SYNTHETIC_FIXTURE_IDS,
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
import { UI_STRINGS } from './i18n.js';
import './styles.css';

type TabId = 'inspector' | 'banking' | 'ledger' | 'guide';

interface LoadedFileState {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  rgba?: ImageRgbaData;
  ocrText?: string;
}

const replayStore = new LocalStorageReplayStore('wasslcheck:replay-ledger:v1');

const state: {
  locale: Locale;
  theme: 'dark' | 'light';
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
} = {
  locale: 'ar',
  theme: 'dark',
  tab: 'inspector',
  expectedRip: loadSavedSetting('wasslcheck:merchant-rip', '00799999000000020091'),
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
  const rgba = isImage ? await decodeImageFileToRgba(file) : undefined;
  state.loadedFile = {
    fileName: file.name || 'pasted-receipt.png',
    mimeType: file.type || (isImage ? 'image/png' : 'application/pdf'),
    bytes,
    rgba,
  };
  await runAnalysis();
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

  // First submission 2 hours earlier (legitimate)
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

  // Second submission right now -> CAUGHT!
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

  // Draw original screenshot pixels
  const imgData = new ImageData(new Uint8ClampedArray(data), width, height);
  ctx.putImageData(imgData, 0, 0);

  if (!state.showElaOverlay) return;

  // Render smooth thermal ELA heatmap over suspicious cells
  const cellW = width / heatmap.gridWidth;
  const cellH = height / heatmap.gridHeight;

  ctx.save();
  for (let gy = 0; gy < heatmap.gridHeight; gy += 1) {
    for (let gx = 0; gx < heatmap.gridWidth; gx += 1) {
      const score = heatmap.cells[gy * heatmap.gridWidth + gx];
      if (score <= 0.08) continue;

      const alpha = Math.min(0.9, score * state.elaOpacity);
      // Color ramp: amber -> orange -> forensic crimson
      const r = 255;
      const g = Math.round(Math.max(20, 220 * (1 - score)));
      const b = Math.round(30 * (1 - score));
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.fillRect(gx * cellW, gy * cellH, Math.ceil(cellW), Math.ceil(cellH));

      if (score >= 0.72) {
        ctx.strokeStyle = `rgba(255, 45, 45, ${Math.min(1, state.elaOpacity + 0.2)})`;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(gx * cellW + 0.5, gy * cellH + 0.5, cellW - 1, cellH - 1);
      }
    }
  }
  ctx.restore();
}

function renderGaugeSvg(score: number): string {
  const radius = 39;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - score / 100);
  const stroke =
    score >= 85 ? '#10b981' : score >= 65 ? '#f59e0b' : '#ef4444';

  return `
    <div class="gauge-wrap">
      <svg width="96" height="96" viewBox="0 0 96 96">
        <circle cx="48" cy="48" r="${radius}" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="8" />
        <circle
          cx="48" cy="48" r="${radius}" fill="none"
          stroke="${stroke}" stroke-width="8" stroke-linecap="round"
          stroke-dasharray="${circumference.toFixed(1)}"
          stroke-dashoffset="${dashOffset.toFixed(1)}"
          transform="rotate(-90 48 48)"
        />
      </svg>
      <div class="gauge-label">
        <span>${score}</span>
        <small class="ltr-tag">/ 100</small>
      </div>
    </div>
  `;
}

function renderFindingBadge(f: ForensicFinding): string {
  const cls =
    f.severity === 'critical' || f.severity === 'high'
      ? 'badge-danger'
      : f.severity === 'medium' || f.severity === 'low'
        ? 'badge-warn'
        : f.severity === 'pass'
          ? 'badge-pass'
          : 'badge-info';
  const penalty = f.penalty > 0 ? ` (-${f.penalty})` : '';
  return `<span class="demo-badge ${cls}">${esc(f.severity.toUpperCase())}${penalty}</span>`;
}

function renderInspectorTab(): string {
  const t = UI_STRINGS[state.locale];
  const report = state.report;

  const demoCardsHtml = ALL_SYNTHETIC_FIXTURE_IDS.map((id) => {
    const fx = getSyntheticFixture(id);
    const isDanger = id.includes('forged') || id.includes('invalid') || id.includes('tampered');
    const desc =
      state.locale === 'ar'
        ? fx.descriptionAr
        : state.locale === 'fr'
          ? fx.descriptionFr
          : fx.descriptionEn;
    const badgeText = isDanger
      ? state.locale === 'ar'
        ? 'مزوّر / خطر'
        : state.locale === 'fr'
          ? 'Falsifié'
          : 'Tampered'
      : state.locale === 'ar'
        ? 'سليم'
        : state.locale === 'fr'
          ? 'Intègre'
          : 'Clean';

    return `
      <button type="button" class="demo-card ${isDanger ? 'danger-demo' : ''}" data-demo-id="${id}">
        <span class="demo-badge ${isDanger ? 'badge-danger' : 'badge-pass'}">${badgeText}</span>
        <strong class="mono">${esc(fx.fileName)}</strong>
        <span>${esc(desc)}</span>
      </button>
    `;
  }).join('');

  let reportHtml = `
    <div class="card" style="text-align:center; padding: 38px 20px; color: var(--text-muted);">
      <div style="font-size:2.2rem; margin-bottom:8px;">🛡️</div>
      <div>${esc(t.noFileYet)}</div>
    </div>
  `;

  if (report) {
    const f = report.extractedFields;
    const pdf = report.pdfInspection;
    const img = report.imageInspection;

    const extractedItems: Array<{ label: string; value: string; mono?: boolean }> = [
      { label: 'Issuer / الجهة', value: `${f.issuer.toUpperCase()} (${f.operationType})` },
      { label: 'Amount / المبلغ', value: f.amountDzd !== null ? `${f.amountDzd.toLocaleString('en-US')} DZD` : '—', mono: true },
      { label: 'Fee / العمولة', value: f.feeDzd !== null ? `${f.feeDzd} DZD` : '—', mono: true },
      { label: 'Timestamp / التوقيت', value: f.timestampRaw ?? '—', mono: true },
      { label: 'Transaction ID / رقم العملية', value: f.transactionId ?? '—', mono: true },
      { label: 'Receiver RIP / المستلم', value: f.receiverRip ?? f.maskedAccounts[0] ?? '—', mono: true },
      { label: 'Sender RIP / المرسل', value: f.senderRip ?? '—', mono: true },
      ...(f.orderNumber ? [{ label: 'SATIM Order #', value: f.orderNumber, mono: true }] : []),
      ...(f.authCode ? [{ label: 'SATIM Auth Code', value: f.authCode, mono: true }] : []),
      { label: 'File SHA-256', value: `${report.fileSha256.slice(0, 18)}…`, mono: true },
    ];

    const pdfXrayHtml = pdf
      ? `
        <div class="card">
          <div class="card-title">
            <span>🔬 ${esc(t.pdfXrayTitle)}</span>
            <button type="button" class="btn" id="btn-export-profile">${esc(t.exportProfileBtn)}</button>
          </div>
          <div class="kv-grid">
            <div class="kv-item"><small><span class="ltr-tag">PDF Version</span></small><strong class="mono">${esc(pdf.pdfVersion ?? '—')}</strong></div>
            <div class="kv-item"><small><span class="ltr-tag">/Producer</span></small><strong class="mono">${esc(pdf.producer ?? '—')}</strong></div>
            <div class="kv-item"><small><span class="ltr-tag">/Creator</span></small><strong class="mono">${esc(pdf.creator ?? '—')}</strong></div>
            <div class="kv-item"><small><span class="ltr-tag">XMP CreatorTool</span></small><strong class="mono">${esc(pdf.xmpCreatorTool ?? '—')}</strong></div>
            <div class="kv-item"><small><span class="ltr-tag">%%EOF Revisions</span></small><strong class="mono" style="color:${pdf.hasIncrementalUpdates ? 'var(--danger)' : 'var(--accent)'}">${pdf.eofCount}</strong></div>
            <div class="kv-item"><small><span class="ltr-tag">Whiteout Cover Boxes</span></small><strong class="mono" style="color:${pdf.whiteoutBoxes.length > 0 ? 'var(--danger)' : 'var(--accent)'}">${pdf.whiteoutBoxes.length}</strong></div>
            <div class="kv-item"><small><span class="ltr-tag">Annotations / FreeText</span></small><strong class="mono" style="color:${pdf.annotationCount > 0 ? 'var(--danger)' : 'var(--accent)'}">${pdf.annotationCount} (${pdf.freeTextAnnotationCount})</strong></div>
            <div class="kv-item"><small><span class="ltr-tag">Font Families (${pdf.uniqueFontFamilies.length})</span></small><strong class="mono">${esc(pdf.uniqueFontFamilies.join(', ') || '—')}</strong></div>
            <div class="kv-item"><small><span class="ltr-tag">CreationDate</span></small><strong class="mono">${esc(pdf.creationDateIso ?? '—')}</strong></div>
            <div class="kv-item"><small><span class="ltr-tag">ModDate (Δ ${pdf.dateDeltaSeconds ?? 0}s)</span></small><strong class="mono">${esc(pdf.modDateIso ?? '—')}</strong></div>
          </div>
        </div>
      `
      : '';

    const imageElaHtml =
      img && state.loadedFile?.rgba
        ? `
        <div class="card">
          <div class="card-title">
            <span>🔥 ${esc(t.imageElaTitle)}</span>
            <span class="mono" style="font-size:0.78rem; color:var(--text-muted)">dHash: ${esc(img.dHashHex ?? '—')}</span>
          </div>
          <div class="ela-stage">
            <div class="ela-controls">
              <label class="checkbox-row" style="margin:0">
                <input type="checkbox" id="chk-ela-overlay" ${state.showElaOverlay ? 'checked' : ''} />
                <span>${esc(t.elaOverlayToggle)}</span>
              </label>
              <label style="display:flex; align-items:center; gap:8px;">
                <span>${esc(t.elaOpacityLabel)}:</span>
                <input type="range" id="range-ela-opacity" min="0.15" max="0.95" step="0.05" value="${state.elaOpacity}" />
              </label>
            </div>
            <div class="ela-canvas-wrap">
              <canvas id="ela-canvas"></canvas>
            </div>
            <div class="kv-grid" style="width:100%;">
              <div class="kv-item"><small>Format & Size</small><strong class="mono">${img.format.toUpperCase()} • ${img.width ?? '?'}×${img.height ?? '?'}</strong></div>
              <div class="kv-item"><small>Editor Software Tags</small><strong class="mono" style="color:${img.matchedEditorSignatures.length ? 'var(--danger)' : 'var(--accent)'}">${esc(img.matchedEditorSignatures.join(', ') || 'None')}</strong></div>
              <div class="kv-item"><small>ELA Outlier Hotspots</small><strong class="mono">${img.heatmap?.suspiciousCellCount ?? 0} cells</strong></div>
              <div class="kv-item"><small>Flat Cover Patches</small><strong class="mono">${img.flatPatchCount}</strong></div>
            </div>
          </div>
        </div>
      `
        : '';

    reportHtml = `
      <div class="verdict-banner verdict-${report.verdict}">
        ${renderGaugeSvg(report.trustScore)}
        <div class="verdict-info">
          <h3>${esc(t.verdictLabels[report.verdict])}</h3>
          <p>${esc(report.summary[state.locale])}</p>
          <div class="actions-bar">
            <button type="button" class="btn" id="btn-download-json">⬇️ ${esc(t.exportJsonBtn)}</button>
            <span class="mono" style="font-size:0.78rem; color:var(--text-muted); align-self:center;">${esc(report.fileName)}</span>
          </div>
        </div>
      </div>

      <div class="safety-note">⚠️ ${esc(report.safetyNotice[state.locale])}</div>

      <div class="card">
        <div class="card-title"><span>📋 ${esc(t.extractedTitle)}</span></div>
        <div class="kv-grid">
          ${extractedItems
            .map(
              (item) => `
            <div class="kv-item">
              <small>${esc(item.label)}</small>
              <strong class="${item.mono ? 'mono' : ''}">${esc(item.value)}</strong>
            </div>
          `
            )
            .join('')}
        </div>
      </div>

      ${imageElaHtml}
      ${pdfXrayHtml}

      <div class="card">
        <div class="card-title"><span>🔍 ${esc(t.findingsTitle)} (${report.findings.length})</span></div>
        <div class="findings-list">
          ${report.findings
            .map(
              (item) => `
            <div class="finding-card sev-${item.severity}">
              <div class="finding-head">
                <strong>${esc(item.title[state.locale])}</strong>
                ${renderFindingBadge(item)}
              </div>
              <p>${esc(item.detail[state.locale])}</p>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  return `
    <section class="hero">
      <h2>${esc(t.heroTitle)}</h2>
      <p>${esc(t.heroDesc)}</p>
    </section>

    <div class="grid-2">
      <div>
        <div class="card">
          <div class="dropzone" id="dropzone">
            <div class="dropzone-icon">📄🔍</div>
            <h3>${esc(t.dropTitle)}</h3>
            <p>${esc(t.dropSubtitle)}</p>
            <input type="file" id="file-input" accept=".pdf,image/png,image/jpeg,image/webp" hidden />
            <button type="button" class="btn btn-primary" id="btn-pick-file">${esc(t.dropButton)}</button>
          </div>
        </div>

        <div class="card">
          <div class="card-title"><span>🏪 ${esc(t.merchantBoxTitle)}</span></div>
          <div class="form-row">
            <label class="field">
              <span>${esc(t.expectedRipLabel)}</span>
              <input type="text" id="input-expected-rip" class="mono" value="${esc(state.expectedRip)}" placeholder="${esc(t.expectedRipPlaceholder)}" />
            </label>
            <label class="field">
              <span>${esc(t.expectedAmountLabel)}</span>
              <input type="number" id="input-expected-amount" class="mono" value="${esc(state.expectedAmount)}" placeholder="${esc(t.expectedAmountPlaceholder)}" />
            </label>
          </div>

          <label class="checkbox-row">
            <input type="checkbox" id="chk-record-replay" ${state.recordReplay ? 'checked' : ''} />
            <span>${esc(t.recordReplayLabel)}</span>
          </label>

          <details style="margin-top:8px;">
            <summary style="cursor:pointer; font-size:0.84rem; color:var(--text-muted);">${esc(t.ocrOptionalLabel)}</summary>
            <textarea id="input-ocr-text" rows="3" style="margin-top:8px;" placeholder="${esc(t.ocrPlaceholder)}">${esc(state.ocrText)}</textarea>
          </details>

          ${
            state.loadedFile
              ? `<div class="actions-bar"><button type="button" class="btn btn-primary" id="btn-reanalyze">🔄 ${esc(t.reanalyzeBtn)}</button></div>`
              : ''
          }
        </div>

        <div class="card">
          <div class="card-title"><span>🧪 ${esc(t.demoLabTitle)}</span></div>
          <p style="margin:0 0 10px; font-size:0.84rem; color:var(--text-muted);">${esc(t.demoLabSubtitle)}</p>
          <div class="demo-grid">${demoCardsHtml}</div>
          <div class="actions-bar" style="margin-top:14px;">
            <button type="button" class="btn btn-danger" id="btn-demo-replay">🔁 ${esc(t.demoReplayBtn)}</button>
          </div>
        </div>
      </div>

      <div>
        ${reportHtml}
      </div>
    </div>
  `;
}

function renderBankingTab(): string {
  const t = UI_STRINGS[state.locale];
  const digits = normalizeDigits(state.bankingInput);
  let accountHtml = '';

  if (digits.length > 0 && digits.length <= 10) {
    const conv = ccpToRip(digits);
    accountHtml = `
      <div class="kv-grid" style="margin-top:14px;">
        <div class="kv-item"><small>CCP Account</small><strong class="mono">${esc(conv.ccpNormalized)}</strong></div>
        <div class="kv-item"><small>Clé CCP (مفتاح CCP)</small><strong class="mono" style="color:var(--accent)">${esc(conv.ccpKey)}</strong></div>
        <div class="kv-item"><small>Clé RIP (Mod 97)</small><strong class="mono" style="color:var(--accent)">${esc(conv.ripKey)}</strong></div>
        <div class="kv-item"><small>Full 20-Digit RIP</small><strong class="mono">${esc(conv.rip)}</strong></div>
      </div>
      <div class="actions-bar">
        <button type="button" class="btn" id="btn-copy-rip" data-copy="${esc(conv.rip)}">📋 Copy RIP</button>
      </div>
    `;
  } else if (digits.length > 10) {
    const v = validateRibOrRip(digits);
    accountHtml = `
      <div class="verdict-banner ${v.valid ? 'verdict-LIKELY_AUTHENTIC' : 'verdict-LIKELY_FORGED'}" style="margin-top:14px;">
        <div class="verdict-info">
          <h3>${v.valid ? '✅ Valid Algerian RIP / RIB (Mod 97)' : '❌ Invalid RIP / RIB Checksum'}</h3>
          <p class="mono">${esc(v.normalized)} — ${esc(v.bankName)}</p>
        </div>
      </div>
      <div class="kv-grid">
        <div class="kv-item"><small>Bank Code</small><strong class="mono">${esc(v.bankCode)}</strong></div>
        <div class="kv-item"><small>Agency</small><strong class="mono">${esc(v.agencyCode)}</strong></div>
        <div class="kv-item"><small>Account / CCP</small><strong class="mono">${esc(v.ccpAccount)}${v.ccpKey ? ` / Clé ${v.ccpKey}` : ''}</strong></div>
        <div class="kv-item"><small>Provided vs Expected Key</small><strong class="mono">${esc(v.providedRipKey)} / ${esc(v.expectedRipKey)}</strong></div>
      </div>
    `;
  }

  const feeAmt = Number(state.feeAmountInput);
  const feeInfo = Number.isFinite(feeAmt) && feeAmt > 0 ? expectedBaridiMobFee(feeAmt) : null;

  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-title"><span>🏦 ${esc(t.bankingTitle)}</span></div>
        <p style="margin:0 0 12px; font-size:0.86rem; color:var(--text-muted);">${esc(t.bankingDesc)}</p>
        <label class="field">
          <span>${esc(t.ccpInputLabel)}</span>
          <input type="text" id="input-banking-acct" class="mono" value="${esc(state.bankingInput)}" placeholder="${esc(t.ccpInputPlaceholder)}" />
        </label>
        ${accountHtml}
      </div>

      <div class="card">
        <div class="card-title"><span>💳 ${esc(t.feeTableTitle)}</span></div>
        <label class="field" style="margin-bottom:14px;">
          <span>${esc(t.feeInputLabel)}</span>
          <input type="number" id="input-fee-amount" class="mono" value="${esc(state.feeAmountInput)}" />
        </label>

        ${
          feeInfo
            ? `
          <div class="kv-grid" style="margin-bottom:14px;">
            <div class="kv-item"><small>Expected Commission</small><strong class="mono" style="color:var(--accent); font-size:1.15rem;">${feeInfo.feeDzd} DZD</strong></div>
            <div class="kv-item"><small>Bracket / الشريحة</small><strong class="mono">${esc(feeInfo.tierLabel)}</strong></div>
            <div class="kv-item"><small>Daily Limit Check</small><strong style="color:${feeAmt <= 200000 && feeAmt >= 500 ? 'var(--accent)' : 'var(--danger)'}">${feeAmt > 200000 ? 'Exceeds 200,000 DZD!' : feeAmt < 500 ? 'Below 500 DZD min!' : 'Valid'}</strong></div>
          </div>
        `
            : ''
        }

        <table class="data-table">
          <thead>
            <tr>
              <th>Transfer Bracket (DZD)</th>
              <th>Official BaridiMob Fee</th>
            </tr>
          </thead>
          <tbody>
            <tr><td class="mono">500 – 10,000 DZD</td><td class="mono"><strong>12 DZD</strong></td></tr>
            <tr><td class="mono">10,001 – 20,000 DZD</td><td class="mono"><strong>15 DZD</strong></td></tr>
            <tr><td class="mono">20,001 – 30,000 DZD</td><td class="mono"><strong>18 DZD</strong></td></tr>
            <tr><td class="mono">30,001 – 40,000 DZD</td><td class="mono"><strong>21 DZD</strong></td></tr>
            <tr><td class="mono">40,001 – 200,000 DZD</td><td class="mono"><strong>24 DZD</strong></td></tr>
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
    <div class="card">
      <div class="card-title">
        <span>🔐 ${esc(t.ledgerTitle)} (${records.length})</span>
        <div class="actions-bar" style="margin:0;">
          <button type="button" class="btn" id="btn-ledger-export">⬇️ ${esc(t.ledgerExportBtn)}</button>
          <button type="button" class="btn btn-danger" id="btn-ledger-clear">🗑️ ${esc(t.ledgerClearBtn)}</button>
        </div>
      </div>
      <p style="margin:0 0 14px; font-size:0.86rem; color:var(--text-muted);">${esc(t.ledgerDesc)}</p>

      ${
        records.length === 0
          ? `<div style="padding:28px; text-align:center; color:var(--text-muted);">${esc(t.ledgerEmpty)}</div>`
          : `
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Salted SHA-256 Hash</th>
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
                  <td class="mono">${esc(r.hash.slice(0, 22))}…</td>
                  <td class="mono">${esc(r.dHashHex ?? '—')}</td>
                  <td>${esc(r.issuer.toUpperCase())}</td>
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
    <div class="card">
      <div class="card-title"><span>🛡️ ${esc(t.guideTitle)}</span></div>
      <p style="margin:0 0 12px; color:var(--text-muted); font-size:0.9rem;">${esc(t.guideSubtitle)}</p>

      <div class="guide-layers">
        <div class="layer-box">
          <h4>1. PDF Structural Forensics</h4>
          <p>Inspects raw PDF cross-reference tables, multiple <code>%%EOF</code> saves, <code>/Producer</code> &amp; XMP metadata (iLovePDF, Canva, Sejda), whiteout cover rectangles, FreeText overlays, and rogue injected fonts.</p>
        </div>
        <div class="layer-box">
          <h4>2. Algerian Banking &amp; Fee Math</h4>
          <p>Validates 20-digit RIP/RIB checksums via Bank of Algeria Modulo 97 rules, classic CCP keys (weights 4..13), official BaridiMob commission brackets (12/15/18/21/24 DZD), and the 200,000 DZD ceiling.</p>
        </div>
        <div class="layer-box">
          <h4>3. Screenshot Pixel Forensics (ELA)</h4>
          <p>Parses PNG/JPEG/Photoshop APP13 headers and computes localized Error Level / chroma-ringing &amp; flat-patch heatmaps so tampered digits visually glow over the screenshot.</p>
        </div>
        <div class="layer-box">
          <h4>4. Zero-PII Replay Guard</h4>
          <p>Combines salted SHA-256 transaction fingerprints with 64-bit perceptual <code>dHash</code> matching to catch reused genuine receipts even after WhatsApp/Messenger compression.</p>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><span>🧩 Chrome / Edge Extension (WhatsApp Web, Messenger &amp; Instagram)</span></div>
      <p style="font-size:0.88rem; color:var(--text-muted);">
        Load <code>apps/extension/dist</code> via <strong>chrome://extensions → Developer mode → Load unpacked</strong> to right-click any payment receipt image inside WhatsApp Web, Facebook Messenger, or Instagram and inspect it locally offline!
      </p>
      <pre class="code-block"># CLI usage for Algerian e-commerce bots &amp; developers:
npx wasslcheck inspect ./receipt.pdf --expected-rip 00799999000000020091 --expected-amount 15000 --replay-db ./seen.json --record
npx wasslcheck rip 200 --amount 15000
npx wasslcheck fingerprint ./genuine-baridimob.pdf --issuer baridimob</pre>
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

  let bodyHtml = '';
  if (state.tab === 'inspector') bodyHtml = renderInspectorTab();
  else if (state.tab === 'banking') bodyHtml = renderBankingTab();
  else if (state.tab === 'ledger') bodyHtml = renderLedgerTab();
  else bodyHtml = renderGuideTab();

  root.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="brand">
          <div class="brand-mark">و✓</div>
          <div>
            <h1>${esc(t.brandName)}</h1>
            <p>${esc(t.brandSub)}</p>
          </div>
        </div>

        <div class="topbar-controls">
          <span class="privacy-pill"><span class="privacy-dot"></span>${esc(t.privacyBadge)}</span>
          <button type="button" class="lang-btn ${state.locale === 'ar' ? 'active' : ''}" data-lang="ar">العربية</button>
          <button type="button" class="lang-btn ${state.locale === 'fr' ? 'active' : ''}" data-lang="fr">FR</button>
          <button type="button" class="lang-btn ${state.locale === 'en' ? 'active' : ''}" data-lang="en">EN</button>
          <button type="button" class="btn" id="btn-theme">${state.theme === 'dark' ? '☀️' : '🌙'}</button>
        </div>
      </header>

      <nav class="nav-tabs" role="tablist">
        <button type="button" class="tab-btn ${state.tab === 'inspector' ? 'active' : ''}" data-tab="inspector">🔍 ${esc(t.tabInspector)}</button>
        <button type="button" class="tab-btn ${state.tab === 'banking' ? 'active' : ''}" data-tab="banking">🧮 ${esc(t.tabBanking)}</button>
        <button type="button" class="tab-btn ${state.tab === 'ledger' ? 'active' : ''}" data-tab="ledger">🔐 ${esc(t.tabLedger)}</button>
        <button type="button" class="tab-btn ${state.tab === 'guide' ? 'active' : ''}" data-tab="guide">📘 ${esc(t.tabGuide)}</button>
      </nav>

      <main>${bodyHtml}</main>
    </div>
    ${state.toastMessage ? `<div class="toast">${esc(state.toastMessage)}</div>` : ''}
  `;

  bindEvents();
  drawElaCanvas();
}

function bindEvents(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
    btn.onclick = () => {
      state.locale = (btn.dataset.lang as Locale) ?? 'ar';
      render();
    };
  });

  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
    btn.onclick = () => {
      state.tab = (btn.dataset.tab as TabId) ?? 'inspector';
      render();
    };
  });

  const themeBtn = document.getElementById('btn-theme');
  if (themeBtn) {
    themeBtn.onclick = () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      render();
    };
  }

  // Dropzone & file input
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

  // Synthetic demos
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
}

// Global Ctrl+V clipboard screenshot paste handler!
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

// Boot with clean initial render
render();
