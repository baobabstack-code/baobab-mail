"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  GitBranch,
  Info,
  Layers,
  Monitor,
  SearchCheck,
  Smartphone,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import {
  DEFAULT_BUILDER_THEME,
  compileBlocksToEmailHtml,
  type EmailBlock,
} from "@/lib/email-builder";
import {
  emailDnsProviderLabels,
  type EmailDnsAssessment,
  type EmailDnsStatus,
} from "@/lib/email-dns-readiness";
import { Badge, Button, Field, Spinner } from "./ui/primitives";
import { copyText } from "./ui/CopyField";
import { useNotify } from "./ui/toast";

type SandboxTab = "builder" | "automations" | "dns";

const DEMO_WORKFLOWS = [
  {
    id: "welcome",
    label: "Welcome Onboarding",
    trigger: "user.signed_up",
    exitEvent: "first_email.sent",
    steps: [
      { kind: "Send email", detail: "Welcome aboard, {{first_name}} (Brand Kit template)" },
      { kind: "Wait delay", detail: "Wait 2 days" },
      { kind: "If condition", detail: "plan equals free → else exit workflow" },
      { kind: "Send email", detail: "3 tips to verify your sending domain" },
    ],
  },
  {
    id: "trial",
    label: "Trial Conversion + Slack",
    trigger: "trial.started",
    exitEvent: "subscription.upgraded",
    steps: [
      { kind: "Wait delay", detail: "Wait 3 days" },
      { kind: "Webhook", detail: "POST https://hooks.slack.com/services/... (notify sales)" },
      { kind: "A/B split", detail: "50% Subject A / 50% Subject B" },
    ],
  },
  {
    id: "receipt",
    label: "Payment Receipt & Check-In",
    trigger: "invoice.paid",
    exitEvent: "",
    steps: [
      { kind: "Send email", detail: "Thanks for your payment, {{first_name}}" },
      { kind: "Wait delay", detail: "Wait 7 days" },
      { kind: "Send email", detail: "How is everything going so far?" },
    ],
  },
] as const;

const DNS_STATUS_META: Record<
  EmailDnsStatus,
  { tone: "success" | "warning" | "danger" | "info"; label: string }
> = {
  pass: { tone: "success", label: "Pass" },
  warn: { tone: "warning", label: "Warning" },
  fail: { tone: "danger", label: "Fail" },
  info: { tone: "info", label: "Info" },
};

function DnsStatusIcon({ status }: { status: EmailDnsStatus }) {
  if (status === "pass") return <CheckCircle2 size={14} style={{ color: "var(--accent-emerald)" }} />;
  if (status === "warn") return <AlertTriangle size={14} style={{ color: "var(--accent-amber)" }} />;
  if (status === "info") return <Info size={14} style={{ color: "var(--accent-sky)" }} />;
  return <XCircle size={14} style={{ color: "var(--accent-rose)" }} />;
}

export default function HomeLiveSandbox() {
  const notify = useNotify();
  const [tab, setTab] = useState<SandboxTab>("builder");

  // Tab 1: Visual Email Builder Sandbox
  const [brandName, setBrandName] = useState("Acme Studio");
  const [heading, setHeading] = useState("Welcome aboard, {{first_name}}");
  const [body, setBody] = useState(
    "Your domain is verified and ready for transactional API traffic, custom domain webmail, and event-triggered workflows."
  );
  const [ctaLabel, setCtaLabel] = useState("Open dashboard");
  const [accentColor, setAccentColor] = useState("#09090b");
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [copiedHtml, setCopiedHtml] = useState(false);

  const compiledHtml = useMemo(() => {
    const blocks: EmailBlock[] = [
      { id: "s-hdr", type: "header", props: { brandName, align: "left" } },
      { id: "s-h1", type: "heading", props: { text: heading, align: "left" } },
      { id: "s-p", type: "paragraph", props: { text: body, align: "left" } },
      { id: "s-btn", type: "button", props: { label: ctaLabel, url: "https://baobabmail.dev", align: "left" } },
      { id: "s-div", type: "divider", props: {} },
      {
        id: "s-ftr",
        type: "footer",
        props: {
          address: `Sent by ${brandName} via Baobab Mail`,
          unsubscribeLabel: "Unsubscribe",
          url: "{{unsubscribe_url}}",
          align: "left",
        },
      },
    ];
    return compileBlocksToEmailHtml(blocks, { ...DEFAULT_BUILDER_THEME, accentColor });
  }, [brandName, heading, body, ctaLabel, accentColor]);

  const previewHtml = useMemo(
    () => compiledHtml.replace(/\{\{\s*first_name\s*\}\}/gi, "Tariro").replace(/\{\{\s*unsubscribe_url\s*\}\}/gi, "#"),
    [compiledHtml]
  );

  // Tab 2: Event Automations Flow Sandbox
  const [workflowId, setWorkflowId] = useState<(typeof DEMO_WORKFLOWS)[number]["id"]>("welcome");
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const activeWorkflow = DEMO_WORKFLOWS.find((w) => w.id === workflowId) || DEMO_WORKFLOWS[0];
  const eventSnippet = `import { BaobabMail } from "baobabmail";

const mail = new BaobabMail(process.env.BAOBAB_MAIL_API_KEY!);

await mail.events.track({
  email: "customer@example.com",
  event_name: "${activeWorkflow.trigger}",
  attributes: { first_name: "Tinashe", plan: "free" },
});`;

  // Tab 3: Live DNS Readiness Check
  const [dnsDomain, setDnsDomain] = useState("baobabmail.dev");
  const [dnsLoading, setDnsLoading] = useState(false);
  const [dnsResult, setDnsResult] = useState<EmailDnsAssessment | null>(null);
  const [dnsError, setDnsError] = useState<string | null>(null);

  const runDnsCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = dnsDomain.trim();
    if (!clean) return;
    setDnsLoading(true);
    setDnsError(null);
    setDnsResult(null);
    try {
      const res = await fetch("/api/tools/email-dns-checker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: clean }),
      });
      const data = (await res.json()) as EmailDnsAssessment & { error?: string };
      if (!res.ok) {
        setDnsError(data.error || "DNS check failed");
      } else {
        setDnsResult(data);
      }
    } catch {
      setDnsError("Network error while checking DNS records.");
    } finally {
      setDnsLoading(false);
    }
  };

  return (
    <div className="rs-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Sandbox Mode Tabs */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
          borderBottom: "1px solid var(--border-subtle)",
          paddingBottom: 14,
        }}
      >
        <div className="rs-segmented" role="tablist" aria-label="Interactive sandbox">
          <button
            type="button"
            role="tab"
            className="rs-seg-btn"
            aria-pressed={tab === "builder"}
            aria-selected={tab === "builder"}
            onClick={() => setTab("builder")}
          >
            <Layers size={13} /> Visual Builder
          </button>
          <button
            type="button"
            role="tab"
            className="rs-seg-btn"
            aria-pressed={tab === "automations"}
            aria-selected={tab === "automations"}
            onClick={() => setTab("automations")}
          >
            <GitBranch size={13} /> Event Automations
          </button>
          <button
            type="button"
            role="tab"
            className="rs-seg-btn"
            aria-pressed={tab === "dns"}
            aria-selected={tab === "dns"}
            onClick={() => setTab("dns")}
          >
            <SearchCheck size={13} /> Live DNS Check
          </button>
        </div>
        <Badge tone="neutral">No signup required</Badge>
      </div>

      {/* TAB 1: Visual Email Builder */}
      {tab === "builder" ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            gap: 20,
            alignItems: "start",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 10, alignItems: "end" }}>
              <Field label="Brand name">
                <input className="rs-input" value={brandName} onChange={(e) => setBrandName(e.target.value)} />
              </Field>
              <Field label="Accent">
                <input
                  type="color"
                  aria-label="Accent color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  style={{ width: 42, height: 38, border: "1px solid var(--border-default)", borderRadius: 8, padding: 2, cursor: "pointer" }}
                />
              </Field>
            </div>
            <Field label="Heading (supports {{first_name}})">
              <input className="rs-input" value={heading} onChange={(e) => setHeading(e.target.value)} />
            </Field>
            <Field label="Body paragraph">
              <textarea className="rs-textarea" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
            </Field>
            <Field label="Button label">
              <input className="rs-input" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} />
            </Field>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  if (await copyText(compiledHtml)) {
                    setCopiedHtml(true);
                    notify.success("Copied responsive HTML");
                    setTimeout(() => setCopiedHtml(false), 1600);
                  }
                }}
              >
                {copiedHtml ? <Check size={13} /> : <Copy size={13} />}
                {copiedHtml ? "Copied HTML" : "Copy compiled HTML"}
              </Button>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Live Preview
              </span>
              <div className="rs-segmented">
                <button
                  type="button"
                  className="rs-seg-btn"
                  aria-pressed={viewport === "desktop"}
                  onClick={() => setViewport("desktop")}
                >
                  <Monitor size={13} /> Desktop
                </button>
                <button
                  type="button"
                  className="rs-seg-btn"
                  aria-pressed={viewport === "mobile"}
                  onClick={() => setViewport("mobile")}
                >
                  <Smartphone size={13} /> Mobile
                </button>
              </div>
            </div>
            <div
              style={{
                background: "var(--bg-code-inset)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 10,
                padding: 12,
                display: "flex",
                justifyContent: "center",
              }}
            >
              <iframe
                title="Live email builder sandbox preview"
                sandbox=""
                srcDoc={previewHtml}
                style={{
                  width: viewport === "mobile" ? 320 : "100%",
                  maxWidth: "100%",
                  height: 360,
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 8,
                  background: "#ffffff",
                  transition: "width 160ms ease",
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: Event Automations Flow */}
      {tab === "automations" ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            gap: 20,
            alignItems: "start",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {DEMO_WORKFLOWS.map((wf) => (
                <Button
                  key={wf.id}
                  type="button"
                  size="sm"
                  variant={workflowId === wf.id ? "primary" : "secondary"}
                  onClick={() => setWorkflowId(wf.id)}
                >
                  {wf.label}
                </Button>
              ))}
            </div>

            <div style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 0, marginTop: 4 }}>
              <div style={{ border: "1px solid var(--text-primary)", borderRadius: 9, padding: "10px 12px", background: "var(--bg-surface)" }}>
                <div style={{ fontSize: 10.5, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase" }}>Trigger</div>
                <div className="rs-mono" style={{ fontSize: 12.5, fontWeight: 600, marginTop: 2 }}>{activeWorkflow.trigger}</div>
              </div>
              {activeWorkflow.steps.map((s, idx) => (
                <div key={idx} style={{ display: "flex", flexDirection: "column" }}>
                  <div style={{ display: "flex", justifyContent: "center", height: 14 }}>
                    <div style={{ width: 1, background: "var(--border-default)" }} />
                  </div>
                  <div style={{ border: "1px solid var(--border-default)", borderRadius: 9, padding: "9px 12px", background: "var(--bg-subtle)" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Badge tone="neutral">Step {idx + 1}</Badge>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-secondary)" }}>{s.kind}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--text-primary)", marginTop: 4 }}>{s.detail}</div>
                  </div>
                </div>
              ))}
              {activeWorkflow.exitEvent ? (
                <>
                  <div style={{ display: "flex", justifyContent: "center", height: 14 }}>
                    <div style={{ width: 1, background: "var(--border-default)" }} />
                  </div>
                  <div style={{ border: "1px dashed var(--text-primary)", borderRadius: 9, padding: "9px 12px", background: "var(--bg-surface)" }}>
                    <div style={{ fontSize: 10.5, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase" }}>Goal Exit</div>
                    <div className="rs-mono" style={{ fontSize: 12.5, marginTop: 2 }}>{activeWorkflow.exitEvent}</div>
                  </div>
                </>
              ) : null}
            </div>
          </div>

          <div className="rs-code-window">
            <div className="rs-code-head">
              <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                trigger.ts (SDK v1.1.0)
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  if (await copyText(eventSnippet)) {
                    setCopiedSnippet(true);
                    notify.success("Copied event snippet");
                    setTimeout(() => setCopiedSnippet(false), 1600);
                  }
                }}
              >
                {copiedSnippet ? <Check size={13} /> : <Copy size={13} />}
                {copiedSnippet ? "Copied" : "Copy"}
              </Button>
            </div>
            <pre className="rs-code-pre">
              <code>{eventSnippet}</code>
            </pre>
          </div>
        </div>
      ) : null}

      {/* TAB 3: Live DNS Readiness Check */}
      {tab === "dns" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <form onSubmit={runDnsCheck} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              className="rs-input rs-mono"
              placeholder="yourdomain.com"
              value={dnsDomain}
              onChange={(e) => setDnsDomain(e.target.value)}
              style={{ flex: "1 1 240px", maxWidth: 380 }}
              required
            />
            <Button type="submit" variant="primary" disabled={dnsLoading}>
              {dnsLoading ? <Spinner /> : <SearchCheck size={14} />}
              {dnsLoading ? "Checking…" : "Run live DNS check"}
            </Button>
          </form>

          {dnsError ? (
            <div style={{ fontSize: 13, color: "var(--accent-rose)" }}>{dnsError}</div>
          ) : null}

          {dnsResult ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  padding: "10px 12px",
                  borderRadius: 9,
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-surface)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Badge tone={DNS_STATUS_META[dnsResult.overallStatus].tone}>
                    {DNS_STATUS_META[dnsResult.overallStatus].label}
                  </Badge>
                  <strong style={{ fontSize: 13 }}>{dnsResult.summary}</strong>
                  {dnsResult.providers.length > 0 ? (
                    <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      Detected: {dnsResult.providers.map((p) => emailDnsProviderLabels[p]).join(", ")}
                    </span>
                  ) : null}
                </div>
                <Link
                  href={`/tools/email-dns-checker?domain=${encodeURIComponent(dnsResult.domain)}`}
                  style={{ fontSize: 12, fontWeight: 500, color: "var(--text-secondary)", display: "inline-flex", alignItems: "center", gap: 4, textDecoration: "none" }}
                >
                  Full report <ArrowRight size={12} />
                </Link>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                {dnsResult.checks.map((rec) => {
                  const meta = DNS_STATUS_META[rec.status];
                  return (
                    <div
                      key={rec.id}
                      style={{
                        border: "1px solid var(--border-subtle)",
                        borderRadius: 9,
                        padding: 12,
                        background: "var(--bg-subtle)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <DnsStatusIcon status={rec.status} />
                          <strong style={{ fontSize: 12.5 }}>{rec.title}</strong>
                        </span>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                        {rec.summary}
                      </div>
                      {rec.records[0] ? (
                        <code
                          className="rs-mono"
                          style={{
                            fontSize: 11,
                            color: "var(--text-muted)",
                            wordBreak: "break-all",
                            background: "var(--bg-surface)",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: 6,
                            padding: "4px 6px",
                          }}
                        >
                          {rec.records[0]}
                        </code>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {dnsResult.lookupErrors.length > 0 ? (
                <div style={{ fontSize: 12, color: "var(--accent-amber)" }}>
                  Lookup warnings: {dnsResult.lookupErrors.join(" · ")}
                </div>
              ) : null}
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
              Runs a real live lookup of SPF, DKIM, DMARC, and MX records via <code>POST /api/tools/email-dns-checker</code>.
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
