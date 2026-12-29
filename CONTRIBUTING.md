# Contributing to WasslCheck (المساهمة في وصل شيك)

شكراً لاهتمامك بالمساهمة في **WasslCheck** — أول محرك مفتوح المصدر للتحليل الجنائي والتحقق المحلي من وصولات الدفع الجزائرية.

## ⚠️ قاعدة الخصوصية الذهبية (Privacy Rule #1)

**لا تقم أبداً برفع وصولات حقيقية تحتوي على بيانات شخصية** (أسماء، أرقام RIP/CCP حقيقية، أرقام هواتف، أو أرقام عمليات حقيقية) إلى هذا المستودع أو في أي Issue أو Pull Request!

لمساهمة بصمة هيكلية (Structural Profile) لوصل رسمي جديد من BaridiMob أو ECCP أو SATIM:
1. استخدم أداة CLI محلياً على جهازك لاستخراج البصمة **المجهولة الهوية تماماً** (بدون أي نص شخصي):
   ```bash
   npx wasslcheck fingerprint ./path/to/genuine-receipt.pdf --issuer baridimob --name baridimob-transfer-2026
   ```
2. راجع ملف JSON الناتج وتأكد أنه يحتوي **فقط** على:
   - بيانات بنية PDF التقنية (`/Producer`, `/Creator`, أسماء الخطوط، أبعاد الصفحة، عدد الكائنات).
   - لا يحتوي على أي RIP أو اسم أو مبلغ أو رقم عملية.
3. أضف الملف في `packages/core/src/profiles/` وأرفق Pull Request مع ذكر نسخة التطبيق وتاريخ إصدار الوصل.

## المساهمات المرحب بها

- **تحديث بصمات الوصولات الرسمية** عند تحديث تطبيق BaridiMob أو بوابة SATIM أو ECCP.
- **إضافة تواقيع تطبيقات التزوير الجديدة** في قائمة الحظر (`blocklist-signatures`).
- **تحديث جدول عمولات وحدود بريدي موب** في `packages/core/src/dz-banking.ts` مع إرفاق مصدر رسمي من بريد الجزائر.
- **تحسين دعم الـ OCR واللغة العربية والفرنسية** في محلل الحقول.
- **تطوير إضافات جديدة** (WooCommerce، Shopify، Telegram Bot، WhatsApp Bot).

## إعداد بيئة التطوير

```bash
npm install
npm run build
npm test
npm run typecheck
```
