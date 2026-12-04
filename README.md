# Baobab Mail

**Modern developer email platform by [Baobab Stack](https://www.baobabstack.co.zw).**

Live at **https://mail.baobabstack.co.zw**.

## Platform Capabilities

- **Resend-compatible API & SDK** — Drop-in support for single, batch (`POST /api/emails/batch`), scheduled (`scheduled_at` + cancel/reschedule), and templated emails with idempotency keys via `RESEND_BASE_URL`.
- **Getting Started & Interactive Product Tour** — Live 4-step workspace setup checklist, pre-filled multi-language SDK/SMTP snippets, guided 9-step Product Tour, tooltips, and `⌘K` / `Ctrl+K` Command Palette.
- **Dark & Light Themes** — Instant obsidian dark and crisp light themes persisted across landing, login, pricing, tools, and dashboard.
- **Broadcasts & Audiences** — Manage subscriber Audiences, import/export RFC 4180 CSV contacts, personalize campaigns with `{{first_name}}` / `{{email}}`, and send bulk broadcasts.
- **Reusable Templates** — HTML/text editor with automatic `{{variable}}` extraction, fallback defaults, and Desktop/Mobile live preview.
- **Domains, SMTP & Suppressions** — Automated SPF, 2048-bit DKIM, and DMARC DNS setup, click/open tracking controls, enforced TLS, SMTP port 587 relay credentials, and automatic bounce/complaint Suppression List enforcement.
- **Outbound Webhooks** — Svix-compatible HMAC-SHA256 signed webhook endpoints (`whsec_...`), granular event subscriptions, test event triggers, and delivery logs.
- **API Logs & Metrics** — Full HTTP request/response JSON inspection alongside real-time deliverability charts and per-domain health metrics.
- **Workspace & Team Management** — Full access vs. domain-scoped Sending access API keys (`bm_...`), team roles, and account security controls.

## Local Development

```bash
npm install
npm run dev       # Start dev server (Turbopack)
npm test          # Run Jest test suite
npm run lint      # Run ESLint
npm run build     # Production Next.js build
```

### Environment Variables

```env
DATABASE_URL=postgresql://...
NEXTAUTH_SECRET=...
NEXTAUTH_URL=https://mail.baobabstack.co.zw
EMAIL_PROVIDER=ses
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
# Optional: Stripe billing & scheduled email worker
STRIPE_SECRET_KEY=...
STRIPE_WEBHOOK_SECRET=...
STRIPE_PRICE_PRO=...
STRIPE_PRICE_SCALE=...
CRON_SECRET=...
# Optional: Domain Reseller (Beta) — DomainNameAPI (DNA) REST API v1
# Leave unset to run in safe zero-cost Mock sandbox mode
REGISTRAR_PROVIDER=mock
DNA_API_BASE_URL=https://ote.domainresellerapi.com
DNA_API_KEY=...
DNA_RESELLER_ID=...
ADMIN_EMAIL=...
# Optional: Entri Connect (Resend-style 1-click "Sign in to DNS Provider" with zero API tokens)
ENTRI_APPLICATION_ID=...
ENTRI_SECRET=...
```

### Database Schema

Apply the schema / migrations against PostgreSQL:

```bash
psql "$DATABASE_URL" -f database.sql
psql "$DATABASE_URL" -f migrations/2026-12-03-resend-full-platform.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-suppressions.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-saas-billing-auth.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-domain-reseller-beta.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-inboxes.sql
```
