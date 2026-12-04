# System Architecture

Baobab Mail is a monolithic **Next.js 15 (App Router)** full-stack application backed by **PostgreSQL (Neon)**, **Amazon SES / SNS**, **Stripe**, and **DomainNameAPI (DNA)**.

---

## High-Level Architecture

```mermaid
flowchart LR
  Client["Client Apps / Resend SDK / Browser"]
  Next["Next.js 15 App Router (Vercel)"]
  PG[("PostgreSQL (Neon)")]
  SES["Amazon SES (us-east-1)"]
  SNS["Amazon SNS Topics"]
  DNA["DomainNameAPI REST v1"]
  Stripe["Stripe Billing & Checkout"]
  Cron["Vercel Cron"]

  Client -->|"REST / JWT / bm_ API Key"| Next
  Next --> PG
  Next -->|"Outbound Email & Replies"| SES
  SES -->|"Delivery / Bounce / Open / Click"| SNS
  SES -->|"Inbound MX Receipt Rule"| SNS
  SNS -->|"POST /api/webhooks/ses"| Next
  SNS -->|"POST /api/webhooks/inbound"| Next
  Next -->|"Signed HMAC Webhooks"| Client
  Next -->|"Availability / Catalogue / Registration"| DNA
  Next -->|"Checkout / Portal"| Stripe
  Stripe -->|"POST /api/webhooks/stripe & /payment"| Next
  Cron -->|"GET /api/cron/*"| Next
```

---

## Application Layers

### 1. Frontend & Public Pages (`src/app/`, `src/components/`)
- **Workspace Dashboard (`/`)**: Authenticated single-page shell (`src/components/Dashboard.tsx`) hosting modular tabs under `src/components/dashboard/`:
  - `EmailsTab`, `InboxesTab`, `BroadcastsTab`, `TemplatesTab`, `AudiencesTab`, `DomainsTab`, `SuppressionsTab`, `LogsTab`, `MetricsTab`, `WebhooksTab`, `ApiKeysTab`, `SettingsTab`.
- **Public Marketing & Docs**:
  - `/` (landing when logged out), `/pricing`, `/docs`, `/docs/swagger` (Swagger UI 5), `/swagger` (redirect), `/tools/email-dns-checker`.
- **Auth & Unsubscribe Flows**:
  - `/login`, `/verify-email`, `/reset-password`, `/unsubscribe/[token]`.
- **Domain Reseller (Beta)**:
  - `/domains-beta` (storefront + cart + ICANN checkout), `/dashboard` (customer registered domain manager), `/admin` (wholesale/retail TLD pricing console).

### 2. API Layer (`src/app/api/`)
All 74 route handlers follow consistent conventions:
- CORS headers applied via `cors()` in `src/lib/middleware.ts` with explicit `OPTIONS` handlers.
- Dual authentication via `resolveRequestAuth(request)`:
  - Workspace JWT (`Authorization: Bearer <jwt>`)
  - Scoped API key (`Authorization: Bearer bm_<key>`, verified via prefix lookup + `bcryptjs.compare`, supporting `full_access` and domain-scoped `sending_access`)
- Every API route is documented in `src/lib/openapi.ts`, served at `GET /api/openapi.json`, and enforced by `src/lib/__tests__/openapi.test.ts`.

### 3. Database Schema (`database.sql` + `migrations/`)

| Migration / File | Tables & Purpose |
| --- | --- |
| `database.sql` | Core tables: `users`, `domains`, `api_keys`, `emails`, `email_events`, `email_logs`, `smtp_credentials` |
| `migrations/2026-12-03-resend-full-platform.sql` | `templates`, `audiences`, `contacts`, `broadcasts`, `webhooks`, `webhook_deliveries`, `api_logs`, `team_members`, `scheduled_at` / `idempotency_key` columns |
| `migrations/2026-12-04-suppressions.sql` | `suppressions` (hard bounces, complaints, unsubscribes, manual blocks) |
| `migrations/2026-12-04-saas-billing-auth.sql` | `users` plan/Stripe columns (`plan`, `stripe_customer_id`, `stripe_subscription_id`), email verification & password reset tokens |
| `migrations/2026-12-04-domain-reseller-beta.sql` | `registrant_contacts`, `tld_pricing`, `orders`, `order_items`, `registered_domains`, `users.is_admin` |
| `migrations/2026-12-04-inboxes.sql` | `inboxes`, `inbound_messages` (catch-all & dedicated mailboxes, forwarding, auto-reply, threading) |

---

## Security & Reliability Model

1. **API Key Storage:** Plaintext keys (`bm_...`) are shown only once at creation and stored as salted bcrypt hashes alongside a non-secret prefix for fast lookup.
2. **Webhook Verification:**
   - Outbound webhooks are signed with HMAC-SHA256 (`svix-id`, `svix-timestamp`, `svix-signature`) using per-endpoint `whsec_...` secrets.
   - Stripe webhooks verify `stripe-signature` using constant-time `crypto.timingSafeEqual`.
   - Live domain reseller provisioning (`provider.mode === "live"`) strictly rejects unsigned/sandbox payment triggers (`HTTP 403`).
3. **Plan Quotas & Super Admin:**
   - `src/lib/plans.ts` enforces monthly/daily send limits, domain limits, and feature gates per workspace tier (`free`, `pro`, `scale`, `enterprise`).
   - Platform super admins (`src/lib/superadmin.ts`) bypass all quota limits and receive full `/admin` access.
4. **Loop Prevention for Inbound Email:**
   - `src/lib/inboxes.ts` checks `Auto-Submitted`, `Precedence: bulk/list/junk`, and `X-Baobab-Loop` headers before forwarding or auto-replying to eliminate mail loops.
5. **Idempotency:**
   - `POST /api/emails` honors `Idempotency-Key` headers.
   - `POST /api/webhooks/payment` acquires a PostgreSQL row lock (`SELECT ... FOR UPDATE`) on `orders` inside a transaction before calling DomainNameAPI.
