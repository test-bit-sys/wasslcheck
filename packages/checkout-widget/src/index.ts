export interface PublicCheckoutSession {
  id: string;
  orderId: string;
  description: string;
  merchantRip: string;
  baseAmountDzd: number;
  uniqueOffsetDzd: number;
  payableAmountDzd: number;
  currency: 'DZD';
  status: 'PENDING' | 'RECEIPT_VERIFIED' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED';
  confirmationMethod: string;
  requireBankSignal: boolean;
  expiresAtIso: string;
  rejectionReasonAr?: string;
  rejectionReasonEn?: string;
  receiptSummary?: {
    fileName: string;
    trustScore: number;
    verdict: string;
    transactionId: string | null;
  };
}

export interface OpenCheckoutOptions {
  apiBase?: string;
  /** Backwards-compatible alias for apiBase */
  serverUrl?: string;
  sessionId: string;
  locale?: 'ar' | 'fr' | 'en';
  sandboxMode?: boolean;
  onConfirmed?: (session: PublicCheckoutSession) => void;
  onStatusChange?: (session: PublicCheckoutSession) => void;
  onClose?: () => void;
}

const WIDGET_CSS = `
  :host { all: initial; font-family: 'Readex Pro', system-ui, -apple-system, 'Segoe UI', sans-serif; }
  * { box-sizing: border-box; }
  .backdrop {
    position: fixed; inset: 0; z-index: 999999;
    background: rgba(17, 19, 21, 0.56);
    backdrop-filter: blur(4px);
    display: flex; align-items: center; justify-content: center; padding: 16px;
  }
  .modal {
    width: 100%; max-width: 480px; max-height: 92vh; overflow-y: auto;
    background: #ffffff; color: #111315;
    border: 1px solid #e6e6e2; border-radius: 16px;
    box-shadow: 0 24px 60px rgba(17, 19, 21, 0.22);
  }
  .head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 16px 20px; border-bottom: 1px solid #e6e6e2;
  }
  .brand { display: flex; align-items: center; gap: 10px; }
  .brand strong { display: block; font-size: 0.94rem; color: #111315; }
  .brand span { display: block; font-size: 0.74rem; color: #5b616a; }
  .close-btn {
    border: 1px solid #e6e6e2; background: #f7f7f5; color: #5b616a;
    width: 30px; height: 30px; border-radius: 8px; cursor: pointer;
    display: grid; place-items: center; font-size: 16px;
  }
  .close-btn:hover { color: #111315; border-color: #cfd2cc; }
  .body { padding: 18px 20px 22px; display: flex; flex-direction: column; gap: 14px; }
  .mono { font-family: 'IBM Plex Mono', ui-monospace, monospace; direction: ltr; unicode-bidi: isolate; font-variant-numeric: tabular-nums; }
  .step-box {
    background: #f7f7f5; border: 1px solid #e6e6e2; border-radius: 12px; padding: 14px;
  }
  .step-title {
    font-size: 0.76rem; font-weight: 600; color: #5b616a; margin-bottom: 10px;
    display: flex; align-items: center; justify-content: space-between;
  }
  .amount-row {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    background: #ffffff; border: 1px solid #e6e6e2; border-radius: 10px; padding: 11px 13px;
    margin-bottom: 8px;
  }
  .amount-val { font-size: 1.25rem; font-weight: 700; color: #0b5d47; }
  .rip-val { font-size: 0.92rem; font-weight: 600; color: #111315; word-break: break-all; }
  .unique-hint {
    font-size: 0.74rem; color: #b5810a; background: #fbf6e8;
    border-radius: 8px; padding: 7px 10px; margin-bottom: 10px;
  }
  .copy-btn {
    border: 1px solid #e6e6e2; background: #f7f7f5; color: #111315;
    padding: 6px 10px; border-radius: 7px; font-size: 0.74rem; font-weight: 600;
    cursor: pointer; font-family: inherit; white-space: nowrap;
  }
  .copy-btn:hover { border-color: #0b5d47; color: #0b5d47; background: #ecf5f2; }
  .upload-box {
    border: 1.5px dashed #cfd2cc; border-radius: 12px; background: #ffffff;
    padding: 20px 14px; text-align: center; cursor: pointer;
    transition: all 0.15s ease;
  }
  .upload-box:hover { border-color: #0b5d47; background: #ecf5f2; }
  .upload-box strong { display: block; font-size: 0.88rem; margin-bottom: 3px; }
  .upload-box span { display: block; font-size: 0.76rem; color: #5b616a; margin-bottom: 12px; }
  .btn-primary {
    background: #0b5d47; color: #ffffff; border: none; border-radius: 8px;
    padding: 9px 16px; font-family: inherit; font-size: 0.82rem; font-weight: 600; cursor: pointer;
  }
  .btn-primary:hover { background: #084736; }
  .sandbox-row {
    display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; justify-content: center;
  }
  .pill {
    border: 1px solid #e6e6e2; background: #ffffff; color: #111315;
    padding: 5px 10px; border-radius: 999px; font-size: 0.73rem; font-weight: 500;
    cursor: pointer; font-family: inherit;
  }
  .pill:hover { border-color: #0b5d47; color: #0b5d47; }
  .pill-bad { border-color: #fecaca; color: #c81e1e; }
  .pill-bad:hover { background: #fef2f2; }
  .banner {
    border-radius: 12px; padding: 14px; font-size: 0.84rem; line-height: 1.55;
  }
  .banner-bad { background: #fef2f2; border: 1px solid #fecaca; color: #c81e1e; }
  .banner-wait { background: #fbf6e8; border: 1px solid #fde68a; color: #92400e; }
  .banner-ok { background: #ecf5f2; border: 1px solid #b7e1d3; color: #0b5d47; text-align: center; padding: 24px 16px; }
  .banner-ok h3 { margin: 8px 0 4px; font-size: 1.12rem; }
  .pulse {
    display: inline-block; width: 8px; height: 8px; border-radius: 50%;
    background: #b5810a; margin-inline-end: 6px; animation: pulse 1.3s infinite;
  }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
  .foot {
    padding: 10px 20px; border-top: 1px solid #e6e6e2; background: #f7f7f5;
    font-size: 0.72rem; color: #5b616a; display: flex; justify-content: space-between; align-items: center;
  }
`;

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}

/**
 * Open the Shadow-DOM isolated BaridiMob Auto-Verify Checkout Modal for a session created on your WasslCheck server.
 */
export function open(options: OpenCheckoutOptions): { close: () => void } {
  const locale = options.locale ?? 'ar';
  const isAr = locale === 'ar';
  const apiBase = (options.apiBase ?? options.serverUrl ?? '').replace(/\/$/, '');

  const host = document.createElement('div');
  host.setAttribute('data-wasslcheck-checkout', options.sessionId);
  const shadow = host.attachShadow({ mode: 'open' });
  document.body.appendChild(host);

  let session: PublicCheckoutSession | null = null;
  let merchantName = 'WasslCheck Merchant';
  let busy = false;
  let copyHint = '';
  let pollTimer: number | null = null;
  let confirmedNotified = false;

  const cleanup = () => {
    if (pollTimer !== null) window.clearInterval(pollTimer);
    host.remove();
    options.onClose?.();
  };

  const formatRemaining = (expiresIso: string): string => {
    const secs = Math.max(0, Math.floor((Date.parse(expiresIso) - Date.now()) / 1000));
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const fetchSession = async () => {
    try {
      const resp = await fetch(`${apiBase}/api/v1/sessions/${encodeURIComponent(options.sessionId)}`);
      if (!resp.ok) return;
      const data = (await resp.json()) as { session: PublicCheckoutSession; merchantName?: string };
      const prevStatus = session?.status;
      session = data.session;
      if (data.merchantName) merchantName = data.merchantName;
      if (prevStatus !== session.status) {
        options.onStatusChange?.(session);
      }
      if (session.status === 'CONFIRMED' && !confirmedNotified) {
        confirmedNotified = true;
        if (pollTimer !== null) window.clearInterval(pollTimer);
        options.onConfirmed?.(session);
      }
      render();
    } catch {
      // transient network hiccup
    }
  };

  const uploadReceiptFile = async (file: File) => {
    if (!session || busy) return;
    busy = true;
    render();
    try {
      const base64 = arrayBufferToBase64(await file.arrayBuffer());
      const resp = await fetch(
        `${apiBase}/api/v1/sessions/${encodeURIComponent(session.id)}/receipt`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type,
            bytesBase64: base64,
          }),
        }
      );
      const data = (await resp.json()) as { session?: PublicCheckoutSession };
      if (data.session) {
        session = data.session;
        options.onStatusChange?.(session);
        if (session.status === 'CONFIRMED' && !confirmedNotified) {
          confirmedNotified = true;
          options.onConfirmed?.(session);
        }
      }
    } finally {
      busy = false;
      render();
    }
  };

  const triggerSandboxSpecimen = async (mode: 'clean' | 'tampered' | 'wrong_rip') => {
    if (!session || busy) return;
    busy = true;
    render();
    try {
      const resp = await fetch(
        `${apiBase}/api/v1/sessions/${encodeURIComponent(session.id)}/demo-submit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode }),
        }
      );
      const data = (await resp.json()) as { session?: PublicCheckoutSession };
      if (data.session) {
        session = data.session;
        options.onStatusChange?.(session);
        if (session.status === 'CONFIRMED' && !confirmedNotified) {
          confirmedNotified = true;
          options.onConfirmed?.(session);
        }
      }
    } finally {
      busy = false;
      render();
    }
  };

  const render = () => {
    const dir = isAr ? 'rtl' : 'ltr';
    let bodyHtml = `<div style="padding:30px;text-align:center;color:#5b616a;">${isAr ? 'جاري تحميل جلسة الدفع...' : 'Loading checkout session...'}</div>`;

    if (session) {
      if (session.status === 'CONFIRMED') {
        const methodText =
          session.confirmationMethod === 'dual_pdf_and_notification'
            ? isAr
              ? 'تأكيد مزدوج 100%: وصل PDF سليم + إشعار استلام حقيقي من بريد الجزائر'
              : 'Dual Verified: Forensic PDF + Algérie Poste Credit Notification'
            : session.confirmationMethod === 'forensic_auto_approve'
              ? isAr
                ? 'تم التحقق الجنائي الآلي الفوري من وصل BaridiMob'
                : 'Verified via Automated Forensic Engine'
              : isAr
                ? 'تم تأكيد استلام الدفع بنجاح'
                : 'Payment Confirmed';

        bodyHtml = `
          <div class="banner banner-ok">
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#0B5D47" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/>
            </svg>
            <h3>${isAr ? 'تم تأكيد الدفع بنجاح!' : 'Payment Confirmed!'}</h3>
            <div style="font-size:0.82rem;margin-bottom:10px;">${esc(methodText)}</div>
            <div class="mono" style="font-size:0.82rem;font-weight:600;">${esc(session.orderId)} • ${session.payableAmountDzd.toFixed(2)} DZD</div>
            <div style="margin-top:14px;">
              <button type="button" class="btn-primary" id="wc-done">${isAr ? 'متابعة والعودة للموقع' : 'Continue to Merchant'}</button>
            </div>
          </div>
        `;
      } else {
        const statusBanner =
          session.status === 'REJECTED'
            ? `<div class="banner banner-bad">
                 <strong>${isAr ? 'تم رفض الوصل تلقائياً:' : 'Receipt Automatically Rejected:'}</strong>
                 <div>${esc(isAr ? session.rejectionReasonAr : session.rejectionReasonEn)}</div>
               </div>`
            : session.status === 'RECEIPT_VERIFIED'
              ? `<div class="banner banner-wait">
                   <div><span class="pulse"></span><strong>${isAr ? 'تم التحقق الجنائي من الوصل بنجاح (سليم)' : 'Receipt Passed Forensic Check'}</strong></div>
                   <div style="margin-top:4px;font-size:0.78rem;">${
                     isAr
                       ? 'بانتظار إشعار الاستلام التلقائي من بريد الجزائر على جهاز التاجر لتفعيل الطلب فوراً...'
                       : 'Waiting for incoming Algérie Poste credit notification to auto-unlock...'
                   }</div>
                 </div>`
              : '';

        bodyHtml = `
          ${statusBanner}

          <div class="step-box">
            <div class="step-title">
              <span>${isAr ? '1. حوّل المبلغ الدقيق عبر تطبيق BaridiMob' : '1. Transfer exact amount via BaridiMob'}</span>
              <span class="mono">${formatRemaining(session.expiresAtIso)}</span>
            </div>

            ${
              session.uniqueOffsetDzd > 0
                ? `<div class="unique-hint">${
                    isAr
                      ? `مبلغ فريد للمطابقة الآلية (+${session.uniqueOffsetDzd} دج فوق ${session.baseAmountDzd} دج) — يرجى تحويل الرقم بالضبط كما هو.`
                      : `Unique reconciliation amount (+${session.uniqueOffsetDzd} DZD) — please transfer the exact figure.`
                  }</div>`
                : ''
            }

            <div class="amount-row">
              <div>
                <div style="font-size:0.7rem;color:#5b616a;">${isAr ? 'المبلغ المطلوب تحويله' : 'Exact Payable Amount'}</div>
                <div class="amount-val mono">${session.payableAmountDzd.toLocaleString('en-US', { minimumFractionDigits: 2 })} DZD</div>
              </div>
              <button type="button" class="copy-btn" data-copy="${session.payableAmountDzd}">${isAr ? 'نسخ المبلغ' : 'Copy'}</button>
            </div>

            <div class="amount-row" style="margin-bottom:0;">
              <div style="min-width:0;">
                <div style="font-size:0.7rem;color:#5b616a;">${isAr ? 'رقم RIP المستلم (حساب التاجر)' : 'Merchant Recipient RIP'}</div>
                <div class="rip-val mono">${esc(session.merchantRip)}</div>
              </div>
              <button type="button" class="copy-btn" data-copy="${esc(session.merchantRip)}">${isAr ? 'نسخ RIP' : 'Copy RIP'}</button>
            </div>
            ${copyHint ? `<div style="font-size:0.72rem;color:#0b5d47;margin-top:6px;">${esc(copyHint)}</div>` : ''}
          </div>

          <div class="step-box">
            <div class="step-title">
              <span>${isAr ? '2. ارفع وصل التحويل (PDF الأصلي من BaridiMob)' : '2. Upload native BaridiMob PDF receipt'}</span>
            </div>
            <div class="upload-box" id="wc-drop">
              <strong>${busy ? (isAr ? 'جاري الفحص الجنائي للوصل...' : 'Running forensic check...') : isAr ? 'اسحب ملف الوصل PDF هنا أو اختره' : 'Drop BaridiMob PDF receipt here'}</strong>
              <span>${isAr ? 'يتحقق النظام آلياً من بنية PDF، رقم RIP، المبلغ، وعدم التكرار' : 'Automatically verifies PDF structure, RIP, amount, and replay status'}</span>
              <input type="file" id="wc-file" accept=".pdf,image/png,image/jpeg" hidden />
              <button type="button" class="btn-primary" id="wc-pick" ${busy ? 'disabled' : ''}>${isAr ? 'رفع الوصل للتحقق الآلي' : 'Upload Receipt'}</button>
            </div>
            ${
              options.sandboxMode
                ? `<div class="sandbox-row">
                     <button type="button" class="pill" data-sandbox="clean">${isAr ? 'تجربة: وصل سليم' : 'Test: Clean PDF'}</button>
                     <button type="button" class="pill pill-bad" data-sandbox="tampered">${isAr ? 'تجربة: وصل مزوّر' : 'Test: Forged PDF'}</button>
                     <button type="button" class="pill pill-bad" data-sandbox="wrong_rip">${isAr ? 'تجربة: RIP خاطئ' : 'Test: Wrong RIP'}</button>
                   </div>`
                : ''
            }
          </div>
        `;
      }
    }

    shadow.innerHTML = `
      <style>${WIDGET_CSS}</style>
      <div class="backdrop" dir="${dir}">
        <div class="modal" role="dialog" aria-modal="true">
          <div class="head">
            <div class="brand">
              <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
                <rect width="32" height="32" rx="8" fill="#0B5D47"/>
                <path d="M10 9.5C10 8.67 10.67 8 11.5 8H20.5C21.33 8 22 8.67 22 9.5V23.2L19.5 21.5L17 23.2L14.5 21.5L12 23.2L10 21.8V9.5Z" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/>
                <path d="M13.2 14.8L15.1 16.7L19 12.6" stroke="#E0AD38" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <div>
                <strong>${esc(merchantName)}</strong>
                <span>${esc(session?.description ?? 'BaridiMob Auto-Verify Checkout')}</span>
              </div>
            </div>
            <button type="button" class="close-btn" id="wc-close" aria-label="Close">×</button>
          </div>
          <div class="body">${bodyHtml}</div>
          <div class="foot">
            <span>Powered by WasslCheck Open-Source</span>
            <span class="mono">${esc(session?.orderId ?? '')}</span>
          </div>
        </div>
      </div>
    `;

    shadow.getElementById('wc-close')?.addEventListener('click', cleanup);
    shadow.getElementById('wc-done')?.addEventListener('click', cleanup);

    const fileInput = shadow.getElementById('wc-file') as HTMLInputElement | null;
    const pickBtn = shadow.getElementById('wc-pick');
    const dropBox = shadow.getElementById('wc-drop');

    pickBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput?.click();
    });
    dropBox?.addEventListener('click', () => fileInput?.click());
    dropBox?.addEventListener('dragover', (e) => e.preventDefault());
    dropBox?.addEventListener('drop', (e) => {
      e.preventDefault();
      const f = (e as DragEvent).dataTransfer?.files?.[0];
      if (f) void uploadReceiptFile(f);
    });
    fileInput?.addEventListener('change', () => {
      const f = fileInput.files?.[0];
      if (f) void uploadReceiptFile(f);
    });

    shadow.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.copy ?? '';
        void navigator.clipboard?.writeText(val);
        copyHint = isAr ? `تم النسخ: ${val}` : `Copied: ${val}`;
        render();
      });
    });

    shadow.querySelectorAll<HTMLButtonElement>('[data-sandbox]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.sandbox as 'clean' | 'tampered' | 'wrong_rip';
        void triggerSandboxSpecimen(mode);
      });
    });
  };

  render();
  void fetchSession();
  pollTimer = window.setInterval(() => {
    if (session && (session.status === 'PENDING' || session.status === 'RECEIPT_VERIFIED')) {
      void fetchSession();
    }
  }, 2200);

  return { close: cleanup };
}
