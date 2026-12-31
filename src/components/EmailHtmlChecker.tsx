"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, Code2, XCircle } from "lucide-react";
import type { HtmlCheckReport } from "@/lib/html-check";
import { Container, Eyebrow } from "./ui/Layout";
import { LinkButton } from "./ui/links";
import { Badge, Button, Field } from "./ui/primitives";

const SAMPLE_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,Segoe UI,sans-serif;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;">
    <tr>
      <td>
        <h1 style="margin:0 0 12px;font-size:24px;color:#09090b;">Welcome aboard, {{first_name}}</h1>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#52525b;">
          Your sending domain is verified and ready for transactional email, automations, and shared inboxes.
        </p>
        <a href="https://baobabmail.dev" style="display:inline-block;padding:12px 20px;background:#09090b;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">
          Open dashboard
        </a>
        <p style="margin:28px 0 0;font-size:12px;color:#71717a;">
          <a href="{{unsubscribe_url}}" style="color:#71717a;">Unsubscribe</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

export default function EmailHtmlChecker() {
  const [html, setHtml] = useState(SAMPLE_HTML);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<HtmlCheckReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!html.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/tools/email-html-checker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html }),
      });
      const data = (await res.json()) as HtmlCheckReport & { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not analyze HTML.");
        setResult(null);
      } else {
        setResult(data);
      }
    } catch {
      setError("Network error while checking HTML.");
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const toneFor = (s: "pass" | "warn" | "fail") =>
    s === "pass" ? "success" : s === "warn" ? "warning" : "danger";

  return (
    <section className="rs-section">
      <Container>
        <div style={{ maxWidth: 900, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
          <div>
            <Eyebrow>Free Deliverability Tool</Eyebrow>
            <h1 className="rs-h1" style={{ marginTop: 8 }}>
              HTML Email Compatibility &amp; Gmail 102 KB Clip Checker
            </h1>
            <p style={{ margin: "10px 0 0", fontSize: 15.5, color: "var(--text-secondary)", lineHeight: 1.6 }}>
              Catch Outlook-breaking CSS (<code>flex</code>, <code>grid</code>, <code>position</code>), Gmail 102 KB message clipping, missing{" "}
              <code>alt</code> text, blocked tags, broken merge tags, and missing unsubscribe links before you send.
            </p>
          </div>

          <form onSubmit={handleCheck} className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Field label="Paste email HTML" required hint="Processed in memory via POST /api/tools/email-html-checker — never stored.">
              <textarea
                className="rs-textarea rs-mono"
                rows={12}
                value={html}
                onChange={(e) => setHtml(e.target.value)}
                placeholder="<!DOCTYPE html>..."
                required
              />
            </Field>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Button type="submit" variant="primary" loading={loading} disabled={!html.trim()}>
                  <Code2 size={15} /> Check Email HTML
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setHtml(SAMPLE_HTML);
                    setResult(null);
                    setError(null);
                  }}
                >
                  Load sample
                </Button>
              </div>
              <Link href="/tools/email-dns-checker" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                Also check SPF / DKIM / DMARC →
              </Link>
            </div>
            {error ? <div style={{ color: "var(--accent-rose)", fontSize: 13 }}>{error}</div> : null}
          </form>

          {result ? (
            <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  borderBottom: "1px solid var(--border-subtle)",
                  paddingBottom: 14,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <Badge tone={toneFor(result.overallStatus)}>
                    Score {result.score}/100
                  </Badge>
                  <strong style={{ fontSize: 15 }}>{result.summary}</strong>
                </div>
                <span className="rs-mono" style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                  {result.kbSize} KB / 100 KB Gmail clip limit
                </span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                {result.checks.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 10,
                      padding: 13,
                      background: "var(--bg-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        {c.severity === "pass" ? (
                          <CheckCircle2 size={14} style={{ color: "var(--accent-emerald)" }} />
                        ) : c.severity === "warn" ? (
                          <AlertTriangle size={14} style={{ color: "var(--accent-amber)" }} />
                        ) : (
                          <XCircle size={14} style={{ color: "var(--accent-rose)" }} />
                        )}
                        <strong style={{ fontSize: 13 }}>{c.title}</strong>
                      </span>
                      <Badge tone={toneFor(c.severity)}>
                        {c.severity === "pass" ? "Pass" : c.severity === "warn" ? "Warn" : "Fail"}
                      </Badge>
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--text-primary)" }}>{c.summary}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.45 }}>{c.details}</div>
                    {c.matches && c.matches.length > 0 ? (
                      <code
                        className="rs-mono"
                        style={{
                          fontSize: 11,
                          color: "var(--text-secondary)",
                          background: "var(--bg-surface)",
                          border: "1px solid var(--border-subtle)",
                          borderRadius: 6,
                          padding: "4px 6px",
                          wordBreak: "break-all",
                        }}
                      >
                        {c.matches.join(" · ")}
                      </code>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="rs-card rs-card-pad" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 15 }}>Build Outlook-safe emails visually</div>
              <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 2 }}>
                Use Baobab Mail&apos;s drag-and-drop Visual Email Builder with built-in HTML Check and Cloud Sandbox Mode.
              </div>
            </div>
            <LinkButton href="/login?mode=signup" variant="primary" icon={<ArrowRight size={14} />} iconPosition="after">
              Start sending free
            </LinkButton>
          </div>
        </div>
      </Container>
    </section>
  );
}
