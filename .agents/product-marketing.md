# Product Marketing Context — Baobab Mail

**Company:** Baobab Stack (`https://www.baobabstack.co.zw`)
**Product:** Baobab Mail (`https://baobabmail.dev`)
**Repository:** `https://github.com/baobabstack-code/baobab-mail`
**Category:** Developer Transactional Email API, Inbound Domain Webmail & Cloud Email Infrastructure

## One-Liner
Transactional email API, custom domain inboxes, campaigns, and 76 ICANN domains in one workspace — built for developers and African & global teams, with native MCP for AI agents and EcoCash, InnBucks, Visa & Mastercard billing.

## Ideal Customer Profiles (ICPs)
1. **African & Global SaaS Founders / Developers:** Building apps in Next.js, Node.js, Python, Go, PHP, Ruby, or Rust who need reliable transactional email, custom `hello@` / `support@` inboxes, and simple USD billing (including local Zimbabwean payment rails).
2. **Developer Agencies & Web Shops:** Managing multiple client domains that need fast SPF/DKIM/DMARC verification, branded HTML templates, domain registration, and client-facing email inboxes from one console.
3. **AI & MCP Builders:** Developers connecting Claude, Cursor, or autonomous agents to email via Streamable HTTP MCP (`/api/mcp`) with scoped `bm_...` Bearer keys.

## Pricing Tiers (USD)
| Plan | Monthly Price | Monthly Emails | Daily Limit | Verified Domains | Custom Inboxes | Contacts | Log Retention |
|------|--------------|----------------|-------------|------------------|----------------|----------|---------------|
| **Free** | $0 | 3,500 | 150 / day | 5 | 5 | 1,000 | 30 days |
| **Pro** | $15 | 75,000 | Unlimited | 25 | 25 | 25,000 | 60 days |
| **Scale** | $49 | 250,000 | Unlimited | Unlimited | Unlimited | 100,000 | 180 days |
| **Enterprise** | Custom | Custom | Unlimited | Unlimited | Unlimited | Unlimited | 365 days |

- **No forced footer branding** on the Free plan.
- **No credit card required** to start on Free.
- **Payment methods (in-app via Pesepay):** EcoCash, InnBucks, O'mari, Zimswitch, Visa, and Mastercard with itemized emailed invoices.

## Core Differentiators
- **107-endpoint REST API** with OpenAPI 3.0.3 spec (`/api/openapi.json`) and interactive Swagger UI (`/docs/swagger`).
- **Zero-dependency JS/TS & Python SDKs** plus **SMTP Port 587 STARTTLS relay**.
- **Native MCP Server** at `https://baobabmail.dev/api/mcp` for Claude, Cursor, and AI workflows.
- **3-Pane Domain-Linked Inbound Webmail** with catch-all routing, auto-forwarding, auto-replies, and IMAP/app setup guidance for Gmail, Apple Mail, and Outlook.
- **Campaigns Studio & Branded Templates** with website brand-kit extraction, `{{variable}}` interpolation, scheduled launches, RFC 8058 one-click unsubscribe, and open/click funnel analytics.
- **Built-in ICANN Domain Storefront** (Name.com Core API) covering **76 clean global & African TLDs** (`.co.za`, `.com`, `.io`, `.dev`, `.ai`, `.app`, `.org`, `.net`, `.xyz`, etc.) with 1-click email connection and guided SPF, 2048-bit DKIM, DMARC, and Custom MAIL FROM setup.
- **Free Lead Magnet Tool:** Email DNS Readiness Checker (`/tools/email-dns-checker`).

## Brand Voice & Hard Guardrails
- **Tone:** Direct, technical, calm, peer-to-peer. Write like an engineer talking to another engineer.
- **Avoid AI clichés:** No "unlock", "elevate", "revolutionize", "game-changer", "seamless", "it's not X, it's Y", or marketing fluff.
- **Strict naming & content rules:**
  - Never mention `Resend`, `FreeResend`, `FreeSend`, `CuratedLetters`, or `DigitalOcean` in public copy, metadata, or docs.
  - Do not list AWS on `/pricing#compare`.
  - Never promote, list, or allow adult-content TLDs anywhere in the app or marketing.
  - Keep UI crisp and restrained (monochrome neutral palette, no `<Sparkles />` icons, no neon glows).
