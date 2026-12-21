# Deployment & Operations Runbook

Production architecture for **Baobab Mail** (`https://baobabmail.dev`) runs on **Vercel** + **Neon PostgreSQL** + **Amazon SES / SNS (`us-east-1`)** + **Name.com Core API v1** (with DomainNameAPI fallback) + **Pesepay**.

---

## 1. Environment Variables Reference

### Required Core Variables

| Variable | Example / Format | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://...?sslmode=require` | Neon / PostgreSQL connection string |
| `NEXTAUTH_SECRET` | 32+ byte random hex | JWT session signing & CSRF token encryption |
| `NEXTAUTH_URL` | `https://baobabmail.dev` | Canonical public URL for links, OAuth, Stripe redirects, and unsubscribe URLs |
| `EMAIL_PROVIDER` | `ses` (or `brevo`) | Active outbound mail transport |
| `AWS_REGION` | `us-east-1` | AWS SES / SNS region |
| `AWS_ACCESS_KEY_ID` | `AKIA...` | IAM user with SES + SNS permissions |
| `AWS_SECRET_ACCESS_KEY` | `...` | IAM secret key |
| `AWS_SES_EVENTS_SNS_TOPIC_ARN` | `arn:aws:sns:us-east-1:ACCOUNT:baobab-ses-events` | Auto-attached to every new domain's SES configuration set for delivery/bounce/open/click tracking |
| `AWS_SNS_SES_TOPIC_ARN` | `arn:aws:sns:us-east-1:ACCOUNT:baobab-ses-events` | Pinned SNS topic ARN enforced by X.509 verification on `POST /api/webhooks/ses` |
| `AWS_SNS_INBOUND_TOPIC_ARN` | `arn:aws:sns:us-east-1:ACCOUNT:baobab-mail-inbound` | Pinned SNS topic ARN enforced by X.509 verification on `POST /api/webhooks/inbound` |
| `CRON_SECRET` | 32-byte random hex | Authorizes Vercel Cron calls to `/api/cron/*` (fail-closed) |

### Optional Integrations

| Variable | Purpose |
| --- | --- |
| `PESEPAY_INTEGRATION_KEY` / `PESEPAY_ENCRYPTION_KEY` | Enables embedded Pesepay Checkout (EcoCash, O'mari, InnBucks, Visa, Mastercard, Zimswitch) for Pro/Scale upgrades and domain purchases |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | Enables Continue with GitHub OAuth 2.0 login |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Enables Continue with Google OAuth 2.0 login |
| `REGISTRAR_PROVIDER` | `namecom` (name.com Core API v1), `dna` (DomainNameAPI), or `mock` (default sandbox) |
| `NAMECOM_USERNAME` / `NAMECOM_API_TOKEN` | name.com Core API v1 HTTP Basic Auth credentials (append `-test` to username for sandbox) |
| `NAMECOM_API_BASE_URL` | `https://api.dev.name.com` (sandbox, default) or `https://api.name.com` (live) |
| `DNA_API_BASE_URL` | `https://ote.domainresellerapi.com` (test) or `https://api.domainresellerapi.com` (live) |
| `DNA_API_KEY` | DomainNameAPI key matching `DNA_API_BASE_URL` (OTE and Live keys are separate) |
| `DNA_RESELLER_ID` | DomainNameAPI reseller GUID (`__reseller` header) |
| `ADMIN_EMAIL` | Additional admin email granted access to `/admin` (Super Admins in `src/lib/superadmin.ts` always have access) |
| `STRIPE_SECRET_KEY` | Optional Stripe SaaS billing & live reseller checkout |
| `STRIPE_WEBHOOK_SECRET` | Verifies Stripe subscription events at `POST /api/webhooks/stripe` |
| `PAYMENT_WEBHOOK_SECRET` | Verifies Stripe domain payment events at `POST /api/webhooks/payment` (falls back to `STRIPE_WEBHOOK_SECRET`) |
| `STRIPE_PRICE_PRO` / `STRIPE_PRICE_SCALE` | Stripe recurring Price IDs for Pro (\$15/mo) and Scale (\$49/mo) plans |
| `ENTRI_APPLICATION_ID` / `ENTRI_SECRET` | Enables optional Entri Connect 1-click OAuth DNS popup in Domains tab |
| `BREVO_API_KEY` | Required only if `EMAIL_PROVIDER=brevo` |

---

## 2. Database Setup & Migrations

Run against a fresh PostgreSQL database in exact chronological order:

```bash
psql "$DATABASE_URL" -f database.sql
psql "$DATABASE_URL" -f migrations/2026-12-03-platform-core.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-suppressions.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-saas-billing-auth.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-domain-reseller-beta.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-inboxes.sql
psql "$DATABASE_URL" -f migrations/2026-12-04-brand-kits-and-domain-templates.sql
```

All migrations use `IF NOT EXISTS` / idempotent DDL and are safe to re-run. Super Admin RBAC, platform settings, and audit log tables are also auto-bootstrapped on first access by `src/lib/admin-portal.ts`.

---

## 3. AWS SES & SNS Setup (`us-east-1`)

1. **SES Production Access:** Request production access in `us-east-1` (removes sandbox recipient restriction; default quota 50,000/24h, 14 emails/sec).
2. **Outbound Event Tracking Topic (`baobab-ses-events`):**
   - Create an SNS topic in `us-east-1` and subscribe HTTPS endpoint:
     `https://baobabmail.dev/api/webhooks/ses`
   - Baobab Mail automatically confirms the SNS subscription.
   - Set `AWS_SES_EVENTS_SNS_TOPIC_ARN` in Vercel so every newly added client domain auto-attaches this topic.
3. **Inbound Receiving Topic (`baobab-mail-inbound`) & Optional S3 (>150 KB):**
   - Create an SNS topic in `us-east-1` and subscribe HTTPS endpoint:
     `https://baobabmail.dev/api/webhooks/inbound`
   - Baobab Mail automatically confirms the SNS subscription.
   - Create an active SES Receipt Rule Set (`baobab-mail-rules`) with rule `route-to-baobab-inboxes`:
     - `Recipients`: `[]` (matches all verified domains on the account)
     - Action: **SNS** → `baobab-mail-inbound` (UTF-8 or Base64—both are decoded automatically)
     - *(Optional for >150 KB corporate emails)* Use an **S3 + SNS** action and grant `s3:GetObject` on that bucket to your `AWS_ACCESS_KEY_ID` (`src/lib/inbound-s3.ts` fetches the raw MIME via AWS SigV4 automatically).
   - Point each receiving domain's `MX 10` record to `inbound-smtp.us-east-1.amazonaws.com` and `mail.<domain>` `MX 10` to `feedback-smtp.us-east-1.amazonaws.com` (Custom MAIL FROM).

---

## 4. Scheduled Cron Jobs (`vercel.json` + GitHub Actions)

Vercel executes the daily baseline cron jobs configured in `vercel.json` (compatible with Vercel Hobby & Pro):

```json
{
  "crons": [
    { "path": "/api/cron/process-scheduled", "schedule": "0 6 * * *" },
    { "path": "/api/cron/verify-domains", "schedule": "0 7 * * *" }
  ]
}
```

- Set `CRON_SECRET` in Vercel Environment Variables; Vercel automatically sends `Authorization: Bearer <CRON_SECRET>`.
- For **5-minute scheduled email & campaign dispatch** on Vercel Hobby, point a free external cron service (e.g., cron-job.org or Upstash QStash) at `https://baobabmail.dev/api/cron/process-scheduled` with header `Authorization: Bearer <CRON_SECRET>`. `.github/workflows/scheduled-cron.yml` is kept for manual `workflow_dispatch` runs (automated schedule disabled while GitHub Actions billing is locked).

---

## 5. Stripe Webhooks Setup (Optional Fallback Billing)

Create two Stripe webhook endpoints in the Stripe Dashboard only if enabling Stripe alongside Pesepay:

1. **SaaS Subscriptions:** `https://baobabmail.dev/api/webhooks/stripe`
   - Events: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`
   - Save signing secret as `STRIPE_WEBHOOK_SECRET`.
2. **Domain Reseller Payments:** `https://baobabmail.dev/api/webhooks/payment`
   - Events: `checkout.session.completed`, `payment_intent.succeeded`
   - Save signing secret as `PAYMENT_WEBHOOK_SECRET`.

---

## 6. Verification Checklist After Deploy

```bash
# 1. Database & server health
curl -s https://baobabmail.dev/api/health

# 2. OpenAPI 3.0.3 schema (107 routes)
curl -s https://baobabmail.dev/api/openapi.json | jq '.openapi, (.paths | keys | length)'

# 3. Live Name.com domain search
curl -s "https://baobabmail.dev/api/domains/search?q=baobabtest" | jq '.data.provider, .data.mode, (.data.results | length)'

# 4. Hosted Python & Node SDKs
pip install --dry-run --no-deps --extra-index-url https://baobabmail.dev/pypi/ baobabmail
curl -sI https://baobabmail.dev/sdk/baobabmail-1.0.0.tgz | head -n 1
```

Also verify in browser:
- Swagger UI loads cleanly at https://baobabmail.dev/docs/swagger
- API guides & playground load at https://baobabmail.dev/docs
- Domain storefront loads at https://baobabmail.dev/domains (and `/domains-beta` redirects cleanly to `/domains`)
