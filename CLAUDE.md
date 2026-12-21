# Baobab Mail — Engineering Guide

Developer and AI-agent reference for the **Baobab Mail** SaaS platform (`https://baobabmail.dev`).

## Stack & Conventions

- **Framework:** Next.js 15 (App Router) + React 19 + TypeScript (strict)
- **Typography & UI:** Native OS system font stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, ...`) — never add Google `Inter`. Custom Obsidian Dark & Crisp Light design system in `src/app/globals.css`, reusable primitives in `src/components/ui/primitives.tsx`, icons from `lucide-react`.
- **Client vs. Server Imports:** Never import `src/lib/plans.ts` or `src/lib/database.ts` into `"use client"` components (they import `pg`). Keep client plan metadata self-contained or fetch via `/api/billing`.
- **Database:** PostgreSQL (`pg` Pool exported as `db`, `query`, and `transaction` from `src/lib/database.ts` — note: export is `db`, not `pool`). Schema in `database.sql` + ordered SQL migrations in `migrations/`. Runtime-bootstrapped tables for Super Admin RBAC/settings live in `src/lib/admin-portal.ts`.
- **Mail Transport:** Amazon SES v3 (`src/lib/ses.ts` — exports `sendEmail(options): Promise<string>`, `createConfigurationSet()` auto-attaches SNS tracking from `AWS_SES_EVENTS_SNS_TOPIC_ARN`) + provider abstraction (`src/lib/email-provider/`).
- **Auth & Permissions:**
  - Workspace JWT sessions (`src/lib/auth.ts`) + GitHub/Google OAuth (`src/lib/oauth.ts`) + SHA-256 hashed API keys (`bm_...`, `src/lib/api-keys.ts`) resolved by `resolveRequestAuth()` in `src/lib/middleware.ts`.
  - Super Admin bypass (`src/lib/superadmin.ts`): exempts platform super admins from all plan quotas, reputation guards, and log pruning, and grants full `/admin` access (including impersonation, custom RBAC roles, and live pricing/quota overrides via `src/lib/admin-portal.ts`).
- **OpenAPI / Swagger:** Single source of truth in `src/lib/openapi.ts`, served at `GET /api/openapi.json` and rendered via Swagger UI 5 at `/docs/swagger` (redirected from `/swagger`). Guarded by `src/lib/__tests__/openapi.test.ts` — **whenever you add a new `src/app/api/**/route.ts`, add its path to `src/lib/openapi.ts`**.

## Key Commands

```bash
npm run dev      # Start development server with Turbopack
npm run lint     # ESLint
npm test         # Full Jest suite (includes 100% OpenAPI route coverage test)
npm run build    # Production Next.js build & typecheck
```

## Module Map

- **API Routes (`src/app/api/`, 107 route files):**
  - **Emails:** `/api/emails`, `/api/emails/batch`, `/api/emails/logs`, `/api/emails/[id]`, `/api/emails/[id]/cancel`
  - **Inboxes:** `/api/inboxes`, `/api/inboxes/[id]`, `/api/inboxes/bulk`, `/api/inboxes/messages`, `/api/inboxes/messages/[id]`, `/api/inboxes/messages/[id]/reply`
  - **Domains & DNS:** `/api/domains`, `/api/domains/[id]`, `/api/domains/[id]/verify`, `/api/domains/[id]/dns-status`, `/api/domains/[id]/auto-dns`, `/api/domains/[id]/retry-dns`, `/api/domains/[id]/entri-token`, `/api/domains/[id]/smtp`, `/api/domains/[id]/brand`, `/api/domains/[id]/brand/extract`
  - **Domain Storefront & Public Catalogs:** `/api/domains/search`, `/api/domains/tlds`, `/api/plans`, `/api/reseller/contacts`, `/api/reseller/orders`, `/api/reseller/domains`, `/api/reseller/domains/[id]`, `/api/reseller/domains/[id]/renew`
  - **Payments (Pesepay & Billing):** `/api/payments/pesepay/initiate`, `/api/payments/pesepay/status`, `/api/webhooks/pesepay`, `/api/billing/**`
  - **Templates / Audiences / Campaigns:** `/api/templates/**`, `/api/audiences/**`, `/api/broadcasts/**` (including `/api/broadcasts/[id]/test`)
  - **Super Admin Portal:** `/api/admin/overview`, `/api/admin/users`, `/api/admin/users/[id]`, `/api/admin/impersonate`, `/api/admin/roles`, `/api/admin/roles/[id]`, `/api/admin/settings`, `/api/admin/audit`, `/api/admin/costs`, `/api/admin/tlds/**`
  - **MCP Server:** `/api/mcp`
  - **Suppressions / Unsubscribe / Tracking:** `/api/suppressions/**`, `/api/unsubscribe`, `/api/t/o/[id]`, `/api/t/c/[id]`
  - **Webhooks:** `/api/webhooks/**`, `/api/webhooks/ses`, `/api/webhooks/brevo`, `/api/webhooks/inbound` (UTF-8, Base64, & S3 >150 KB), `/api/webhooks/pesepay`, `/api/webhooks/stripe`, `/api/webhooks/payment`
  - **Auth / Team / API Keys:** `/api/auth/**` (including `/api/auth/oauth/[provider]`, `/api/auth/providers`), `/api/api-keys/**`, `/api/team/**`
  - **Analytics / System / Docs:** `/api/logs`, `/api/metrics`, `/api/stats`, `/api/health`, `/api/provider`, `/api/setup`, `/api/tools/email-dns-checker`, `/api/cron/**`, `/api/openapi.json`
- **Core Libraries (`src/lib/`) & Data (`src/data/`):**
  - `ses.ts` (includes `ensureCustomMailFrom` auto-recovery), `ses-events.ts`, `smtp.ts`, `email-provider/`, `inboxes.ts`, `inbound-s3.ts`, `campaigns.ts`, `dns-providers.ts` (including Name.com & Cloudflare Auto-DNS), `plans.ts`, `superadmin.ts`, `admin-portal.ts`, `pesepay.ts`, `oauth.ts`, `transactional-auth.ts`, `unsubscribe.ts`, `webhooks.ts`, `openapi.ts`, `mcp.ts`
  - `registrar/`: `types.ts`, `namecom-provider.ts` (primary live), `dna-provider.ts`, `mock-provider.ts`, `provisioning.ts`, `index.ts`
  - `src/data/tours.ts` & `src/data/releases.ts` + `src/contexts/TourContext.tsx` & `src/components/tour/TourOverlay.tsx` (routing-aware tours + What's New release store)
- **Dashboard (`src/components/Dashboard.tsx` + `src/components/dashboard/`):**
  - Overview, Emails, Inboxes (3-pane Gmail/Outlook client), Campaigns, Templates, Audiences, Domains, Suppressions, Logs, Metrics, Webhooks, API Keys, Settings, `WhatsNewDrawer`
- **Public & Admin Pages:**
  - `/`, `/docs`, `/docs/swagger`, `/swagger`, `/pricing`, `/security`, `/changelog`, `/status`, `/login`, `/verify-email`, `/reset-password`, `/unsubscribe/[token]`, `/tools/email-dns-checker`, `/domains` (redirected from `/domains-beta`), `/dashboard`, `/admin`

## Operational Rules

- **Cron Scheduling:** Daily baseline via `vercel.json` (`/api/cron/process-scheduled`, `/api/cron/verify-domains`). `.github/workflows/scheduled-cron.yml` is kept for manual `workflow_dispatch` (automated schedule disabled); for 5-minute dispatch on Vercel Hobby, use an external cron service (cron-job.org / Upstash QStash) hitting `/api/cron/process-scheduled` with `Authorization: Bearer <CRON_SECRET>`.
- **Security:** AWS SNS webhooks (`/api/webhooks/ses`, `/api/webhooks/inbound`) verify X.509 cryptographic signatures and pinned topic ARNs (`AWS_SNS_SES_TOPIC_ARN`, `AWS_SNS_INBOUND_TOPIC_ARN`). All `/api/cron/*` routes fail closed without `CRON_SECRET`.
- **Registrar Safety:** Never execute paid registration/renewal calls against live Name.com (`https://api.name.com`) or DomainNameAPI (`https://api.domainresellerapi.com`) without verified payment or explicit user approval. Never retry the 5 DNA never-retry error codes (`isNeverRetryErrorCode` in `src/lib/registrar/types.ts`).
- **Design Discipline:** Keep the UI crisp and restrained—never use `<Sparkles />` icons, neon glow halos, or purple-on-dark accents.
- **Detailed Docs:** See `docs/ARCHITECTURE.md`, `docs/API_REFERENCE.md`, `docs/INBOXES_AND_DOMAINS.md`, `docs/DOMAIN_RESELLER.md`, `docs/OPERATING_COSTS.md`, and `docs/DEPLOYMENT.md`.