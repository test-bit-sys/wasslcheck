# إضافة WooCommerce لنظام WasslCheck BaridiMob Auto-Verify

إضافة WordPress / WooCommerce مفتوحة المصدر تتيح لأي متجر إلكتروني جزائري استقبال تحويلات **BaridiMob** مباشرة على رقم الـ RIP الخاص بالتاجر، مع:
- **مبلغ فريد تلقائي (+1 إلى +99 دج)** لكل طلبية لتمييزها دون لبس.
- **فحص جنائي فوري لوصل PDF** عبر `@wasslcheck/core` (رفض فوري للوصولات المعدّلة أو المكررة أو ذات RIP خاطئ).
- **تأكيد مزدوج 100%** عند ربط إشعارات بريد الجزائر الواردة لهاتف/إيميل التاجر.
- **تفعيل تلقائي لطلبية WooCommerce** عبر Webhook موقّع بـ `HMAC-SHA256` (`POST /wp-json/wasslcheck/v1/webhook`).

## خطوات التثبيت
1. شغّل خادم `@wasslcheck/checkout-server` على VPS خاص بك (مع HTTPS ومفاتيح سرية قوية في متغيرات البيئة).
2. انسخ المجلد `plugins/woocommerce-wasslcheck` إلى `wp-content/plugins/` في موقع WordPress الخاص بك وفعّل الإضافة.
3. من لوحة التحكم: **WooCommerce ← الإعدادات ← المدفوعات ← BaridiMob (WasslCheck)**:
   - أدخل رابط خادمك (`https://pay.yourstore.dz`).
   - أدخل `WASSLCHECK_ADMIN_KEY` و`WASSLCHECK_WEBHOOK_SECRET`.
   - فعّل **المبلغ الفريد** و**التأكيد المزدوج**.
