/**
 * WasslCheck BaridiMob Automated Telegram Store & VIP Channel Bot (Zero external dependencies, Node.js 20+)
 *
 * Customers browse products, receive a unique BaridiMob amount + RIP, send their BaridiMob PDF directly
 * inside the Telegram chat, and receive instant digital delivery or a single-use VIP invite link once
 * WasslCheck fires the signed HMAC-SHA256 `payment.confirmed` webhook!
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? '';
const WASSLCHECK_URL = (process.env.WASSLCHECK_SERVER_URL ?? 'http://127.0.0.1:4242').replace(/\/$/, '');
const WASSLCHECK_ADMIN_KEY = process.env.WASSLCHECK_ADMIN_KEY ?? '';
const WASSLCHECK_WEBHOOK_SECRET = process.env.WASSLCHECK_WEBHOOK_SECRET ?? '';
const BOT_PUBLIC_WEBHOOK_URL = process.env.BOT_PUBLIC_WEBHOOK_URL ?? 'http://127.0.0.1:4300/wasslcheck-webhook';
const BOT_WEBHOOK_PORT = Number(process.env.BOT_WEBHOOK_PORT ?? 4300);
const VIP_CHANNEL_ID = process.env.TELEGRAM_VIP_CHANNEL_ID ?? ''; // Optional: e.g. -1001234567890

if (!BOT_TOKEN) {
  console.error('Error: Set TELEGRAM_BOT_TOKEN in your environment first.');
  process.exit(1);
}

const PRODUCTS = [
  { id: 'vip_month', title: 'اشتراك قناة VIP الشهرية', amountDzd: 1200, requireBankSignal: false },
  { id: 'course_pro', title: 'دورة البرمجة الاحترافية (DZ Pro)', amountDzd: 2500, requireBankSignal: true },
];

/** Active session per Telegram chatId (in production, persist in SQLite/Redis) */
const chatSessions = new Map();
const sessionToChat = new Map();

async function tgApi(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

function verifyHmac(rawBody, sigHeader) {
  const parts = Object.fromEntries(
    String(sigHeader || '')
      .split(',')
      .map((kv) => kv.trim().split('='))
      .filter((p) => p.length === 2)
  );
  const ts = Number(parts.t);
  if (!Number.isFinite(ts) || !parts.v1) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) return false;
  const expected = createHmac('sha256', WASSLCHECK_WEBHOOK_SECRET).update(`${ts}.${rawBody}`, 'utf8').digest('hex');
  const a = Buffer.from(parts.v1, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handleProductChoice(chatId, productId) {
  const prod = PRODUCTS.find((p) => p.id === productId);
  if (!prod) return;

  const orderId = `TG-${chatId}-${Date.now().toString().slice(-5)}`;
  const res = await fetch(`${WASSLCHECK_URL}/api/v1/sessions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-WasslCheck-Admin-Key': WASSLCHECK_ADMIN_KEY,
    },
    body: JSON.stringify({
      orderId,
      baseAmountDzd: prod.amountDzd,
      description: prod.title,
      requireBankSignal: prod.requireBankSignal,
      webhookUrl: BOT_PUBLIC_WEBHOOK_URL,
    }),
  });

  if (!res.ok) {
    await tgApi('sendMessage', { chat_id: chatId, text: 'تعذّر إنشاء جلسة الدفع حالياً، حاول بعد قليل.' });
    return;
  }

  const { session } = await res.json();
  chatSessions.set(chatId, { sessionId: session.id, product: prod });
  sessionToChat.set(session.id, { chatId, product: prod });

  const payUrl = `${WASSLCHECK_URL}${session.paymentPath}`;
  await tgApi('sendMessage', {
    chat_id: chatId,
    parse_mode: 'HTML',
    text:
      `<b>طلب جديد: ${prod.title}</b>\n\n` +
      `1️⃣ حوّل المبلغ الدقيق عبر <b>BaridiMob</b>:\n` +
      `<code>${Number(session.payableAmountDzd).toFixed(2)} DZD</code>\n` +
      `<i>(المبلغ يحتوي فرقاً رمزياً فريداً للتأكيد التلقائي)</i>\n\n` +
      `2️⃣ إلى رقم الـ RIP:\n<code>${session.merchantRip}</code>\n\n` +
      `3️⃣ <b>أرسل ملف الوصل (PDF) مباشرة هنا في المحادثة</b> أو ارفعه عبر صفحة الدفع:\n${payUrl}`,
  });
}

async function handleTelegramPdf(chatId, doc) {
  const active = chatSessions.get(chatId);
  if (!active) {
    await tgApi('sendMessage', { chat_id: chatId, text: 'اختر منتجاً أولاً عبر الأمر /start قبل إرسال الوصل.' });
    return;
  }

  await tgApi('sendMessage', { chat_id: chatId, text: '⏳ جارٍ فحص وصل BaridiMob جنائياً...' });

  const fileInfo = await tgApi('getFile', { file_id: doc.file_id });
  const filePath = fileInfo?.result?.file_path;
  if (!filePath) return;

  const fileRes = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`);
  const bytesBase64 = Buffer.from(await fileRes.arrayBuffer()).toString('base64');

  const verifyRes = await fetch(`${WASSLCHECK_URL}/api/v1/sessions/${encodeURIComponent(active.sessionId)}/receipt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: doc.file_name || 'baridimob_receipt.pdf',
      mimeType: doc.mime_type || 'application/pdf',
      bytesBase64,
    }),
  });

  const data = await verifyRes.json();
  const s = data.session;
  if (!s) {
    await tgApi('sendMessage', { chat_id: chatId, text: `حدث خطأ: ${data.error || 'غير معروف'}` });
    return;
  }

  if (s.status === 'REJECTED') {
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: `❌ تم رفض الوصل تلقائياً:\n${s.rejectionReasonAr || 'يرجى إرسال ملف PDF الأصلي من BaridiMob المطابق للمبلغ والـ RIP.'}`,
    });
  } else if (s.status === 'RECEIPT_VERIFIED') {
    await tgApi('sendMessage', {
      chat_id: chatId,
      text: '✅ الوصل اجتاز الفحص الجنائي بنجاح! بانتظار إشعار وصول المبلغ من بريد الجزائر وسيصلك التفعيل تلقائياً خلال لحظات.',
    });
  }
}

// 1. Start HMAC-SHA256 Webhook Listener for `payment.confirmed`
createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/wasslcheck-webhook') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const rawBody = Buffer.concat(chunks).toString('utf8');
    const sig = req.headers['x-wasslcheck-signature'];

    if (!verifyHmac(rawBody, sig)) {
      res.writeHead(401).end('Invalid HMAC');
      return;
    }

    const event = JSON.parse(rawBody);
    if (event.type === 'payment.confirmed') {
      const mapping = sessionToChat.get(event.session.id);
      if (mapping) {
        let extra = '🎉 تم تفعيل طلبك بنجاح! رابط تحميل المحتوى: https://yourstore.dz/download';
        if (VIP_CHANNEL_ID) {
          const invite = await tgApi('createChatInviteLink', {
            chat_id: VIP_CHANNEL_ID,
            member_limit: 1,
            name: `WasslCheck ${event.session.orderId}`,
          });
          if (invite?.result?.invite_link) {
            extra = `🎉 تم تأكيد الدفع بنجاح!\nرابط دخولك الشخصي لقناة VIP (صالح لعضو واحد فقط):\n${invite.result.invite_link}`;
          }
        }
        await tgApi('sendMessage', { chat_id: mapping.chatId, text: extra });
        chatSessions.delete(mapping.chatId);
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"received":true}');
    return;
  }
  res.writeHead(404).end('Not found');
}).listen(BOT_WEBHOOK_PORT, () => {
  console.log(`✓ WasslCheck Telegram Bot webhook listener on :${BOT_WEBHOOK_PORT}`);
});

// 2. Simple long-polling loop for Telegram updates
let offset = 0;
async function pollTelegram() {
  while (true) {
    try {
      const data = await tgApi('getUpdates', { offset, timeout: 25 });
      for (const upd of data.result || []) {
        offset = upd.update_id + 1;
        if (upd.message?.text === '/start') {
          await tgApi('sendMessage', {
            chat_id: upd.message.chat.id,
            text: 'مرحباً بك! اختر المنتج للدفع الآلي عبر BaridiMob:',
            reply_markup: {
              inline_keyboard: PRODUCTS.map((p) => [
                { text: `${p.title} — ${p.amountDzd} DZD`, callback_data: `buy:${p.id}` },
              ]),
            },
          });
        } else if (upd.callback_query?.data?.startsWith('buy:')) {
          const productId = upd.callback_query.data.slice(4);
          await tgApi('answerCallbackQuery', { callback_query_id: upd.callback_query.id });
          await handleProductChoice(upd.callback_query.message.chat.id, productId);
        } else if (upd.message?.document) {
          await handleTelegramPdf(upd.message.chat.id, upd.message.document);
        }
      }
    } catch (err) {
      console.error('Telegram poll error:', err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

pollTelegram();
