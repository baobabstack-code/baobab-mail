"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Globe,
  Mail,
  RefreshCw,
  Search,
  Wrench,
} from "lucide-react";
import { PanelCard } from "../ui/Layout";

function TitledCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <PanelCard>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 14.5 }}>{title}</div>
          {subtitle ? <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 3 }}>{subtitle}</div> : null}
        </div>
        {action}
      </div>
      {children}
    </PanelCard>
  );
}
import { Badge, Button, Spinner } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";

interface HealthCheck {
  id: string;
  label: string;
  status: "ok" | "warn" | "error";
  detail: string;
}

interface TroubleshootData {
  health: {
    dbLatencyMs: number;
    maintenanceMode: boolean;
    signupsEnabled: boolean;
    checks: HealthCheck[];
  };
  unverifiedDomains: Array<{
    id: string;
    domain: string;
    status: string;
    created_at: string;
    user_id: string;
    user_email?: string | null;
    user_plan?: string | null;
  }>;
  failedEmails: Array<{
    id: string;
    from_email: string;
    to_emails: unknown;
    subject?: string | null;
    status: string;
    error_message?: string | null;
    domain_name?: string | null;
    user_id?: string | null;
    user_email?: string | null;
    created_at: string;
  }>;
  apiErrors: Array<{
    id: string;
    user_id?: string | null;
    user_email?: string | null;
    method: string;
    endpoint: string;
    status_code: number;
    duration_ms?: number | null;
    response_body?: unknown;
    created_at: string;
  }>;
}

interface DnsCheckResult {
  domain: string;
  overallStatus: "pass" | "warn" | "fail" | "info";
  summary: string;
  checks: Array<{ id: string; title: string; status: string; summary: string }>;
  customMailFrom?: { host: string; mxRecords: string[]; ready: boolean };
}

function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? window.localStorage.getItem("auth_token") || "" : "";
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function formatToEmails(raw: unknown): string {
  if (Array.isArray(raw)) return raw.join(", ");
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.join(", ");
    } catch {
      return raw;
    }
    return raw;
  }
  return "—";
}

export default function TroubleshootingTab({
  users,
  onInspectUser,
}: {
  users: Array<{ id: string; email: string; name?: string | null; plan: string }>;
  onInspectUser: (userId: string) => void;
}) {
  const notify = useNotify();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<TroubleshootData | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [dnsDomainInput, setDnsDomainInput] = useState("");
  const [dnsResult, setDnsResult] = useState<DnsCheckResult | null>(null);
  const [selectedUserId, setSelectedUserId] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/troubleshoot", { headers: authHeaders() });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to load diagnostics");
      setData(json.data);
    } catch (err) {
      notify.error("Diagnostics load failed", errorMessage(err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleVerifyDomain = async (domainId: string) => {
    setBusyKey(`verify_${domainId}`);
    try {
      const res = await fetch("/api/admin/troubleshoot/action", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ action: "verify_domain", domainId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Verification failed");
      notify.success("SES verification checked", json.message || "Domain status refreshed.");
      void loadData();
    } catch (err) {
      notify.error("Verification failed", errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handleCheckDns = async (domainToCheck: string) => {
    const target = domainToCheck.trim();
    if (!target) return;
    setBusyKey(`dns_${target}`);
    try {
      const res = await fetch("/api/admin/troubleshoot/action", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ action: "check_dns", domain: target }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "DNS check failed");
      setDnsResult(json.data as DnsCheckResult);
      setDnsDomainInput(target);
    } catch (err) {
      notify.error("DNS lookup failed", errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && !data) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: 64 }}>
        <Spinner />
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Live System Health */}
      <TitledCard
        title="Platform System Health"
        subtitle="Live connectivity and configuration readiness across database, SES/SNS, registrar, payments, OAuth, and cron."
        action={
          <Button size="sm" variant="secondary" onClick={() => void loadData()} loading={loading}>
            <RefreshCw size={13} /> Refresh Diagnostics
          </Button>
        }
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 10,
          }}
        >
          {(data?.health.checks || []).map((check) => (
            <div
              key={check.id}
              style={{
                padding: 12,
                borderRadius: 10,
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>{check.label}</span>
                <Badge tone={check.status === "ok" ? "success" : check.status === "warn" ? "warning" : "danger"}>
                  {check.status === "ok" ? "Healthy" : check.status === "warn" ? "Notice" : "Error"}
                </Badge>
              </div>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{check.detail}</span>
            </div>
          ))}
        </div>
      </TitledCard>

      {/* Quick Customer Lookup & Live DNS Inspector */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14 }}>
        <TitledCard
          title="Inspect Any Customer Account"
          subtitle="Jump straight into a user's domains, DNS, failed emails, inbound logs, API keys, and plan overrides."
        >
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <select
              className="rs-input"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              style={{ flex: 1 }}
            >
              <option value="">Select a customer account...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.email} ({u.plan.toUpperCase()})
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="primary"
              disabled={!selectedUserId}
              onClick={() => selectedUserId && onInspectUser(selectedUserId)}
            >
              <Wrench size={13} /> Troubleshoot
            </Button>
          </div>
        </TitledCard>

        <TitledCard
          title="Live Domain DNS & Custom MAIL FROM Check"
          subtitle="Verify root MX, SPF, DMARC, and mail.<domain> Custom MAIL FROM MX records in real time."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleCheckDns(dnsDomainInput);
            }}
            style={{ display: "flex", gap: 8 }}
          >
            <input
              type="text"
              className="rs-input rs-mono"
              placeholder="e.g. baobabstack.co.zw"
              value={dnsDomainInput}
              onChange={(e) => setDnsDomainInput(e.target.value)}
              style={{ flex: 1 }}
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              loading={busyKey === `dns_${dnsDomainInput.trim()}`}
            >
              <Search size={13} /> Run DNS Check
            </Button>
          </form>

          {dnsResult ? (
            <div
              style={{
                marginTop: 12,
                padding: 10,
                borderRadius: 8,
                background: "var(--bg-subtle)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
                fontSize: 12,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong className="rs-mono">{dnsResult.domain}</strong>
                <Badge tone={dnsResult.overallStatus === "pass" ? "success" : dnsResult.overallStatus === "fail" ? "danger" : "warning"}>
                  {dnsResult.overallStatus}
                </Badge>
              </div>
              <div style={{ color: "var(--text-secondary)" }}>{dnsResult.summary}</div>
              {dnsResult.checks.map((c) => (
                <div key={c.id} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>
                    <strong>{c.title}:</strong> {c.summary}
                  </span>
                  <Badge tone={c.status === "pass" ? "success" : c.status === "fail" ? "danger" : "warning"}>
                    {c.status}
                  </Badge>
                </div>
              ))}
              {dnsResult.customMailFrom ? (
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, borderTop: "1px solid var(--border-subtle)", paddingTop: 6 }}>
                  <span>
                    <strong>MAIL FROM ({dnsResult.customMailFrom.host}):</strong>{" "}
                    {dnsResult.customMailFrom.mxRecords.length > 0
                      ? dnsResult.customMailFrom.mxRecords.join(", ")
                      : "No MX record detected"}
                  </span>
                  <Badge tone={dnsResult.customMailFrom.ready ? "success" : "warning"}>
                    {dnsResult.customMailFrom.ready ? "Ready" : "Missing MX"}
                  </Badge>
                </div>
              ) : null}
            </div>
          ) : null}
        </TitledCard>
      </div>

      {/* Unverified / Stuck Domains */}
      <TitledCard
        title={`Unverified Domains Queue (${data?.unverifiedDomains.length || 0})`}
        subtitle="Customer domains still pending SES verification or Custom MAIL FROM setup. Re-verify or inspect live DNS in one click."
      >
        {!data || data.unverifiedDomains.length === 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-secondary)", fontSize: 13 }}>
            <CheckCircle2 size={15} style={{ color: "var(--success)" }} />
            All customer domains are currently verified.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="rs-table" aria-label="Unverified domains">
              <thead>
                <tr>
                  <th>Domain</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Added</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.unverifiedDomains.map((d) => (
                  <tr key={d.id}>
                    <td className="rs-mono" style={{ fontWeight: 600 }}>
                      <Globe size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
                      {d.domain}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => onInspectUser(d.user_id)}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          color: "var(--text-primary)",
                          textDecoration: "underline",
                          cursor: "pointer",
                          fontSize: 13,
                        }}
                      >
                        {d.user_email || d.user_id.slice(0, 8)}
                      </button>
                    </td>
                    <td>
                      <Badge tone={d.status === "failed" ? "danger" : "warning"}>{d.status || "pending"}</Badge>
                    </td>
                    <td style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {new Date(d.created_at).toLocaleDateString()}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 6 }}>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busyKey === `verify_${d.id}`}
                          onClick={() => void handleVerifyDomain(d.id)}
                        >
                          <RefreshCw size={12} /> Re-verify SES
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busyKey === `dns_${d.domain}`}
                          onClick={() => void handleCheckDns(d.domain)}
                        >
                          <Search size={12} /> DNS
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TitledCard>

      {/* Failed & Bounced Emails */}
      <TitledCard
        title={`Recent Failed & Bounced Emails (${data?.failedEmails.length || 0})`}
        subtitle="Latest outbound delivery failures, bounces, and complaints across all workspaces."
      >
        {!data || data.failedEmails.length === 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-secondary)", fontSize: 13 }}>
            <Mail size={15} /> No recent failed or bounced emails.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="rs-table" aria-label="Failed and bounced emails">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Customer</th>
                  <th>From / To</th>
                  <th>Error / Reason</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {data.failedEmails.map((em) => (
                  <tr key={em.id}>
                    <td>
                      <Badge tone="danger">{em.status}</Badge>
                    </td>
                    <td>
                      {em.user_id ? (
                        <button
                          type="button"
                          onClick={() => onInspectUser(em.user_id!)}
                          style={{
                            background: "none",
                            border: "none",
                            padding: 0,
                            color: "var(--text-primary)",
                            textDecoration: "underline",
                            cursor: "pointer",
                            fontSize: 12.5,
                          }}
                        >
                          {em.user_email || em.domain_name || "Inspect"}
                        </button>
                      ) : (
                        <span style={{ fontSize: 12.5 }}>{em.domain_name || "—"}</span>
                      )}
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <div className="rs-mono">{em.from_email}</div>
                      <div style={{ color: "var(--text-muted)" }}>→ {formatToEmails(em.to_emails)}</div>
                    </td>
                    <td style={{ fontSize: 12, color: "var(--danger)", maxWidth: 280, wordBreak: "break-word" }}>
                      {em.error_message || em.subject || "Delivery failure"}
                    </td>
                    <td style={{ fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {new Date(em.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TitledCard>

      {/* API Errors & Inbound Receipt Diagnostics */}
      <TitledCard
        title={`API Errors & Inbound Receipt Logs (${data?.apiErrors.length || 0})`}
        subtitle="Recent 4xx/5xx API responses and SES inbound webhook delivery diagnostics (/api/webhooks/inbound)."
      >
        {!data || data.apiErrors.length === 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-secondary)", fontSize: 13 }}>
            <Activity size={15} /> No recent API errors or inbound receipt events.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="rs-table" aria-label="API error and inbound logs">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Endpoint</th>
                  <th>Customer</th>
                  <th>Response Detail</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {data.apiErrors.map((log) => (
                  <tr key={log.id}>
                    <td>
                      <Badge tone={log.status_code >= 500 ? "danger" : log.status_code >= 400 ? "warning" : "success"}>
                        {log.status_code}
                      </Badge>
                    </td>
                    <td className="rs-mono" style={{ fontSize: 12 }}>
                      {log.method} {log.endpoint}
                    </td>
                    <td style={{ fontSize: 12.5 }}>
                      {log.user_id ? (
                        <button
                          type="button"
                          onClick={() => onInspectUser(log.user_id!)}
                          style={{
                            background: "none",
                            border: "none",
                            padding: 0,
                            color: "var(--text-primary)",
                            textDecoration: "underline",
                            cursor: "pointer",
                            fontSize: 12.5,
                          }}
                        >
                          {log.user_email || log.user_id.slice(0, 8)}
                        </button>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>System / Unmatched</span>
                      )}
                    </td>
                    <td style={{ fontSize: 11.5, maxWidth: 320, wordBreak: "break-word" }}>
                      <code className="rs-mono" style={{ color: "var(--text-secondary)" }}>
                        {log.response_body
                          ? (typeof log.response_body === "string"
                              ? log.response_body
                              : JSON.stringify(log.response_body)
                            ).slice(0, 180)
                          : "—"}
                      </code>
                    </td>
                    <td style={{ fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TitledCard>
    </div>
  );
}
