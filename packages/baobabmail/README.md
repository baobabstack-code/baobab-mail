# `baobabmail` — Official Node.js & TypeScript SDK

Zero-dependency TypeScript SDK for **[Baobab Mail](https://baobabmail.dev)** (`Node.js 18+`, Edge, Bun, Deno).

## Install

```bash
npm install https://baobabmail.dev/sdk/baobabmail-1.1.0.tgz
```

## Quick Start

```ts
import { BaobabMail } from "baobabmail";

const mail = new BaobabMail(process.env.BAOBAB_MAIL_API_KEY!);

await mail.emails.send({
  from: "Acme <hello@yourdomain.com>",
  to: "customer@example.com",
  subject: "Welcome to Acme!",
  html: "<h1>Welcome aboard</h1><p>Sent via Baobab Mail.</p>",
});

await mail.events.track({
  email: "customer@example.com",
  event_name: "user.signed_up",
  attributes: { first_name: "Tinashe", plan: "free" },
});
```

## Features

- `mail.emails.send()` / `.batch()` / `.list()` / `.get()` / `.cancel()`
- `mail.events.track()` / `.list()`
- `mail.automations.list()` / `.get()` / `.create()` / `.trigger()`
- `mail.segments.list()` / `.get()` / `.create()`
- `mail.broadcasts.list()` / `.create()` / `.send()` / `.selectAbWinner()`
- `mail.analytics.lifecycle()`
- `mail.domains.list()` / `.create()` / `.verify()`
- `mail.templates.list()` / `.create()`
- `mail.inboxes.list()` / `.messages()`
- `mail.metrics.get()`
- `mail.webhooks.verifySignature(rawBody, signatureHeader, secret)`

Full API reference: https://baobabmail.dev/docs
