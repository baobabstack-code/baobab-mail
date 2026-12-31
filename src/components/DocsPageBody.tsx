"use client";

import { useState } from "react";
import { ArrowRight, BookOpen, Check, Copy, Play, Terminal } from "lucide-react";
import { SiteShell } from "./ui/SiteChrome";
import { Container, Eyebrow } from "./ui/Layout";
import { LinkButton } from "./ui/links";
import { Badge, Button, Field } from "./ui/primitives";
import CopyField, { copyText } from "./ui/CopyField";
import { useNotify } from "./ui/toast";
import { site } from "@/config/site";
import ApiPlayground from "./docs/ApiPlayground";

const API_BASE = `${site.url}/api`;

const ENDPOINTS = [
  {
    id: "send-email",
    method: "POST",
    path: "/api/emails",
    title: "Send an email",
    summary: "Send a single transactional email, attach files, schedule for later, or render a saved template. Supports Idempotency-Key header.",
    body: {
      from: "Hello <hello@yourdomain.com>",
      to: ["customer@example.com"],
      subject: "Welcome to Baobab Mail",
      html: "<h1>Welcome!</h1><p>Your account is ready.</p>",
      reply_to: ["support@yourdomain.com"],
      tags: [{ name: "category", value: "onboarding" }],
    },
    response: {
      id: "49a3999c-0ce1-4ea6-ab68-afcd6dc2e794",
      from: "Hello <hello@yourdomain.com>",
      to: ["customer@example.com"],
      created_at: "2026-12-04T10:30:00.000Z",
    },
  },
  {
    id: "batch-emails",
    method: "POST",
    path: "/api/emails/batch",
    title: "Send batch emails (up to 100)",
    summary: "Trigger up to 100 transactional emails in one HTTP call. Suppressed recipients and plan quotas are checked automatically.",
    body: [
      {
        from: "Hello <hello@yourdomain.com>",
        to: ["alice@example.com"],
        subject: "Invoice #1042",
        html: "<p>Your receipt is attached.</p>",
      },
      {
        from: "Hello <hello@yourdomain.com>",
        to: ["bob@example.com"],
        subject: "Invoice #1043",
        html: "<p>Your receipt is attached.</p>",
      },
    ],
    response: {
      data: [{ id: "e1b8..." }, { id: "c9d2..." }],
    },
  },
  {
    id: "schedule-email",
    method: "POST",
    path: "/api/emails (scheduled_at)",
    title: "Schedule & cancel emails",
    summary: "Pass an ISO-8601 scheduled_at timestamp to queue an email for future delivery. Cancel anytime via POST /api/emails/:id/cancel.",
    body: {
      from: "Hello <hello@yourdomain.com>",
      to: ["customer@example.com"],
      subject: "Your trial ends tomorrow",
      html: "<p>Upgrade anytime from your workspace.</p>",
      scheduled_at: "2026-12-05T09:00:00Z",
    },
    response: {
      id: "7bc1...",
      scheduled_at: "2026-12-05T09:00:00.000Z",
      created_at: "2026-12-04T10:30:00.000Z",
    },
  },
  {
    id: "templates",
    method: "POST",
    path: "/api/templates",
    title: "Templates & variables",
    summary: "Save reusable HTML templates with {{variable}} placeholders and pass template_id + variables when calling POST /api/emails.",
    body: {
      name: "Welcome Email",
      subject: "Welcome {{first_name}}!",
      html_content: "<h1>Hi {{first_name}}</h1><p>Welcome to {{product}}.</p>",
      status: "published",
    },
    response: {
      object: "template",
      data: { id: "tpl_...", name: "Welcome Email", status: "published" },
    },
  },
  {
    id: "audiences",
    method: "POST",
    path: "/api/audiences/:id/contacts",
    title: "Audiences & contacts",
    summary: "Sync subscribers into Audiences for Broadcasts. Broadcasts automatically attach RFC 8058 one-click List-Unsubscribe headers.",
    body: {
      email: "tariro@example.com",
      first_name: "Tariro",
      last_name: "Moyo",
      unsubscribed: false,
    },
    response: {
      object: "contact",
      data: { id: "ct_...", email: "tariro@example.com", unsubscribed: false },
    },
  },
  {
    id: "suppressions",
    method: "GET",
    path: "/api/suppressions",
    title: "Suppression list",
    summary: "Inspect or manage hard bounces, complaints, unsubscribes, and manual blocks. All sends check this list automatically.",
    body: {
      email: "bounced@example.com",
      reason: "manual",
      note: "User requested opt-out",
    },
    response: {
      object: "list",
      data: [{ id: "sup_...", email: "bounced@example.com", reason: "hard_bounce" }],
    },
  },
  {
    id: "webhooks",
    method: "POST",
    path: "/api/webhooks",
    title: "Outbound webhooks (HMAC-SHA256)",
    summary: "Subscribe your backend to email.sent, email.delivered, email.bounced, email.complained, email.opened, and email.clicked events.",
    body: {
      endpoint_url: "https://api.yourdomain.com/webhooks/baobab",
      events: ["email.delivered", "email.bounced", "email.complained"],
      description: "Production handler",
    },
    response: {
      object: "webhook",
      data: { id: "wh_...", signing_secret: "whsec_...", enabled: true },
    },
  },
  {
    id: "inboxes",
    method: "POST",
    path: "/api/inboxes",
    title: "Domain-linked inboxes",
    summary: "Every verified domain automatically gets a Catch-All inbox (*@yourdomain.com). Create dedicated mailboxes with forwarding, auto-replies, and direct SES replies.",
    body: {
      domain_id: "dom_...",
      local_part: "support",
      display_name: "Support Desk",
      forward_to: "team@yourdomain.com",
      keep_copy: true,
    },
    response: {
      inbox: { id: "inb_...", address: "support@yourdomain.com", is_active: true },
    },
  },
  {
    id: "domains",
    method: "POST",
    path: "/api/domains",
    title: "Domains & DNS verification",
    summary: "Register a sending domain to automatically provision SES 2048-bit DKIM tokens, SNS event tracking, Catch-All inbox routing, and required SPF/DMARC/MX records.",
    body: {
      domain: "yourdomain.com",
      region: "us-east-1",
    },
    response: {
      domain: { id: "dom_...", domain: "yourdomain.com", status: "pending" },
    },
  },
  {
    id: "domain-search",
    method: "GET",
    path: "/api/domains/search?q=baobabcloud",
    title: "Domain Reseller search (Beta)",
    summary: "Public live ICANN domain availability & pricing lookup across active TLDs powered by Name.com.",
    body: {
      query: "baobabcloud",
    },
    response: {
      success: true,
      data: {
        provider: "namecom",
        mode: "live",
        results: [{ domainName: "baobabcloud.com", status: "AVAILABLE", registerPrice: 13.49, renewPrice: 14.49 }],
      },
    },
  },
] as const;

export default function DocsPageBody() {
  const notify = useNotify();
  const [selectedId, setSelectedId] = useState<string>(ENDPOINTS[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Interactive cURL Playground state
  const [playFrom, setPlayFrom] = useState("Hello <hello@yourdomain.com>");
  const [playTo, setPlayTo] = useState("customer@example.com");
  const [playSubject, setPlaySubject] = useState("Hello from Baobab Mail");
  const [playHtml, setPlayHtml] = useState("<strong>It works!</strong>");

  const active = ENDPOINTS.find((e) => e.id === selectedId) ?? ENDPOINTS[0];

  const liveCurl = `curl -X POST "${API_BASE}/emails" \\
  -H "Authorization: Bearer $BAOBAB_MAIL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(
    {
      from: playFrom,
      to: [playTo],
      subject: playSubject,
      html: playHtml,
    },
    null,
    2
  )}'`;

  const onCopy = async (id: string, text: string) => {
    if (await copyText(text)) {
      setCopiedId(id);
      notify.success("Copied to clipboard");
      setTimeout(() => setCopiedId(null), 1600);
    }
  };

  return (
    <SiteShell>
      <section style={{ padding: "56px 0 36px", background: "var(--bg-hero)", borderBottom: "1px solid var(--border-subtle)" }}>
        <Container fluid>
          <div style={{ maxWidth: 820, display: "flex", flexDirection: "column", gap: 14 }}>
            <Eyebrow>
              <BookOpen size={13} /> API Documentation & OpenAPI 3.0.3
            </Eyebrow>
            <h1 className="rs-h1" style={{ fontSize: "clamp(32px, 4.5vw, 48px)" }}>
              {site.name} API Reference
            </h1>
            <p className="rs-lead">
              Modern transactional REST API, domain-linked inbound email, Name.com reseller endpoints, and SMTP relay. Authenticate with a <code className="rs-mono">bm_...</code>{" "}
              Bearer token from your dashboard or test live inside Swagger UI.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
              <LinkButton href="/docs/swagger" variant="primary" size="md" icon={<Play size={14} />}>
                Open Interactive Swagger UI
              </LinkButton>
              <a
                href="/api/openapi.json"
                target="_blank"
                rel="noopener noreferrer"
                className="rs-btn rs-btn-secondary"
                style={{ textDecoration: "none" }}
              >
                OpenAPI 3.0.3 JSON
              </a>
              <a
                href="#mcp"
                className="rs-btn rs-btn-secondary"
                style={{ textDecoration: "none" }}
              >
                MCP Server (AI Agents)
              </a>
            </div>
            <div style={{ maxWidth: 520 }}>
              <CopyField label="API Base URL (BAOBAB_MAIL_API_URL)" value={API_BASE} />
            </div>
          </div>
        </Container>
      </section>

      <section style={{ padding: "36px 0 72px" }}>
        <Container fluid>
          <div className="rs-split-aside">
            {/* Endpoint Index */}
            <div className="rs-card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 4 }}>
              <div className="rs-nav-group-label" style={{ paddingTop: 4 }}>
                Quick Reference
              </div>
              {ENDPOINTS.map((ep) => (
                <button
                  key={ep.id}
                  type="button"
                  className="rs-nav-item"
                  aria-current={ep.id === active.id ? "page" : undefined}
                  onClick={() => setSelectedId(ep.id)}
                  style={{ justifyContent: "space-between" }}
                >
                  <span>{ep.title}</span>
                  <Badge tone={ep.method === "POST" ? "info" : "success"}>
                    <span className="rs-mono">{ep.method}</span>
                  </Badge>
                </button>
              ))}
              <div style={{ height: 1, background: "var(--border-subtle)", margin: "10px 4px" }} />
              <LinkButton href="/docs/swagger" variant="secondary" size="sm" icon={<Play size={13} />}>
                All 119 endpoints in Swagger UI
              </LinkButton>
              <LinkButton href="/docs.md" variant="secondary" size="sm">
                Markdown Docs (/docs.md)
              </LinkButton>
              <LinkButton href="/tools/email-html-checker" variant="secondary" size="sm">
                HTML Email Checker
              </LinkButton>
              <LinkButton href="/login?mode=signup" variant="primary" size="sm" icon={<ArrowRight size={13} />} iconPosition="after">
                Get your API key
              </LinkButton>
            </div>

            {/* Active Endpoint Details */}
            <div style={{ gridColumn: "span 2", display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
              <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <Badge tone={active.method === "POST" ? "info" : "success"}>
                    <span className="rs-mono">{active.method}</span>
                  </Badge>
                  <code className="rs-mono" style={{ fontSize: 13.5, color: "var(--text-primary)" }}>
                    {active.path}
                  </code>
                </div>
                <h2 className="rs-h3" style={{ fontSize: 22 }}>
                  {active.title}
                </h2>
                <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14.5 }}>{active.summary}</p>

                <div className="rs-code-window">
                  <div className="rs-code-head">
                    <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      Request payload
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onCopy(`req-${active.id}`, JSON.stringify(active.body, null, 2))}
                    >
                      {copiedId === `req-${active.id}` ? <Check size={13} /> : <Copy size={13} />} Copy
                    </Button>
                  </div>
                  <pre className="rs-code-pre">
                    <code>{JSON.stringify(active.body, null, 2)}</code>
                  </pre>
                </div>

                <div className="rs-code-window">
                  <div className="rs-code-head">
                    <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      200 OK Response
                    </span>
                  </div>
                  <pre className="rs-code-pre">
                    <code>{JSON.stringify(active.response, null, 2)}</code>
                  </pre>
                </div>
              </div>

              {/* Interactive cURL Playground */}
              <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Play size={16} style={{ color: "var(--accent-emerald)" }} />
                  <h2 className="rs-h3">Interactive Request Builder</h2>
                </div>
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
                  Customize the fields below to generate a ready-to-run cURL request for your terminal. Add{" "}
                  <code className="rs-mono">&quot;sandbox&quot;: true</code> (or use a Sandbox API key) to capture safely without sending.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                  <Field label="From">
                    <input className="rs-input" value={playFrom} onChange={(e) => setPlayFrom(e.target.value)} />
                  </Field>
                  <Field label="To">
                    <input className="rs-input" value={playTo} onChange={(e) => setPlayTo(e.target.value)} />
                  </Field>
                  <Field label="Subject">
                    <input className="rs-input" value={playSubject} onChange={(e) => setPlaySubject(e.target.value)} />
                  </Field>
                  <Field label="HTML">
                    <input className="rs-input" value={playHtml} onChange={(e) => setPlayHtml(e.target.value)} />
                  </Field>
                </div>
                <div className="rs-code-window">
                  <div className="rs-code-head">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-secondary)" }}>
                      <Terminal size={13} /> cURL command
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => onCopy("curl-play", liveCurl)}>
                      {copiedId === "curl-play" ? <Check size={13} /> : <Copy size={13} />} Copy cURL
                    </Button>
                  </div>
                  <pre className="rs-code-pre">
                    <code>{liveCurl}</code>
                  </pre>
                </div>
              </div>

              {/* MCP Server Setup Guide */}
              <div id="mcp" className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Terminal size={16} style={{ color: "var(--accent-sky)" }} />
                    <h2 className="rs-h3">MCP Server for AI Agents</h2>
                  </div>
                  <Badge tone="info">MCP v1.2.0 · 18 tools · Streamable HTTP</Badge>
                </div>
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.6 }}>
                  Connect <strong>Cursor</strong>, <strong>Claude Code</strong>, <strong>Windsurf</strong>, or{" "}
                  <strong>Antigravity</strong> directly to{" "}
                  <code className="rs-mono">{`${site.url}/api/mcp`}</code>. Agents can audit email DNS
                  (SPF/DKIM/DMARC/MX) and search domains with zero setup, or pass a{" "}
                  <code className="rs-mono">bm_...</code> Bearer API key to send emails (or capture in Cloud Sandbox Mode),
                  verify domains, manage templates, safely inspect/reply to inbound threads (with{" "}
                  <code className="rs-mono">inbox_id</code> scoping, body truncation, and no-BCC guardrails), track events,
                  inspect automations and segments, and check deliverability metrics.
                </p>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
                  <div className="rs-code-window">
                    <div className="rs-code-head">
                      <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                        Cursor / Windsurf / Antigravity (mcp.json)
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          onCopy(
                            "mcp-json",
                            JSON.stringify(
                              {
                                mcpServers: {
                                  "baobab-mail": {
                                    url: `${site.url}/api/mcp`,
                                    headers: {
                                      Authorization: "Bearer bm_YOUR_API_KEY",
                                    },
                                  },
                                },
                              },
                              null,
                              2
                            )
                          )
                        }
                      >
                        {copiedId === "mcp-json" ? <Check size={13} /> : <Copy size={13} />} Copy JSON
                      </Button>
                    </div>
                    <pre className="rs-code-pre">
                      <code>{JSON.stringify(
                        {
                          mcpServers: {
                            "baobab-mail": {
                              url: `${site.url}/api/mcp`,
                              headers: {
                                Authorization: "Bearer bm_YOUR_API_KEY",
                              },
                            },
                          },
                        },
                        null,
                        2
                      )}</code>
                    </pre>
                  </div>

                  <div className="rs-code-window">
                    <div className="rs-code-head">
                      <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                        Claude Code CLI
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          onCopy(
                            "mcp-claude",
                            `claude mcp add --transport http baobab-mail ${site.url}/api/mcp \\\n  --header "Authorization: Bearer bm_YOUR_API_KEY"`
                          )
                        }
                      >
                        {copiedId === "mcp-claude" ? <Check size={13} /> : <Copy size={13} />} Copy CLI
                      </Button>
                    </div>
                    <pre className="rs-code-pre">
                      <code>{`claude mcp add --transport http baobab-mail ${site.url}/api/mcp \\
  --header "Authorization: Bearer bm_YOUR_API_KEY"`}</code>
                    </pre>
                  </div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {[
                    "check_email_dns (public)",
                    "search_domains (public)",
                    "send_email",
                    "list_emails",
                    "list_domains",
                    "add_domain",
                    "verify_domain",
                    "list_templates",
                    "create_template",
                    "list_inboxes",
                    "list_inbox_messages",
                    "get_inbox_message",
                    "reply_to_inbox_message",
                    "get_metrics",
                    "track_event",
                    "list_automations",
                    "list_segments",
                    "create_segment",
                  ].map((tool) => (
                    <Badge key={tool} tone={tool.includes("(public)") ? "success" : "neutral"}>
                      <span className="rs-mono">{tool}</span>
                    </Badge>
                  ))}
                </div>
              </div>

              {/* Official SDKs */}
              <div id="sdks" className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <h2 className="rs-h3" style={{ margin: 0 }}>Official SDKs (Node.js / TypeScript & Python)</h2>
                    <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--text-secondary)" }}>
                      Zero-dependency clients with typed helpers for emails, domains, templates, inboxes, metrics, and HMAC-SHA256 webhook verification.
                    </p>
                  </div>
                  <Badge tone="info">Zero dependencies</Badge>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
                  <div className="rs-code-window">
                    <div className="rs-code-head">
                      <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                        TypeScript / Node.js — npm i https://baobabmail.dev/sdk/baobabmail-1.1.0.tgz
                      </span>
                    </div>
                    <pre className="rs-code-pre">
                      <code>{`// Install directly from Baobab Mail (zero npm account needed):
// npm install https://baobabmail.dev/sdk/baobabmail-1.1.0.tgz

import { BaobabMail } from "baobabmail";

const mail = new BaobabMail(process.env.BAOBAB_MAIL_API_KEY!);

await mail.emails.send({
  from: "Acme <hello@yourdomain.com>",
  to: "customer@example.com",
  subject: "Welcome to Acme!",
  html: "<h1>Welcome aboard</h1>",
});

// Track events to trigger automations or exit goals
await mail.events.track({
  email: "customer@example.com",
  event_name: "user.signed_up",
  attributes: { first_name: "Tinashe", plan: "free" },
});`}</code>
                    </pre>
                  </div>

                  <div className="rs-code-window">
                    <div className="rs-code-head">
                      <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                        Python 3.9+ — pip install --extra-index-url https://baobabmail.dev/pypi/ baobabmail
                      </span>
                    </div>
                    <pre className="rs-code-pre">
                      <code>{`# Install directly from Baobab Mail (zero PyPI setup needed):
# pip install --extra-index-url https://baobabmail.dev/pypi/ baobabmail
# or: pip install https://baobabmail.dev/sdk/baobabmail-1.1.0-py3-none-any.whl

import os
from baobabmail import BaobabMail

mail = BaobabMail(os.environ["BAOBAB_MAIL_API_KEY"])

mail.emails.send(
    from_email="Acme <hello@yourdomain.com>",
    to="customer@example.com",
    subject="Welcome to Acme!",
    html="<h1>Welcome aboard</h1>",
)

# Track events to trigger automations or exit goals
mail.events.track(
    email="customer@example.com",
    event_name="user.signed_up",
    attributes={"first_name": "Tinashe", "plan": "free"},
)`}</code>
                    </pre>
                  </div>
                </div>
              </div>

              {/* Vercel AI SDK & Agent Safety */}
              <div id="ai-sdk" className="rs-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <h2 className="rs-h3" style={{ margin: 0 }}>Vercel AI SDK Tools &amp; Agent Safety</h2>
                    <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--text-secondary)" }}>
                      Agent-safe tools for sending, Cloud Sandbox capture, and scoped inbound read/reply with <code>inboxId</code> pinning, locked <code>from</code>, bounded body lengths, and no-BCC reply protection.
                    </p>
                  </div>
                  <Badge tone="info">baobabmail-ai-sdk v1.0.0</Badge>
                </div>
                <div className="rs-code-window">
                  <div className="rs-code-head">
                    <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      npm install https://baobabmail.dev/sdk/baobabmail-ai-sdk-1.0.0.tgz ai zod
                    </span>
                  </div>
                  <pre className="rs-code-pre">
                    <code>{`import { baobabMailTools } from "baobabmail-ai-sdk";

const tools = baobabMailTools({
  apiKey: process.env.BAOBAB_MAIL_API_KEY,
  from: "Support <support@yourdomain.com>",
  inboxId: "YOUR_INBOX_UUID",
  sandbox: process.env.NODE_ENV !== "production",
});`}</code>
                  </pre>
                </div>
              </div>

              {/* Lifecycle Automations, Events & Segments REST Reference */}
              <div className="rs-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <h2 className="rs-h3" style={{ margin: 0 }}>Lifecycle Events, Automations &amp; Segments</h2>
                    <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--text-secondary)" }}>
                      Send behavioral events, build multi-step drip workflows with goal exit events, webhooks, and A/B splits, segment audiences dynamically, and read conversion analytics.
                    </p>
                  </div>
                  <Badge tone="neutral">v1.2.0 API &amp; MCP</Badge>
                </div>
                <div className="rs-mono" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 8, fontSize: 12.5, color: "var(--text-secondary)" }}>
                  <div><strong>POST /api/events</strong> — Track event &amp; trigger workflows</div>
                  <div><strong>GET/POST /api/automations</strong> — Manage sequences</div>
                  <div><strong>GET/POST /api/segments</strong> — Dynamic contact rules</div>
                  <div><strong>GET /api/analytics/lifecycle</strong> — Funnels &amp; scores</div>
                </div>
              </div>

              {/* Interactive Live API Playground */}
              <div id="playground">
                <ApiPlayground />
              </div>
            </div>
          </div>
        </Container>
      </section>
    </SiteShell>
  );
}
