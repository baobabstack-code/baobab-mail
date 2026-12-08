"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Info,
  MailCheck,
  Search,
  TriangleAlert,
} from "lucide-react";
import { site } from "@/config/site";
import {
  emailDnsProviderLabels,
  type EmailDnsAssessment,
  type EmailDnsCheck,
  type EmailDnsStatus,
} from "@/lib/email-dns-readiness";
import { Container, Eyebrow } from "./ui/Layout";
import { LinkButton } from "./ui/links";
import { Alert, Badge, Button, Field } from "./ui/primitives";
import { IconTile, PromoBand } from "./pages/PageBits";

const statusStyles: Record<
  EmailDnsStatus,
  { label: string; icon: React.ReactElement; tone: "success" | "warning" | "danger" | "info" }
> = {
  pass: { label: "Pass", icon: <CheckCircle2 size={13} />, tone: "success" },
  warn: { label: "Review", icon: <TriangleAlert size={13} />, tone: "warning" },
  fail: { label: "Fix", icon: <AlertCircle size={13} />, tone: "danger" },
  info: { label: "Info", icon: <Info size={13} />, tone: "info" },
};

function DnsStatusBadge({ status }: { status: EmailDnsStatus }) {
  const style = statusStyles[status];
  return (
    <Badge tone={style.tone}>
      {style.icon} {style.label}
    </Badge>
  );
}

function CheckCard({ check }: { check: EmailDnsCheck }) {
  return (
    <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 160px" }}>
          <h3 className="rs-h3">{check.title}</h3>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>{check.summary}</p>
        </div>
        <DnsStatusBadge status={check.status} />
      </div>
      <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6, color: "var(--text-secondary)", fontSize: 13.5 }}>
        {check.details.map((detail) => (
          <li key={detail} style={{ overflowWrap: "anywhere" }}>
            {detail}
          </li>
        ))}
      </ul>
      {check.records.length > 0 ? (
        <div
          aria-label={`${check.title} records found`}
          style={{
            borderRadius: 8,
            border: "1px solid var(--border-subtle)",
            background: "var(--bg-code)",
            overflow: "hidden",
          }}
        >
          {check.records.map((record, idx) => (
            <code
              key={record}
              className="rs-mono"
              style={{
                display: "block",
                padding: "8px 12px",
                fontSize: 12,
                color: "var(--text-primary)",
                overflowWrap: "anywhere",
                wordBreak: "break-all",
                borderTop: idx > 0 ? "1px solid var(--border-subtle)" : undefined,
              }}
            >
              {record}
            </code>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function EmailDnsChecker() {
  const [domain, setDomain] = useState("");
  const [dkimSelector, setDkimSelector] = useState("");
  const [result, setResult] = useState<EmailDnsAssessment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const resultTitle = useMemo(() => {
    if (!result) return "Check your sending domain";
    if (result.overallStatus === "fail") return "Fix these records before sending";
    if (result.overallStatus === "warn") return "Review these DNS warnings";
    return "DNS looks healthy for sending";
  }, [result]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/tools/email-dns-checker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain, dkimSelector }),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "DNS check failed.");
      }

      setResult(payload as EmailDnsAssessment);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section style={{ padding: "48px 0 72px" }}>
      <Container fluid>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: 28,
            alignItems: "start",
          }}
        >
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <IconTile icon={<MailCheck size={18} />} />
            <Eyebrow>Free tool</Eyebrow>
            <h1 className="rs-h2">Email DNS readiness checker</h1>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14.5 }}>
              Inspect SPF, DMARC, MX, and DKIM DNS records for any sending domain before launching production email on{" "}
              {site.name}.
            </p>

            <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Field label="Sending domain" required>
                <input
                  name="domain"
                  className="rs-input"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="example.com"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={loading}
                />
              </Field>
              <Field
                label="DKIM selector"
                hint="Optional. Enter a DKIM selector to verify its public key record."
              >
                <input
                  name="dkimSelector"
                  className="rs-input"
                  value={dkimSelector}
                  onChange={(e) => setDkimSelector(e.target.value)}
                  placeholder="default"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={loading}
                />
              </Field>
              <Button type="submit" variant="primary" size="lg" loading={loading} disabled={!domain.trim()}>
                <Search size={15} /> {loading ? "Checking DNS…" : "Run DNS check"}
              </Button>
            </form>

            {error ? <Alert intent="error">{error}</Alert> : null}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }} aria-live="polite">
            <div className="rs-card rs-card-pad">
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: "1 1 240px" }}>
                  <Eyebrow>{result?.domain ?? "Results"}</Eyebrow>
                  <h2 className="rs-h3" style={{ fontSize: 20 }}>
                    {resultTitle}
                  </h2>
                  <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>
                    {result?.summary ??
                      "Enter a domain to inspect its public SPF, DKIM, DMARC, and MX authentication posture."}
                  </p>
                  {result && result.providers?.length ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Detected DNS includes:</span>
                      {result.providers.map((provider) => (
                        <Badge key={provider} tone="info">
                          {emailDnsProviderLabels[provider]}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
                {result ? <DnsStatusBadge status={result.overallStatus} /> : null}
              </div>
            </div>

            {result ? (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
                  {result.checks.map((check) => (
                    <CheckCard key={check.id} check={check} />
                  ))}
                </div>
                {result.lookupErrors.length > 0 ? (
                  <Alert intent="info" title="DNS lookup warnings">
                    {result.lookupErrors.join("; ")}
                  </Alert>
                ) : null}
              </>
            ) : (
              <div
                style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}
                aria-hidden="true"
              >
                {["SPF", "DMARC", "DKIM", "MX"].map((item) => (
                  <div
                    key={item}
                    style={{
                      padding: 20,
                      borderRadius: 12,
                      border: "1px dashed var(--border-default)",
                      color: "var(--text-muted)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ fontWeight: 600, color: "var(--text-secondary)" }}>{item}</div>
                    <div style={{ height: 6, borderRadius: 4, background: "var(--bg-active)" }} />
                    <div style={{ height: 6, width: "65%", borderRadius: 4, background: "var(--bg-hover)" }} />
                  </div>
                ))}
              </div>
            )}

            <PromoBand
              title={`Start sending authenticated email with ${site.name}`}
              actions={
                <>
                  <LinkButton
                    href="/login?mode=signup"
                    variant="primary"
                    icon={<ArrowRight size={14} />}
                    iconPosition="after"
                  >
                    Create free account
                  </LinkButton>
                  <LinkButton href="/pricing" variant="secondary">
                    See pricing
                  </LinkButton>
                </>
              }
            >
              Add your domain in the dashboard to automatically generate SPF, DKIM, and DMARC records and start sending
              up to 5,000 emails/month free.
            </PromoBand>
          </div>
        </div>
      </Container>
    </section>
  );
}
