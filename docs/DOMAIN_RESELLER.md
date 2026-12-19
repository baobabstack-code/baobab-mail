# Domain Reseller Platform

Baobab Mail includes a built-in white-label domain registrar storefront powered by **Name.com Core API v1** (primary live registrar) with **DomainNameAPI (DNA) REST API v1** and **Mock Sandbox** adapters (`src/lib/registrar/`).

- **Public Storefront:** https://baobabmail.dev/domains *(legacy `/domains-beta` permanently redirects to `/domains`)*
- **Public TLD Pricing API:** `GET /api/domains/tlds` *(100% PostgreSQL-backed)*
- **Customer Domain Manager:** https://baobabmail.dev/dashboard
- **Admin TLD Pricing Console:** https://baobabmail.dev/admin

---

## Provider Architecture (`src/lib/registrar/`)

The reseller backend talks through a clean `RegistrarProvider` interface (`src/lib/registrar/types.ts`):

| Provider | Class | Mode | When Selected |
| --- | --- | --- | --- |
| **Name.com Live (Production)** | `NameComRegistrarProvider` | `live` | `REGISTRAR_PROVIDER=namecom` with `NAMECOM_API_BASE_URL=https://api.name.com` (real ICANN registry + 1-click Auto-DNS) |
| **Name.com Sandbox** | `NameComRegistrarProvider` | `ote` | `REGISTRAR_PROVIDER=namecom` with `NAMECOM_API_BASE_URL=https://api.dev.name.com` (username with `-test` suffix) |
| **DomainNameAPI Live / OTE** | `DnaRegistrarProvider` | `live` / `ote` | `REGISTRAR_PROVIDER=dna` with `DNA_API_BASE_URL` |
| **Mock Sandbox** | `MockRegistrarProvider` | `mock` | Default when `REGISTRAR_PROVIDER=mock` or credentials are unset — zero external calls, zero cost |

---

## Safety & Cost Protections

1. **Read-Only Live Search is Free:** Availability search (`GET /api/domains/search`) and TLD catalogue pricing (`GET /api/domains/tlds`) cost **\$0** even against live registrar APIs.
2. **Paid Live Registrations Require Verified Payment:** In `live` mode, domain provisioning only runs after verified **Pesepay** settlement (reconciled server-side with strict currency + amount verification) or a cryptographically verified **Stripe** webhook (`HTTP 403` on unsigned/sandbox triggers).
3. **Idempotent Row-Locked Provisioning (`src/lib/registrar/provisioning.ts`):**
   - Locks the `orders` row with `SELECT ... FOR UPDATE` inside a PostgreSQL transaction before contacting the registrar.
   - Marks individual `order_items` as `completed` or `failed`; any failed item automatically sets `orders.refund_flagged = TRUE` for admin follow-up without blocking sibling items.
4. **DNA Never-Retry Error Codes (`isNeverRetryErrorCode`):**
   - Never automatically retries ambiguous post-charge errors (`Dna.DomainService:Domain:10058` created-not-recorded, `10059`, `10060`, `Ssl:10053`, `Ssl:10054`).
5. **TLD Period & Margin Guards:**
   - Enforces registry `min_years` and `max_years` in both the storefront cart and `POST /api/reseller/orders` (e.g., `.ai` enforces a 2-year minimum; `.co` enforces a 5-year maximum).
   - `fetchTldCatalogue()` normalizes multi-year minimum periods into accurate per-year wholesale rates, and `POST /api/admin/tlds` (`action: "sync_catalogue"`) ensures retail prices never drop below wholesale cost.

---

## DomainNameAPI REST API v1 Compliance Checklist

Implemented in `src/lib/registrar/dna-provider.ts`:
- Sends mandatory headers `X-API-KEY`, `__reseller`, and unique per-call `X-Correlation-ID`.
- Client-side pacing adheres to DNA rate limits (< 5 req/sec global, < 2 req/sec search) and honors `429 Retry-After` on non-paid requests.
- `bulk-search` chunks requests into batches of 30, matches responses strictly by `infos[].domainName` (never by array index), normalizes uppercase TLD names, and maps silently omitted entries to `UNKNOWN` (never `AVAILABLE`).
- `registerDomain()` sends `contactType: "Registrant"`, digits-only `phoneCountryCode` and `phone`, and branches on `Active` vs. `WaitingForDocument`.
- `renewDomain()` always performs a free `POST /api/v1/domains/renew/check` dry run first and syncs authoritative `expirationDate` via `GET /api/v1/domains/info` on grace-window codes `10020` / `10051`.
- `updateNameservers()` defaults to `dnssecMode: 2` (DisableDnssec) to prevent DNSSEC lockouts during nameserver transfers.

---

## Switching Between Mock, OTE Sandbox, and Live

| Goal | Environment Variables |
| --- | --- |
| Local UI testing (no DNA account) | `REGISTRAR_PROVIDER=mock` |
| End-to-end free DNA registration testing | `REGISTRAR_PROVIDER=dna`, `DNA_API_BASE_URL=https://ote.domainresellerapi.com`, OTE `DNA_API_KEY` + `DNA_RESELLER_ID` |
| Live search + Stripe-gated production sales | `REGISTRAR_PROVIDER=dna`, `DNA_API_BASE_URL=https://api.domainresellerapi.com`, Live `DNA_API_KEY` + `DNA_RESELLER_ID`, plus `STRIPE_SECRET_KEY` + `PAYMENT_WEBHOOK_SECRET` |
