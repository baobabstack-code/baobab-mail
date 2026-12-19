# System Architecture

Baobab Mail is a monolithic **Next.js 15 (App Router)** full-stack application backed by **PostgreSQL (Neon)**, **Amazon SES / SNS / S3**, **Pesepay**, and **Name.com Core API v1** (with DomainNameAPI fallback).

---

## High-Level Architecture

```mermaid
flowchart LR
  Client["Client Apps / SDKs / MCP / Browser"]
  Next["Next.js 15 App Router (Vercel)"]
  PG[("PostgreSQL (Neon)")]
  SES["Amazon SES (us-east-1)"]
  SNS["Amazon SNS + S3 (>150KB)"]
  REG["Name.com Core API v1 / DNA"]
  PAY["Pesepay Embedded Checkout"]
  Cron["Vercel Cron + GitHub Actions (5m)"]

  Client -->|"REST / JWT / bm_ API Key / MCP"| Next
  Next --> PG
  Next -->|"Outbound Email & Replies"| SES
  SES -->|"Delivery / Bounce / Open / Click"| SNS
  SES -->|"Inbound MX Receipt Rule"| SNS
  SNS -->|"POST /api/webhooks/ses"| Next
  SNS -->|"POST /api/webhooks/inbound"| Next
  Next -->|"Signed HMAC Webhooks"| Client
  Next -->|"Availability / Pricing / Registration / Auto-DNS"| REG
  Next -->|"Embedded Checkout & Status Polling"| PAY
  PAY -->|"POST /api/webhooks/pesepay"| Next
  Cron -->|"GET /api/cron/*"| Next
```

---

## Application Layers

### 1. Frontend & Public Pages (`src/app/`, `src/components/`)
- **Workspace Dashboard (`/?tab=...`)**: Authenticated shell (`src/components/Dashboard.tsx`) with URL-synced tabs, global routing-aware onboarding/feature tours (`TourProvider` + `TourOverlay`), and a **What's New** drawer (`WhatsNewDrawer` backed by `src/data/releases.ts`):
  - `OverviewTab`, `EmailLogsTab`, `InboxesTab` (full-height 3-pane webmail), `BroadcastsTab`, `TemplatesTab`, `AudiencesTab`, `DomainsTab`, `SuppressionsTab`, `ApiLogsTab`, `MetricsTab`, `WebhooksTab`, `ApiKeysTab`, `SettingsTab`.
- **Public Marketing & Docs**:
  - `/` (landing when logged out), `/pricing` (immediate Pro/Scale checkout + `?plan=` auth handoff), `/docs`, `/docs/swagger` (Swagger UI 5), `/swagger` (redirect), `/security`, `/changelog`, `/status`, `/tools/email-dns-checker`.
- **Hosted SDK Distribution (`public/sdk/`, `public/pypi/`)**:
  - Node.js tarball at `/sdk/baobabmail-1.0.0.tgz` and PEP 503 Python index at `/pypi/baobabmail/`.
- **Auth & Unsubscribe Flows**:
  - `/login` (Email/Password + GitHub & Google OAuth 2.0 + `?plan=` upgrade handoff), `/verify-email`, `/reset-password`, `/unsubscribe/[token]`.
- **Domain Storefront & Super Admin**:
  - `/domains` (canonical African & global domain storefront, redirected from `/domains-beta`), `/dashboard` (customer registered domain manager), `/admin` (dedicated full-screen Super Admin Control Center: users, 1-click impersonation, custom RBAC roles, live pricing & quota controls, operating costs, TLD pricing, and immutable audit logs).

### 2. API Layer (`src/app/api/`)
All 104 route handlers follow consistent conventions:
- CORS headers applied via `cors()` in `src/lib/middleware.ts` with explicit `OPTIONS` handlers.
- Dual authentication via `resolveRequestAuth(request)`:
  - Workspace JWT (`Authorization: Bearer <jwt>`)
  - Scoped API key (`Authorization: Bearer bm_<key>`, verified via prefix lookup + `bcryptjs.compare`, supporting `full_access` and domain-scoped `sending_access`)
- Every API route is documented in `src/lib/openapi.ts`, served at `GET /api/openapi.json`, and enforced by `src/lib/__tests__/openapi.test.ts`.

### 3. Database Schema (`database.sql` + `migrations/`)

| Migration / File | Tables & Purpose |
| --- | --- |
| `database.sql` | Core tables: `users`, `domains`, `api_keys`, `emails`, `email_events`, `email_logs`, `smtp_credentials` |
| `migrations/2026-12-03-platform-core.sql` | `templates`, `audiences`, `contacts`, `broadcasts`, `webhooks`, `webhook_deliveries`, `api_logs`, `team_members`, `scheduled_at` / `idempotency_key` columns |
| `migrations/2026-12-04-suppressions.sql` | `suppressions` (hard bounces, complaints, unsubscribes, manual blocks) |
| `migrations/2026-12-04-saas-billing-auth.sql` | `users` plan/billing columns, email verification & password reset tokens |
| `migrations/2026-12-04-domain-reseller-beta.sql` | `registrant_contacts`, `tld_pricing`, `orders`, `order_items`, `registered_domains`, `users.is_admin` |
| `migrations/2026-12-04-inboxes.sql` | `inboxes`, `inbound_messages` (catch-all & dedicated mailboxes, forwarding, auto-reply, threading) |
| `migrations/2026-12-04-brand-kits-and-domain-templates.sql` | Domain brand-kit extraction cache & domain-linked template metadata |
| `src/lib/admin-portal.ts` (auto-bootstrapped) | `admin_roles`, `user_admin_roles`, `platform_settings`, `admin_audit_logs`, `users.custom_monthly_limit`, `users.is_suspended` |

---

## Security & Reliability Model

1. **API Key Storage:** Plaintext keys (`bm_...`) are shown only once at creation and stored as salted hashes alongside a non-secret prefix for fast lookup.
2. **Webhook Verification:**
   - Outbound webhooks are signed with HMAC-SHA256 (`svix-id`, `svix-timestamp`, `svix-signature`) using per-endpoint `whsec_...` secrets.
   - Inbound AWS SNS webhooks (`/api/webhooks/ses`, `/api/webhooks/inbound`) verify X.509 cryptographic certificates and pinned topic ARNs (`AWS_SNS_SES_TOPIC_ARN`, `AWS_SNS_INBOUND_TOPIC_ARN`).
   - Pesepay webhooks & polling reconcile server-side with strict currency + amount verification and idempotent invoice emailing.
   - Live domain reseller provisioning (`provider.mode === "live"`) strictly rejects unsigned/sandbox payment triggers (`HTTP 403`).
3. **Plan Quotas, Live Overrides & Super Admin:**
   - `src/lib/plans.ts` (`getEffectivePlans()`) enforces monthly/daily send limits, domain/inbox/contact limits, per-user custom monthly overrides, and suspension gates per workspace tier (`free`, `pro`, `scale`, `enterprise`).
   - Platform super admins (`src/lib/superadmin.ts`) bypass all quota limits and receive full `/admin` access with 1-click impersonation and immutable audit logging.
4. **Loop Prevention for Inbound Email:**
   - `src/lib/inboxes.ts` checks `Auto-Submitted`, `Precedence: bulk/list/junk`, and `X-Baobab-Loop` headers before forwarding or auto-replying to eliminate mail loops.
5. **Idempotency:**
   - `POST /api/emails` honors `Idempotency-Key` headers.
   - `POST /api/webhooks/payment` acquires a PostgreSQL row lock (`SELECT ... FOR UPDATE`) on `orders` inside a transaction before calling DomainNameAPI.
