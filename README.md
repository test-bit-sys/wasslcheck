<div align="center">

# WasslCheck

**Open-source, 100% local forensic authenticity verifier for Algerian payment receipts (BaridiMob, ECCP, SATIM CIB/Edahabia) and self-hosted automated BaridiMob checkout engine.**

[![Live Preview](https://img.shields.io/badge/Live%20Preview-GitHub%20Pages-0b5d47?style=for-the-badge)](https://test-bit-sys.github.io/wasslcheck/)
[![CI](https://img.shields.io/github/actions/workflow/status/test-bit-sys/wasslcheck/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/test-bit-sys/wasslcheck/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-b5810a?style=for-the-badge)](./LICENSE)
[![Zero Upload](https://img.shields.io/badge/Privacy-100%25%20Local%20Forensics-0b5d47?style=for-the-badge)](#privacy-security--honest-boundaries)
[![TypeScript](https://img.shields.io/badge/TypeScript-Zero%20Core%20Deps-111315?style=for-the-badge)](#monorepo-architecture)

[**Try the Live Interactive Demo**](https://test-bit-sys.github.io/wasslcheck/) · [**Figma Design System**](https://www.figma.com/design/kRbeYZm7MovWoKQsUFBGSH) · [**Report a Bug**](https://github.com/test-bit-sys/wasslcheck/issues/new?template=bug_report.md) · [**Submit Anonymized Profile**](https://github.com/test-bit-sys/wasslcheck/issues/new?template=submit-receipt-profile.md)

</div>

---

## Why WasslCheck?

Merchants, SaaS builders, and freelancers in Algeria face two recurring payment challenges every day:

1. **Receipt Forgery & Reuse:** Thousands of orders are paid via **BaridiMob**, **CCP/ECCP**, and **SATIM** receipts sent over WhatsApp, Messenger, or Instagram. With PDF editors (`iLovePDF`, `Canva`, `Photoshop`, `Skia/PDF`) and fake-receipt generators, sellers routinely suffer losses from edited numbers or replayed genuine receipts.
2. **Manual BaridiMob Reconciliation:** Most Algerian websites and stores lack a frictionless way to accept and verify BaridiMob transfers automatically without lengthy payment-gateway onboarding or middleman fees.

**WasslCheck** solves both problems in one open-source, self-hosted monorepo:
- A **100% client-side Forensic Studio** (zero file uploads) to inspect any Algerian receipt in under a second.
- A **Self-Hosted BaridiMob Checkout Server** with **No-Code Hosted Payment Links (`/pay/:id`)**, a **Protected Merchant Admin Dashboard (`/admin`)**, **Shadow-DOM JS Widget**, **WordPress/WooCommerce Plugin**, and **Layer-2 Algérie Poste Notification Matching** for 100% dual-confirmed orders.

---

## System Architecture

```mermaid
flowchart LR
    Buyer["Customer transfers unique BaridiMob amount<br/>(e.g. 2,547.00 DZD = 2,500 + 47)"] --> Upload["Uploads PDF receipt via<br/>Hosted Page (/pay/:id) or JS Widget"]
    Upload --> Forensics["Layer 1: @wasslcheck/core Forensics<br/>PDF X-Ray • Mod-97 RIP • Fee Rules • Anti-Replay"]
    Forensics -- "Tampered / Replayed / Wrong RIP" --> Reject["Instant Rejection + Webhook"]
    Forensics -- "Forensically Clean" --> Policy{"Amount <= Instant Limit<br/>& Dual Confirm Off?"}
    Policy -- "Yes (micro-orders)" --> Confirm["Order CONFIRMED +<br/>Signed HMAC-SHA256 Webhook"]
    Policy -- "No (recommended)" --> Signal["Layer 2: Incoming Algérie Poste Credit Alert<br/>(MacroDroid / Android App / IMAP)"]
    Signal --> Confirm
```

---

## Key Capabilities

### 1. 4-Layer Local Forensic Engine (`@wasslcheck/core` — Zero Runtime Dependencies)
- **Raw Binary PDF Structural X-Ray:** Safe `FlateDecode` and `/ObjStm` decompression, `/ToUnicode` CMap + TrueType `cmap` decoding, editor signature detection (`iLovePDF`, `Canva`, `Smallpdf`, `Photoshop`, `Skia/PDF`, `Ghostscript`, etc.) across `/Info` and `XMP XML`, multiple `%%EOF` incremental revision checks, whiteout cover-up boxes, `FreeText` annotations, and subtle in-place number-edit detectors (column `Δx`, baseline `Δy`, font-size drift `Δsize`, duplicate font subsets).
- **Algerian Banking Mathematics:** Verified **Bank of Algeria Modulo-97** validation for all 20-digit **RIP/RIB** numbers (`001` BNA through `036` BNP & `007` Algérie Poste), classic **CCP ↔ RIP** conversion, official **BaridiMob P2P progressive commission schedule** (`12 / 15 / 18 / 21 / 24 DZD`), and `200,000 DZD` ceiling verification.
- **Screenshot Visual Forensics, ELA Heatmap & On-Demand Local OCR:** Inspects `PNG tEXt/iTXt`, `JPEG EXIF/XMP`, and `Adobe Photoshop IRB (APP13/8BIM)` metadata, renders a pure-TypeScript localized **Error Level Analysis (ELA) & Flat Cover-Patch Heatmap**, and offers a 1-click **100% local browser WebAssembly OCR** button to extract RIPs & amounts directly from WhatsApp/Messenger screenshots without uploading any image.
- **Zero-PII Replay Guard:** Combines salted `SHA-256` transaction fingerprints with compression-resilient **64-bit perceptual `dHash`** matching to catch reused genuine receipts without storing personal names, RIPs, or amounts.

### 2. Self-Hosted BaridiMob Auto-Checkout Ecosystem
- **No-Code Hosted Payment Links (`/pay/:sessionId`), Counter QR Codes (`/qr.svg`) & Admin Dashboard (`/admin`):** Create a unique-amount payment link + scannable QR code in seconds, share via WhatsApp/Instagram or link from YouCan/Shopify, and manage orders in a key-protected merchant dashboard.
- **Deterministic Unique-Dinar Offsets:** Automatically allocates an active `+1..+99 DZD` offset so concurrent orders for the same product price match incoming transfers unambiguously.
- **Universal Real BaridiMob PDF Support:** Combines zero-dependency raw binary inspection with automatic lazy `pdfjs-dist` fallback for encrypted (empty user password) or complex CIDFont BaridiMob PDFs.
- **Dual-Tier Confirmation (Layer 1 + Layer 2):** Pairs instant PDF forensics with incoming Algérie Poste credit alerts (strictly ignoring outgoing debit notifications) — configurable in **3 minutes with MacroDroid on Android (no coding required)**, a Kotlin `NotificationListenerService`, or IMAP email forwarding.
- **Production Hardening:** Crash-safe **SQLite (WAL mode)** and atomic JSON persistence, **automatic exponential-backoff webhook retry queue** + 1-click manual replay, **sliding-window IP rate limiting**, hardened HTTP security headers, constant-time key verification (`crypto.timingSafeEqual`), Stripe-style **HMAC-SHA256** signed webhooks (`X-WasslCheck-Signature: t=<unix>,v1=<hex>`), SSRF guard, and strict `returnUrl` validation.

---

## Monorepo Architecture

```text
wasslcheck/
├── packages/
│   ├── core/               # @wasslcheck/core            — Zero-dep forensic engine (Node, Browser, Extension)
│   ├── cli/                # @wasslcheck/cli             — Automation CLI (exit 0 clean / exit 2 flagged)
│   ├── checkout-server/    # @wasslcheck/checkout-server — Self-hosted API, /admin dashboard & /pay/:id links
│   └── checkout-widget/    # @wasslcheck/checkout-widget — Shadow-DOM embeddable checkout modal
├── apps/
│   ├── web/                # @wasslcheck/web             — Trilingual (AR/FR/EN) Forensic Studio & Checkout Preview
│   └── extension/          # @wasslcheck/extension       — Chrome/Edge MV3 extension for WhatsApp Web & Messenger
├── plugins/
│   └── woocommerce-wasslcheck/ # Ready-to-install WordPress / WooCommerce payment gateway
├── examples/
│   ├── telegram-bot/       # Zero-dep Telegram Store & 1-use VIP Channel Bot with in-chat PDF verification
│   ├── n8n/                # Import-ready n8n no-code workflow with HMAC-SHA256 verification
│   ├── laravel-php/        # Drop-in Laravel / PHP session creation + HMAC webhook handler
│   ├── nextjs-node/        # Drop-in Next.js App Router / Node.js integration
│   └── html-static/        # Zero-framework HTML widget integration page
├── docs/
│   └── android-notification-listener.md # 3-min MacroDroid setup (no-code) + Kotlin & IMAP guides
├── scripts/
│   └── package-woocommerce.mjs          # Zero-dep builder for dist/wasslcheck-woocommerce.zip
├── render.yaml · railway.json · fly.toml # One-click cloud deployment blueprints with persistent storage
├── Dockerfile & docker-compose.yml      # Single-command Docker self-hosting (SQLite WAL)
└── .env.example                         # Environment configuration template
```

---

## Quick Start

### 1. Local Development

```bash
git clone https://github.com/test-bit-sys/wasslcheck.git
cd wasslcheck
npm install
npm run build
npm test

# Launch Forensic Studio + Interactive Checkout Preview (100% client-side)
npm run dev:web

# Launch Self-Hosted Checkout Server + /admin + /pay/:id (http://127.0.0.1:4242)
npm run dev:checkout
```

### 2. Self-Host in 60 Seconds (Docker / Render / Railway / Fly.io)

- **One-Click Cloud Blueprints:** Connect this repository directly to **Render** ([`render.yaml`](./render.yaml) — auto-generates secrets & attaches persistent `/data` disk), **Railway** ([`railway.json`](./railway.json)), or **Fly.io** (`fly launch` using [`fly.toml`](./fly.toml)) for instant HTTPS + SQLite WAL persistence.
- **Docker Compose on any VPS:**
  ```bash
  cp .env.example .env
  # Edit .env with your 20-digit RIP (or CCP) and strong random secrets (`openssl rand -hex 32`)
  docker compose up -d --build

  # Verify health & open Admin Dashboard at https://pay.yourdomain.dz/admin
  curl http://127.0.0.1:4242/health
  ```

### 3. Integrate with Your Website, Store, Telegram Bot, or n8n

- **No-Code (WhatsApp, Instagram, YouCan, Shopify, Physical Counter QR):** Open `https://pay.yourdomain.dz/admin` → generate a hosted payment link (`https://pay.yourdomain.dz/pay/wcs_...`) with a scannable **QR Code** and 1-click WhatsApp share link.
- **Telegram Store & VIP Channel Bot:** Run [`examples/telegram-bot/bot.mjs`](./examples/telegram-bot/README.md) (zero dependencies) — customers send their BaridiMob PDF inside Telegram chat and automatically receive a single-use VIP channel invite link upon confirmation.
- **n8n No-Code Automation:** Import [`examples/n8n/wasslcheck-baridimob-workflow.json`](./examples/n8n/wasslcheck-baridimob-workflow.json) to connect confirmed orders to Google Sheets, Telegram alerts, or email.
- **WordPress / WooCommerce:** Run `npm run package:woo` to generate `dist/wasslcheck-woocommerce.zip`, upload it via **WP Admin → Plugins → Add New → Upload Plugin**, and configure your server URL + secrets.
- **Any Website (Shadow-DOM JS Widget):**
  ```html
  <script src="https://pay.yourdomain.dz/wasslcheck-checkout.js"></script>
  <script>
    // Create sessionId from your backend via POST /api/v1/sessions (see examples/)
    WasslCheckCheckout.open({
      apiBase: 'https://pay.yourdomain.dz',
      sessionId: 'wcs_created_from_your_backend',
      locale: 'ar',
      onConfirmed: (session) => {
        window.location.href = '/order-confirmed?order=' + session.orderId;
      }
    });
  </script>
  ```
- **Backend Frameworks:** Ready-to-use copy-paste integrations with constant-time HMAC verification are included in [`examples/laravel-php/`](./examples/laravel-php/wasslcheck-integration.php) and [`examples/nextjs-node/`](./examples/nextjs-node/route.ts).
- **Layer-2 Android Notifications (3-Minute No-Code Setup):** Follow the **MacroDroid** guide at the top of [`docs/android-notification-listener.md`](./docs/android-notification-listener.md).

### 4. CLI & Browser Extension

```bash
# Inspect a receipt PDF (exit code 0 = clean, exit code 2 = suspicious/forged/replayed)
npm run cli -- inspect ./receipt.pdf --expected-rip 00799999000000020091 --expected-amount 15000 --replay-db ./seen.json --record

# Validate any Algerian RIP/RIB or convert CCP -> RIP and check BaridiMob commission
npm run cli -- rip 200 --amount 15000

# Export a 100% PII-free PDF structural fingerprint for community contributions
npm run cli -- fingerprint ./genuine-baridimob.pdf --issuer baridimob --name baridimob-2026
```

**Chrome / Edge / Brave Extension:** Run `npm run build`, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `apps/extension/dist`. Right-click or paste (`Ctrl+V`) any receipt from WhatsApp Web, Messenger, or Instagram to inspect it locally.

---

## Checkout Server API Overview

| Method & Endpoint | Auth Header | Purpose |
| :--- | :--- | :--- |
| `GET /admin` | Browser key gate | Production Merchant Dashboard & Payment Link Generator |
| `GET /pay/:sessionId` | Public | Mobile-first Hosted BaridiMob Payment Page |
| `GET /api/v1/sessions/:id/qr.svg` | Public | Scannable SVG QR Code pointing to `/pay/:id` |
| `GET /wasslcheck-checkout.js` | Public | Embeddable Shadow-DOM JavaScript Widget |
| `POST /api/v1/sessions` | `X-WasslCheck-Admin-Key` | Create unique-amount checkout session (`paymentPath`, `returnUrl`) |
| `GET /api/v1/sessions/:id` | Public (safe fields) | Poll live session status for customer UI |
| `POST /api/v1/sessions/:id/receipt` | Public (rate-limited) | Upload PDF/image receipt for automated forensic verification |
| `POST /api/v1/signals/bank-notification` | `X-WasslCheck-Signal-Secret` | Ingest incoming Algérie Poste credit notification (Layer 2) |
| `POST /api/v1/sessions/:id/approve` | `X-WasslCheck-Admin-Key` | Manual merchant confirmation override + signed webhook dispatch |
| `POST /api/v1/webhooks/:id/retry` | `X-WasslCheck-Admin-Key` | Manually replay a failed webhook delivery |

**Webhook Signature Format:** Every outgoing webhook includes `X-WasslCheck-Event` and `X-WasslCheck-Signature: t=<unix_seconds>,v1=<hmac_sha256_hex>` computed over `${timestamp}.${rawBody}` using `WASSLCHECK_WEBHOOK_SECRET`.

---

## Privacy, Security & Honest Boundaries

- **100% Local Web Studio:** In `@wasslcheck/web` and `@wasslcheck/extension`, all PDF parsing, text extraction, ELA heatmap computation, and replay hashing run exclusively inside your browser — no file ever leaves your device.
- **Zero Banking Credentials:** WasslCheck never asks for BaridiMob passwords, PINs, or OTP codes.
- **Honest Verification Scope:** Layer-1 forensic receipt analysis catches the vast majority of PDF edits, fake generators, fee/RIP mismatches, and replay attacks instantaneously, **but it is not a replacement for settlement proof on medium-to-high value orders.** Always enable **Layer-2 Algérie Poste credit notification matching** (or verify your real account balance) before shipping high-value goods.

---

## Contributing & License

Contributions, anonymized receipt structural profiles, and integrations are welcome — please read [CONTRIBUTING.md](./CONTRIBUTING.md) and [SECURITY.md](./SECURITY.md) first (and **never** upload unredacted personal receipts or real RIP numbers to GitHub).

Licensed under the [MIT License](./LICENSE).
