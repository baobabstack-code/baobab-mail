# API Reference & SDK Guide

Baobab Mail exposes a complete REST API documented with **OpenAPI 3.0.3** and an interactive **Swagger UI**.

- **Interactive Swagger UI:** https://baobabmail.dev/docs/swagger (or `/swagger`)
- **OpenAPI 3.0.3 JSON Spec:** https://baobabmail.dev/api/openapi.json
- **Quick Reference & Playground:** https://baobabmail.dev/docs

---

## Importing into Postman / Insomnia / Bruno

Import the live schema URL directly into your API client:

```text
https://baobabmail.dev/api/openapi.json
```

All **107 endpoints**, request/response models, query parameters, and Bearer auth schemes are pre-configured automatically (including public catalog endpoints `GET /api/plans` and `GET /api/domains/tlds`).

---

## Official Zero-Dependency SDKs

Hosted directly on `baobabmail.dev`:

```bash
# Node.js / TypeScript (Node 18+)
npm install https://baobabmail.dev/sdk/baobabmail-1.0.0.tgz

# Python 3.9+ (PEP 503 Simple Index)
pip install --extra-index-url https://baobabmail.dev/pypi/ baobabmail
```

---

## Authentication

Pass a Bearer token in the `Authorization` header:

```http
Authorization: Bearer bm_your_api_key
```

| Token Type | Prefix / Format | Use Case |
| --- | --- | --- |
| **Full Access API Key** | `bm_...` | Full workspace API access (emails, domains, templates, audiences, webhooks, inboxes, MCP) |
| **Sending Access API Key** | `bm_...` | Domain-restricted sending only (`POST /api/emails`, `POST /api/emails/batch`) |
| **Workspace JWT** | `eyJ...` | Session token returned by `POST /api/auth/login` or OAuth for dashboard & reseller actions |
| **Cron Secret** | `CRON_SECRET` | Used exclusively by Vercel Cron and GitHub Actions for `/api/cron/*` endpoints |

---

## Language & Client Examples

### Node.js / TypeScript (Native `fetch`)

```ts
const res = await fetch(`${process.env.BAOBAB_MAIL_API_URL}/emails`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.BAOBAB_MAIL_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    from: "Baobab Mail <hello@yourdomain.com>",
    to: ["customer@example.com"],
    subject: "Order Confirmed #1042",
    html: "<h1>Thank you!</h1><p>Your order is confirmed.</p>",
    reply_to: ["support@yourdomain.com"],
    tags: [{ name: "category", value: "transactional" }],
  }),
});

const data = await res.json();
```

### Node.js (Idempotency & Scheduled Delivery)

```ts
const res = await fetch("https://baobabmail.dev/api/emails", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.BAOBAB_MAIL_API_KEY}`,
    "Content-Type": "application/json",
    "Idempotency-Key": "invoice-1042-customer-99",
  },
  body: JSON.stringify({
    from: "Billing <billing@yourdomain.com>",
    to: ["customer@example.com"],
    subject: "Reminder: Invoice #1042 due tomorrow",
    html: "<p>Please review your upcoming invoice.</p>",
    scheduled_at: "2026-12-06T08:00:00Z",
  }),
});
const payload = await res.json();
```

### Python (`requests`)

```python
import os, requests

resp = requests.post(
    "https://baobabmail.dev/api/emails",
    headers={
        "Authorization": f"Bearer {os.environ['BAOBAB_MAIL_API_KEY']}",
        "Content-Type": "application/json",
    },
    json={
        "from": "Hello <hello@yourdomain.com>",
        "to": ["customer@example.com"],
        "subject": "Welcome aboard",
        "html": "<strong>Your account is active.</strong>",
    },
    timeout=15,
)
resp.raise_for_status()
print(resp.json())
```

### Batch Send (Up to 100 Emails)

```bash
curl -X POST "https://baobabmail.dev/api/emails/batch" \
  -H "Authorization: Bearer $BAOBAB_MAIL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '[
    {
      "from": "Hello <hello@yourdomain.com>",
      "to": ["alice@example.com"],
      "subject": "Welcome Alice",
      "html": "<p>Hi Alice!</p>"
    },
    {
      "from": "Hello <hello@yourdomain.com>",
      "to": ["bob@example.com"],
      "subject": "Welcome Bob",
      "html": "<p>Hi Bob!</p>"
    }
  ]'
```

### SMTP Relay (Port 587 STARTTLS)

Generate per-domain SMTP credentials from **Dashboard → Domains → SMTP** (or `POST /api/domains/:id/smtp`):

```ts
import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: "email-smtp.us-east-1.amazonaws.com",
  port: 587,
  secure: false, // STARTTLS
  auth: {
    user: process.env.BAOBAB_SMTP_USER,
    pass: process.env.BAOBAB_SMTP_PASS,
  },
});
```

---

## Outbound Webhooks & Signature Verification

Create a webhook endpoint via **Dashboard → Webhooks** or `POST /api/webhooks`. Supported events:

- `email.sent`
- `email.delivered`
- `email.bounced`
- `email.complained`
- `email.opened`
- `email.clicked`

Every webhook delivery includes Svix-compatible headers:
- `svix-id` — unique event ID
- `svix-timestamp` — Unix timestamp (seconds)
- `svix-signature` — `v1,<base64_hmac_sha256>`

### Verifying a Webhook Signature (Node.js)

```ts
import crypto from "crypto";

export function verifyBaobabWebhook(
  rawBody: string,
  headers: { id: string; timestamp: string; signature: string },
  secret: string // whsec_...
): boolean {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signedPayload = `${headers.id}.${headers.timestamp}.${rawBody}`;
  const expected = crypto.createHmac("sha256", key).update(signedPayload).digest("base64");

  return headers.signature
    .split(" ")
    .map((part) => part.replace(/^v1,/, ""))
    .some((sig) => {
      const a = Buffer.from(sig);
      const b = Buffer.from(expected);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
}
```

---

## HTTP Status Codes & Error Handling

| Status | Meaning |
| --- | --- |
| `200` / `201` | Request succeeded |
| `400` | Validation error, invalid email format, or unverified sender domain |
| `401` | Missing or invalid API key / JWT |
| `403` | Insufficient scope (e.g., `sending_access` key calling admin route, or unsigned live payment webhook) |
| `404` | Resource not found or not owned by authenticated workspace |
| `409` | Duplicate resource (e.g., domain or mailbox already exists) |
| `429` | Plan monthly/daily send limit reached |
| `500` | Unexpected server or upstream provider failure |

All errors return JSON:

```json
{
  "error": "Human-readable description of what went wrong"
}
```
