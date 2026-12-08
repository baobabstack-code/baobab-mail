# Baobab Mail

**Full-stack developer email platform, domain-linked inbound webmail, and domain reseller storefront by [Baobab Stack](https://www.baobabstack.co.zw).**

- **Production App:** https://baobabmail.dev
- **Pricing (Free 5,000 emails/mo · Pro $15/mo · Scale $49/mo):** https://baobabmail.dev/pricing
- **API Documentation:** https://baobabmail.dev/docs
- **Interactive Swagger UI (OpenAPI 3.0.3):** https://baobabmail.dev/docs/swagger (also at `/swagger`)
- **OpenAPI JSON Schema:** https://baobabmail.dev/api/openapi.json
- **MCP Server (Claude / Cursor / Antigravity):** https://baobabmail.dev/api/mcp ([Setup Guide](https://baobabmail.dev/docs#mcp))
- **Free Email DNS Readiness Checker (SPF/DKIM/DMARC/MX):** https://baobabmail.dev/tools/email-dns-checker
- **Domain Search & Registration (Beta):** https://baobabmail.dev/domains-beta
- **Live System Status:** https://baobabmail.dev/status

---

## Documentation Index

| Document | Contents |
| --- | --- |
| [docs/OPERATING_COSTS.md](./docs/OPERATING_COSTS.md) | Transparent infrastructure costs, AWS SES/SNS unit rates, per-plan gross margins, and scaling projections |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | System architecture, Mermaid flow diagrams, Next.js 15 layout, PostgreSQL schema, AWS SES/SNS pipelines, and security model |
| [docs/API_REFERENCE.md](./docs/API_REFERENCE.md) | REST API setup, Node.js / Python / cURL / SMTP examples, Swagger UI & OpenAPI 3.0.3 usage, idempotency, and HMAC webhook verification |
| [docs/INBOXES_AND_DOMAINS.md](./docs/INBOXES_AND_DOMAINS.md) | Zero-AWS-effort domain onboarding, SPF/DKIM/DMARC/MX verification, Catch-All & dedicated inboxes, SES inbound rules, forwarding, and inline replies |
| [docs/DOMAIN_RESELLER.md](./docs/DOMAIN_RESELLER.md) | DomainNameAPI (DNA) REST API v1 integration, OTE vs. Live safety guards, wholesale TLD catalogue sync, orders, and idempotent provisioning |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Production deployment runbook for Vercel, Neon PostgreSQL, AWS SES/SNS, Vercel Cron jobs, Stripe billing, and environment variables |
| [CLAUDE.md](./CLAUDE.md) | Engineering conventions and codebase map for contributors and AI agents |

---

## Plans & Infrastructure Economics

| Plan | Price | Monthly Emails | Domains | Inboxes | Contacts | Log Retention |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Free** | $0 / mo | 5,000 (200/day) | 5 | 5 | 2,500 | 30 days |
| **Pro** | $15 / mo | 75,000 | 25 | 25 | 25,000 | 60 days |
| **Scale** | $49 / mo | 250,000 | Unlimited | Unlimited | 100,000 | 180 days |
| **Enterprise** | Custom | Custom | Unlimited | Unlimited | Unlimited | 365 days |

**Lean operating baseline:** ~$1.25/mo fixed (Vercel Hobby + Serverless Postgres Free + `baobabmail.dev` domain) + ~$0.103 / 1,000 outbound emails via AWS SES (`us-east-1`). See [docs/OPERATING_COSTS.md](./docs/OPERATING_COSTS.md) and `/admin` (Super Admin) for live spend and margin tracking.

---

## Platform Capabilities

### 1. Developer Transactional Email API & SMTP
- Modern HTTPS REST API (`BAOBAB_MAIL_API_URL=https://baobabmail.dev/api`) with full OpenAPI 3.0.3 & Swagger UI coverage.
- Single sends (`POST /api/emails`), batch sends up to 100 (`POST /api/emails/batch`), attachments, tags, custom headers, and `Idempotency-Key` deduplication.
- Delayed scheduling (`scheduled_at`) with reschedule (`PATCH /api/emails/:id`), cancel (`POST /api/emails/:id/cancel`), and automated Vercel Cron dispatch (`/api/cron/process-scheduled`).
- Per-domain SMTP relay credentials (port `587` STARTTLS).

### 2. Domain-Linked Inboxes (Inbound Webmail)
- **Automatic Catch-All Inbox (`*@yourdomain.com`)** provisioned for every verified domain.
- Dedicated mailboxes (`hello@`, `support@`, `billing@`, etc.) with loop-safe **auto-forwarding** (`keep_copy` toggle) and **auto-reply** rules.
- Full 2-pane webmail interface with horizontal mailbox pills, folders (`inbox`, `archived`, `spam`, `trash`), search, star/read toggles, and inline replies sent via Amazon SES (`Ctrl+Enter`).
- Native webhook ingestion at `POST /api/webhooks/inbound` supporting **AWS SES → SNS** (with automatic `SubscriptionConfirmation`) and **Cloudflare Email Workers**.

### 3. Zero-AWS-Effort Domain Onboarding & DNS Health
- Adding a domain automatically creates the Amazon SES identity, 2048-bit Easy DKIM tokens, SES configuration set with attached SNS delivery-tracking topic (`AWS_SES_EVENTS_SNS_TOPIC_ARN`), and Catch-All inbox.
- Detects the user's DNS provider (`Hostinger`, `Cloudflare`, `Vercel DNS`, `GoDaddy`, `Namecheap`, `Dynadot`, `Route 53`, etc.) and renders direct provider deep links, 1-click Copy buttons, live per-record green checkmarks, and 15-second auto-verification.
- Supports optional **Entri Connect** OAuth DNS sync and collapsed **Advanced API Token Sync** (Cloudflare, Vercel, Hostinger, Route 53).
- Public **Email DNS Health Checker** at `/tools/email-dns-checker`.

### 4. Broadcasts, Audiences, Templates & Deliverability
- **Templates:** HTML/plain-text editor with automatic `{{variable}}` extraction, fallback defaults, and live Desktop/Mobile preview.
- **Audiences & Contacts:** Subscriber management with RFC 4180 CSV bulk import/export.
- **Broadcasts:** Personalized bulk campaigns (`{{first_name}}`, `{{email}}`) with automatic **RFC 8058 One-Click Unsubscribe** (`List-Unsubscribe` + `List-Unsubscribe-Post` + `/unsubscribe/[token]`).
- **Suppression List:** Automatic enforcement for hard bounces, complaints, unsubscribes, and manual opt-outs.
- **Outbound Webhooks:** Svix-compatible HMAC-SHA256 signed webhooks (`whsec_...`) with test triggers and delivery logs.
- **API Logs & Metrics:** Full HTTP request/response JSON inspection and real-time deliverability charts.

### 5. Domain Reseller Platform (Beta)
- Powered by **DomainNameAPI (DNA) REST API v1** (`api.domainresellerapi.com` live / `ote.domainresellerapi.com` sandbox / zero-cost `MockRegistrarProvider`).
- Public domain search storefront (`/domains-beta`), persistent shopping cart, ICANN registrant contact profiles, and customer domain management dashboard (`/dashboard`) with nameservers, WHOIS privacy, transfer lock, auto-renew, and renewals.
- Admin pricing console (`/admin`) with 1-click wholesale TLD catalogue sync and margin guards.

### 6. SaaS Auth, Billing, Teams & UX
- Email/password registration, JWT authentication, email verification (`/verify-email`), password reset (`/reset-password`), scoped API keys (`bm_...` full vs. domain-scoped sending access), and team roles.
- Plan tiers & quotas (`free`, `pro`, `scale`, `enterprise`) with Stripe Checkout & Customer Portal integration (`/api/billing/*`, `/api/webhooks/stripe`).
- Native OS system typography, Obsidian Dark & Crisp Light themes, 4-step workspace onboarding checklist, guided 9-step Product Tour, and `⌘K` / `Ctrl+K` Command Palette.

---

## Quick Start (Local Development)

### Prerequisites
- Node.js `22+` (`.nvmrc` pinned)
- PostgreSQL `15+` (Neon, Supabase, or local Postgres)
- AWS SES credentials (or Brevo fallback) for sending emails

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Create `.env.local` in the repository root (see [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) for the complete reference):

```env
DATABASE_URL=postgresql://user:pass@host/dbname?sslmode=require
NEXTAUTH_SECRET=replace-with-32-byte-random-secret
NEXTAUTH_URL=http://localhost:3000

EMAIL_PROVIDER=ses
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_SES_EVENTS_SNS_TOPIC_ARN=arn:aws:sns:us-east-1:ACCOUNT_ID:baobab-ses-events

# Cron jobs (Vercel Cron or manual trigger)
CRON_SECRET=replace-with-random-secret

# Optional: Stripe SaaS billing & live reseller checkout
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
PAYMENT_WEBHOOK_SECRET=
STRIPE_PRICE_PRO=
STRIPE_PRICE_SCALE=

# Optional: Domain Reseller (Beta) — defaults to safe Mock sandbox if unset
REGISTRAR_PROVIDER=mock
DNA_API_BASE_URL=https://ote.domainresellerapi.com
DNA_API_KEY=
DNA_RESELLER_ID=
ADMIN_EMAIL=

# Optional: Entri Connect 1-click OAuth DNS
ENTRI_APPLICATION_ID=
ENTRI_SECRET=
```

### 3. Apply database schema & migrations

```bash
psql "$DATABASE_URL" -f database.sql
psql "$DATABASE_URL" -f migrations/2026-12-03-platform-core.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-suppressions.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-saas-billing-auth.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-domain-reseller-beta.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-inboxes.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-brand-kits-and-domain-templates.sql
```

### 4. Run dev server, tests & production build

```bash
npm run dev       # Start Next.js 15 dev server (Turbopack) on http://localhost:3000
npm run lint      # ESLint check
npm test          # Run full Jest test suite (including OpenAPI coverage guard)
npm run build     # Production Next.js build & TypeScript check
```

Open http://localhost:3000/docs/swagger locally to explore and test all 74 API endpoints interactively with Swagger UI.

---

## Send Your First Email (30 Seconds)

```bash
curl -X POST "https://baobabmail.dev/api/emails" \
  -H "Authorization: Bearer bm_your_api_key" \
  -H "Content-Type: application/json" \
  -d '{
    "from": "Hello <hello@yourdomain.com>",
    "to": ["customer@example.com"],
    "subject": "Welcome to Baobab Mail",
    "html": "<h1>It works!</h1><p>Sent via Baobab Mail.</p>"
  }'
```

Or send from **Node.js / TypeScript** with native `fetch`:

```ts
const res = await fetch("https://baobabmail.dev/api/emails", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.BAOBAB_MAIL_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    from: "Hello <hello@yourdomain.com>",
    to: ["customer@example.com"],
    subject: "Hello from Baobab Mail",
    html: "<p>Sent via Baobab Mail REST API!</p>",
  }),
});
const data = await res.json();
```

---

## License

MIT © [Baobab Stack](https://www.baobabstack.co.zw).
