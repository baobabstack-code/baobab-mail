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

> **Hostinger Note:** Hostinger rejects trailing dots in MX target hostnames — omit any trailing `.` (`inbound-smtp.us-east-1.amazonaws.com`).

---

## 2. Domain-Linked Inboxes & Webmail

### How Inbound Routing Works

```mermaid
flowchart LR
  Sender["External Sender"] -->|"SMTP via MX (us-east-1)"| SESRx["AWS SES Receipt Rule Set (baobab-mail-rules)"]
  SESRx -->|"Rule: route-to-baobab-inboxes (all domains)"| SNSIn["SNS Topic (baobab-mail-inbound)"]
  SNSIn -->|"POST /api/webhooks/inbound"| Parser["RFC 5322 / MIME Parser (src/lib/inboxes.ts)"]
  Parser -->|"1. Exact mailbox match"| Exact["e.g. support@domain.com"]
  Parser -->|"2. Fallback match"| CatchAll["*@domain.com (Catch-All)"]
  Exact --> DB[("inbound_messages")]
  CatchAll --> DB
  Parser -->|"Optional (loop-safe)"| Forward["Forward via SES / Auto-Reply"]
```

1. **Single Global SES Receipt Rule:** The active SES receipt rule set (`baobab-mail-rules` → rule `route-to-baobab-inboxes`) uses `Recipients: []`, which automatically matches every verified domain on the SES account without adding per-domain AWS rules.
2. **Webhook Ingestion (`POST /api/webhooks/inbound`):**
   - Automatically confirms AWS SNS `SubscriptionConfirmation` requests.
   - Parses raw RFC 5322 MIME emails (multipart `text/plain`, `text/html`, quoted-printable, base64, RFC 2047 encoded headers, `Message-ID`, `In-Reply-To`, `References`).
   - Also supports **Cloudflare Email Workers** JSON payloads as an alternative ingestion path.
3. **Mailbox Matching Priority:**
   - First checks for an exact active mailbox (`local_part = 'support'`).
   - Falls back to the domain's Catch-All inbox (`local_part = '*'`).
4. **Loop-Safe Forwarding & Auto-Reply:**
   - If `forward_to` is configured, forwards the email via Amazon SES with `X-Baobab-Loop: 1` (and optionally skips storing a local copy if `keep_copy = false`).
   - If `auto_reply_enabled = true`, sends the configured auto-response via SES **only** when `Auto-Submitted`, `Precedence: bulk/list/junk`, and `X-Baobab-Loop` headers are absent (preventing infinite bounce/vacation loops).
5. **Inline Replies (`POST /api/inboxes/messages/:id/reply`):**
   - Sends replies directly through Amazon SES with proper `In-Reply-To` and `References` threading headers and records the outbound reply in the thread.
   - Supports keyboard shortcut `Ctrl+Enter` / `⌘+Enter` inside **Dashboard → Inboxes**.
