import type { CheckoutSession } from './types.js';

function escHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SHARED_CSS = `
  :root {
    --bg: #f7f7f5;
    --surface: #ffffff;
    --subtle: #f1f1ee;
    --border: #e6e6e2;
    --border-strong: #cfd2cc;
    --text: #111315;
    --muted: #5b616a;
    --brand: #0b5d47;
    --brand-hover: #084736;
    --brand-soft: #ecf5f2;
    --ok-border: #b7e1d3;
    --gold: #b5810a;
    --gold-soft: #fbf6e8;
    --warn: #b45309;
    --warn-soft: #fffbeb;
    --warn-border: #fde68a;
    --danger: #c81e1e;
    --danger-soft: #fef2f2;
    --danger-border: #fecaca;
    --font-sans: 'Readex Pro', system-ui, -apple-system, 'Segoe UI', sans-serif;
    --font-mono: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; min-height: 100vh;
    background: var(--bg); color: var(--text);
    font-family: var(--font-sans); line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .mono {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    direction: ltr; unicode-bidi: isolate;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 20px;
    box-shadow: 0 1px 2px rgba(17, 19, 21, 0.04);
  }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 7px;
    padding: 9px 14px; border-radius: 8px;
    border: 1px solid var(--border); background: var(--surface); color: var(--text);
    font-family: inherit; font-size: 0.84rem; font-weight: 500;
    cursor: pointer; text-decoration: none; white-space: nowrap;
    transition: all 0.14s ease;
  }
  .btn:hover { border-color: var(--border-strong); background: var(--subtle); }
  .btn-primary {
    background: var(--brand); border-color: var(--brand); color: #ffffff; font-weight: 600;
  }
  .btn-primary:hover { background: var(--brand-hover); border-color: var(--brand-hover); }
  .btn-danger {
    background: var(--surface); border-color: var(--danger-border); color: var(--danger);
  }
  .btn-danger:hover { background: var(--danger-soft); }
  .btn-xs { padding: 5px 10px; font-size: 0.76rem; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 4px 10px; border-radius: 999px; font-size: 0.74rem; font-weight: 600; white-space: nowrap;
  }
  .pill-ok { background: var(--brand-soft); color: var(--brand); border: 1px solid var(--ok-border); }
  .pill-warn { background: var(--warn-soft); color: var(--warn); border: 1px solid var(--warn-border); }
  .pill-bad { background: var(--danger-soft); color: var(--danger); border: 1px solid var(--danger-border); }
  .pill-info { background: #f0f9ff; color: #0369a1; border: 1px solid #bae6fd; }
  input, select, textarea {
    width: 100%; padding: 9px 12px; border-radius: 8px;
    border: 1px solid var(--border); background: var(--bg); color: var(--text);
    font-family: inherit; font-size: 0.86rem;
  }
  input:focus, select:focus, textarea:focus {
    outline: none; border-color: var(--brand); background: var(--surface);
  }
  label { display: block; font-size: 0.76rem; font-weight: 500; color: var(--muted); margin-bottom: 5px; }
  .toast {
    position: fixed; bottom: 20px; inset-inline-end: 20px; z-index: 200;
    background: var(--text); color: #ffffff; padding: 10px 16px; border-radius: 8px;
    font-size: 0.82rem; box-shadow: 0 8px 24px rgba(0,0,0,0.2); display: none;
  }
`;

const LOGO_SVG = `<svg width="30" height="30" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect width="32" height="32" rx="9" fill="#0B5D47"/>
  <path d="M10 9.5C10 8.67157 10.6716 8 11.5 8H20.5C21.3284 8 22 8.67157 22 9.5V23.2L19.5 21.5L17 23.2L14.5 21.5L12 23.2L10 21.8V9.5Z" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M13.2 14.8L15.1 16.7L19 12.6" stroke="#E0AD38" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/**
 * Standalone mobile-first Hosted BaridiMob Payment Page (`GET /pay/:sessionId`).
 * Merchants can share this URL directly on WhatsApp, YouCan, Shopify, or any site without writing JS!
 */
export function renderHostedPaymentPageHtml(params: {
  session: Omit<CheckoutSession, 'webhookUrl'>;
  merchantName: string;
  sandboxMode: boolean;
}): string {
  const { session, merchantName, sandboxMode } = params;
  const safeSessionJson = JSON.stringify(session).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>الدفع عبر BaridiMob — ${escHtml(merchantName)} | WasslCheck</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600;700&family=Readex+Pro:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    ${SHARED_CSS}
    .pay-shell { max-width: 540px; margin: 28px auto; padding: 0 16px 48px; display: flex; flex-direction: column; gap: 16px; }
    .pay-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .brand-row { display: flex; align-items: center; gap: 10px; }
    .brand-row strong { display: block; font-size: 0.98rem; }
    .brand-row span { display: block; font-size: 0.74rem; color: var(--muted); }
    .transfer-box {
      background: var(--bg); border: 1px solid var(--border); border-radius: 12px;
      padding: 14px 16px; display: flex; flex-direction: column; gap: 12px;
    }
    .transfer-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .amount-big { font-size: 1.55rem; font-weight: 700; color: var(--brand); }
    .rip-big { font-size: 0.95rem; font-weight: 600; word-break: break-all; }
    .hint-gold {
      background: var(--gold-soft); color: var(--gold); border-radius: 8px;
      padding: 8px 12px; font-size: 0.76rem; font-weight: 500;
    }
    .drop-area {
      border: 1.5px dashed var(--border-strong); border-radius: 12px; background: var(--bg);
      padding: 24px 16px; text-align: center; cursor: pointer; transition: all 0.15s ease;
    }
    .drop-area:hover, .drop-area.drag { border-color: var(--brand); background: var(--brand-soft); }
    .status-box {
      border-radius: 10px; padding: 13px 15px; font-size: 0.83rem; display: flex; flex-direction: column; gap: 6px;
    }
    .status-box.ok { background: var(--brand-soft); border: 1px solid var(--ok-border); color: var(--brand); }
    .status-box.warn { background: var(--warn-soft); border: 1px solid var(--warn-border); color: var(--warn); }
    .status-box.bad { background: var(--danger-soft); border: 1px solid var(--danger-border); color: var(--danger); }
    .step-badge {
      display: inline-flex; align-items: center; justify-content: center;
      width: 22px; height: 22px; border-radius: 999px; background: var(--brand-soft);
      color: var(--brand); font-family: var(--font-mono); font-size: 0.72rem; font-weight: 700;
    }
    .step-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; font-weight: 600; font-size: 0.9rem; }
    .sandbox-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .footer-note { text-align: center; font-size: 0.74rem; color: var(--muted); }
  </style>
</head>
<body>
  <main class="pay-shell">
    <div class="pay-header">
      <div class="brand-row">
        ${LOGO_SVG}
        <div>
          <strong>${escHtml(merchantName)}</strong>
          <span>الدفع الآلي عبر BaridiMob • WasslCheck</span>
        </div>
      </div>
      <span id="status-pill" class="pill pill-info">بانتظار الوصل</span>
    </div>

    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border);">
        <div>
          <div style="font-size:0.74rem; color:var(--muted);">الطلب / الوصف</div>
          <strong style="font-size:0.98rem;">${escHtml(session.description)}</strong>
          <div class="mono" style="font-size:0.75rem; color:var(--muted); margin-top:2px;">${escHtml(session.orderId)}</div>
        </div>
        <div style="text-align:end;">
          <div style="font-size:0.72rem; color:var(--muted);">الوقت المتبقي</div>
          <strong id="countdown" class="mono" style="font-size:0.96rem; color:var(--brand);">--:--</strong>
        </div>
      </div>

      <div class="step-head"><span class="step-badge">1</span><span>حوّل المبلغ الدقيق عبر تطبيق BaridiMob</span></div>

      <div class="transfer-box">
        <div class="transfer-item">
          <div>
            <div style="font-size:0.74rem; color:var(--muted);">المبلغ المطلوب تحويله بدقة</div>
            <div class="amount-big mono">${session.payableAmountDzd.toLocaleString('en-US', { minimumFractionDigits: 2 })} DZD</div>
          </div>
          <button type="button" class="btn btn-xs" data-copy="${session.payableAmountDzd.toFixed(2)}">نسخ المبلغ</button>
        </div>

        ${
          session.uniqueOffsetDzd > 0
            ? `<div class="hint-gold">مهم جداً: يتضمن المبلغ فرقاً رمزياً فريداً (+${session.uniqueOffsetDzd} دج فوق ${session.baseAmountDzd} دج) للتعرف الآلي الفوري على طلبك — يرجى تحويل المبلغ بالضبط.</div>`
            : ''
        }

        <div class="transfer-item" style="padding-top:10px; border-top:1px solid var(--border);">
          <div style="min-width:0;">
            <div style="font-size:0.74rem; color:var(--muted);">رقم RIP المستلم (بريد الجزائر)</div>
            <div class="rip-big mono">${escHtml(session.merchantRip)}</div>
          </div>
          <button type="button" class="btn btn-xs" data-copy="${escHtml(session.merchantRip)}">نسخ RIP</button>
        </div>
      </div>
    </section>

    <div id="status-banner-slot"></div>

    <section class="card" id="upload-card">
      <div class="step-head"><span class="step-badge">2</span><span>ارفع وصل الدفع PDF الأصلي للتحقق الفوري</span></div>
      <div class="drop-area" id="drop-area" role="button" tabindex="0">
        <div style="font-weight:600; font-size:0.9rem; margin-bottom:4px;">اضغط لاختيار ملف وصل BaridiMob (PDF) أو اسحبه هنا</div>
        <div style="font-size:0.77rem; color:var(--muted); margin-bottom:12px;">نصيحة: حمّل الوصل بصيغة PDF من BaridiMob مباشرة لضمان أعلى دقة تحقق</div>
        <button type="button" class="btn btn-primary" id="pick-btn">اختيار وصل الدفع (PDF)</button>
        <input type="file" id="file-input" accept=".pdf,image/png,image/jpeg,image/webp" hidden />
      </div>

      ${
        sandboxMode
          ? `
        <div style="margin-top:14px; padding-top:12px; border-top:1px solid var(--border);">
          <div style="font-size:0.74rem; color:var(--muted); margin-bottom:6px;">وضع التجربة المحلي (Sandbox):</div>
          <div class="sandbox-row">
            <button type="button" class="btn btn-xs" data-demo="clean">تجربة وصل سليم</button>
            <button type="button" class="btn btn-danger btn-xs" data-demo="tampered">تجربة وصل مزوّر</button>
            <button type="button" class="btn btn-danger btn-xs" data-demo="wrong_rip">تجربة RIP خاطئ</button>
          </div>
        </div>
      `
          : ''
      }
    </section>

    <div class="footer-note">محمي بمحرك التحقق الجنائي المفتوح المصدر WasslCheck</div>
  </main>

  <div id="toast" class="toast"></div>

  <script>
    const INITIAL_SESSION = ${safeSessionJson};
    let currentSession = INITIAL_SESSION;
    let busy = false;

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.style.display = 'block';
      clearTimeout(window.__toastTimer);
      window.__toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2200);
    }

    function esc(s) {
      return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function updateCountdown() {
      const el = document.getElementById('countdown');
      if (!el) return;
      const secs = Math.max(0, Math.floor((Date.parse(currentSession.expiresAtIso) - Date.now()) / 1000));
      const m = String(Math.floor(secs / 60)).padStart(2, '0');
      const s = String(secs % 60).padStart(2, '0');
      el.textContent = currentSession.status === 'CONFIRMED' ? 'مكتمل' : m + ':' + s;
    }

    function renderState() {
      const pill = document.getElementById('status-pill');
      const slot = document.getElementById('status-banner-slot');
      const uploadCard = document.getElementById('upload-card');
      const s = currentSession;

      if (s.status === 'CONFIRMED') {
        pill.className = 'pill pill-ok';
        pill.textContent = 'تم تأكيد الدفع';
        uploadCard.style.display = 'none';
        slot.innerHTML =
          '<div class="status-box ok">' +
            '<strong>تم تأكيد الدفع بنجاح وتفعيل طلبك!</strong>' +
            '<span>رقم الطلب: <span class="mono">' + esc(s.orderId) + '</span> • المبلغ: <span class="mono">' + Number(s.payableAmountDzd).toFixed(2) + ' DZD</span></span>' +
            (s.returnUrl ? '<div style="margin-top:8px;"><a class="btn btn-primary" href="' + esc(s.returnUrl) + '">العودة إلى المتجر</a></div>' : '') +
          '</div>';
      } else if (s.status === 'RECEIPT_VERIFIED') {
        pill.className = 'pill pill-warn';
        pill.textContent = 'وصل سليم — بانتظار الإشعار';
        uploadCard.style.display = 'none';
        slot.innerHTML =
          '<div class="status-box warn">' +
            '<strong>الوصل اجتاز الفحص الجنائي (' + (s.receiptSummary ? s.receiptSummary.trustScore : 100) + '/100)</strong>' +
            '<span>بانتظار إشعار وصول الرصيد لحساب التاجر في بريد الجزائر للتأكيد النهائي تلقائياً... (تتحدّث هذه الصفحة تلقائياً كل 4 ثوانٍ)</span>' +
          '</div>';
      } else if (s.status === 'REJECTED') {
        pill.className = 'pill pill-bad';
        pill.textContent = 'وصل مرفوض';
        uploadCard.style.display = 'block';
        slot.innerHTML =
          '<div class="status-box bad">' +
            '<strong>تعذّر قبول الوصل تلقائياً</strong>' +
            '<span>' + esc(s.rejectionReasonAr || 'يرجى رفع وصل BaridiMob PDF الأصلي المطابق للمبلغ الدقيق ورقم RIP المستلم.') + '</span>' +
          '</div>';
      } else if (s.status === 'EXPIRED') {
        pill.className = 'pill pill-bad';
        pill.textContent = 'انتهت المهلة';
        uploadCard.style.display = 'none';
        slot.innerHTML = '<div class="status-box bad"><strong>انتهت مهلة جلسة الدفع</strong><span>يرجى طلب رابط دفع جديد من التاجر.</span></div>';
      } else {
        pill.className = 'pill pill-info';
        pill.textContent = busy ? 'جارٍ الفحص الجنائي...' : 'بانتظار الوصل';
        uploadCard.style.display = 'block';
        slot.innerHTML = '';
      }
    }

    async function pollSession() {
      if (currentSession.status === 'CONFIRMED' || currentSession.status === 'EXPIRED') return;
      try {
        const r = await fetch('/api/v1/sessions/' + encodeURIComponent(currentSession.id));
        if (!r.ok) return;
        const d = await r.json();
        if (d.session) {
          currentSession = d.session;
          renderState();
        }
      } catch {}
    }

    function arrayBufferToBase64(buf) {
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    }

    async function uploadFile(file) {
      if (!file || busy) return;
      busy = true;
      renderState();
      try {
        const base64 = arrayBufferToBase64(await file.arrayBuffer());
        const r = await fetch('/api/v1/sessions/' + encodeURIComponent(currentSession.id) + '/receipt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, mimeType: file.type, bytesBase64: base64 })
        });
        const d = await r.json();
        if (d.session) currentSession = d.session;
        else if (d.error) showToast(d.error);
      } catch (e) {
        showToast('تعذر الاتصال بالخادم');
      } finally {
        busy = false;
        renderState();
      }
    }

    document.querySelectorAll('[data-copy]').forEach(btn => {
      btn.onclick = () => {
        navigator.clipboard && navigator.clipboard.writeText(btn.getAttribute('data-copy') || '');
        showToast('تم النسخ إلى الحافظة');
      };
    });

    const dropArea = document.getElementById('drop-area');
    const fileInput = document.getElementById('file-input');
    const pickBtn = document.getElementById('pick-btn');
    if (pickBtn) pickBtn.onclick = (e) => { e.stopPropagation(); fileInput.click(); };
    if (dropArea) {
      dropArea.onclick = () => fileInput.click();
      dropArea.ondragover = (e) => { e.preventDefault(); dropArea.classList.add('drag'); };
      dropArea.ondragleave = () => dropArea.classList.remove('drag');
      dropArea.ondrop = (e) => {
        e.preventDefault(); dropArea.classList.remove('drag');
        if (e.dataTransfer && e.dataTransfer.files[0]) uploadFile(e.dataTransfer.files[0]);
      };
    }
    if (fileInput) {
      fileInput.onchange = () => { if (fileInput.files && fileInput.files[0]) uploadFile(fileInput.files[0]); };
    }

    document.querySelectorAll('[data-demo]').forEach(btn => {
      btn.onclick = async () => {
        if (busy) return;
        busy = true; renderState();
        try {
          const r = await fetch('/api/v1/sessions/' + encodeURIComponent(currentSession.id) + '/demo-submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: btn.getAttribute('data-demo') })
          });
          const d = await r.json();
          if (d.session) currentSession = d.session;
        } finally {
          busy = false; renderState();
        }
      };
    });

    renderState();
    updateCountdown();
    setInterval(updateCountdown, 1000);
    setInterval(pollSession, 4000);
  </script>
</body>
</html>`;
}

/**
 * Production-ready Merchant Admin Dashboard (`GET /admin`).
 * Works both in production (protected by X-WasslCheck-Admin-Key) and in local demo mode.
 */
export function renderAdminDashboardHtml(params: {
  merchantName: string;
  merchantRip: string;
  demoMode: boolean;
}): string {
  const { merchantName, merchantRip, demoMode } = params;

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>لوحة التاجر — ${escHtml(merchantName)} | WasslCheck Admin</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=Readex+Pro:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    ${SHARED_CSS}
    .topbar {
      background: var(--surface); border-bottom: 1px solid var(--border);
      position: sticky; top: 0; z-index: 30;
    }
    .topbar-inner {
      max-width: 1200px; margin: 0 auto; padding: 0 20px; min-height: 62px;
      display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
    }
    .shell { max-width: 1200px; margin: 0 auto; padding: 24px 20px 60px; }
    .tabs { display: flex; gap: 4px; }
    .tab-btn {
      border: none; background: transparent; color: var(--muted); font-family: inherit;
      font-size: 0.85rem; font-weight: 500; padding: 18px 12px; cursor: pointer; position: relative;
    }
    .tab-btn.active { color: var(--brand); font-weight: 600; }
    .tab-btn.active::after {
      content: ''; position: absolute; inset-inline: 10px; bottom: -1px; height: 2px; background: var(--brand);
    }
    .split { display: grid; grid-template-columns: 380px minmax(0, 1fr); gap: 20px; align-items: start; }
    @media (max-width: 940px) { .split { grid-template-columns: 1fr; } }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 18px; }
    @media (max-width: 720px) { .kpi-grid { grid-template-columns: repeat(2, 1fr); } }
    .kpi { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
    .kpi small { display: block; font-size: 0.74rem; color: var(--muted); }
    .kpi strong { font-size: 1.4rem; font-weight: 700; }
    .session-card {
      background: var(--bg); border: 1px solid var(--border); border-radius: 10px;
      padding: 13px 15px; display: flex; flex-direction: column; gap: 8px;
    }
    .row-between { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
    .actions { display: flex; flex-wrap: wrap; gap: 7px; padding-top: 6px; border-top: 1px solid var(--border); }
    .link-result {
      margin-top: 14px; padding: 13px; border-radius: 10px;
      background: var(--brand-soft); border: 1px solid var(--ok-border);
      display: flex; flex-direction: column; gap: 8px;
    }
    .code-box {
      margin: 10px 0 0; padding: 14px; border-radius: 10px; background: var(--bg);
      border: 1px solid var(--border); font-family: var(--font-mono); font-size: 0.76rem;
      line-height: 1.6; overflow-x: auto; direction: ltr; text-align: left; white-space: pre;
    }
    .auth-gate { max-width: 440px; margin: 72px auto; }
    .filter-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
    .filter-pill {
      border: 1px solid var(--border); background: var(--surface); color: var(--muted);
      padding: 5px 11px; border-radius: 999px; font-size: 0.76rem; cursor: pointer; font-family: inherit;
    }
    .filter-pill.active { background: var(--brand-soft); border-color: var(--ok-border); color: var(--brand); font-weight: 600; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div style="display:flex; align-items:center; gap:10px;">
        ${LOGO_SVG}
        <div>
          <strong style="display:block; font-size:0.96rem;">${escHtml(merchantName)}</strong>
          <span class="mono" style="font-size:0.72rem; color:var(--muted);">RIP ${escHtml(merchantRip)}</span>
        </div>
      </div>

      <nav class="tabs" id="admin-tabs">
        <button type="button" class="tab-btn active" data-tab="orders">الطلبات وروابط الدفع</button>
        <button type="button" class="tab-btn" data-tab="webhooks">سجل Webhooks</button>
        <button type="button" class="tab-btn" data-tab="integrate">الربط السريع بموقعك</button>
      </nav>

      <div style="display:flex; align-items:center; gap:8px;">
        <span class="pill ${demoMode ? 'pill-warn' : 'pill-ok'}">${demoMode ? 'وضع التجربة المحلي' : 'وضع الإنتاج المحمي'}</span>
        ${demoMode ? '<a href="/" class="btn btn-xs">المتجر التجريبي</a>' : ''}
        <button type="button" class="btn btn-xs" id="btn-logout" style="display:none;">قفل اللوحة</button>
      </div>
    </div>
  </header>

  <main class="shell" id="app-root"></main>
  <div id="toast" class="toast"></div>

  <script>
    const DEMO_MODE = ${demoMode ? 'true' : 'false'};
    const MERCHANT_RIP = ${JSON.stringify(merchantRip)};
    let adminKey = sessionStorage.getItem('wasslcheck:admin-key') || '';
    let unlocked = DEMO_MODE || Boolean(adminKey);
    let activeTab = 'orders';
    let statusFilter = 'ALL';
    let activeSnippet = 'link';
    let sessions = [];
    let webhookLogs = [];
    let lastCreatedSession = null;

    function esc(v) {
      return String(v || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg; el.style.display = 'block';
      clearTimeout(window.__t);
      window.__t = setTimeout(() => { el.style.display = 'none'; }, 2400);
    }

    function authHeaders() {
      const h = { 'Content-Type': 'application/json' };
      if (adminKey) h['X-WasslCheck-Admin-Key'] = adminKey;
      return h;
    }

    async function loadDashboardData() {
      if (!unlocked) return;
      const [sRes, wRes] = await Promise.all([
        fetch('/api/v1/sessions', { headers: authHeaders() }),
        fetch('/api/v1/webhooks/log', { headers: authHeaders() })
      ]);
      if (sRes.status === 401 || wRes.status === 401) {
        unlocked = false;
        sessionStorage.removeItem('wasslcheck:admin-key');
        adminKey = '';
        render();
        showToast('مفتاح الإدارة غير صحيح');
        return;
      }
      const sJson = await sRes.json();
      const wJson = await wRes.json();
      sessions = sJson.sessions || [];
      webhookLogs = wJson.deliveries || [];
      render();
    }

    function getSnippetCode(kind) {
      const origin = window.location.origin;
      if (kind === 'link') {
        return '# بدون أي كود (لواتساب، إنستغرام، YouCan، Shopify)\\n' +
          '1. أنشئ رابط دفع من تبويب «الطلبات وروابط الدفع» في هذه اللوحة.\\n' +
          '2. انسخ الرابط المباشر مثل: ' + origin + '/pay/wcs_xxxxxxxx\\n' +
          '3. أرسله للزبون في واتساب أو ضعه كزر «ادفع عبر BaridiMob» في متجرك.';
      }
      if (kind === 'widget') {
        return '<!-- تضمين الودجت الجاهز في أي موقع HTML / React / Vue -->\\n' +
          '<script src="' + origin + '/wasslcheck-checkout.js"><\\/script>\\n' +
          '<script>\\n' +
          '  // sessionId يُنشأ من خادم موقعك عبر POST ' + origin + '/api/v1/sessions\\n' +
          '  WasslCheckCheckout.open({\\n' +
          '    apiBase: "' + origin + '",\\n' +
          '    sessionId: "wcs_your_session_id",\\n' +
          '    locale: "ar",\\n' +
          '    onConfirmed: (session) => {\\n' +
          '      window.location.href = "/order-confirmed?order=" + session.orderId;\\n' +
          '    }\\n' +
          '  });\\n' +
          '<\\/script>';
      }
      if (kind === 'php') {
        return '<?php // Laravel / PHP — إنشاء جلسة دفع + التحقق من Webhook\\n' +
          '$ch = curl_init("' + origin + '/api/v1/sessions");\\n' +
          'curl_setopt_array($ch, [\\n' +
          '  CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true,\\n' +
          '  CURLOPT_HTTPHEADER => [\\n' +
          '    "Content-Type: application/json",\\n' +
          '    "X-WasslCheck-Admin-Key: " . getenv("WASSLCHECK_ADMIN_KEY")\\n' +
          '  ],\\n' +
          '  CURLOPT_POSTFIELDS => json_encode([\\n' +
          '    "orderId" => "ORD-501",\\n' +
          '    "baseAmountDzd" => 2500,\\n' +
          '    "description" => "طلب متجر",\\n' +
          '    "returnUrl" => "https://yourstore.dz/thanks"\\n' +
          '  ])\\n' +
          ']);\\n' +
          '$res = json_decode(curl_exec($ch), true);\\n' +
          '$payUrl = "' + origin + '" . $res["session"]["paymentPath"]; // وجّه الزبون مباشرة لهذا الرابط!';
      }
      if (kind === 'node') {
        return '// Next.js / Express — إنشاء رابط دفع فوري\\n' +
          'const res = await fetch("' + origin + '/api/v1/sessions", {\\n' +
          '  method: "POST",\\n' +
          '  headers: {\\n' +
          '    "Content-Type": "application/json",\\n' +
          '    "X-WasslCheck-Admin-Key": process.env.WASSLCHECK_ADMIN_KEY!,\\n' +
          '  },\\n' +
          '  body: JSON.stringify({\\n' +
          '    orderId: "ORD-501",\\n' +
          '    baseAmountDzd: 2500,\\n' +
          '    description: "طلب رقمي",\\n' +
          '    returnUrl: "https://yourstore.dz/thanks",\\n' +
          '  }),\\n' +
          '});\\n' +
          'const { session } = await res.json();\\n' +
          'const hostedPayUrl = "' + origin + '" + session.paymentPath;';
      }
      if (kind === 'telegram') {
        return '# بوت Telegram جاهز للبيع وتأكيد الوصولات داخل المحادثة (بدون تبعيات)\\n' +
          '# الكود الكامل في: examples/telegram-bot/bot.mjs\\n' +
          'export TELEGRAM_BOT_TOKEN="123456:ABC..."\\n' +
          'export WASSLCHECK_SERVER_URL="' + origin + '"\\n' +
          'export WASSLCHECK_ADMIN_KEY="<قيمة WASSLCHECK_ADMIN_KEY>"\\n' +
          'export WASSLCHECK_WEBHOOK_SECRET="<قيمة WASSLCHECK_WEBHOOK_SECRET>"\\n' +
          'export TELEGRAM_VIP_CHANNEL_ID="-1001234567890" # يولّد رابط دعوة VIP لعضو واحد تلقائياً!\\n' +
          'node examples/telegram-bot/bot.mjs';
      }
      if (kind === 'n8n') {
        return '# أتمتة n8n بدون كود (Google Sheets / Telegram / Email)\\n' +
          '1. في n8n اضغط Import from File واختر: examples/n8n/wasslcheck-baridimob-workflow.json\\n' +
          '2. أضف WASSLCHECK_WEBHOOK_SECRET في متغيرات بيئة n8n.\\n' +
          '3. انسخ Webhook URL من n8n وضعه كـ webhookUrl عند إنشاء الجلسات — يتحقق تلقائياً من توقيع HMAC-SHA256!';
      }
      if (kind === 'macrodroid') {
        return '# ربط إشعارات BaridiMob من هاتفك الأندرويد بدون برمجة (MacroDroid — 3 دقائق)\\n' +
          '1. ثبّت تطبيق MacroDroid على هاتفك الذي يستقبل إشعارات BaridiMob.\\n' +
          '2. أنشئ Macro جديد:\\n' +
          '   - Trigger: Notification Received -> Select App: BaridiMob (أو رسائل SMS من Algérie Poste)\\n' +
          '   - Action: HTTP Request (POST)\\n' +
          '     URL: ' + origin + '/api/v1/signals/bank-notification\\n' +
          '     Header: X-WasslCheck-Signal-Secret: <مفتاح WASSLCHECK_SIGNAL_SECRET من ملف .env>\\n' +
          '     Content-Type: application/json\\n' +
          '     Body: {"source":"android_notification","senderLabel":"BaridiMob","messageText":"{not_text}"}\\n' +
          '3. جاهز! أي تحويل يصل لحسابك يؤكد الطلب المطابق تلقائياً بنسبة 100%.';
      }
      return '# إضافة WordPress / WooCommerce\\n' +
        '1. ارفع مجلد plugins/woocommerce-wasslcheck إلى wp-content/plugins/ وفعّل الإضافة.\\n' +
        '2. WooCommerce -> الإعدادات -> المدفوعات -> WasslCheck BaridiMob:\\n' +
        '   - Checkout Server URL: ' + origin + '\\n' +
        '   - Admin API Key: (قيمة WASSLCHECK_ADMIN_KEY)\\n' +
        '   - Webhook Secret: (قيمة WASSLCHECK_WEBHOOK_SECRET)\\n' +
        '3. Webhook URL التلقائي: https://yourstore.dz/wp-json/wasslcheck/v1/webhook';
    }

    function statusMeta(st) {
      if (st === 'CONFIRMED') return { cls: 'pill-ok', label: 'مؤكّد (CONFIRMED)' };
      if (st === 'RECEIPT_VERIFIED') return { cls: 'pill-warn', label: 'وصل سليم — بانتظار الإشعار' };
      if (st === 'REJECTED') return { cls: 'pill-bad', label: 'مرفوض (REJECTED)' };
      if (st === 'EXPIRED') return { cls: 'pill-bad', label: 'منتهي الصلاحية' };
      return { cls: 'pill-info', label: 'بانتظار الوصل' };
    }

    function render() {
      const root = document.getElementById('app-root');
      const logoutBtn = document.getElementById('btn-logout');
      if (logoutBtn) logoutBtn.style.display = (!DEMO_MODE && unlocked) ? 'inline-flex' : 'none';

      document.querySelectorAll('#admin-tabs .tab-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-tab') === activeTab);
      });

      if (!unlocked) {
        root.innerHTML =
          '<div class="card auth-gate">' +
            '<h2 style="margin:0 0 6px; font-size:1.15rem;">تسجيل الدخول للوحة التاجر</h2>' +
            '<p style="margin:0 0 16px; font-size:0.84rem; color:var(--muted);">أدخل مفتاح الإدارة <span class="mono">WASSLCHECK_ADMIN_KEY</span> المحدد في ملف <span class="mono">.env</span> على خادمك.</p>' +
            '<form id="auth-form" style="display:flex; flex-direction:column; gap:12px;">' +
              '<div><label>مفتاح الإدارة (Admin Key)</label><input type="password" id="auth-key-input" class="mono" required placeholder="admin_..." /></div>' +
              '<button type="submit" class="btn btn-primary">فتح لوحة التحكم</button>' +
            '</form>' +
          '</div>';
        document.getElementById('auth-form').onsubmit = async (e) => {
          e.preventDefault();
          adminKey = document.getElementById('auth-key-input').value.trim();
          const check = await fetch('/api/v1/auth-check', { headers: authHeaders() });
          if (!check.ok) { showToast('مفتاح الإدارة غير صحيح'); return; }
          sessionStorage.setItem('wasslcheck:admin-key', adminKey);
          unlocked = true;
          await loadDashboardData();
        };
        return;
      }

      if (activeTab === 'webhooks') {
        root.innerHTML =
          '<div class="card">' +
            '<div class="row-between" style="margin-bottom:14px;"><h2 style="margin:0; font-size:1.05rem;">سجل Webhooks الموقّعة (HMAC-SHA256)</h2><button type="button" class="btn btn-xs" id="btn-refresh">تحديث</button></div>' +
            (webhookLogs.length === 0
              ? '<div style="padding:28px; text-align:center; color:var(--muted); font-size:0.85rem;">لا توجد أحداث Webhook مسجلة بعد.</div>'
              : '<div style="display:flex; flex-direction:column; gap:10px;">' +
                webhookLogs.map(w =>
                  '<div class="session-card">' +
                    '<div class="row-between"><strong class="mono">' + esc(w.eventType) + '</strong><div style="display:flex;align-items:center;gap:6px;"><span class="mono" style="font-size:0.72rem;color:var(--muted);">Attempts: ' + (w.attempts || 1) + '</span><span class="pill ' + (w.delivered ? 'pill-ok' : 'pill-bad') + '">' + (w.delivered ? 'HTTP ' + (w.httpStatus || 200) : esc(w.error || 'FAILED')) + '</span></div></div>' +
                    '<div class="mono" style="font-size:0.74rem; color:var(--muted);">Target: ' + esc(w.targetUrl) + '</div>' +
                    '<div class="mono" style="font-size:0.72rem; color:var(--brand); word-break:break-all;">X-WasslCheck-Signature: ' + esc(w.signatureHeader) + '</div>' +
                    (!w.delivered ? '<div class="actions"><button type="button" class="btn btn-primary btn-xs" data-retry-wh="' + esc(w.id) + '">إعادة الإرسال الآن</button></div>' : '') +
                  '</div>'
                ).join('') + '</div>') +
          '</div>';
        document.getElementById('btn-refresh').onclick = loadDashboardData;
        document.querySelectorAll('[data-retry-wh]').forEach(b => {
          b.onclick = async () => {
            const id = b.getAttribute('data-retry-wh');
            await fetch('/api/v1/webhooks/' + encodeURIComponent(id) + '/retry', { method: 'POST', headers: authHeaders() });
            showToast('تمت إعادة محاولة إرسال الـ Webhook');
            await loadDashboardData();
          };
        });
        return;
      }

      if (activeTab === 'integrate') {
        const tabs = [
          ['link', 'رابط دفع (بدون كود)'],
          ['widget', 'ودجت HTML / JS'],
          ['php', 'Laravel / PHP'],
          ['node', 'Next.js / Node'],
          ['telegram', 'بوت Telegram'],
          ['n8n', 'n8n أتمتة'],
          ['woo', 'WooCommerce'],
          ['macrodroid', 'MacroDroid أندرويد']
        ];
        root.innerHTML =
          '<div class="card">' +
            '<div class="row-between" style="margin-bottom:12px;">' +
              '<div><h2 style="margin:0; font-size:1.08rem;">الربط السريع بموقعك أو عملك</h2><p style="margin:4px 0 0; font-size:0.82rem; color:var(--muted);">جميع الأكواد أدناه مُعبّأة تلقائياً بعنوان خادمك الحالي <span class="mono">' + esc(window.location.origin) + '</span>.</p></div>' +
              '<button type="button" class="btn btn-primary btn-xs" id="btn-copy-snip">نسخ الكود</button>' +
            '</div>' +
            '<div class="filter-pills">' +
              tabs.map(([id, label]) => '<button type="button" class="filter-pill ' + (activeSnippet === id ? 'active' : '') + '" data-snip="' + id + '">' + label + '</button>').join('') +
            '</div>' +
            '<pre class="code-box">' + esc(getSnippetCode(activeSnippet)) + '</pre>' +
          '</div>';
        document.querySelectorAll('[data-snip]').forEach(b => {
          b.onclick = () => { activeSnippet = b.getAttribute('data-snip'); render(); };
        });
        document.getElementById('btn-copy-snip').onclick = () => {
          navigator.clipboard && navigator.clipboard.writeText(getSnippetCode(activeSnippet));
          showToast('تم نسخ كود الربط');
        };
        return;
      }

      // Main Tab: Orders & Payment Link Generator
      const countPending = sessions.filter(s => s.status === 'PENDING' || s.status === 'RECEIPT_VERIFIED').length;
      const countConfirmed = sessions.filter(s => s.status === 'CONFIRMED').length;
      const countRejected = sessions.filter(s => s.status === 'REJECTED').length;
      const confirmedVolume = sessions.filter(s => s.status === 'CONFIRMED').reduce((sum, s) => sum + Number(s.payableAmountDzd || 0), 0);

      const visible = statusFilter === 'ALL' ? sessions : sessions.filter(s => s.status === statusFilter);
      const lastLink = lastCreatedSession ? (window.location.origin + lastCreatedSession.paymentPath) : '';
      const waText = lastCreatedSession
        ? encodeURIComponent('مرحباً، يمكنك إتمام دفع طلبك (' + lastCreatedSession.description + ') بمبلغ ' + Number(lastCreatedSession.payableAmountDzd).toFixed(2) + ' دج عبر BaridiMob من هذا الرابط الآمن: ' + lastLink)
        : '';

      root.innerHTML =
        '<div class="kpi-grid">' +
          '<div class="kpi"><small>إجمالي المبالغ المؤكّدة</small><strong class="mono" style="color:var(--brand);">' + confirmedVolume.toLocaleString('en-US') + ' DZD</strong></div>' +
          '<div class="kpi"><small>الطلبات المؤكّدة</small><strong class="mono" style="color:var(--brand);">' + countConfirmed + '</strong></div>' +
          '<div class="kpi"><small>قيد الانتظار / المراجعة</small><strong class="mono">' + countPending + '</strong></div>' +
          '<div class="kpi"><small>الوصولات المرفوضة</small><strong class="mono" style="color:var(--danger);">' + countRejected + '</strong></div>' +
        '</div>' +
        '<div class="split">' +
          '<div class="card">' +
            '<h2 style="margin:0 0 4px; font-size:1.02rem;">إنشاء رابط دفع فوري (بدون كود)</h2>' +
            '<p style="margin:0 0 14px; font-size:0.79rem; color:var(--muted);">ولّد رابط دفع جاهز لزبونك في واتساب أو متجرك خلال ثانيتين.</p>' +
            '<form id="create-link-form" style="display:flex; flex-direction:column; gap:11px;">' +
              '<div><label>اسم المنتج أو الوصف</label><input type="text" id="f-desc" required placeholder="مثال: اشتراك شهري / طلب رقم 402" /></div>' +
              '<div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +
                '<div><label>المبلغ الأساسي (دج)</label><input type="number" id="f-amount" class="mono" min="500" max="200000" required value="2500" /></div>' +
                '<div><label>رقم الطلب (اختياري)</label><input type="text" id="f-order" class="mono" placeholder="ORD-AUTO" /></div>' +
              '</div>' +
              '<div><label>رابط العودة بعد التأكيد (اختياري)</label><input type="url" id="f-return" class="mono" placeholder="https://yourstore.dz/thanks" /></div>' +
              '<div><label>مستوى الأمان</label><select id="f-mode"><option value="dual">تأكيد مزدوج 100% (وصل PDF + إشعار بريد الجزائر)</option><option value="auto">فتح تلقائي فوري بالوصل السليم (للمبالغ الصغيرة)</option></select></div>' +
              '<button type="submit" class="btn btn-primary">توليد رابط الدفع الآلي</button>' +
            '</form>' +
            (lastCreatedSession
              ? '<div class="link-result">' +
                  '<div style="display:flex; align-items:center; justify-content:space-between; gap:12px;">' +
                    '<div style="min-width:0; flex:1;">' +
                      '<strong style="font-size:0.84rem; color:var(--brand); display:block; margin-bottom:6px;">تم توليد رابط الدفع الجاهز (' + Number(lastCreatedSession.payableAmountDzd).toFixed(2) + ' DZD)</strong>' +
                      '<input type="text" readonly class="mono" value="' + esc(lastLink) + '" style="background:#fff; font-size:0.76rem; margin-bottom:8px;" />' +
                      '<div style="display:flex; flex-wrap:wrap; gap:7px;">' +
                        '<button type="button" class="btn btn-primary btn-xs" id="btn-copy-last-link">نسخ الرابط</button>' +
                        '<a class="btn btn-xs" href="' + esc(lastCreatedSession.paymentPath) + '" target="_blank">فتح الصفحة</a>' +
                        '<a class="btn btn-xs" href="https://wa.me/?text=' + waText + '" target="_blank" rel="noopener">واتساب</a>' +
                      '</div>' +
                    '</div>' +
                    '<img src="/api/v1/sessions/' + esc(lastCreatedSession.id) + '/qr.svg" alt="QR" width="96" height="96" style="border-radius:8px; border:1px solid var(--ok-border); background:#fff; flex-shrink:0;" />' +
                  '</div>' +
                '</div>'
              : '') +
          '</div>' +
          '<div class="card">' +
            '<div class="row-between" style="margin-bottom:12px;"><h2 style="margin:0; font-size:1.02rem;">جلسات الدفع والطلبات (' + sessions.length + ')</h2><button type="button" class="btn btn-xs" id="btn-refresh">تحديث</button></div>' +
            '<div class="filter-pills">' +
              [['ALL','الكل'],['PENDING','بانتظار الوصل'],['RECEIPT_VERIFIED','بانتظار الإشعار'],['CONFIRMED','مؤكّدة'],['REJECTED','مرفوضة']]
                .map(([id, lbl]) => '<button type="button" class="filter-pill ' + (statusFilter === id ? 'active' : '') + '" data-filter="' + id + '">' + lbl + '</button>').join('') +
            '</div>' +
            (visible.length === 0
              ? '<div style="padding:28px; text-align:center; color:var(--muted); font-size:0.84rem; border:1px dashed var(--border); border-radius:10px;">لا توجد جلسات في هذا التصنيف حالياً.</div>'
              : '<div style="display:flex; flex-direction:column; gap:10px;">' +
                visible.map(s => {
                  const m = statusMeta(s.status);
                  const fullUrl = window.location.origin + s.paymentPath;
                  return '<div class="session-card">' +
                    '<div class="row-between"><div><strong class="mono">' + esc(s.orderId) + '</strong> <span style="font-size:0.82rem; color:var(--muted);">' + esc(s.description) + '</span></div><span class="pill ' + m.cls + '">' + m.label + '</span></div>' +
                    '<div style="display:flex; flex-wrap:wrap; gap:12px; font-size:0.78rem; color:var(--muted);">' +
                      '<strong class="mono" style="color:var(--text);">' + Number(s.payableAmountDzd).toFixed(2) + ' DZD</strong>' +
                      (s.uniqueOffsetDzd > 0 ? '<span class="mono">(+' + s.uniqueOffsetDzd + ' DZD)</span>' : '') +
                      (s.receiptSummary ? '<span class="mono">Trust: <strong>' + s.receiptSummary.trustScore + '/100</strong></span>' : '') +
                      (s.receiptSummary && s.receiptSummary.transactionId ? '<span class="mono">TX: ' + esc(s.receiptSummary.transactionId) + '</span>' : '') +
                    '</div>' +
                    '<div class="actions">' +
                      '<button type="button" class="btn btn-xs" data-copy-url="' + esc(fullUrl) + '">نسخ رابط الدفع</button>' +
                      '<a class="btn btn-xs" href="' + esc(s.paymentPath) + '" target="_blank">معاينة الصفحة</a>' +
                      (s.status !== 'CONFIRMED'
                        ? '<button type="button" class="btn btn-primary btn-xs" data-approve="' + esc(s.id) + '">اعتماد يدوي</button>' +
                          '<button type="button" class="btn btn-danger btn-xs" data-reject="' + esc(s.id) + '">رفض</button>'
                        : '') +
                    '</div>' +
                  '</div>';
                }).join('') + '</div>') +
          '</div>' +
        '</div>';

      document.getElementById('btn-refresh').onclick = loadDashboardData;
      document.querySelectorAll('[data-filter]').forEach(b => {
        b.onclick = () => { statusFilter = b.getAttribute('data-filter'); render(); };
      });
      document.querySelectorAll('[data-copy-url]').forEach(b => {
        b.onclick = () => {
          navigator.clipboard && navigator.clipboard.writeText(b.getAttribute('data-copy-url') || '');
          showToast('تم نسخ رابط الدفع');
        };
      });
      const copyLast = document.getElementById('btn-copy-last-link');
      if (copyLast) {
        copyLast.onclick = () => {
          navigator.clipboard && navigator.clipboard.writeText(lastLink);
          showToast('تم نسخ رابط الدفع');
        };
      }
      document.querySelectorAll('[data-approve]').forEach(b => {
        b.onclick = async () => {
          await fetch('/api/v1/sessions/' + encodeURIComponent(b.getAttribute('data-approve')) + '/approve', { method: 'POST', headers: authHeaders() });
          showToast('تم اعتماد الطلب وإرسال Webhook');
          await loadDashboardData();
        };
      });
      document.querySelectorAll('[data-reject]').forEach(b => {
        b.onclick = async () => {
          await fetch('/api/v1/sessions/' + encodeURIComponent(b.getAttribute('data-reject')) + '/reject', {
            method: 'POST', headers: authHeaders(), body: JSON.stringify({ reason: 'رفض يدوي من لوحة التاجر' })
          });
          showToast('تم رفض الجلسة');
          await loadDashboardData();
        };
      });
      document.getElementById('create-link-form').onsubmit = async (e) => {
        e.preventDefault();
        const desc = document.getElementById('f-desc').value.trim();
        const amount = Number(document.getElementById('f-amount').value);
        const orderId = document.getElementById('f-order').value.trim() || ('ORD-' + Date.now().toString().slice(-6));
        const returnUrl = document.getElementById('f-return').value.trim() || undefined;
        const requireBankSignal = document.getElementById('f-mode').value === 'dual';
        const r = await fetch('/api/v1/sessions', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ orderId, description: desc, baseAmountDzd: amount, returnUrl, requireBankSignal, autoApproveMaxDzd: requireBankSignal ? 1500 : amount })
        });
        const d = await r.json();
        if (!r.ok) { showToast(d.error || 'خطأ في إنشاء الجلسة'); return; }
        lastCreatedSession = d.session;
        showToast('تم توليد رابط الدفع بنجاح');
        await loadDashboardData();
      };
    }

    document.querySelectorAll('#admin-tabs .tab-btn').forEach(b => {
      b.onclick = () => { activeTab = b.getAttribute('data-tab'); render(); };
    });
    document.getElementById('btn-logout').onclick = () => {
      sessionStorage.removeItem('wasslcheck:admin-key');
      adminKey = ''; unlocked = false; render();
    };

    if (unlocked) loadDashboardData(); else render();
  </script>
</body>
</html>`;
}
