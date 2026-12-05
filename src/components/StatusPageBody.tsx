"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, CheckCircle2, Database, Globe, Inbox, Mail, RefreshCw, ShieldAlert } from "lucide-react";
import { site } from "@/config/site";
import { SiteShell } from "./ui/SiteChrome";
import { Container, Eyebrow, PanelCard } from "./ui/Layout";
import { Badge, Button, Spinner } from "./ui/primitives";

interface HealthResponse {
  status?: string;
  timestamp?: string;
  uptime?: number;
  error?: string;
}

export default function StatusPageBody() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkedAt, setCheckedAt] = useState<string>("");

  const checkHealth = useCallback(async () => {
    setLoading(true);
    const start = performance.now();
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const elapsed = Math.round(performance.now() - start);
      const json = (await res.json().catch(() => ({}))) as HealthResponse;
      setLatencyMs(elapsed);
      setHealth(res.ok ? { ...json, status: json.status || "healthy" } : { status: "degraded", error: json.error || `HTTP ${res.status}` });
      setCheckedAt(new Date().toLocaleTimeString());
    } catch (err) {
      setLatencyMs(null);
      setHealth({ status: "degraded", error: err instanceof Error ? err.message : "Network error" });
      setCheckedAt(new Date().toLocaleTimeString());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const healthy = health?.status === "healthy";

  const components = [
    {
      name: "Core REST API & Webhooks",
      icon: <Activity size={16} />,
      detail: latencyMs !== null ? `Responding in ${latencyMs}ms` : "Checking endpoint…",
      ok: healthy,
    },
    {
      name: "PostgreSQL Database",
      icon: <Database size={16} />,
      detail: healthy ? "Connected & accepting queries" : "Connection check failed",
      ok: healthy,
    },
    {
      name: "Transactional Email Delivery & SMTP",
      icon: <Mail size={16} />,
      detail: "Amazon SES (us-east-1) + SNS real-time events",
      ok: healthy,
    },
    {
      name: "Inbound Domain Mailboxes",
      icon: <Inbox size={16} />,
      detail: "SES Receipt Rules & Catch-All routing active",
      ok: healthy,
    },
    {
      name: "Domain Registrar & DNS Checker",
      icon: <Globe size={16} />,
      detail: "Live ICANN TLD search & SPF/DKIM/DMARC verification",
      ok: healthy,
    },
  ];

  return (
    <SiteShell>
      <section style={{ padding: "56px 0 36px", background: "var(--bg-hero)", borderBottom: "1px solid var(--border-subtle)" }}>
        <Container narrow>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <Eyebrow>
                <Activity size={13} /> System Status
              </Eyebrow>
              <h1 className="rs-h1" style={{ fontSize: "clamp(30px, 4vw, 44px)" }}>
                {site.name} Status
              </h1>
              <p className="rs-lead" style={{ margin: 0 }}>
                Live operational status for {site.url} API, email delivery, inboxes, and domain services.
              </p>
            </div>
            <Button variant="secondary" onClick={() => void checkHealth()} loading={loading}>
              <RefreshCw size={14} /> Refresh
            </Button>
          </div>
        </Container>
      </section>

      <section style={{ padding: "36px 0 80px" }}>
        <Container narrow>
          {loading && !health ? (
            <PanelCard>
              <Spinner label="Checking live system health…" />
            </PanelCard>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <PanelCard
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  borderColor: healthy ? "var(--accent-emerald-border)" : "var(--accent-rose-border)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  {healthy ? (
                    <CheckCircle2 size={24} style={{ color: "var(--accent-emerald)" }} />
                  ) : (
                    <ShieldAlert size={24} style={{ color: "var(--accent-rose)" }} />
                  )}
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text-primary)" }}>
                      {healthy ? "All Systems Operational" : "Service Degradation Detected"}
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                      {checkedAt ? `Last checked at ${checkedAt}` : ""}
                      {latencyMs !== null ? ` · Health latency: ${latencyMs}ms` : ""}
                      {health?.error ? ` · ${health.error}` : ""}
                    </div>
                  </div>
                </div>
                <Badge tone={healthy ? "success" : "danger"} dot>
                  {healthy ? "Operational" : "Degraded"}
                </Badge>
              </PanelCard>

              <div className="rs-card-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
                {components.map((comp) => (
                  <div key={comp.name} className="rs-item-card">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 14, color: "var(--text-primary)" }}>
                        <span style={{ color: "var(--accent)" }}>{comp.icon}</span>
                        <span>{comp.name}</span>
                      </div>
                      <Badge tone={comp.ok ? "success" : "danger"} dot>
                        {comp.ok ? "Operational" : "Issue"}
                      </Badge>
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{comp.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Container>
      </section>
    </SiteShell>
  );
}
