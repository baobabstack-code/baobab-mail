"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Info,
  MailCheck,
  Search,
  TriangleAlert,
} from "lucide-react";
import { deploymentReview, launchKit } from "@/config/launch-kit";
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
            background: "#060608",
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
    if (result.overallStatus === "fail") return "Fix these records before launch";
    if (result.overallStatus === "warn") return "Review these DNS warnings";
    return "DNS looks ready for a closer launch pass";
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
      <Container>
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
              Check SPF, DMARC, MX and one DKIM selector before sending production email from a domain. Works for
              domains sending through Brevo or Amazon SES with {site.name}.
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
                hint="Optional. Use mail for Brevo, or one of the DKIM tokens shown in Amazon SES."
              >
                <input
                  name="dkimSelector"
                  className="rs-input"
                  value={dkimSelector}
                  onChange={(e) => setDkimSelector(e.target.value)}
                  placeholder="mail"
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

            <Alert intent="warning">
              Never paste API keys, AWS keys, SMTP passwords, database URLs or private tokens into this checker.
            </Alert>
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
                      "Run the checker to see the records that most often block a launch, then use the launch kit or deployment review for the rest of the rollout."}
                  </p>
                  {result && result.providers?.length ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Provider records found:</span>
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
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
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
                    <div style={{ height: 6, borderRadius: 4, background: "rgba(255,255,255,0.06)" }} />
                    <div style={{ height: 6, width: "65%", borderRadius: 4, background: "rgba(255,255,255,0.04)" }} />
                  </div>
                ))}
              </div>
            )}

            <PromoBand
              title="Need a production pass?"
              actions={
                <>
                  <LinkButton
                    href={deploymentReview.checkoutUrl}
                    target="_blank"
                    variant="primary"
                    icon={<ExternalLink size={14} />}
                    iconPosition="after"
                  >
                    Book review for {deploymentReview.price}
                  </LinkButton>
                  <LinkButton
                    href={launchKit.checkoutUrl}
                    target="_blank"
                    icon={<ExternalLink size={14} />}
                    iconPosition="after"
                  >
                    Buy launch kit
                  </LinkButton>
                </>
              }
            >
              The checker only sees public DNS. The {deploymentReview.price} deployment review covers SES sandbox status,
              region choice, DKIM alignment, webhook gaps and the next launch fixes from your deployment URL.
            </PromoBand>
          </div>
        </div>
      </Container>
    </section>
  );
}
