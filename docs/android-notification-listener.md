# Layer-2 Bank Confirmation: Android Notification Forwarder & IMAP Email Blueprint

> **مبدأ الأمان والخصوصية الصارم:**
> لا يطلب WasslCheck أبداً كلمة سر BaridiMob أو رمز OTP أو أي صلاحية دخول إلى حسابك البريدي.
> بدلاً من ذلك، يقرأ **فقط** إشعارات الاستلام الواردة على هاتفك الشخصي (عبر API نظام Android الرسمي `NotificationListenerService`) أو رسائل إشعار البريد الإلكتروني الواردة لصندوقك، ويرسل نص الإشعار مشفّراً إلى **خادمك الذاتي فقط** لمطابقة المبلغ الفريد!

---

## الخيار الأسهل (بدون برمجة — 3 دقائق): تطبيق MacroDroid على أندرويد

إذا كنت لا تريد بناء تطبيق أندرويد بنفسك، يمكنك أتمتة الطبقة الثانية (التأكيد المزدوج 100%) خلال 3 دقائق عبر تطبيق **MacroDroid** على هاتف أندرويد الذي يستقبل إشعارات BaridiMob أو رسائل SMS من Algérie Poste:

1. افتح **MacroDroid** ← اضغط **Add Macro**.
2. **Trigger (المُشغّل):**
   * اختر `Device Events` ← `Notification` ← `Notification Received`.
   * اختر تطبيق **BaridiMob** (و/أو تطبيق الرسائل SMS مع فلتر النص `Algérie Poste` أو `BaridiMob`).
3. **Action (الإجراء):**
   * اختر `Web Interactions` ← `HTTP Request`.
   * **Method:** `POST`
   * **URL:** `https://pay.yourstore.dz/api/v1/signals/bank-notification`
   * **Headers:**
     * `Content-Type: application/json`
     * `X-WasslCheck-Signal-Secret: <قيمة WASSLCHECK_SIGNAL_SECRET من ملف .env>`
   * **Body (JSON):**
     ```json
     {
       "source": "android_notification",
       "senderLabel": "{not_app_name}",
       "messageText": "{not_title}: {not_text}"
     }
     ```
4. احفظ الماكرو! الآن كلما وصل تحويل BaridiMob لحسابك، يطابق خادم WasslCheck المبلغ الفريد تلقائياً، يتجاهل أي إشعار خصم صادر (`تم خصم` / `débité`)، ويؤكد طلب الزبون مع إرسال Webhook موقّع.

---

## الخيار 1 (للمطورين): تطبيق Android خفيف (Kotlin `NotificationListenerService`)

```kotlin
package dz.wasslcheck.forwarder

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

class BaridiMobSignalListener : NotificationListenerService() {
    private val client = OkHttpClient()

    // Official Algérie Poste / BaridiMob Android package names & SMS apps
    private val allowedPackages = setOf(
        "dz.poste.baridimob",
        "com.google.android.apps.messaging",
        "com.samsung.android.messaging"
    )

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName !in allowedPackages) return

        val extras = sbn.notification.extras
        val title = extras.getString("android.title") ?: ""
        val text = extras.getCharSequence("android.text")?.toString() ?: return
        val combined = "$title: $text"

        // Only forward official Algérie Poste / BaridiMob credit notifications
        val looksLikeAlgeriePoste = combined.contains("BaridiMob", ignoreCase = true) ||
            combined.contains("Algérie Poste", ignoreCase = true) ||
            combined.contains("بريد الجزائر")
        if (!looksLikeAlgeriePoste) return

        val json = JSONObject().apply {
            put("source", "android_notification")
            put("senderLabel", title.ifBlank { sbn.packageName })
            put("messageText", combined)
        }.toString()

        val req = Request.Builder()
            .url("https://pay.yourstore.dz/api/v1/signals/bank-notification")
            .header("X-WasslCheck-Signal-Secret", BuildConfig.WASSLCHECK_SIGNAL_SECRET)
            .post(json.toRequestBody("application/json".toMediaType()))
            .build()

        Thread {
            runCatching { client.newCall(req).execute().close() }
        }.start()
    }
}
```

## الخيار 2: ربط إشعارات الإيميل الرسمية عبر IMAP (Node.js / n8n / Make)

إذا كنت تستقبل إشعارات التحويلات الواردة من بريد الجزائر على بريدك الإلكتروني، يمكنك استخدام أي أتمتة محلية (مثل n8n self-hosted أو سكربت IMAP) لإرسال نص الرسالة الواردة من `algerieposte.dz` مباشرة إلى:

```http
POST https://pay.yourstore.dz/api/v1/signals/bank-notification
Content-Type: application/json
X-WasslCheck-Signal-Secret: <YOUR_SIGNAL_SECRET>

{
  "source": "imap_email",
  "senderLabel": "Algérie Poste Email",
  "messageText": "Algérie Poste: Vous avez reçu un virement de 2507.00 DZD sur votre compte."
}
```

بمجرد تطابق المبلغ الفريد (`2507.00 DZD`) مع الطلبية التي اجتاز وصلها الفحص الجنائي، يتحول الطلب فوراً إلى **`CONFIRMED` (`dual_pdf_and_notification`)** ويُرسل Webhook موقّع بـ `HMAC-SHA256` إلى موقعك لتفعيل الطلب تلقائياً.
