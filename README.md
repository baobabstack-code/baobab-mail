# Baobab Mail

**Full-stack developer email platform, custom-domain webmail, Campaigns studio, MCP server for AI agents, and African & global domain storefront by [Baobab Stack](https://www.baobabstack.co.zw).**

- **Production App:** https://baobabmail.dev
- **Pricing (Free 3,500 emails/mo · Pro $15/mo · Scale $49/mo):** https://baobabmail.dev/pricing
- **API Documentation & Interactive Playground:** https://baobabmail.dev/docs
- **Interactive Swagger UI (OpenAPI 3.0.3 — 107 endpoints):** https://baobabmail.dev/docs/swagger (also at `/swagger`)
- **OpenAPI JSON Schema:** https://baobabmail.dev/api/openapi.json
- **MCP Server (Claude / Cursor / Antigravity):** https://baobabmail.dev/api/mcp ([Setup Guide](https://baobabmail.dev/docs#mcp))
- **Free Email DNS Readiness Checker (SPF/DKIM/DMARC/MX):** https://baobabmail.dev/tools/email-dns-checker
- **African & Global Domain Storefront:** https://baobabmail.dev/domains
- **Security & Deliverability:** https://baobabmail.dev/security
- **Changelog:** https://baobabmail.dev/changelog
- **Live System Status:** https://baobabmail.dev/status

---

## Documentation Index

| Document | Contents |
| --- | --- |
| [docs/OPERATING_COSTS.md](./docs/OPERATING_COSTS.md) | Transparent infrastructure costs, AWS SES/SNS unit rates, per-plan gross margins, and scaling projections |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | System architecture, Mermaid flow diagrams, Next.js 15 layout, PostgreSQL schema, AWS SES/SNS/S3 pipelines, and security model |
| [docs/API_REFERENCE.md](./docs/API_REFERENCE.md) | REST API setup, official Node.js & Python SDKs, cURL / SMTP examples, Swagger UI & OpenAPI 3.0.3 usage, idempotency, and HMAC webhook verification |
| [docs/INBOXES_AND_DOMAINS.md](./docs/INBOXES_AND_DOMAINS.md) | Zero-AWS-effort domain onboarding, Custom MAIL FROM auto-recovery, SPF/DKIM/DMARC/MX verification, 3-pane webmail, S3 >150 KB inbound, and Logs diagnostics |
| [docs/DOMAIN_RESELLER.md](./docs/DOMAIN_RESELLER.md) | Name.com Core API v1 & DomainNameAPI (DNA) registrar integrations, sandbox vs. live safety guards, PostgreSQL TLD pricing, orders, and idempotent provisioning |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Production deployment runbook for Vercel, Neon PostgreSQL, AWS SES/SNS/S3, Name.com, Pesepay, OAuth, 5-minute Cron jobs, and environment variables |
| [CLAUDE.md](./CLAUDE.md) | Engineering conventions and codebase map for contributors and AI agents |

---

## Plans & Infrastructure Economics

| Plan | Price | Monthly Emails | Domains | Inboxes | Contacts | Log Retention |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Free** | $0 / mo | 3,500 (150/day) | 5 | 5 | 1,000 | 30 days |
| **Pro** | $15 / mo | 75,000 | 25 | 25 | 25,000 | 60 days |
| **Scale** | $49 / mo | 250,000 | Unlimited | Unlimited | 100,000 | 180 days |
| **Enterprise** | Custom | Custom | Unlimited | Unlimited | Unlimited | 365 days |

*Plan prices, quotas, and feature flags are 100% PostgreSQL-backed (`/api/plans`) and can be adjusted live from the Super Admin Control Center (`/admin`) without deploying code.*

**Lean operating baseline:** ~$1.25/mo fixed (Vercel Hobby + Serverless Postgres Free + `baobabmail.dev` domain) + ~$0.103 / 1,000 outbound emails via AWS SES (`us-east-1`). See [docs/OPERATING_COSTS.md](./docs/OPERATING_COSTS.md) and `/admin` for live spend and margin tracking.

---

## Platform Capabilities

### 1. Developer Transactional Email API, Hosted Official SDKs, SMTP & MCP
- Modern HTTPS REST API (`BAOBAB_MAIL_API_URL=https://baobabmail.dev/api`) with 100% OpenAPI 3.0.3 & Swagger UI coverage across **107 API routes**.
- Zero-dependency official SDKs hosted directly on Vercel:
  - **Node.js / TypeScript:** `npm install https://baobabmail.dev/sdk/baobabmail-1.0.0.tgz` (`packages/baobabmail`)
  - **Python 3.9+ (PEP 503 index):** `pip install --extra-index-url https://baobabmail.dev/pypi/ baobabmail` (`packages/baobabmail-python`)
- Single sends (`POST /api/emails`), batch sends up to 100 (`POST /api/emails/batch`), attachments, tags, custom headers, and `Idempotency-Key` deduplication.
- Delayed scheduling (`scheduled_at`) with atomic `FOR UPDATE SKIP LOCKED` dispatch, open/click tracking, reschedule (`PATCH /api/emails/:id`), cancel (`POST /api/emails/:id/cancel`), and automated 5-minute Cron dispatch (`/api/cron/process-scheduled`).
- Per-domain SMTP relay credentials (port `587` STARTTLS) and **Streamable HTTP MCP Server** (`/api/mcp`) with 12 tools for Claude, Cursor, and AI coding agents.

### 2. Custom Domain Inboxes (Full-Height 3-Pane Webmail & External Mail Apps)
- **Automatic Catch-All Inbox (`*@yourdomain.com`)** provisioned for every verified domain.
- Dedicated mailboxes (`hello@`, `support@`, `billing@`, etc.) with loop-safe **auto-forwarding** (`keep_copy` toggle), **auto-reply** rules, and a **Connect Email App** modal (Gmail, Outlook, Apple Mail, Thunderbird).
- Full-viewport **3-pane Gmail/Outlook webmail client** with folders (`Inbox`, `Starred`, `Sent`, `Archive`, `Trash`), keyboard shortcuts (`C`, `R`, `E`, `S`, `J/K`, `#`, `/`), clickable new-tab links inside sandboxed HTML emails, and inline replies (`Ctrl+Enter`).
- Cryptographically verified webhook ingestion at `POST /api/webhooks/inbound` supporting **AWS SES → SNS** (UTF-8 & Base64 MIME), **AWS SES → S3 + SNS** for large emails (>150 KB via zero-dependency AWS SigV4), **Cloudflare Email Workers**, and live receipt diagnostics in **Dashboard → Logs**.

### 3. Zero-AWS-Effort Domain Onboarding, Auto-DNS & Custom MAIL FROM Recovery
- Adding a domain automatically creates the Amazon SES identity, 2048-bit Easy DKIM tokens, SES configuration set with attached SNS delivery-tracking topic (`AWS_SES_EVENTS_SNS_TOPIC_ARN`), Custom MAIL FROM (`mail.<domain>`) MX + SPF records, and Catch-All inbox.
- Automatically detects and recovers `FAILED` AWS SES Custom MAIL FROM attributes (`ensureCustomMailFrom`) whenever live `mail.<domain>` MX records are present.
- Detects the user's DNS provider (`Name.com`, `Hostinger`, `Cloudflare`, `Vercel DNS`, `GoDaddy`, `Namecheap`, `Dynadot`, `Route 53`, etc.) with 1-click Auto-DNS, Entri Connect OAuth, live per-record checkmarks, and a public **Email DNS Health Checker** at `/tools/email-dns-checker`.

### 4. Campaigns Studio, Audiences, Templates & Deliverability
- **Campaigns Studio:** KPI summary strip, status filters, split-pane Desktop/Mobile live preview, test sends (`POST /api/broadcasts/[id]/test`), scheduled dispatch via Cron, duplicate, and Campaign Analytics funnel modal (sent, delivered, opens, clicks, bounces).
- **Templates & Brand Kit:** HTML/plain-text editor with automatic `{{variable}}` extraction, fallback defaults, and 1-click domain Brand Kit extraction.
- **Audiences & Contacts:** Subscriber management with RFC 4180 CSV bulk import/export and automatic **RFC 8058 One-Click Unsubscribe** (`List-Unsubscribe` + `List-Unsubscribe-Post` + `/unsubscribe/[token]`).
- **Suppression List & Reputation Guardrails:** Automatic enforcement for hard bounces, complaints, and unsubscribes, plus automatic bounce (>5%) and complaint (>0.1%) circuit breakers.
- **Outbound Webhooks & Observability:** Svix-compatible HMAC-SHA256 signed webhooks (`whsec_...`), full HTTP API & inbound receipt logs, and real-time deliverability metrics.

### 5. African & Global Domain Storefront + Embedded Pesepay Checkout
- Powered by **Name.com Core API v1** (live production registrar) with DomainNameAPI (DNA) fallback and PostgreSQL-backed TLD pricing (`/api/domains/tlds`) covering African & global TLDs (`.co.zw`, `.org.zw`, `.co.za`, `.co.ke`, `.com.ng`, `.africa`, `.com`, `.dev`, `.io`, `.ai`, and more).
- Public domain search storefront (`/domains`, permanently redirected from `/domains-beta`), persistent shopping cart, ICANN registrant contact profiles, and customer domain management (`/dashboard`).
- **Embedded Pesepay Checkout** featuring compact logo-only payment method buttons (**EcoCash, O'mari, InnBucks, Visa, Mastercard, Zimswitch**), immediate Pro/Scale checkout on `/pricing`, `?plan=pro|scale` auth/OAuth handoff, automated itemized payment invoice emails, and instant Super Admin payment alert emails.

### 6. Auth, Interactive Onboarding, What's New & Super Admin Portal (`/admin`)
- Email/password registration with branded Welcome + Verification emails (`noreply@baobabmail.dev`), **GitHub & Google OAuth 2.0** (hash-fragment token handoff), password reset, scoped API keys (`bm_...`), and team management.
- **Routing-Aware Multi-Step Product Tours & What's New Hub:** Global `TourProvider` synced to Next.js App Router (`/?tab=...`, `/domains`, etc.) with collision-free spotlight anchoring, plus a modular release store (`src/data/releases.ts`) powering both the sidebar **What's New** drawer (with unread badge & Feature Tour launchers) and `/changelog`.
- **Dedicated Full-Screen Super Admin Control Center (`/admin`):**
  - Manage users (plan tier, custom monthly email quota overrides, suspend/unsuspend, role assignments) with persisted Cards/Table view toggles and **plan-tier filter pills** (All / Free / Pro / Scale / Enterprise).
  - **Per-User Troubleshoot Drawer:** 360° view of a customer's domains (1-click SES re-verify + live DNS/Custom MAIL FROM check), recent emails & errors, API/inbound logs, inboxes, API keys, webhooks, and payments — plus inline plan/quota editing, password reset email, mark-verified, and unsuspend.
  - **Troubleshoot & Support Tab:** live system health (database, SES/SNS, registrar, payments, OAuth, cron), unverified domains queue, platform-wide failed/bounced emails, and API/inbound receipt error logs.
  - **1-click User Impersonation** with a live crimson banner and 1-click return to Super Admin.
  - **Custom Roles & Permissions (RBAC)** with 9 granular capabilities.
  - **Live Pricing & Platform Limits:** override Free/Pro/Scale prices, email quotas, domain/inbox/contact limits, log retention, and signup flags directly from the UI — each plan card links straight to that plan's customers.
  - **Live Operating Cost & Margin Analytics** + **Immutable Audit Log** (every support action is recorded).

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
AWS_SNS_SES_TOPIC_ARN=arn:aws:sns:us-east-1:ACCOUNT_ID:baobab-ses-events
AWS_SNS_INBOUND_TOPIC_ARN=arn:aws:sns:us-east-1:ACCOUNT_ID:baobab-mail-inbound

# Cron jobs (Vercel Cron or manual trigger)
CRON_SECRET=replace-with-random-secret

# Optional: Social OAuth (GitHub & Google)
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Optional: Pesepay Embedded Checkout (EcoCash, InnBucks, O'mari, Visa, Mastercard, Zimswitch)
PESEPAY_INTEGRATION_KEY=
PESEPAY_ENCRYPTION_KEY=

# Optional: Domain Reseller — defaults to safe Mock sandbox if unset
REGISTRAR_PROVIDER=mock
DNA_API_BASE_URL=https://ote.domainresellerapi.com
DNA_API_KEY=
DNA_RESELLER_ID=
ADMIN_EMAIL=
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
npm test          # Run full Jest test suite (including 100% OpenAPI coverage guard)
npm run build     # Production Next.js build & TypeScript check
```

Open http://localhost:3000/docs/swagger locally to explore and test all 102 API endpoints interactively with Swagger UI.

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
