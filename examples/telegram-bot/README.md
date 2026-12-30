# WasslCheck Telegram Store & VIP Channel Bot

Zero-dependency Node.js (20+) Telegram bot that sells digital products or private VIP Telegram channel subscriptions paid automatically via **BaridiMob**.

## Features
- Displays product catalog with inline buttons (`/start`).
- Creates unique-amount BaridiMob sessions via `POST /api/v1/sessions`.
- Customers upload their **BaridiMob PDF directly inside the Telegram chat** — verified forensically in <1 second!
- Verifies incoming `payment.confirmed` webhooks using constant-time **HMAC-SHA256** (`timingSafeEqual`).
- Automatically delivers your digital product or generates a **single-use (`member_limit: 1`) Telegram VIP channel invite link**!

## Quick Run
```bash
export TELEGRAM_BOT_TOKEN="123456:ABC..."
export WASSLCHECK_SERVER_URL="https://pay.yourdomain.dz"
export WASSLCHECK_ADMIN_KEY="your_admin_key"
export WASSLCHECK_WEBHOOK_SECRET="your_webhook_secret"
export BOT_PUBLIC_WEBHOOK_URL="https://bot.yourdomain.dz/wasslcheck-webhook"
# Optional: auto-generate 1-use VIP invite link
export TELEGRAM_VIP_CHANNEL_ID="-1001234567890"

node bot.mjs
```
