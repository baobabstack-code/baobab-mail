# Baobab Mail — Engineering Guide

Developer and AI-agent reference for the **Baobab Mail** SaaS platform (`https://mail.baobabstack.co.zw`).

## Stack & Conventions

- **Framework:** Next.js 15 (App Router) + React 19 + TypeScript (strict)
- **Typography & UI:** Native OS system font stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, ...`) — never add Google `Inter`. Custom Obsidian Dark & Crisp Light design system in `src/app/globals.css`, reusable primitives in `src/components/ui/primitives.tsx`, icons from `lucide-react`.
- **Database:** PostgreSQL (`pg` Pool exported as `db`, `query`, and `transaction` from `src/lib/database.ts` — note: export is `db`, not `pool`). Schema in `database.sql` + ordered SQL migrations in `migrations/`.
- **Mail Transport:** Amazon SES v3 (`src/lib/ses.ts` — exports `sendEmail(options): Promise<string>`, `createConfigurationSet()` auto-attaches SNS tracking from `AWS_SES_EVENTS_SNS_TOPIC_ARN`) + provider abstraction (`src/lib/email-provider/`).
- **Auth & Permissions:**
  - Workspace JWT sessions (`src/lib/auth.ts`) + bcrypt-hashed API keys (`bm_...`, `src/lib/api-keys.ts`) resolved by `resolveRequestAuth()` in `src/lib/middleware.ts` (returns `{ userId, ... }` — query `users` if email is needed).
  - Super Admin bypass (`src/lib/superadmin.ts`): exempts platform super admins from all plan quotas and grants full `/admin` access.
- **OpenAPI / Swagger:** Single source of truth in `src/lib/openapi.ts`, served at `GET /api/openapi.json` and rendered via Swagger UI 5 at `/docs/swagger` (redirected from `/swagger`). Guarded by `src/lib/__tests__/openapi.test.ts` — **whenever you add a new `src/app/api/**/route.ts`, add its path to `src/lib/openapi.ts`**.

## Key Commands

```bash
npm run dev      # Start development server with Turbopack
npm run lint     # ESLint
npm test         # Full Jest suite (includes OpenAPI route coverage test)
npm run build    # Production Next.js build & typecheck
```

## Module Map

- **API Routes (`src/app/api/`, 74 route files):**
  - **Emails:** `/api/emails`, `/api/emails/batch`, `/api/emails/logs`, `/api/emails/[id]`, `/api/emails/[id]/cancel`
  - **Inboxes:** `/api/inboxes`, `/api/inboxes/[id]`, `/api/inboxes/messages`, `/api/inboxes/messages/[id]`, `/api/inboxes/messages/[id]/reply`
  - **Domains & DNS:** `/api/domains`, `/api/domains/[id]`, `/api/domains/[id]/verify`, `/api/domains/[id]/dns-status`, `/api/domains/[id]/auto-dns`, `/api/domains/[id]/retry-dns`, `/api/domains/[id]/entri-token`, `/api/domains/[id]/smtp`
  - **Domain Reseller (Beta):** `/api/domains/search`, `/api/reseller/contacts`, `/api/reseller/orders`, `/api/reseller/domains`, `/api/reseller/domains/[id]`, `/api/reseller/domains/[id]/renew`, `/api/admin/tlds`, `/api/admin/tlds/[id]`
  - **Templates / Audiences / Broadcasts:** `/api/templates/**`, `/api/audiences/**`, `/api/broadcasts/**`
  - **Suppressions / Unsubscribe:** `/api/suppressions/**`, `/api/unsubscribe`
  - **Webhooks:** `/api/webhooks/**`, `/api/webhooks/ses`, `/api/webhooks/brevo`, `/api/webhooks/inbound`, `/api/webhooks/stripe`, `/api/webhooks/payment`
  - **Auth / Billing / Team / API Keys:** `/api/auth/**`, `/api/billing/**`, `/api/api-keys/**`, `/api/team/**`
  - **Analytics / System / Docs:** `/api/logs`, `/api/metrics`, `/api/stats`, `/api/health`, `/api/provider`, `/api/setup`, `/api/tools/email-dns-checker`, `/api/cron/**`, `/api/openapi.json`
- **Core Libraries (`src/lib/`):**
  - `ses.ts`, `smtp.ts`, `email-provider/`, `inboxes.ts`, `dns-providers.ts`, `plans.ts`, `superadmin.ts`, `unsubscribe.ts`, `webhooks.ts`, `openapi.ts`
  - `registrar/`: `types.ts`, `mock-provider.ts`, `dna-provider.ts`, `provisioning.ts`, `index.ts`
- **Dashboard (`src/components/Dashboard.tsx` + `src/components/dashboard/`):**
  - Overview, Emails, Inboxes, Broadcasts, Templates, Audiences, Domains, Suppressions, Logs, Metrics, Webhooks, API Keys, Settings
- **Public & Reseller Pages:**
  - `/`, `/docs`, `/docs/swagger`, `/swagger`, `/pricing`, `/login`, `/verify-email`, `/reset-password`, `/unsubscribe/[token]`, `/tools/email-dns-checker`, `/domains-beta`, `/dashboard`, `/admin`

## Operational Rules

- **Cron Scheduling:** Managed natively via `vercel.json` (`/api/cron/process-scheduled`, `/api/cron/verify-domains`). Do not add `.github/workflows/*.yml` cron jobs.
- **DomainNameAPI Safety:** Never execute paid registration/renewal calls against `https://api.domainresellerapi.com` without verified Stripe payment or explicit user approval. Never retry the 5 DNA never-retry error codes (`isNeverRetryErrorCode` in `src/lib/registrar/types.ts`).
- **Detailed Docs:** See `docs/ARCHITECTURE.md`, `docs/API_REFERENCE.md`, `docs/INBOXES_AND_DOMAINS.md`, `docs/DOMAIN_RESELLER.md`, and `docs/DEPLOYMENT.md`.