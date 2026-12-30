<div dir="rtl">

# 🛡️ وصل شيك — WasslCheck

**أول محرّك مفتوح المصدر في الجزائر للتحليل الجنائي والتحقق المحلي (100% Offline) من صحة وصولات الدفع الجزائرية: BaridiMob وECCP وSATIM (CIB / الذهبية).**

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](./LICENSE)
[![Zero Upload](https://img.shields.io/badge/Privacy-100%25%20Local%20%2F%20Zero%20Upload-10b981.svg)](#الخصوصية-والأمان)
[![TypeScript](https://img.shields.io/badge/TypeScript-Zero%20Runtime%20Deps-blue.svg)](#البنية-الهندسية)

---

## لماذا WasslCheck؟ (المشكلة الحقيقية)

يعتمد آلاف التجار الإلكترونيين، المستقلين (Freelancers)، ومقدمي الخدمات الرقمية في الجزائر يومياً على وصولات **BaridiMob** و**CCP** و**SATIM** المرسلة عبر واتساب أو ماسنجر أو إنستغرام — ومع انتشار تطبيقات تزوير وصولات بريدي موب وتعديل ملفات الـ PDF عبر iLovePDF وCanva وPhotoshop، يتعرض البائعون لخسائر مالية متكررة، خاصة عند تأخر إشعارات SMS أو ضغط سيرفرات الدفع.

**WasslCheck** يعمل **محلياً 100%** (داخل متصفحك أو جهازك دون رفع أي ملف لأي سيرفر) ليكون **خط دفاع جنائي أول فوري** يفحص الوصل عبر 4 طبقات مستقلة:

1. **الفحص الجنائي لبنية ملف PDF (`PDF Forensics`):**
   * يفحص البايتات الخام للملف (بما في ذلك الجداول المضغوطة بـ `FlateDecode`) دون الاعتماد على عارضي الـ PDF التقليديين.
   * يكشف بصمات برامج التعديل والتصميم (`iLovePDF`، `Canva`، `Sejda`، `Smallpdf`، `Adobe Acrobat`، `Photoshop`...) في `/Info` وداخل حزم `XMP XML`.
   * يرصد التعديلات اللاحقة (`Incremental Updates` / تعدد `%%EOF`)، اختلاف تاريخ الإنشاء عن تاريخ التعديل، **مستطيلات التغطية البيضاء (`Whiteout Cover-ups`)** التي تخفي المبلغ الأصلي، طبقات التعليقات (`FreeText Annotations`)، وحقن خطوط غريبة في خانة المبلغ!
2. **التحقق الرياضي والمنطقي من قواعد الدفع الجزائرية (`DZ Banking Math`):**
   * يتحقق من صحة أي رقم **RIP/RIB جزائري (20 رقماً)** وفق خوارزمية بنك الجزائر (**Modulo 97**)، ويدعم حساب مفتاح **CCP** الكلاسيكي والتعرف على البنوك الجزائرية (`001` BNA إلى `036` BNP).
   * يتحقق من **عمولات تحويل BaridiMob الرسمية** (`12 / 15 / 18 / 21 / 24 دج` حسب شريحة المبلغ) والسقف اليومي (`200,000 دج`) — وهي أشهر ثغرة يقع فيها المزوّرون عند تعديل المبلغ ونسيان تعديل العمولة!
   * يطابق **RIP المستلم** (الكامل أو المقنّع مثل `00799999******020091`) والمبلغ مع حساب التاجر لحمايتك من الاحتيال الثلاثي.
3. **الفحص البصري للقطات الشاشة (`Image & ELA Forensics`):**
   * يفحص ترويسات `PNG`/`JPEG`/`EXIF`/`XMP` وتوقيع `Adobe Photoshop IRB (APP13/8BIM)`.
   * يحسب **خريطة حرارية موضعية للتلاعب (`ELA / Chroma-Ringing & Flat-Patch Heatmap`)** تُعرض مباشرة فوق لقطة الشاشة لتكشف المناطق المعدّلة بالعين المجردة.
4. **كشف إعادة استخدام الوصل الحقيقي مع حماية الخصوصية (`Zero-PII Replay Guard`):**
   * يحفظ فقط بصمات **SHA-256 مشفّرة (Salted)** وبصمات بصرية **`dHash` (64-bit)** تقاوم ضغط واتساب وماسنجر — دون تخزين أي اسم أو RIP أو مبلغ — لتنبيهك فوراً إذا أُعيد إرسال نفس الوصل الحقيقي!

---

## مكونات المستودع (Monorepo Architecture)

```text
wasslcheck/
├── packages/
│   ├── core/            # @wasslcheck/core            — المحرّك الجنائي (Zero runtime deps، يعمل في Node والمتصفح والإضافة)
│   ├── cli/             # @wasslcheck/cli             — أداة سطر الأوامر للمطورين والبوتات (Exit code 0 / 2)
│   ├── checkout-server/ # @wasslcheck/checkout-server — خادم الدفع الذاتي بمبلغ فريد ومطابقة إشعارات بريد الجزائر + Webhooks موقّعة بـ HMAC
│   └── checkout-widget/ # @wasslcheck/checkout-widget — ودجت Checkout جاهز للتضمين بسطر كود واحد (Shadow DOM)
├── apps/
│   ├── web/             # @wasslcheck/web             — استوديو الفحص الجنائي عبر الويب (100% Client-Side، عربي/فرنسي/إنجليزي)
│   └── extension/       # @wasslcheck/extension       — إضافة Chrome/Edge (Manifest V3) لـ WhatsApp Web وMessenger
├── plugins/
│   └── woocommerce-wasslcheck/ # إضافة WordPress / WooCommerce جاهزة للتنصيب وتأكيد الطلبات تلقائياً
├── docs/
│   └── android-notification-listener.md # مخطط مُرحّل إشعارات أندرويد وIMAP للتأكيد المزدوج 100%
├── CONTRIBUTING.md      # دليل المساهمة وإضافة بصمات الوصولات الرسمية بدون تسريب بيانات شخصية
└── SECURITY.md          # سياسة الأمان والنطاق الدفاعي الحصري
```

---

## التشغيل السريع (Quick Start)

```bash
# 1. تثبيت التبعيات وبناء جميع الحزم
npm install
npm run build

# 2. تشغيل جميع الاختبارات الجنائية (Core + CLI)
npm test

# 3. تشغيل استوديو الفحص الجنائي عبر الويب (100% Client-Side)
npm run dev:web

# 4. تشغيل خادم بوابة الدفع الآلي + المتجر التجريبي ولوحة التاجر (http://127.0.0.1:4242)
npm run dev:checkout
```

### استخدام أداة سطر الأوامر (CLI)

```bash
# فحص وصل PDF ومطابقته مع رقم RIP التاجر والمبلغ وسجل منع التكرار
npm run cli -- inspect ./receipt.pdf --expected-rip 00799999000000020091 --expected-amount 15000 --replay-db ./seen.json --record --lang ar

# التحقق من RIP/RIB أو تحويل CCP إلى RIP كامل مع حساب عمولة BaridiMob
npm run cli -- rip 200 --amount 15000

# استخراج بصمة هيكلية مجهولة (بدون أي بيانات شخصية) للمساهمة في GitHub
npm run cli -- fingerprint ./genuine-baridimob.pdf --issuer baridimob --name baridimob-2026

# توليد 6 وصولات اختبار اصطناعية (سليمة ومزوّرة) للتجربة الفورية
npm run cli -- fixtures --out ./demo-fixtures
```

### تثبيت إضافة المتصفح (Chrome / Edge / Brave)

1. شغّل `npm run build` لتوليد الحزمة الجاهزة في `apps/extension/dist`.
2. افتح `chrome://extensions` (أو `edge://extensions`) وفعّل **Developer mode**.
3. اضغط **Load unpacked** واختر المجلد `apps/extension/dist`.
4. الآن يمكنك النقر بالزر الأيمن على أي صورة وصل داخل **WhatsApp Web / Messenger / Instagram** أو لصقها بـ `Ctrl+V` داخل الإضافة لفحصها محلياً في ثانية!

---

## الخصوصية والأمان وحدود التحقق

* **خصوصية مطلقة:** كل تحليل PDF، استخراج نصوص، حساب ELA، وتوليد SHA-256 يعمل محلياً 100% — لا يوجد أي خادم خلفي ولا أي تتبع.
* **تنبيه مهني صريح:** WasslCheck أداة فرز جنائي فوري تصطاد الغالبية الساحقة من محاولات التعديل والتزوير والتكرار، لكنها **ليست بديلاً عن التأكد من وصول الرصيد الفعلي داخل تطبيق BaridiMob أو ECCP في المبالغ المتوسطة والكبيرة**.
* **نصيحة ذهبية للتجار:** اطلب دائماً من الزبون إرسال **ملف PDF الأصلي** الصادر مباشرة من تطبيق BaridiMob بدل الاكتفاء بلقطة شاشة.

</div>

---

## English Overview

**WasslCheck** is an open-source, **100% local (zero-upload)** forensic authenticity verifier for Algerian payment receipts (**BaridiMob**, **ECCP**, and **SATIM CIB / Edahabia**).

- **Zero-dependency core (`@wasslcheck/core`)**: Raw binary PDF forensic inspector (with safe `FlateDecode` decompression, whiteout box detection, `%%EOF` incremental update checks, `/Producer` & XMP editor signature matching, rogue font family detection), verified Bank of Algeria **Mod-97 RIB/RIP** & classic **CCP** math, official **BaridiMob progressive commission rules** (`12/15/18/21/24 DZD` & `200,000 DZD` daily limit), pure-TypeScript **PNG/JPEG metadata + localized ELA thermal heatmap**, and **zero-PII salted SHA-256 + 64-bit `dHash` replay guard**.
- **CLI (`@wasslcheck/cli`)**: Automation-ready (`exit 0` clean / `exit 2` suspicious or forged), JSON output, RIP calculator, and PII-free community profile exporter (`wasslcheck fingerprint`).
- **Privacy-First Web Forensic Studio (`@wasslcheck/web`)**: Trilingual (`AR` RTL / `FR` / `EN`), paste-from-clipboard (`Ctrl+V`), interactive ELA heatmap overlay, synthetic specimen demo lab, CCP/RIP/Fee utility, and local replay ledger.
- **Browser Extension (`@wasslcheck/extension`)**: Manifest V3 extension for Chrome/Edge to inspect receipts directly from WhatsApp Web, Messenger & Instagram.

Licensed under **MIT**. See [CONTRIBUTING.md](./CONTRIBUTING.md) and [SECURITY.md](./SECURITY.md).
