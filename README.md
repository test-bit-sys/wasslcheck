<div dir="rtl">

# وصل شيك — WasslCheck

**أول منظومة مفتوحة المصدر في الجزائر تجمع بين الفحص الجنائي المحلي 100% لوصولات الدفع (BaridiMob / ECCP / SATIM) وبوابة الدفع الآلي ذاتية الاستضافة للمتاجر والمواقع الجزائرية.**

[![Live Preview](https://img.shields.io/badge/Live%20Preview-GitHub%20Pages-0b5d47?style=for-the-badge)](https://test-bit-sys.github.io/wasslcheck/)
[![CI](https://img.shields.io/github/actions/workflow/status/test-bit-sys/wasslcheck/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/test-bit-sys/wasslcheck/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-b5810a?style=for-the-badge)](./LICENSE)
[![Zero Upload](https://img.shields.io/badge/Privacy-100%25%20Local%20%2F%20Zero%20Upload-0b5d47?style=for-the-badge)](#الخصوصية-والأمان)

> **جرّب المنصة مباشرة الآن بدون تثبيت:**
> **[https://test-bit-sys.github.io/wasslcheck/](https://test-bit-sys.github.io/wasslcheck/)**
> يتضمن الموقع **استوديو الفحص الجنائي المحلي** + **معاينة حيّة تفاعلية لبوابة الدفع الآلي ولوحة التاجر وWebhooks الموقّعة بـ HMAC-SHA256** + **حاسبة RIP/CCP وعمولات بريد الجزائر**.
> **نظام التصميم على Figma:** [WasslCheck Design System](https://www.figma.com/design/kRbeYZm7MovWoKQsUFBGSH)

---

## لماذا WasslCheck؟ (المشكلتان الحقيقيتان في الجزائر)

1. **تزوير الوصولات وإعادة استخدامها:** يعتمد آلاف التجار الإلكترونيين والمستقلين في الجزائر على وصولات **BaridiMob** و**CCP** و**SATIM** عبر واتساب وماسنجر — ومع انتشار أدوات تعديل ملفات PDF (مثل iLovePDF وCanva وPhotoshop)، يتعرض البائعون لخسائر مالية متكررة.
2. **غياب بوابة BaridiMob آلية سهلة الإدماج:** أغلب المواقع والتطبيقات الجزائرية تضطر للتحقق اليدوي من كل تحويل أو الانتظار الطويل لملفات الاعتماد البنكية. **WasslCheck Checkout** يمكّن أي موقع أو متجر WooCommerce من أتمتة الدفع عبر **BaridiMob** باستضافة ذاتية 100% عبر مبلغ فريد + فحص جنائي فوري للوصل + مطابقة إشعارات بريد الجزائر (Layer 2).

---

## كيف تعمل المنظومة؟ (Architecture)

```mermaid
flowchart LR
    Buyer["الزبون يحوّل المبلغ الفريد عبر BaridiMob<br/>(مثلاً 2,547.00 دج)"] --> Upload["رفع وصل PDF في الودجت"]
    Upload --> Forensics["الطبقة 1: محرّك @wasslcheck/core<br/>PDF X-Ray + Mod-97 RIP + العمولات + Anti-Replay"]
    Forensics -- "تزوير / تكرار / RIP خاطئ" --> Reject["رفض فوري + Webhook"]
    Forensics -- "وصل سليم" --> Threshold{"هل المبلغ ≤ الحد التلقائي؟"}
    Threshold -- "نعم (مبالغ صغيرة)" --> Confirm["تأكيد الطلب + HMAC-SHA256 Webhook"]
    Threshold -- "لا (مبالغ متوسطة/كبيرة)" --> Signal["الطبقة 2: مطابقة إشعار بريد الجزائر<br/>(Android Relay / IMAP)"]
    Signal --> Confirm
```

---

## أبرز القدرات التقنية

### 1. الفحص الجنائي العميق في `@wasslcheck/core` (Zero Runtime Dependencies)
* **الأشعة السينية للـ PDF (`PDF Forensics`):** فك ضغط `FlateDecode` و`/ObjStm`، تفكيك جداول `/ToUnicode` CMap وTrueType `cmap`، رصد بصمات المحررات (`iLovePDF`، `Canva`، `Photoshop`، `Skia/PDF`...)، مراجعات `%%EOF` المتعددة، مربعات التغطية البيضاء (`Whiteout Boxes`)، طبقات `FreeText`، وانحراف أعمدة/خطوط الأرقام المعدّلة في مكانها (`Δx` / `Δy` / `Δsize` / تكرار نفس الخط).
* **الرياضيات المصرفية الجزائرية (`DZ Banking Math`):** تدقيق مفاتيح **RIP/RIB (20 رقماً)** حسب تنظيم بنك الجزائر (**Modulo 97**)، تحويل **CCP ↔ RIP** بدقة كاملة، والتحقق من **جدول عمولات BaridiMob الرسمي** (`12 / 15 / 18 / 21 / 24 دج`) والسقف اليومي (`200,000 دج`).
* **الفحص البصري للقطات الشاشة (`Image & ELA Heatmap`):** رصد ترويسات `Photoshop APP13/8BIM` و`PNG tEXt` وحساب **خريطة حرارية ELA** موضعية لكشف رقع التغطية المسطحة وتشوّهات البكسل.
* **سجل منع التكرار بدون بيانات شخصية (`Zero-PII Replay Guard`):** بصمات `SHA-256` مشفّرة (`Salted`) + بصمة بصرية `64-bit dHash` تقاوم إعادة ضغط واتساب وماسنجر.

### 2. بوابة الدفع الآلي ذاتية الاستضافة (`Checkout Server` + `Hosted Links` + `Admin Panel` + `Widget` + `WooCommerce`)
* **روابط دفع جاهزة بدون كود (`/pay/:id`) + لوحة تحكم تاجر محمية (`/admin`):** ولّد رابط دفع فوري لواتساب أو إنستغرام أو YouCan أو Shopify خلال ثانيتين مع زر مشاركة واتساب وإعادة توجيه تلقائي بعد الدفع (`returnUrl`).
* **مبلغ فريد تلقائي (`Unique Dinar Offset`):** إضافة فرق رمزي (`+1` إلى `+99 دج`) لربط كل طلب بتحويله بدقة 100%.
* **تأكيد مزدوج (Layer 1 + Layer 2):** فحص جنائي فوري للوصل + مطابقة إشعار بريد الجزائر الوارد عبر **MacroDroid (في 3 دقائق بدون برمجة)** أو تطبيق Kotlin أو IMAP، مع رفض تلقائي لإشعارات الخصم الصادر.
* **أمان بمستوى الإنتاج:** توقيع Webhooks بـ **HMAC-SHA256** (`X-WasslCheck-Signature: t=...,v1=...`)، مقارنة مفاتيح مقاومة لهجمات التوقيت (`crypto.timingSafeEqual`)، حماية SSRF، واستخراج نصوص fallback عبر `pdfjs-dist` لوصولات BaridiMob المشفّرة.
* **جاهز للإدماج:** ودجت JavaScript معزول بـ **Shadow DOM** (`/wasslcheck-checkout.js`)، أمثلة جاهزة للنسخ لـ **Laravel/PHP** و**Next.js/Node** و**HTML** في مجلد `examples/`، وإضافة **WordPress / WooCommerce** مع أمر `npm run package:woo` لتوليد ملف ZIP جاهز للرفع.

---

## بنية المستودع (Monorepo)

```text
wasslcheck/
├── packages/
│   ├── core/            # @wasslcheck/core            — المحرّك الجنائي (Zero runtime deps، يعمل في Node والمتصفح والإضافة)
│   ├── cli/             # @wasslcheck/cli             — أداة سطر الأوامر للمطورين والبوتات (Exit code 0 / 2)
│   ├── checkout-server/ # @wasslcheck/checkout-server — خادم الدفع الذاتي + مطابقة الإشعارات + لوحة التاجر + Webhooks
│   └── checkout-widget/ # @wasslcheck/checkout-widget — ودجت Checkout جاهز للتضمين بسطر كود واحد (Shadow DOM)
├── apps/
│   ├── web/             # @wasslcheck/web             — الموقع التفاعلي: استوديو الفحص + لوحة معاينة الدفع الآلي (GitHub Pages)
│   └── extension/       # @wasslcheck/extension       — إضافة Chrome/Edge (Manifest V3) لـ WhatsApp Web وMessenger
├── plugins/
│   └── woocommerce-wasslcheck/ # إضافة WordPress / WooCommerce جاهزة للتنصيب وتأكيد الطلبات تلقائياً
├── examples/
│   ├── laravel-php/            # كود ربط إنتاجي لـ Laravel / PHP (إنشاء رابط دفع + التحقق من HMAC Webhook)
│   ├── nextjs-node/            # كود ربط إنتاجي لـ Next.js App Router / Node.js
│   └── html-static/            # صفحة HTML خالصة لتضمين الودجت المعزول
├── docs/
│   └── android-notification-listener.md # دليل MacroDroid بدون برمجة (3 دقائق) + Kotlin + IMAP
├── scripts/
│   └── package-woocommerce.mjs          # توليد حزمة dist/wasslcheck-woocommerce.zip جاهزة للرفع
├── Dockerfile & docker-compose.yml      # استضافة ذاتية بأمر واحد عبر Docker
└── .env.example                         # قالب المتغيرات البيئية لخادم الدفع
```

---

## التشغيل السريع (Quick Start)

### أ. التشغيل المحلي للمطورين

```bash
git clone https://github.com/test-bit-sys/wasslcheck.git
cd wasslcheck
npm install
npm run build
npm test

# تشغيل الموقع التفاعلي (استوديو الفحص + معاينة بوابة الدفع)
npm run dev:web

# تشغيل خادم بوابة الدفع الآلي الحقيقي + المتجر التجريبي (http://127.0.0.1:4242)
npm run dev:checkout
```

### ب. الاستضافة الذاتية عبر Docker (دقيقة واحدة)

```bash
cp .env.example .env
# عدّل WASSLCHECK_MERCHANT_RIP والمفاتيح السرية داخل .env
docker compose up -d --build
curl http://127.0.0.1:4242/health
```

### ج. التضمين في أي موقع HTML / React / Vue / Laravel / Next.js

**1. بدون كود (روابط دفع جاهزة):** افتح لوحة التاجر `https://pay.yourdomain.dz/admin` ← أنشئ رابط دفع فوري `https://pay.yourdomain.dz/pay/wcs_...` وشاركه في واتساب أو YouCan أو Shopify.

**2. تضمين الودجت المعزول داخل موقعك:**
```html
<script src="https://pay.yourdomain.dz/wasslcheck-checkout.js"></script>
<script>
  // sessionId يُنشأ من خادم موقعك عبر POST /api/v1/sessions (انظر مجلد examples/)
  WasslCheckCheckout.open({
    apiBase: 'https://pay.yourdomain.dz',
    sessionId: 'wcs_created_from_your_backend',
    locale: 'ar',
    onConfirmed: (session) => {
      window.location.href = '/thank-you?order=' + session.orderId;
    }
  });
</script>
```

**3. متجر WordPress / WooCommerce:** شغّل `npm run package:woo` لتوليد ملف `dist/wasslcheck-woocommerce.zip` ثم ارفعه مباشرة من لوحة WordPress (`Plugins → Add New → Upload Plugin`).

### د. أداة سطر الأوامر (CLI)

```bash
# فحص وصل PDF ومطابقته مع RIP التاجر والمبلغ وسجل منع التكرار (exit 0 = سليم، 2 = مرفوض)
npm run cli -- inspect ./receipt.pdf --expected-rip 00799999000000020091 --expected-amount 15000 --replay-db ./seen.json --record --lang ar

# التحقق من RIP/RIB أو تحويل CCP إلى RIP كامل مع حساب عمولة BaridiMob
npm run cli -- rip 200 --amount 15000

# استخراج بصمة هيكلية مجهولة (بدون أي بيانات شخصية) للمساهمة في GitHub
npm run cli -- fingerprint ./genuine-baridimob.pdf --issuer baridimob --name baridimob-2026
```

### هـ. إضافة المتصفح (Chrome / Edge / Brave)

1. شغّل `npm run build` لتوليد الحزمة الجاهزة في `apps/extension/dist`.
2. افتح `chrome://extensions` ← فعّل **Developer mode** ← اضغط **Load unpacked** واختر `apps/extension/dist`.
3. انقر بالزر الأيمن على أي صورة وصل في **WhatsApp Web / Messenger / Instagram** أو الصقها بـ `Ctrl+V` لفحصها محلياً فوراً.

---

## الخصوصية والأمان وحدود التحقق

* **خصوصية مطلقة في استوديو الفحص:** كل تحليل PDF، استخراج نصوص، خريطة ELA، وبصمات SHA-256 تعمل **100% محلياً داخل متصفحك** — لا يُرفع أي ملف لأي خادم خارجي.
* **حدود مهنية صريحة:** الفحص الجنائي للوصل (الطبقة 1) خط دفاع فوري يلتقط الغالبية الساحقة من التزوير والتكرار، لكنه **لا يُغني في المبالغ المتوسطة والكبيرة عن الطبقة 2 (إشعار بريد الجزائر الوارد) أو التأكد من رصيدك الفعلي داخل تطبيق BaridiMob**.

</div>

---

## English Overview

**WasslCheck** is an open-source Algerian payment receipt forensic verifier (**BaridiMob**, **ECCP**, **SATIM CIB/Edahabia**) and **self-hosted automated BaridiMob checkout engine**.

- **Live Interactive Preview (Forensic Studio + Auto Checkout Sandbox):** [https://test-bit-sys.github.io/wasslcheck/](https://test-bit-sys.github.io/wasslcheck/)
- **Figma Design System:** [WasslCheck UI System](https://www.figma.com/design/kRbeYZm7MovWoKQsUFBGSH)
- **Zero-Dependency Core (`@wasslcheck/core`):** Raw binary PDF structural X-Ray (`FlateDecode`, `/ObjStm`, `/ToUnicode` CMap, TrueType `cmap`, whiteout boxes, `%%EOF` revisions, column/baseline/font-size drift), Bank of Algeria **Mod-97 RIB/RIP** & **CCP** math, official **BaridiMob fee schedule** (`12–24 DZD` & `200,000 DZD` ceiling), pure-TypeScript **ELA heatmap**, and **zero-PII salted SHA-256 + 64-bit `dHash` replay guard**.
- **Self-Hosted Checkout Ecosystem (`@wasslcheck/checkout-server` + `@wasslcheck/checkout-widget` + WooCommerce Plugin):** Deterministic unique-dinar amount allocation (`+1..+99 DZD`), instant forensic verification + `pdfjs-dist` fallback for encrypted BaridiMob PDFs, Layer-2 Algérie Poste incoming credit notification matching, `timingSafeEqual` auth, SSRF guard, Stripe-style **HMAC-SHA256 webhooks**, Shadow-DOM embeddable widget, WordPress/WooCommerce plugin, and 1-command Docker deployment.

Licensed under **MIT**. See [CONTRIBUTING.md](./CONTRIBUTING.md) and [SECURITY.md](./SECURITY.md).
