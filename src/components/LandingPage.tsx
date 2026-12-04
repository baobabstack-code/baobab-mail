"use client";

import { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  FileCode2,
  Globe,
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

const API_BASE = `${site.url}/api`;

const SDK_SAMPLES = {
  nodejs: {
    label: "Node.js",
    filename: "send.ts",
    code: `// .env -> RESEND_BASE_URL="${API_BASE}"
import { Resend } from "resend";

const resend = new Resend(process.env.BAOBAB_MAIL_API_KEY);

const { data, error } = await resend.emails.send({
  from: "Acme <onboarding@yourdomain.com>",
  to: ["delivered@resend.dev"],
  subject: "Welcome to Baobab Mail",
  html: "<strong>It works!</strong>",
});`,
  },
  nextjs: {
    label: "Next.js",
    filename: "app/api/send/route.ts",
    code: `// .env.local -> RESEND_BASE_URL="${API_BASE}"
import { Resend } from "resend";
import { NextResponse } from "next/server";

const resend = new Resend(process.env.BAOBAB_MAIL_API_KEY);

export async function POST() {
  const data = await resend.emails.send({
    from: "hello@yourdomain.com",
    to: ["customer@example.com"],
    subject: "Your receipt is ready",
    html: "<p>Thanks for upgrading to Pro.</p>",
  });
  return NextResponse.json(data);
}`,
  },
  python: {
    label: "Python",
    filename: "send.py",
    code: `import os
import requests

# RESEND_BASE_URL="${API_BASE}"
response = requests.post(
    f"{os.environ['RESEND_BASE_URL']}/emails",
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
  go: {
    label: "Go",
    filename: "main.go",
    code: `// Set RESEND_BASE_URL="${API_BASE}"
package main

import (
    "bytes"
    "net/http"
    "os"
)

func main() {
    body := []byte(\`{"from":"hello@yourdomain.com","to":["user@example.com"],"subject":"Hello","html":"<b>It works!</b>"}\`)
    req, _ := http.NewRequest("POST", os.Getenv("RESEND_BASE_URL")+"/emails", bytes.NewBuffer(body))
    req.Header.Set("Authorization", "Bearer "+os.Getenv("BAOBAB_MAIL_API_KEY"))
    req.Header.Set("Content-Type", "application/json")
    http.DefaultClient.Do(req)
}`,
  },
  php: {
    label: "PHP",
    filename: "send.php",
    code: `<?php
// RESEND_BASE_URL="${API_BASE}"
$ch = curl_init(getenv('RESEND_BASE_URL') . '/emails');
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

# RESEND_BASE_URL="${API_BASE}"
uri = URI("#{ENV['RESEND_BASE_URL']}/emails")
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
    code: `// RESEND_BASE_URL="${API_BASE}"
let client = reqwest::Client::new();
let res = client
    .post(format!("{}/emails", std::env::var("RESEND_BASE_URL")?))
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
    code: `# RESEND_BASE_URL="${API_BASE}"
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
    address: "delivered@resend.dev",
    event: "email.delivered",
    status: "delivered",
    tone: "success" as const,
    latency: "142ms",
    detail: "250 2.0.0 OK — Message accepted and delivered to recipient mailbox.",
  },
  {
    address: "bounced@resend.dev",
    event: "email.bounced",
    status: "bounced",
    tone: "danger" as const,
    latency: "218ms",
    detail: "550 5.1.1 Hard bounce — Recipient mailbox does not exist.",
  },
  {
    address: "complained@resend.dev",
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
    title: "Drop-in Resend-compatible API",
    description:
      "Send single, batch, or scheduled emails with idempotency keys using the official Resend SDK or REST API.",
  },
  {
    icon: <Radio size={18} />,
    title: "Broadcasts & Campaigns",
    description:
      "Compose rich HTML newsletters and product announcements, preview them live, and send to any Audience.",
  },
  {
    icon: <FileCode2 size={18} />,
    title: "Reusable Templates",
    description:
      "Author versioned email templates with {{variable}} substitution, fallback values, and instant preview.",
  },
  {
    icon: <Users size={18} />,
    title: "Audiences & Contacts",
    description:
      "Organize subscribers into audiences, manage unsubscribe states, import CSVs, and sync contacts via API.",
  },
  {
    icon: <Globe size={18} />,
    title: "Automated Domain DNS",
    description:
      "Generate SPF, DKIM, and DMARC records for Brevo or Amazon SES, with optional DigitalOcean automation.",
  },
  {
    icon: <Webhook size={18} />,
    title: "Signed Webhooks & Metrics",
    description:
      "Receive HMAC-signed real-time delivery events, inspect full API request logs, and track deliverability metrics.",
  },
];

const PROVIDERS = [
  {
    name: "Brevo",
    badge: "Free tier · No card",
    tone: "success" as const,
    summary:
      "The fastest way to ship. Start on Brevo's free tier (~300 emails/day) with just an API key and zero AWS setup.",
    points: ["Free tier to launch immediately", "Single API-key configuration", "Real-time delivery webhooks"],
  },
  {
    name: "Amazon SES",
    badge: "Built for scale",
    tone: "info" as const,
    summary:
      "Pay-as-you-go sending on AWS infrastructure (~$0.10 per 1,000 emails) with per-domain SMTP and DKIM automation.",
    points: ["Ultra-low per-email cost at scale", "Bounce & complaint SNS webhooks", "Production readiness guide & helper"],
  },
];

const COMPARISON = [
  { feature: "API & SDK", ours: "100% Resend-compatible", theirs: "Proprietary lock-in" },
  { feature: "Platform features", ours: "Emails, Broadcasts, Templates, Audiences, Webhooks", theirs: "Often billed as separate add-ons" },
  { feature: "Sending provider", ours: "Your choice: Brevo or Amazon SES", theirs: "Fixed by the vendor" },
  { feature: "Domain authentication", ours: "Auto-generated SPF, DKIM & DMARC", theirs: "Varies by plan" },
  { feature: "Cost at scale", ours: "Direct provider rates", theirs: "High per-email markup" },
];

function HeroVisual() {
  return (
    <div className="rs-cube-stage" aria-hidden="true">
      <div className="rs-cube-glow" />
      <svg
        viewBox="0 0 360 320"
        width="340"
        height="300"
        fill="none"
        style={{ position: "relative", zIndex: 1, filter: "drop-shadow(0 30px 60px rgba(0,0,0,0.9))" }}
      >
        <defs>
          <linearGradient id="cubeTop" x1="180" y1="24" x2="180" y2="155" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2a2a30" />
            <stop offset="100%" stopColor="#121215" />
          </linearGradient>
          <linearGradient id="cubeLeft" x1="64" y1="90" x2="180" y2="275" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#18181b" />
            <stop offset="100%" stopColor="#070709" />
          </linearGradient>
          <linearGradient id="cubeRight" x1="296" y1="90" x2="180" y2="275" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#111114" />
            <stop offset="100%" stopColor="#040405" />
          </linearGradient>
          <linearGradient id="edgeShine" x1="64" y1="30" x2="296" y2="260" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(255,255,255,0.45)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.12)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.03)" />
          </linearGradient>
        </defs>

        {/* Outer Isometric Glass Cube */}
        <polygon points="180,24 296,90 180,156 64,90" fill="url(#cubeTop)" stroke="url(#edgeShine)" strokeWidth="1.2" />
        <polygon points="64,90 180,156 180,288 64,222" fill="url(#cubeLeft)" stroke="rgba(255,255,255,0.11)" strokeWidth="1" />
        <polygon points="296,90 180,156 180,288 296,222" fill="url(#cubeRight)" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />

        {/* Subtle Inner Facets */}
        <polygon points="180,62 254,104 180,146 106,104" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.16)" strokeWidth="0.9" />
        <line x1="180" y1="156" x2="180" y2="288" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
        <line x1="106" y1="104" x2="180" y2="146" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
        <line x1="254" y1="104" x2="180" y2="146" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />

        {/* Crisp Envelope Glyph Embedded on Top Face */}
        <path
          d="M148 98 L180 117 L212 98"
          stroke="#ffffff"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.9"
        />
        <rect
          x="146"
          y="88"
          width="68"
          height="42"
          rx="6"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="1.4"
          fill="rgba(255,255,255,0.04)"
        />
      </svg>

      {/* Floating Delivery Telemetry Pill */}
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
          background: "rgba(12, 12, 14, 0.92)",
          border: "1px solid rgba(255, 255, 255, 0.14)",
          backdropFilter: "blur(12px)",
          boxShadow: "0 16px 36px rgba(0, 0, 0, 0.75)",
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
          <span style={{ fontSize: 12, fontWeight: 500, color: "#fafafa" }}>email.delivered</span>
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
                  borderColor: active ? "rgba(255,255,255,0.18)" : "transparent",
                  background: active ? "rgba(255,255,255,0.09)" : "transparent",
                  color: active ? "#ffffff" : "var(--text-secondary)",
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
        <Button
          variant="ghost"
          size="sm"
          aria-label="Copy code"
          onClick={onCopy}
        >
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
        <span>Drop-in Resend-compatible endpoint</span>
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
      {/* Left: Template Code & Live Variables */}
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
<a href="https://mail.baobabstack.co.zw">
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
            background: "rgba(255,255,255,0.015)",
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

      {/* Right: Rendered Live Preview */}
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
            background: "#050506",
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
              transition: "width 200ms ease",
              boxShadow: "0 18px 48px rgba(0,0,0,0.65)",
            }}
          >
            <div style={{ fontSize: 11, color: "#71717a", marginBottom: 12 }}>
              From: {companyName || "Baobab Mail"} &lt;hello@yourdomain.com&gt;
            </div>
            <h3 style={{ margin: "0 0 10px", fontSize: 19, fontWeight: 700, letterSpacing: "-0.02em", color: "#09090b" }}>
              Welcome to {companyName || "Baobab Stack"}, {recipientName || "there"}
            </h3>
            <p style={{ margin: "0 0 18px", fontSize: 13.5, lineHeight: 1.6, color: "#3f3f46" }}>
              Your sending domain is verified and ready. Create your first API key or launch a broadcast straight from the dashboard.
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
                <Badge tone="neutral">Resend-compatible API</Badge>
                <Badge tone="success" dot>
                  Brevo or Amazon SES
                </Badge>
              </div>
              <h1 id="hero-title" className="rs-h1">
                Email for developers.
                <br />
                <span style={{ color: "var(--text-secondary)" }}>Transactional email, your domain.</span>
              </h1>
              <p className="rs-lead" style={{ maxWidth: 540 }}>
                {site.name} is a Resend-compatible email platform by {site.company}. Send transactional emails,
                broadcasts, and templates through Brevo or Amazon SES — with full webhooks, audiences, logs, and metrics.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                <LinkButton href="/pricing" variant="primary" size="lg" icon={<ArrowRight size={16} />} iconPosition="after">
                  Get started
                </LinkButton>
                <LinkButton href="/login" variant="secondary" size="lg">
                  Sign in
                </LinkButton>
                <LinkButton href="/pricing" variant="ghost" size="lg">
                  See pricing
                </LinkButton>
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
                  <CheckCircle2 size={14} style={{ color: "var(--accent-emerald)" }} /> Drop-in Resend SDK
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <CheckCircle2 size={14} style={{ color: "var(--accent-emerald)" }} /> Broadcasts & Templates
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <CheckCircle2 size={14} style={{ color: "var(--accent-emerald)" }} /> Audiences & Signed Webhooks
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
            Point your SDK base URL at {site.name} and swap in your API key. Every official Resend SDK and HTTP client
            works out of the box.
          </p>
        </div>
        <div style={{ maxWidth: 880, margin: "0 auto" }}>
          <SdkShowcase />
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
          {/* Test Mode Card */}
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: "rgba(255,255,255,0.06)",
                    border: "1px solid var(--border-subtle)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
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
                    background: idx === scenarioIdx ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.03)",
                    borderColor: idx === scenarioIdx ? "rgba(255,255,255,0.28)" : "var(--border-subtle)",
                    color: idx === scenarioIdx ? "#ffffff" : "var(--text-secondary)",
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
                background: "#050507",
                border: "1px solid var(--border-subtle)",
                fontSize: 12,
                lineHeight: 1.65,
                color: "var(--text-secondary)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ color: "#fafafa" }}>{scenario.event}</span>
                <span style={{ color: "var(--text-muted)" }}>{scenario.latency}</span>
              </div>
              <div>{scenario.detail}</div>
            </div>
          </div>

          {/* Modular Webhooks Card */}
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: "rgba(255,255,255,0.06)",
                    border: "1px solid var(--border-subtle)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Webhook size={16} />
                </span>
                <h3 className="rs-h3">Modular Outbound Webhooks</h3>
              </div>
              <Badge tone="info">HMAC-SHA256</Badge>
            </div>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
              Subscribe your endpoints to real-time email and contact events with Svix-compatible cryptographic signatures and full delivery retry logs.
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
                    background: "#050507",
                    border: "1px solid var(--border-subtle)",
                    fontSize: 12.5,
                  }}
                >
                  <span className="rs-mono" style={{ color: "#fafafa" }}>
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

      {/* Interactive Templates & Broadcasts Preview */}
      <Section alt>
        <div style={{ maxWidth: 680, margin: "0 auto 40px", textAlign: "center" }}>
          <Eyebrow>Templates & Broadcasts</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            Build templates once, personalize for every recipient
          </h2>
          <p style={{ margin: "12px 0 0", color: "var(--text-secondary)", fontSize: 15.5 }}>
            Test variables live across desktop and mobile viewports before sending transactional triggers or Audience broadcasts.
          </p>
        </div>
        <InteractiveTemplatePreview />
      </Section>

      {/* Features Grid */}
      <Section id="features">
        <div style={{ maxWidth: 680, margin: "0 auto 44px", textAlign: "center" }}>
          <Eyebrow>Features</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            Everything you need to send reliable email
          </h2>
          <p style={{ margin: "12px 0 0", color: "var(--text-secondary)", fontSize: 15.5 }}>
            The complete modern email platform — without paying per-email SaaS markups.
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
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid var(--border-subtle)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff",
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

      {/* Providers */}
      <Section id="providers" alt>
        <div style={{ maxWidth: 680, margin: "0 auto 44px", textAlign: "center" }}>
          <Eyebrow>Providers</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            Send through Brevo or Amazon SES
          </h2>
          <p style={{ margin: "12px 0 0", color: "var(--text-secondary)", fontSize: 15.5 }}>
            Bring your own sending provider. Start free on Brevo with no card required, or scale on Amazon SES at AWS rates.
          </p>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: 20,
          }}
        >
          {PROVIDERS.map((p) => (
            <div key={p.name} className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <h3 className="rs-h3" style={{ fontSize: 20 }}>
                  {p.name}
                </h3>
                <Badge tone={p.tone}>{p.badge}</Badge>
              </div>
              <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>{p.summary}</p>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                {p.points.map((pt) => (
                  <li key={pt} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, color: "var(--text-secondary)" }}>
                    <CheckCircle2 size={15} style={{ color: "var(--accent-emerald)", flexShrink: 0 }} />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      {/* Comparison */}
      <Section id="compare" narrow>
        <div style={{ maxWidth: 640, margin: "0 auto 36px", textAlign: "center" }}>
          <Eyebrow>Compare</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            {site.name} vs. hosted email markups
          </h2>
          <p style={{ margin: "12px 0 0", color: "var(--text-secondary)", fontSize: 15 }}>
            The exact developer experience you love, at direct provider pricing.
          </p>
        </div>
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label={`${site.name} comparison`}>
              <thead>
                <tr>
                  <th>Capability</th>
                  <th>{site.name}</th>
                  <th>Traditional SaaS</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.feature}>
                    <td style={{ fontWeight: 500, color: "var(--text-primary)" }}>{row.feature}</td>
                    <td style={{ color: "var(--accent-emerald)", fontWeight: 500 }}>{row.ours}</td>
                    <td style={{ color: "var(--text-muted)" }}>{row.theirs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p style={{ textAlign: "center", marginTop: 16, fontSize: 13, color: "var(--text-muted)" }}>
          Want numbers for your monthly volume? <AppLink href="/pricing">Compare costs in the pricing calculator</AppLink>.
        </p>
      </Section>

      {/* Free Tools */}
      <Section id="resources" alt>
        <div style={{ maxWidth: 640, margin: "0 auto 40px", textAlign: "center" }}>
          <Eyebrow>Resources</Eyebrow>
          <h2 className="rs-h2" style={{ marginTop: 10 }}>
            Free tools to launch with confidence
          </h2>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 16,
          }}
        >
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <SearchCheck size={20} style={{ color: "#ffffff" }} />
            <h3 className="rs-h3">Email DNS checker</h3>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5, flex: 1 }}>
              Verify SPF, DKIM, and DMARC records for any domain before your first production send.
            </p>
            <AppLink href="/tools/email-dns-checker" style={{ fontSize: 13.5, fontWeight: 500 }}>
              Check a domain →
            </AppLink>
          </div>
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <ShieldCheck size={20} style={{ color: "#ffffff" }} />
            <h3 className="rs-h3">SES production guide</h3>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5, flex: 1 }}>
              Sandbox exit checklist, authentication, bounce handling, and rollback planning for Amazon SES.
            </p>
            <AppLink href="/guides/ses-production-readiness" style={{ fontSize: 13.5, fontWeight: 500 }}>
              Read the guide →
            </AppLink>
          </div>
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <BarChart3 size={20} style={{ color: "#ffffff" }} />
            <h3 className="rs-h3">SES request helper</h3>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5, flex: 1 }}>
              Draft a clean Amazon SES production-access request tailored to your sending architecture.
            </p>
            <AppLink href="/tools/ses-production-request-helper" style={{ fontSize: 13.5, fontWeight: 500 }}>
              Draft a request →
            </AppLink>
          </div>
        </div>
      </Section>

      {/* Final CTA */}
      <section
        style={{
          padding: "88px 0",
          borderTop: "1px solid var(--border-subtle)",
          background:
            "radial-gradient(55% 70% at 50% 100%, rgba(255,255,255,0.08) 0%, transparent 70%), #000000",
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
                background: "rgba(255,255,255,0.06)",
                border: "1px solid var(--border-default)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Mail size={20} />
            </div>
            <h2 id="cta-title" className="rs-h2">
              Email reimagined. Available today.
            </h2>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 15.5, maxWidth: 520 }}>
              Start sending from your own domain in minutes, or talk to the {site.company} team about deploying at scale.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 12, marginTop: 4 }}>
              <LinkButton href="/login?mode=signup" variant="primary" size="lg" icon={<KeyRound size={15} />}>
                Create free account
              </LinkButton>
              <LinkButton href={site.contactUrl} target="_blank" variant="secondary" size="lg" icon={<Building2 size={15} />}>
                Talk to {site.company}
              </LinkButton>
            </div>
          </div>
        </Container>
      </section>
    </SiteShell>
  );
}
