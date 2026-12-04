# Baobab Mail

**Modern developer email platform by [Baobab Stack](https://www.baobabstack.co.zw).**

Live at **https://mail.baobabstack.co.zw**.

## Platform Capabilities

- **Resend-compatible API & SDK** — Drop-in support for single, batch (`POST /api/emails/batch`), scheduled (`scheduled_at` + cancel/reschedule), and templated emails with idempotency keys via `RESEND_BASE_URL`.
- **Broadcasts & Audiences** — Manage subscriber Audiences, import/export CSV contacts, personalize campaigns with `{{first_name}}` / `{{email}}`, and send bulk broadcasts.
- **Reusable Templates** — HTML/text editor with automatic `{{variable}}` extraction, fallback defaults, and Desktop/Mobile live preview.
- **Domains & Deliverability** — Automated SPF, 2048-bit DKIM, and DMARC DNS setup, click/open tracking controls, enforced TLS, and domain-scoped SMTP credentials.
- **Outbound Webhooks** — Svix-compatible HMAC-SHA256 signed webhook endpoints (`whsec_...`), granular event subscriptions, test event triggers, and delivery logs.
- **API Logs & Metrics** — Full HTTP request/response JSON inspection alongside real-time deliverability charts and per-domain health metrics.
- **Workspace & Team Management** — Full access vs. domain-scoped Sending access API keys, team roles, and account security controls.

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
```

### Database Schema

Apply the schema / migrations against PostgreSQL:

```bash
psql "$DATABASE_URL" -f database.sql
psql "$DATABASE_URL" -f migrations/2026-12-03-resend-full-platform.sql
```
