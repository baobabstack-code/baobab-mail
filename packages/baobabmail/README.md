# `baobabmail` — Official Node.js & TypeScript SDK

Zero-dependency TypeScript SDK for **[Baobab Mail](https://baobabmail.dev)** (`Node.js 18+`, Edge, Bun, Deno).

## Install

```bash
npm install https://baobabmail.dev/sdk/baobabmail-1.0.0.tgz
```

## Quick Start

```ts
import { BaobabMail } from "baobabmail";

const mail = new BaobabMail(process.env.BAOBAB_MAIL_API_KEY!);

const res = await mail.emails.send({
  from: "Acme <hello@yourdomain.com>",
  to: "customer@example.com",
  subject: "Welcome to Acme!",
  html: "<h1>Welcome aboard</h1><p>Sent via Baobab Mail.</p>",
});

console.log(res);
```

## Features

- `mail.emails.send()` / `.batch()` / `.list()` / `.get()` / `.cancel()`
- `mail.domains.list()` / `.create()` / `.verify()`
- `mail.templates.list()` / `.create()`
- `mail.inboxes.list()` / `.messages()`
- `mail.metrics.get()`
- `mail.webhooks.verifySignature(rawBody, signatureHeader, secret)`

Full API reference: https://baobabmail.dev/docs
