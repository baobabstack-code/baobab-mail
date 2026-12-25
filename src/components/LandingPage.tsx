"use client";

import { useState } from "react";
import {
  ArrowRight,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  CreditCard,
  FileCode2,
  Globe,
  Inbox,
  KeyRound,
  Mail,
  Monitor,
  Radio,
  SearchCheck,
  Send,
  ShieldCheck,
  Smartphone,
  Terminal,
  Users,
  Webhook,
} from "lucide-react";
import { SiteShell } from "./ui/SiteChrome";
import { Container, Eyebrow, Section } from "./ui/Layout";
import { AppLink, LinkButton } from "./ui/links";
import { Badge, Button } from "./ui/primitives";
import { copyText } from "./ui/CopyField";
import { useNotify } from "./ui/toast";
import { site } from "@/config/site";
import { HOMEPAGE_FAQS } from "@/data/homepage-faqs";

const API_BASE = `${site.url}/api`;

const SDK_SAMPLES = {
  nodejs: {
    label: "Node.js",
    filename: "send.ts",
    code: `// .env -> BAOBAB_MAIL_API_URL="${API_BASE}"
const res = await fetch(\`\${process.env.BAOBAB_MAIL_API_URL}/emails\`, {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.BAOBAB_MAIL_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    from: "Acme <onboarding@yourdomain.com>",
    to: ["delivered@baobabmail.dev"],
    subject: "Welcome to Baobab Mail",
    html: "<strong>It works!</strong>",
  }),
});
const data = await res.json();`,
  },
  nextjs: {
    label: "Next.js",
    filename: "app/api/send/route.ts",
    code: `// .env.local -> BAOBAB_MAIL_API_URL="${API_BASE}"
import { NextResponse } from "next/server";

export async function POST() {
  const res = await fetch(\`\${process.env.BAOBAB_MAIL_API_URL}/emails\`, {
    method: "POST",
    headers: {
      Authorization: \`Bearer \${process.env.BAOBAB_MAIL_API_KEY}\`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "hello@yourdomain.com",
      to: ["customer@example.com"],
      subject: "Your receipt is ready",
      html: "<p>Thanks for upgrading to Pro.</p>",
    }),
  });
  return NextResponse.json(await res.json());
}`,
  },
  python: {
    label: "Python",
    filename: "send.py",
    code: `import os
import requests

# BAOBAB_MAIL_API_URL="${API_BASE}"
response = requests.post(
    f"{os.environ['BAOBAB_MAIL_API_URL']}/emails",
    headers={"Authorization": f"Bearer {os.environ['BAOBAB_MAIL_API_KEY']}"},
    json={
        "from": "hello@yourdomain.com",
        "to": ["customer@example.com"],
        "subject": "Welcome aboard",
        "html": "<strong>It works!</strong>",
    },
)
print(response.json())`,
  },
  mcp: {
    label: "MCP (AI Agents)",
    filename: "mcp-config.json",
    code: `{
  "mcpServers": {
    "baobab-mail": {
      "url": "${API_BASE}/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_BAOBAB_MAIL_API_KEY"
      }
    }
  }
}`,
  },
  go: {
    label: "Go",
    filename: "main.go",
    code: `// Set BAOBAB_MAIL_API_URL="${API_BASE}"
package main

import (
    "bytes"
    "net/http"
    "os"
)

func main() {
    body := []byte(\`{"from":"hello@yourdomain.com","to":["user@example.com"],"subject":"Hello","html":"<b>It works!</b>"}\`)
    req, _ := http.NewRequest("POST", os.Getenv("BAOBAB_MAIL_API_URL")+"/emails", bytes.NewBuffer(body))
    req.Header.Set("Authorization", "Bearer "+os.Getenv("BAOBAB_MAIL_API_KEY"))
    req.Header.Set("Content-Type", "application/json")
    http.DefaultClient.Do(req)
}`,
  },
  php: {
    label: "PHP",
    filename: "send.php",
    code: `<?php
// BAOBAB_MAIL_API_URL="${API_BASE}"
$ch = curl_init(getenv('BAOBAB_MAIL_API_URL') . '/emails');
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    'Authorization: Bearer ' . getenv('BAOBAB_MAIL_API_KEY'),
    'Content-Type: application/json',
  ],
  CURLOPT_POSTFIELDS => json_encode([
    'from' => 'hello@yourdomain.com',
    'to' => ['customer@example.com'],
    'subject' => 'Welcome aboard',
    'html' => '<strong>It works!</strong>',
  ]),
]);
echo curl_exec($ch);`,
  },
  ruby: {
    label: "Ruby",
    filename: "send.rb",
    code: `require "net/http"
require "json"

# BAOBAB_MAIL_API_URL="${API_BASE}"
uri = URI("#{ENV['BAOBAB_MAIL_API_URL']}/emails")
req = Net::HTTP::Post.new(uri)
req["Authorization"] = "Bearer #{ENV['BAOBAB_MAIL_API_KEY']}"
req["Content-Type"] = "application/json"
req.body = {
  from: "hello@yourdomain.com",
  to: ["customer@example.com"],
  subject: "Welcome aboard",
  html: "<strong>It works!</strong>",
}.to_json
Net::HTTP.start(uri.hostname, uri.port, use_ssl: true) { |h| h.request(req) }`,
  },
  rust: {
    label: "Rust",
    filename: "main.rs",
    code: `// BAOBAB_MAIL_API_URL="${API_BASE}"
let client = reqwest::Client::new();
let res = client
    .post(format!("{}/emails", std::env::var("BAOBAB_MAIL_API_URL")?))
    .bearer_auth(std::env::var("BAOBAB_MAIL_API_KEY")?)
    .json(&serde_json::json!({
        "from": "hello@yourdomain.com",
        "to": ["customer@example.com"],
        "subject": "Welcome aboard",
        "html": "<strong>It works!</strong>"
    }))
    .send()
    .await?;`,
  },
  curl: {
    label: "REST",
    filename: "terminal",
    code: `# BAOBAB_MAIL_API_URL="${API_BASE}"
curl -X POST "${API_BASE}/emails" \\
  -H "Authorization: Bearer $BAOBAB_MAIL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "hello@yourdomain.com",
    "to": ["customer@example.com"],
    "subject": "Welcome aboard",
    "html": "<strong>It works!</strong>"
  }'`,
  },
} as const;

type SdkKey = keyof typeof SDK_SAMPLES;

const TEST_SCENARIOS = [
  {
    address: "delivered@baobabmail.dev",
    event: "email.delivered",
    status: "delivered",
    tone: "success" as const,
    latency: "142ms",
    detail: "250 2.0.0 OK — Message accepted and delivered to recipient mailbox.",
  },
  {
    address: "bounced@baobabmail.dev",
    event: "email.bounced",
    status: "bounced",
    tone: "danger" as const,
    latency: "218ms",
    detail: "550 5.1.1 Hard bounce — Recipient mailbox does not exist.",
  },
  {
    address: "complained@baobabmail.dev",
    event: "email.complained",
    status: "complained",
    tone: "warning" as const,
    latency: "189ms",
    detail: "Feedback loop report — Recipient marked message as spam.",
  },
] as const;

const FEATURES = [
  {
    icon: <Code2 size={18} />,
    title: "Developer Email API, SDKs & SMTP",
    description:
      "Send single, batch, or scheduled emails with idempotency keys via our REST API, SMTP relay, or official zero-dependency JS/TS & Python SDKs.",
  },
  {
    icon: <Inbox size={18} />,
    title: "Custom Domain Inboxes & Email Apps",
    description:
      "Create hello@yourdomain.com mailboxes, receive and reply in webmail, set auto-forwarding, or connect Gmail, Apple Mail, Outlook & Thunderbird.",
  },
  {
    icon: <Radio size={18} />,
    title: "Email Campaigns Studio",
    description:
      "Design newsletters and product launches with live Desktop/Mobile preview, test sends, scheduled launches, and open/click funnel analytics.",
  },
  {
    icon: <Globe size={18} />,
    title: "African & Global Domain Storefront",
    description:
      "Register .co.za, .com, .io, .dev, .ai, .app, and 70+ TLDs with instant automated SPF, 2048-bit DKIM, and DMARC provisioning.",
  },
  {
    icon: <FileCode2 size={18} />,
    title: "AI-Powered Branded Templates",
    description:
      "Auto-extract your website colors and logo to generate reusable HTML templates with {{variable}} substitution, fallbacks, and live preview.",
  },
  {
    icon: <Bot size={18} />,
    title: "Built-In MCP Server for AI Agents",
    description:
      "Connect Cursor, Claude, or your own AI workflows directly to https://baobabmail.dev/api/mcp to send mail, verify DNS, and manage templates.",
  },
  {
    icon: <Users size={18} />,
    title: "Audiences, CSV Import & Unsubscribes",
    description:
      "Organize subscribers into audiences, bulk-import CSV lists, enforce automatic bounce/complaint suppressions, and inject RFC 8058 one-click unsubscribe.",
  },
  {
    icon: <Webhook size={18} />,
    title: "Open/Click Tracking & Signed Webhooks",
    description:
      "Track real-time opens, clicks, bounces, and deliveries with HMAC-SHA256 signed webhooks, full API request logs, and reputation guardrails.",
  },
  {
    icon: <CreditCard size={18} />,
    title: "Local & Global Billing Built In",
    description:
      "Start free forever, or upgrade directly in-app via EcoCash, InnBucks, O'mari, Visa, Mastercard, or Zimswitch with instant emailed invoices.",
  },
];

const PLAN_HIGHLIGHTS = [
  { feature: "Generous Free Tier", detail: "3,500 emails/mo (150/day), 5 domains, 5 custom inboxes, 1,000 contacts — $0/mo" },
  { feature: "API, SDKs, SMTP & MCP", detail: "OpenAPI 3.0.3 REST API, SMTP relay, JS/TS & Python SDKs, Interactive Playground, and MCP Server" },
  { feature: "Custom Inboxes & Apps", detail: "Two-way domain webmail, auto-forwarding, auto-reply, plus 3-step Gmail/Apple Mail/Outlook setup" },
  { feature: "Campaigns & Audiences", detail: "Live preview composer, test sends, scheduled launches, CSV import, and open/click funnel analytics" },
  { feature: "Domains & DNS", detail: "Register 75+ global & African TLDs (.co.za, .com, .io, .dev, .ai) with automated SPF, DKIM & DMARC" },
  { feature: "Security & Deliverability", detail: "Custom MAIL FROM, enforced TLS, reputation circuit breakers, GitHub/Google OAuth & Team Invites" },
  { feature: "Flexible Payments", detail: "Pay in-app via EcoCash, InnBucks, O'mari, Visa, Mastercard & Zimswitch — Pro $15/mo, Scale $49/mo" },
];

function HeroVisual() {
  return (
    <div className="rs-cube-stage" aria-hidden="true" style={{ padding: 0 }}>
      <div className="rs-cube-glow" />
      <div
        style={{
          position: "relative",
          zIndex: 1,
          width: "100%",
          maxWidth: 480,
          borderRadius: 18,
          overflow: "hidden",
          border: "1px solid var(--border-default)",
          boxShadow: "0 30px 70px rgba(0,0,0,0.45)",
          background: "#09090b",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/baobab-hero-visual.jpg"
          alt=""
          width={1280}
          height={720}
          style={{ width: "100%", height: "auto", display: "block", objectFit: "cover" }}
        />
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 12,
          right: 8,
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 14px",
          borderRadius: 12,
          background: "var(--bg-modal)",
          border: "1px solid var(--border-default)",
          backdropFilter: "blur(12px)",
          boxShadow: "var(--shadow-card)",
          zIndex: 2,
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: 999,
            background: "var(--accent-emerald)",
            boxShadow: "0 0 10px var(--accent-emerald)",
          }}
        />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 12, fontWeight: 500, color: "var(--text-primary)" }}>email.delivered</span>
          <span className="rs-mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
            250 OK · 142ms · TLS 1.3
          </span>
        </div>
      </div>
    </div>
  );
}

function SdkShowcase() {
  const notify = useNotify();
  const [lang, setLang] = useState<SdkKey>("nodejs");
  const [copied, setCopied] = useState(false);
  const sample = SDK_SAMPLES[lang];

  const onCopy = async () => {
    if (await copyText(sample.code)) {
      setCopied(true);
      notify.success("Copied to clipboard");
      setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div className="rs-code-window">
      <div className="rs-code-head">
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }} role="tablist" aria-label="SDK languages">
          {(Object.keys(SDK_SAMPLES) as SdkKey[]).map((key) => {
            const active = key === lang;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setLang(key);
                  setCopied(false);
                }}
                style={{
                  padding: "6px 11px",
                  borderRadius: 7,
                  border: "1px solid",
                  borderColor: active ? "var(--border-default)" : "transparent",
                  background: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  fontSize: 12.5,
                  fontWeight: active ? 500 : 400,
                  cursor: "pointer",
                }}
              >
                {SDK_SAMPLES[key].label}
              </button>
            );
          })}
        </div>
        <Button variant="ghost" size="sm" aria-label="Copy code" onClick={onCopy}>
          {copied ? <Check size={14} style={{ color: "var(--accent-emerald)" }} /> : <Copy size={14} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>
      <div
        style={{
          padding: "8px 20px",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 11.5,
          color: "var(--text-muted)",
        }}
      >
        <span className="rs-mono">{sample.filename}</span>
        <span>Standard HTTPS REST endpoint</span>
      </div>
      <pre className="rs-code-pre" tabIndex={0} aria-label={`${sample.label} example`}>
        <code>{sample.code}</code>
      </pre>
    </div>
  );
}

function InteractiveTemplatePreview() {
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [recipientName, setRecipientName] = useState("Tariro");
  const [companyName, setCompanyName] = useState("Baobab Stack");

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
        gap: 20,
        alignItems: "stretch",
      }}
    >
      <div className="rs-code-window" style={{ display: "flex", flexDirection: "column" }}>
        <div className="rs-code-head">
          <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            welcome-template.html
          </span>
          <Badge tone="info">Variables</Badge>
        </div>
        <pre className="rs-code-pre" style={{ flex: 1 }}>
          <code>{`<h1>Welcome to {{company}}, {{first_name}}</h1>
<p>
  Your sending domain is verified and ready.
  Create your first API key or launch a broadcast
  straight from the dashboard.
</p>
<a href="https://baobabmail.dev">
  Open Dashboard →
</a>`}</code>
        </pre>
        <div
          style={{
            padding: 14,
            borderTop: "1px solid var(--border-subtle)",
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 10,
            background: "var(--bg-subtle)",
          }}
        >
          <label className="rs-field">
            <span className="rs-label rs-mono" style={{ fontSize: 11 }}>
              {"{{first_name}}"}
            </span>
            <input
              className="rs-input"
              style={{ height: 32, fontSize: 12.5 }}
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
            />
          </label>
          <label className="rs-field">
            <span className="rs-label rs-mono" style={{ fontSize: 11 }}>
              {"{{company}}"}
            </span>
            <input
              className="rs-input"
              style={{ height: 32, fontSize: 12.5 }}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
          </label>
        </div>
      </div>

      <div className="rs-code-window" style={{ display: "flex", flexDirection: "column" }}>
        <div className="rs-code-head">
          <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>Live rendered preview</span>
          <div className="rs-segmented">
            <button
              type="button"
              className="rs-seg-btn"
              aria-pressed={viewport === "desktop"}
              onClick={() => setViewport("desktop")}
            >
              <Monitor size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Desktop
            </button>
            <button
              type="button"
              className="rs-seg-btn"
              aria-pressed={viewport === "mobile"}
              onClick={() => setViewport("mobile")}
            >
              <Smartphone size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Mobile
            </button>
          </div>
        </div>
        <div
          style={{
            flex: 1,
            padding: 24,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            background: "var(--bg-code-inset)",
          }}
        >
          <div
            style={{
              width: viewport === "mobile" ? 280 : "100%",
              maxWidth: 440,
              background: "#ffffff",
              color: "#111113",
              borderRadius: 12,
              padding: 24,
              border: "1px solid var(--border-subtle)",
              transition: "width 200ms ease",
              boxShadow: "0 18px 48px rgba(0,0,0,0.18)",
            }}
          >
            <div style={{ fontSize: 11, color: "#71717a", marginBottom: 12 }}>
              From: {companyName || "Baobab Mail"} &lt;hello@yourdomain.com&gt;
            </div>
            <h3 style={{ margin: "0 0 10px", fontSize: 19, fontWeight: 700, letterSpacing: "-0.02em", color: "#09090b" }}>
              Welcome to {companyName || "Baobab Stack"}, {recipientName || "there"}
            </h3>
            <p style={{ margin: "0 0 18px", fontSize: 13.5, lineHeight: 1.6, color: "#3f3f46" }}>
              Your sending domain is verified and ready. Create your first API key or launch a broadcast straight from
              the dashboard.
            </p>
            <span
              style={{
                display: "inline-block",
                padding: "9px 16px",
                borderRadius: 8,
                background: "#09090b",
                color: "#ffffff",
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              Open Dashboard →
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const scenario = TEST_SCENARIOS[scenarioIdx];

  return (
    <SiteShell>
      {/* Hero */}
      <section className="rs-hero" aria-labelledby="hero-title">
        <Container>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
              gap: 48,
              alignItems: "center",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <Badge tone="neutral">Developer Email API, SDKs &amp; MCP</Badge>
                <Badge tone="success" dot>
                  Inboxes · Campaigns · African &amp; Global Domains
                </Badge>
              </div>
              <h1 id="hero-title" className="rs-h1">
                Email for developers.
                <br />
                <span style={{ color: "var(--text-secondary)" }}>Transactional email, your domain.</span>
              </h1>
              <p className="rs-lead" style={{ maxWidth: 560 }}>
                Transactional email API, custom domain inboxes, campaigns, and 76 ICANN domains in one workspace.
                Built for developers and African &amp; global teams — with native MCP for AI agents and EcoCash,
                InnBucks, Visa &amp; Mastercard billing.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                  <LinkButton href="/login?mode=signup" variant="primary" size="lg" icon={<ArrowRight size={16} />} iconPosition="after">
                    Start sending free — 3,500/mo
                  </LinkButton>
                  <LinkButton href="/pricing" variant="secondary" size="lg">
                    See pricing
                  </LinkButton>
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>
                  No credit card required · Verify a domain in under 2 minutes
                </p>
              </div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "10px 20px",
                  fontSize: 13,
                  color: "var(--text-muted)",
                  paddingTop: 4,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <CheckCircle2 size={14} style={{ color: "var(--accent-emerald)" }} /> Free 3,500 emails/mo · 5 domains &amp; 5 inboxes
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <CheckCircle2 size={14} style={{ color: "var(--accent-emerald)" }} /> REST API, JS/Python SDKs, SMTP &amp; MCP
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <CheckCircle2 size={14} style={{ color: "var(--accent-emerald)" }} /> EcoCash, InnBucks, Visa, Mastercard &amp; Zimswitch
                </span>
              </div>
            </div>

            <HeroVisual />
          </div>
        </Container>
      </section>

      {/* Integrate this morning */}
      <Section id="integrate" alt>
        <div style={{ maxWidth: 680, margin: "0 auto 40px", textAlign: "center" }}>
          <Eyebrow>
            <Terminal size={13} /> Integrate this morning
          </Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            A simple, elegant interface so you can start sending in minutes
          </h2>
          <p style={{ margin: "12px 0 0", color: "var(--text-secondary)", fontSize: 15.5 }}>
            Point your backend or AI agent at {site.name} with a single Bearer API key. Native HTTPS REST, zero-dependency
            JS/TS &amp; Python SDKs, SMTP relay, and MCP work out of the box.
          </p>
        </div>
        <div style={{ maxWidth: 880, margin: "0 auto" }}>
          <SdkShowcase />
          <p style={{ textAlign: "center", marginTop: 18, fontSize: 13.5, color: "var(--text-muted)" }}>
            Want to test live?{" "}
            <AppLink href="/docs#playground">Open the Interactive API Playground</AppLink>,{" "}
            <AppLink href="/docs#sdks">install our JS/Python SDKs</AppLink>, or{" "}
            <AppLink href="/docs/swagger">explore Swagger UI</AppLink>.
          </p>
        </div>
      </Section>

      {/* First-class Developer Experience: Test Mode + Modular Webhooks */}
      <Section>
        <div style={{ maxWidth: 680, margin: "0 auto 44px", textAlign: "center" }}>
          <Eyebrow>First-class developer experience</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            Built for teams who obsess over deliverability
          </h2>
          <p style={{ margin: "12px 0 0", color: "var(--text-secondary)", fontSize: 15.5 }}>
            Inspect every HTTP request and response, simulate delivery states, and react to signed webhook events in real time.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
            gap: 20,
          }}
        >
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: "var(--bg-hover)",
                    border: "1px solid var(--border-subtle)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--text-primary)",
                  }}
                >
                  <Send size={16} />
                </span>
                <h3 className="rs-h3">Test Mode & Email Inspector</h3>
              </div>
              <Badge tone={scenario.tone} dot>
                {scenario.status}
              </Badge>
            </div>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
              Simulate deliveries, bounces, and complaints without risking your sender reputation. Preview HTML, plain text, headers, and timelines.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {TEST_SCENARIOS.map((sc, idx) => (
                <button
                  key={sc.address}
                  type="button"
                  className="rs-btn rs-btn-sm"
                  style={{
                    background: idx === scenarioIdx ? "var(--bg-active)" : "var(--bg-subtle)",
                    borderColor: idx === scenarioIdx ? "var(--border-strong)" : "var(--border-subtle)",
                    color: idx === scenarioIdx ? "var(--text-primary)" : "var(--text-secondary)",
                    fontFamily: "var(--font-mono)",
                    fontSize: 11.5,
                  }}
                  onClick={() => setScenarioIdx(idx)}
                >
                  {sc.address}
                </button>
              ))}
            </div>
            <div
              className="rs-mono"
              style={{
                padding: 14,
                borderRadius: 10,
                background: "var(--bg-code-inset)",
                border: "1px solid var(--border-subtle)",
                fontSize: 12,
                lineHeight: 1.65,
                color: "var(--text-secondary)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ color: "var(--text-primary)" }}>{scenario.event}</span>
                <span style={{ color: "var(--text-muted)" }}>{scenario.latency}</span>
              </div>
              <div>{scenario.detail}</div>
            </div>
          </div>

          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: "var(--bg-hover)",
                    border: "1px solid var(--border-subtle)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--text-primary)",
                  }}
                >
                  <Webhook size={16} />
                </span>
                <h3 className="rs-h3">Modular Outbound Webhooks</h3>
              </div>
              <Badge tone="info">HMAC-SHA256</Badge>
            </div>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
              Subscribe your endpoints to real-time email and contact events with Svix-compatible cryptographic signatures and full delivery logs.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[
                { ev: "email.sent", code: "200 OK", ms: "84ms", tone: "info" as const },
                { ev: "email.delivered", code: "200 OK", ms: "112ms", tone: "success" as const },
                { ev: "email.opened", code: "200 OK", ms: "96ms", tone: "info" as const },
                { ev: "contact.created", code: "200 OK", ms: "71ms", tone: "success" as const },
              ].map((row) => (
                <div
                  key={row.ev}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "8px 12px",
                    borderRadius: 8,
                    background: "var(--bg-code-inset)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: 12.5,
                  }}
                >
                  <span className="rs-mono" style={{ color: "var(--text-primary)" }}>
                    {row.ev}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="rs-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      {row.ms}
                    </span>
                    <Badge tone={row.tone}>{row.code}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Section>

      {/* Interactive Templates & Campaigns Preview */}
      <Section alt>
        <div style={{ maxWidth: 680, margin: "0 auto 40px", textAlign: "center" }}>
          <Eyebrow>Templates &amp; Campaigns</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            Build templates once, personalize for every recipient
          </h2>
          <p style={{ margin: "12px 0 0", color: "var(--text-secondary)", fontSize: 15.5 }}>
            Preview variables live across desktop and mobile viewports, send test emails, and schedule Audience campaigns with open &amp; click analytics.
          </p>
        </div>
        <InteractiveTemplatePreview />
      </Section>

      {/* Features Grid */}
      <Section id="features">
        <div style={{ maxWidth: 680, margin: "0 auto 44px", textAlign: "center" }}>
          <Eyebrow>Features</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            Everything you need to send, receive, and grow with email
          </h2>
          <p style={{ margin: "12px 0 0", color: "var(--text-secondary)", fontSize: 15.5 }}>
            Managed email infrastructure, custom inboxes, scheduled campaigns, African &amp; global domains, and AI-ready tooling in one platform.
          </p>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            gap: 16,
          }}
        >
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="rs-card rs-card-pad"
              style={{ display: "flex", flexDirection: "column", gap: 12 }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: "var(--bg-hover)",
                  border: "1px solid var(--border-subtle)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-primary)",
                }}
              >
                {f.icon}
              </div>
              <h3 className="rs-h3">{f.title}</h3>
              <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>{f.description}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Platform Summary */}
      <Section id="platform" alt narrow>
        <div style={{ maxWidth: 640, margin: "0 auto 36px", textAlign: "center" }}>
          <Eyebrow>Platform</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            Everything included in every workspace
          </h2>
          <p style={{ margin: "12px 0 0", color: "var(--text-secondary)", fontSize: 15 }}>
            No add-on paywalls for webhooks, custom inboxes, templates, campaigns, or open/click tracking.
          </p>
        </div>
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label={`${site.name} capabilities`}>
              <thead>
                <tr>
                  <th>Capability</th>
                  <th>Included with {site.name}</th>
                </tr>
              </thead>
              <tbody>
                {PLAN_HIGHLIGHTS.map((row) => (
                  <tr key={row.feature}>
                    <td style={{ fontWeight: 500, color: "var(--text-primary)", whiteSpace: "nowrap" }}>{row.feature}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{row.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p style={{ textAlign: "center", marginTop: 16, fontSize: 13, color: "var(--text-muted)" }}>
          Ready to scale? <AppLink href="/pricing">Explore plans and volume pricing</AppLink> or review our{" "}
          <AppLink href="/security">Security &amp; Deliverability architecture</AppLink>.
        </p>
      </Section>

      {/* Free DNS Tool + African & Global Domain Storefront */}
      <Section id="tools" narrow>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            className="rs-card rs-card-pad"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 20,
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 14, flex: "1 1 320px" }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 10,
                  background: "var(--bg-hover)",
                  border: "1px solid var(--border-subtle)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  color: "var(--text-primary)",
                }}
              >
                <Globe size={20} />
              </div>
              <div>
                <Eyebrow>Domain Storefront</Eyebrow>
                <h2 className="rs-h3" style={{ marginTop: 4 }}>
                  African &amp; Global Domains — Email-Ready in Minutes
                </h2>
                <p style={{ margin: "6px 0 0", color: "var(--text-secondary)", fontSize: 13.5 }}>
                  Search and register <code className="rs-mono">.co.za</code>, <code className="rs-mono">.com</code>,{" "}
                  <code className="rs-mono">.io</code>, <code className="rs-mono">.dev</code>,{" "}
                  <code className="rs-mono">.ai</code>, and <code className="rs-mono">.app</code> domains with
                  EcoCash, InnBucks, Visa, or Mastercard — auto-configured for SPF, DKIM &amp; DMARC.
                </p>
              </div>
            </div>
            <LinkButton href="/domains" variant="primary">
              Browse domains →
            </LinkButton>
          </div>

          <div
            className="rs-card rs-card-pad"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 20,
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 14, flex: "1 1 320px" }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 10,
                  background: "var(--bg-hover)",
                  border: "1px solid var(--border-subtle)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  color: "var(--text-primary)",
                }}
              >
                <SearchCheck size={20} />
              </div>
              <div>
                <Eyebrow>Free Tool</Eyebrow>
                <h2 className="rs-h3" style={{ marginTop: 4 }}>
                  Email DNS Readiness Checker
                </h2>
                <p style={{ margin: "6px 0 0", color: "var(--text-secondary)", fontSize: 13.5 }}>
                  Verify SPF, DKIM, DMARC, and MX records for any sending domain before your first production send.
                </p>
              </div>
            </div>
            <LinkButton href="/tools/email-dns-checker" variant="secondary">
              Check a domain →
            </LinkButton>
          </div>
        </div>
      </Section>

      {/* FAQ — matches FAQPage JSON-LD schema emitted by src/app/page.tsx */}
      <Section id="faq" alt>
        <div style={{ maxWidth: 680, margin: "0 auto 36px", textAlign: "center" }}>
          <Eyebrow>FAQ</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            Common questions
          </h2>
          <p style={{ margin: "10px 0 0", color: "var(--text-secondary)", fontSize: 15 }}>
            Straight answers on pricing, payments, custom inboxes, MCP, and domains.
          </p>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: 16,
            maxWidth: 960,
            margin: "0 auto",
          }}
        >
          {HOMEPAGE_FAQS.map((item) => (
            <details
              key={item.q}
              className="rs-card"
              open
              style={{
                padding: "18px 20px",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <summary
                style={{
                  fontWeight: 600,
                  fontSize: 14.5,
                  color: "var(--text-primary)",
                  cursor: "pointer",
                  listStyle: "none",
                }}
              >
                {item.q}
              </summary>
              <p
                style={{
                  margin: "8px 0 0",
                  fontSize: 13.5,
                  lineHeight: 1.6,
                  color: "var(--text-secondary)",
                }}
              >
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </Section>

      {/* Final CTA */}
      <section
        style={{
          padding: "88px 0",
          borderTop: "1px solid var(--border-subtle)",
          background: "var(--bg-hero)",
        }}
        aria-labelledby="cta-title"
      >
        <Container narrow>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 18 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: "var(--bg-hover)",
                border: "1px solid var(--border-default)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--text-primary)",
              }}
            >
              <Mail size={20} />
            </div>
            <h2 id="cta-title" className="rs-h2">
              Send your first email in 5 minutes — free up to 3,500/mo.
            </h2>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 15.5, maxWidth: 560 }}>
              Start free with 3,500 emails/month, 5 domains, and 5 custom inboxes. Compare plans on our{" "}
              <AppLink href="/pricing#compare">pricing page</AppLink>, review{" "}
              <AppLink href="/security">security</AppLink>, or talk to the {site.company} team about enterprise volume.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 12, marginTop: 4 }}>
              <LinkButton href="/login?mode=signup" variant="primary" size="lg" icon={<KeyRound size={15} />}>
                Create free account
              </LinkButton>
              <LinkButton href={`mailto:${site.salesEmail}`} variant="secondary" size="lg" icon={<Building2 size={15} />}>
                Contact Sales
              </LinkButton>
            </div>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 16,
                marginTop: 6,
                fontSize: 13,
                color: "var(--text-secondary)",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <ShieldCheck size={14} style={{ color: "var(--accent-emerald)" }} />
                <AppLink href="/security">Security</AppLink>
              </span>
              <span>·</span>
              <span>
                Sales:{" "}
                <a href={`mailto:${site.salesEmail}`} style={{ color: "var(--text-primary)", textDecoration: "none" }}>
                  {site.salesEmail}
                </a>
              </span>
              <span>·</span>
              <span>
                Support:{" "}
                <a href={`mailto:${site.supportEmail}`} style={{ color: "var(--text-primary)", textDecoration: "none" }}>
                  {site.supportEmail}
                </a>
              </span>
            </div>
          </div>
        </Container>
      </section>
    </SiteShell>
  );
}
