# Baobab Mail

Engineering guide for the **Baobab Mail** SaaS platform (`https://mail.baobabstack.co.zw`).

## Architecture Overview

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript
- **UI**: Custom obsidian dark design system (`src/app/globals.css`, `src/components/ui/primitives.tsx`, `lucide-react`)
- **Database**: PostgreSQL via `pg` connection pool (`src/lib/database.ts`, `database.sql`, `migrations/`)
- **Mail Transport**: Amazon SES SDK v3 (`src/lib/ses.ts`, `src/lib/smtp.ts`) via provider abstraction (`src/lib/email-provider/`)
- **Auth**: JWT sessions (`src/lib/auth.ts`) + bcrypt-hashed API keys (`src/lib/api-keys.ts`)

## Key Commands

```bash
npm run dev      # Start development server with Turbopack
npm run build    # Production build
npm run lint     # ESLint
npm test         # Jest test suite
```

## Core Modules

- **API Routes** (`src/app/api/`):
  - `/api/emails`, `/api/emails/batch`, `/api/emails/logs`, `/api/emails/[id]`, `/api/emails/[id]/cancel`
  - `/api/broadcasts`, `/api/broadcasts/[id]`, `/api/broadcasts/[id]/send`
  - `/api/templates`, `/api/templates/[id]`
  - `/api/audiences`, `/api/audiences/[id]`, `/api/audiences/[id]/contacts`, `/api/audiences/[id]/contacts/import`
  - `/api/domains`, `/api/domains/[id]`, `/api/domains/[id]/verify`, `/api/domains/[id]/smtp`
  - `/api/webhooks`, `/api/webhooks/[id]`, `/api/webhooks/[id]/test`, `/api/webhooks/[id]/deliveries`, `/api/webhooks/ses`
  - `/api/api-keys`, `/api/logs`, `/api/metrics`, `/api/team`, `/api/auth/*`
- **Dashboard** (`src/components/Dashboard.tsx` + `src/components/dashboard/`):
  - Emails, Broadcasts, Templates, Audiences, Domains, Logs, Metrics, Webhooks, API Keys, Settings
- **Public SaaS Pages**:
  - `/` (`LandingPage.tsx`), `/pricing` (`PricingPageBody.tsx`), `/login` (`LoginForm.tsx`), `/tools/email-dns-checker` (`EmailDnsChecker.tsx`)