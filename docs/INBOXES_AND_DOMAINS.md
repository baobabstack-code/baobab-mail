# Domains, DNS Onboarding & Domain-Linked Inboxes

Baobab Mail automates both **outbound email deliverability** (SPF, DKIM, DMARC, SES event tracking) and **inbound email receiving** (Catch-All & dedicated mailboxes) with zero AWS console work required from your users.

---

## 1. Zero-AWS-Effort Domain Onboarding

When a user adds a domain via **Dashboard → Domains** (`POST /api/domains`), the backend automatically performs four steps:

1. **Amazon SES Identity & Easy DKIM:** Registers the domain in Amazon SES and generates 3 × 2048-bit DKIM `CNAME` tokens + TXT verification token.
2. **SES Configuration Set + SNS Event Tracking:** `createConfigurationSet()` in `src/lib/ses.ts` creates a dedicated SES configuration set and automatically attaches the platform SNS event destination (`AWS_SES_EVENTS_SNS_TOPIC_ARN`, falling back to auto-discovery from existing configuration sets). Every future domain gets live delivery, bounce, complaint, open, and click tracking automatically.
3. **DNS Provider Detection & Onboarding UI:** `GET /api/domains/:id/dns-status` queries authoritative NS records to detect the host (`Hostinger`, `Cloudflare`, `Vercel DNS`, `GoDaddy`, `Namecheap`, `Dynadot`, `Route 53`, etc.) and checks live propagation of every required DNS record.
   - **Default Experience (Option 1):** Direct **"Open {Provider} DNS"** deep link, 1-click **Copy** buttons per record, live green checkmarks, and automatic 15-second polling until verified.
   - **Optional Entri Connect:** When `ENTRI_APPLICATION_ID` + `ENTRI_SECRET` are configured, displays a 1-click OAuth DNS popup (`POST /api/domains/:id/entri-token`).
   - **Collapsed Advanced API Token Sync:** Power users can expand **"Advanced: sync with provider API token"** (`POST /api/domains/:id/auto-dns`) to push records via Cloudflare, Vercel, Hostinger, or Route 53 API tokens.
4. **Automatic Catch-All Inbox:** Calls `ensureDefaultInboxForDomain()` in `src/lib/inboxes.ts` to create `*@yourdomain.com` immediately.

### Required DNS Records per Domain

| Type | Host / Name | Value | Purpose |
| --- | --- | --- | --- |
| `TXT` | `_amazonses.yourdomain.com` | `<ses-verification-token>` | Proves domain ownership to Amazon SES |
| `CNAME` (×3) | `<token>._domainkey.yourdomain.com` | `<token>.dkim.amazonses.com` | 2048-bit DKIM cryptographic signing |
| `TXT` | `@` (`yourdomain.com`) | `v=spf1 include:amazonses.com ~all` | SPF sender authorization |
| `TXT` | `_dmarc.yourdomain.com` | `v=DMARC1; p=quarantine; rua=mailto:dmarc@yourdomain.com` | DMARC policy (ensure no duplicate old DMARC records exist) |
| `MX` | `@` (`yourdomain.com`) | Priority `10` → `inbound-smtp.us-east-1.amazonaws.com` | Routes incoming mail into Baobab Mail Inboxes |
| `MX` | `mail.yourdomain.com` | Priority `10` → `feedback-smtp.us-east-1.amazonaws.com` | Custom MAIL FROM bounce/return-path domain |
| `TXT` | `mail.yourdomain.com` | `v=spf1 include:amazonses.com ~all` | SPF authorization for Custom MAIL FROM |

> **Hostinger Note:** Hostinger rejects trailing dots in MX target hostnames — omit any trailing `.` (`inbound-smtp.us-east-1.amazonaws.com`).
> **Custom MAIL FROM Auto-Recovery:** Whenever you click **Verify** (or `/api/cron/verify-domains` runs), `ensureCustomMailFrom()` in `src/lib/ses.ts` checks live `mail.<domain>` MX records and automatically re-triggers SES Custom MAIL FROM verification with `BehaviorOnMXFailure: "UseDefaultValue"` if SES previously timed out after 72 hours.

---

## 2. Domain-Linked Inboxes & 3-Pane Webmail

### How Inbound Routing Works

```mermaid
flowchart LR
  Sender["External Sender"] -->|"SMTP via MX (us-east-1)"| SESRx["AWS SES Receipt Rule Set (baobab-mail-rules)"]
  SESRx -->|"SNS (UTF-8 / Base64) or S3 + SNS (>150KB)"| SNSIn["SNS Topic (baobab-mail-inbound)"]
  SNSIn -->|"POST /api/webhooks/inbound"| Parser["MIME + S3 SigV4 Parser (src/lib/inboxes.ts & inbound-s3.ts)"]
  Parser -->|"1. Exact mailbox match"| Exact["e.g. support@domain.com"]
  Parser -->|"2. Fallback match"| CatchAll["*@domain.com (Catch-All)"]
  Exact --> DB[("inbound_messages")]
  CatchAll --> DB
  Parser -->|"Receipt diagnostics (200 / 422)"| Logs[("Dashboard → Logs")]
  Parser -->|"Optional (loop-safe)"| Forward["Forward via SES / Auto-Reply"]
```

1. **Single Global SES Receipt Rule:** The active SES receipt rule set (`baobab-mail-rules` → rule `route-to-baobab-inboxes`) uses `Recipients: []`, which automatically matches every verified domain on the SES account without adding per-domain AWS rules.
2. **Webhook Ingestion (`POST /api/webhooks/inbound`):**
   - Automatically confirms AWS SNS `SubscriptionConfirmation` requests and verifies X.509 cryptographic signatures + pinned topic ARNs.
   - Supports **UTF-8**, **Base64**, and **S3-stored (>150 KB)** SES inbound emails (fetching raw MIME from S3 via zero-dependency AWS SigV4 in `src/lib/inbound-s3.ts`), plus **Cloudflare Email Workers** JSON payloads.
   - Logs every receipt directly into **Dashboard → Logs** (`200` when delivered, `422` with exact `unmatchedRecipients` reason when no active mailbox or catch-all matches).
3. **Mailbox Matching Priority:**
   - First checks for an exact active mailbox (`local_part = 'support'`).
   - Falls back to the domain's Catch-All inbox (`local_part = '*'`).
4. **Loop-Safe Forwarding & Auto-Reply:**
   - If `forward_to` is configured, forwards the email via Amazon SES with `X-Baobab-Loop: 1` (and optionally skips storing a local copy if `keep_copy = false`).
   - If `auto_reply_enabled = true`, sends the configured auto-response via SES **only** when `Auto-Submitted`, `Precedence: bulk/list/junk`, and `X-Baobab-Loop` headers are absent (preventing infinite bounce/vacation loops).
5. **Full-Height 3-Pane Webmail & Inline Replies (`POST /api/inboxes/messages/:id/reply`):**
   - Gmail/Outlook-style 3-pane layout filling the full viewport with independent scrolling, clickable new-tab links inside sandboxed HTML emails, branded template replies/forwards, and keyboard shortcuts (`C` Compose, `R` Reply, `E` Archive, `S` Star, `J/K` Next/Prev, `Ctrl+Enter` Send).
