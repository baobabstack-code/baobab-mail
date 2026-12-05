"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Compass,
  Copy,
  Globe,
  KeyRound,
  Mail,
  ShieldCheck,
  Sparkles,
  Terminal,
  Webhook,
} from "lucide-react";
import { api } from "@/lib/api";
import { site } from "@/config/site";
import { PageHeader, PanelCard } from "../ui/Layout";
import { Badge, Button, Tooltip } from "../ui/primitives";
import CopyField, { copyText } from "../ui/CopyField";
import { useNotify } from "../ui/toast";

interface QuickstartTabProps {
  onNavigate: (tab: string) => void;
  onStartTour: () => void;
}

type SnippetTab = "nodejs" | "curl" | "python" | "smtp" | "templates" | "webhooks";

export default function QuickstartTab({ onNavigate, onStartTour }: QuickstartTabProps) {
  const notify = useNotify();
  const [loading, setLoading] = useState(true);
  const [hasDomain, setHasDomain] = useState(false);
  const [verifiedDomain, setVerifiedDomain] = useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [hasEmail, setHasEmail] = useState(false);

  const [snippetTab, setSnippetTab] = useState<SnippetTab>("nodejs");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [domRes, keyRes, emailRes] = await Promise.all([
          api.getDomains().catch(() => ({ data: { domains: [] } })),
          api.getApiKeys().catch(() => ({ data: { apiKeys: [] } })),
          api.getEmailLogs({ limit: 1 }).catch(() => ({ data: { emails: [], pagination: { total: 0 } } })),
        ]);
        if (!active) return;
        const domains = domRes.data?.domains || [];
        const keys = keyRes.data?.apiKeys || [];
        const emailTotal = emailRes.data?.pagination?.total ?? (emailRes.data?.emails?.length || 0);
        setHasDomain(domains.length > 0);
        const verified = domains.find((d: { status: string; domain: string }) => d.status === "verified");
        setVerifiedDomain(verified ? verified.domain : null);
        setHasApiKey(keys.length > 0);
        setHasEmail(emailTotal > 0);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const apiBase =
    typeof window !== "undefined" ? `${window.location.origin}/api` : `${site.url}/api`;
  const senderDomain = verifiedDomain || "yourdomain.com";

  const steps = [
    {
      id: "domain",
      done: hasDomain,
      title: "Add a sending domain",
      description: "Register your domain (e.g. mail.yourdomain.com) to generate SPF, DKIM, and DMARC records.",
      cta: hasDomain ? "Manage domains" : "Add domain",
      target: "domains",
    },
    {
      id: "verify",
      done: !!verifiedDomain,
      title: "Verify your DNS records",
      description: verifiedDomain
        ? `${verifiedDomain} is verified and authenticated for sending.`
        : "Publish the generated TXT and CNAME records at your DNS host, then click Verify.",
      cta: verifiedDomain ? "View DNS" : "Verify domain",
      target: "domains",
    },
    {
      id: "apikey",
      done: hasApiKey,
      title: "Create an API key",
      description: "Generate a Full access or domain-scoped Sending access Bearer token (bm_...) for your backend.",
      cta: hasApiKey ? "View API keys" : "Create API key",
      target: "apikeys",
    },
    {
      id: "send",
      done: hasEmail,
      title: "Send your first email",
      description: "Send a test email right from the dashboard composer or via the REST API / SMTP relay.",
      cta: hasEmail ? "View email logs" : "Send test email",
      target: "emails",
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const pct = Math.round((completedCount / steps.length) * 100);

  const snippets: Record<SnippetTab, { label: string; filename: string; code: string }> = {
    nodejs: {
      label: "Node.js / TypeScript",
      filename: "send-email.ts",
      code: `// Add to .env:
//   BAOBAB_MAIL_API_URL="${apiBase}"
//   BAOBAB_MAIL_API_KEY="bm_..."

const res = await fetch(\`\${process.env.BAOBAB_MAIL_API_URL}/emails\`, {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.BAOBAB_MAIL_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    from: "Hello <hello@${senderDomain}>",
    to: ["recipient@example.com"],
    subject: "Welcome to ${site.name}",
    html: "<h1>Hello!</h1><p>Your first email arrived safely.</p>",
  }),
});

const data = await res.json();
console.log("Email ID:", data?.id);`,
    },
    curl: {
      label: "cURL / REST",
      filename: "terminal",
      code: `curl -X POST "${apiBase}/emails" \\
  -H "Authorization: Bearer $BAOBAB_MAIL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: welcome-user-123" \\
  -d '{
    "from": "Hello <hello@${senderDomain}>",
    "to": ["recipient@example.com"],
    "subject": "Welcome to ${site.name}",
    "html": "<h1>Hello!</h1><p>Sent via REST API.</p>"
  }'`,
    },
    python: {
      label: "Python",
      filename: "send_email.py",
      code: `import os
import requests

res = requests.post(
    "${apiBase}/emails",
    headers={
        "Authorization": f"Bearer {os.environ['BAOBAB_MAIL_API_KEY']}",
        "Content-Type": "application/json",
    },
    json={
        "from": "Hello <hello@${senderDomain}>",
        "to": ["recipient@example.com"],
        "subject": "Welcome to ${site.name}",
        "html": "<strong>It works from Python!</strong>",
    },
    timeout=15,
)
print(res.status_code, res.json())`,
    },
    smtp: {
      label: "SMTP / Nodemailer",
      filename: "smtp.ts",
      code: `// Open Domains -> click the Mail icon on ${senderDomain} to copy your SMTP Host, Username & Password.
import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: "email-smtp.us-east-1.amazonaws.com",
  port: 587,
  secure: false, // STARTTLS
  auth: {
    user: process.env.SMTP_USERNAME,
    pass: process.env.SMTP_PASSWORD,
  },
});

await transporter.sendMail({
  from: "Hello <hello@${senderDomain}>",
  to: "recipient@example.com",
  subject: "SMTP Relay Test",
  html: "<p>Delivered via ${site.name} SMTP relay.</p>",
});`,
    },
    templates: {
      label: "Templates API",
      filename: "send-template.ts",
      code: `// Create a template under Templates, then pass its template_id & variables:
await fetch("${apiBase}/emails", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.BAOBAB_MAIL_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    from: "Hello <hello@${senderDomain}>",
    to: ["recipient@example.com"],
    template_id: "your-template-uuid",
    variables: {
      first_name: "Tariro",
      product_name: "${site.name}",
      action_url: "https://${senderDomain}/verify",
    },
  }),
});`,
    },
    webhooks: {
      label: "Verify Webhooks",
      filename: "webhook-handler.ts",
      code: `// Every webhook includes svix-id, svix-timestamp, and svix-signature (HMAC-SHA256)
import crypto from "crypto";

export function verifySignature(payload: string, headers: Headers, secret: string) {
  const id = headers.get("svix-id") || "";
  const ts = headers.get("svix-timestamp") || "";
  const sigHeader = headers.get("svix-signature") || "";
  const rawSecret = secret.replace(/^whsec_/, "");
  const expected = crypto
    .createHmac("sha256", Buffer.from(rawSecret, "base64"))
    .update(\`\${id}.\${ts}.\${payload}\`)
    .digest("base64");
  return sigHeader.includes(\`v1,\${expected}\`);
}`,
    },
  };

  const activeSnippet = snippets[snippetTab];

  const handleCopySnippet = async () => {
    if (await copyText(activeSnippet.code)) {
      setCopied(true);
      notify.success("Snippet copied");
      setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <PageHeader
        title="Getting Started"
        description={`Everything you need to connect your app, verify domains, and send reliable email with ${site.name}.`}
        actions={
          <Tooltip content="Launch an interactive walkthrough of every page">
            <Button variant="primary" onClick={onStartTour}>
              <Compass size={15} /> Start Product Tour
            </Button>
          </Tooltip>
        }
      />

      {/* Setup Progress Card */}
      <PanelCard>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Sparkles size={17} style={{ color: "var(--accent-emerald)" }} />
            <div>
              <h2 className="rs-h3">Workspace Setup Checklist</h2>
              <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                {loading
                  ? "Checking your workspace progress…"
                  : completedCount === steps.length
                  ? "All set! Your workspace is ready for production email."
                  : `Complete these ${steps.length - completedCount} remaining step(s) to start sending.`}
              </div>
            </div>
          </div>
          <Badge tone={completedCount === steps.length ? "success" : "info"}>
            {completedCount} / {steps.length} complete ({pct}%)
          </Badge>
        </div>

        <div className="rs-progress-track" style={{ marginBottom: 18 }}>
          <div className="rs-progress-fill" style={{ width: `${pct}%` }} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
          {steps.map((step, idx) => (
            <div
              key={step.id}
              style={{
                padding: 15,
                borderRadius: 10,
                background: step.done ? "var(--bg-subtle)" : "var(--bg-surface-2)",
                border: "1px solid",
                borderColor: step.done ? "var(--accent-emerald-border)" : "var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-muted)" }}>
                    STEP {idx + 1}
                  </span>
                  {step.done ? (
                    <CheckCircle2 size={16} style={{ color: "var(--accent-emerald)" }} />
                  ) : (
                    <Circle size={16} style={{ color: "var(--text-muted)" }} />
                  )}
                </div>
                <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-primary)" }}>{step.title}</div>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                  {step.description}
                </p>
              </div>
              <div>
                <Button
                  variant={step.done ? "ghost" : "secondary"}
                  size="sm"
                  onClick={() => onNavigate(step.target)}
                >
                  {step.cta} <ArrowRight size={13} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </PanelCard>

      {/* Endpoint & Interactive Code Quickstart */}
      <PanelCard>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Terminal size={17} style={{ color: "var(--text-primary)" }} />
            <div>
              <h2 className="rs-h3">How to Integrate ({site.name} API & SMTP)</h2>
              <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                Pre-filled with your live endpoint{verifiedDomain ? ` and verified domain (${verifiedDomain})` : ""}.
              </div>
            </div>
          </div>
        </div>

        <div style={{ marginBottom: 16, maxWidth: 680 }}>
          <CopyField label="API Base URL (BAOBAB_MAIL_API_URL)" value={apiBase} />
        </div>

        <div className="rs-code-window">
          <div className="rs-code-head">
            <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }} role="tablist">
              {(Object.keys(snippets) as SnippetTab[]).map((key) => {
                const isActive = key === snippetTab;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setSnippetTab(key);
                      setCopied(false);
                    }}
                    style={{
                      padding: "6px 11px",
                      borderRadius: 7,
                      border: "1px solid",
                      borderColor: isActive ? "var(--border-default)" : "transparent",
                      background: isActive ? "var(--bg-active)" : "transparent",
                      color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                      fontSize: 12.5,
                      fontWeight: isActive ? 500 : 400,
                      cursor: "pointer",
                    }}
                  >
                    {snippets[key].label}
                  </button>
                );
              })}
            </div>
            <Button variant="ghost" size="sm" onClick={handleCopySnippet}>
              {copied ? <Check size={14} style={{ color: "var(--accent-emerald)" }} /> : <Copy size={14} />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </Button>
          </div>
          <div
            style={{
              padding: "7px 18px",
              borderBottom: "1px solid var(--border-subtle)",
              fontSize: 11.5,
              color: "var(--text-muted)",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span className="rs-mono">{activeSnippet.filename}</span>
            <span>Ready to paste</span>
          </div>
          <pre className="rs-code-pre">
            <code>{activeSnippet.code}</code>
          </pre>
        </div>
      </PanelCard>

      {/* Feature Handbook */}
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <BookOpen size={16} style={{ color: "var(--text-secondary)" }} />
          <h2 className="rs-h3">Platform Handbook — How Each Section Works</h2>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 }}>
          {[
            {
              icon: <Globe size={16} />,
              title: "Domains, DNS & SMTP",
              body: "Add any domain, publish the SPF/DKIM/DMARC records at Cloudflare, Namecheap, or GoDaddy, click Verify, then toggle open/click tracking or grab SMTP port 587 credentials.",
              tab: "domains",
            },
            {
              icon: <Mail size={16} />,
              title: "Transactional Emails & Scheduling",
              body: "Send single or batch (up to 100) emails via API or the built-in composer. Add scheduled_at to send later, inspect rendered HTML, or one-click Send again.",
              tab: "emails",
            },
            {
              icon: <ShieldCheck size={16} />,
              title: "Automatic Bounce & Complaint Suppression",
              body: "Hard bounces and spam complaints are automatically added to your Suppression List so you never re-email bad addresses and protect your sender score.",
              tab: "suppressions",
            },
            {
              icon: <Webhook size={16} />,
              title: "Signed Webhooks & Full API Logs",
              body: "Subscribe your backend to email.delivered, email.bounced, email.opened, and more with HMAC-SHA256 signatures, and debug every JSON payload in Logs.",
              tab: "webhooks",
            },
            {
              icon: <KeyRound size={16} />,
              title: "Scoped API Keys & Shortcuts",
              body: "Use Full Access keys for automation or domain-pinned Sending keys for microservices. Press Ctrl+K / ⌘K anywhere in the dashboard to jump instantly.",
              tab: "apikeys",
            },
          ].map((card) => (
            <div
              key={card.title}
              className="rs-card rs-card-pad"
              style={{ display: "flex", flexDirection: "column", gap: 10, justifyContent: "space-between" }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-primary)" }}>
                  <span
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 8,
                      background: "var(--bg-hover)",
                      border: "1px solid var(--border-subtle)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {card.icon}
                  </span>
                  <h3 className="rs-h3" style={{ fontSize: 15 }}>
                    {card.title}
                  </h3>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.55 }}>
                  {card.body}
                </p>
              </div>
              <div>
                <Button variant="ghost" size="sm" onClick={() => onNavigate(card.tab)}>
                  Open <ArrowRight size={13} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
