"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Globe,
  Inbox,
  KeyRound,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  Webhook,
} from "lucide-react";
import { Badge, Button, Drawer, Field, Spinner } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";

interface DnsCheckResult {
  domain: string;
  overallStatus: "pass" | "warn" | "fail" | "info";
  summary: string;
  checks: Array<{
    id: string;
    title: string;
    status: "pass" | "warn" | "fail" | "info";
    summary: string;
    records: string[];
  }>;
  customMailFrom?: {
    host: string;
    mxRecords: string[];
    spfRecords: string[];
    ready: boolean;
  };
}

interface UserDiagnosticsPayload {
  user: {
    id: string;
    email: string;
    name?: string | null;
    plan: "free" | "pro" | "scale" | "enterprise";
    email_verified: boolean;
    is_admin: boolean;
    custom_monthly_limit?: number | null;
    is_suspended: boolean;
    subscription_status?: string | null;
    created_at: string;
  };
  domains: Array<{ id: string; domain: string; status: string; created_at: string }>;
  inboxes: Array<{
    id: string;
    address: string;
    display_name?: string | null;
    is_active: boolean;
    message_count: number;
    created_at: string;
  }>;
  apiKeys: Array<{
    id: string;
    key_name: string;
    key_prefix: string;
    is_active: boolean;
    last_used_at?: string | null;
    created_at: string;
  }>;
  recentEmails: Array<{
    id: string;
    from_email: string;
    to_emails: unknown;
    subject?: string | null;
    status: string;
    error_message?: string | null;
    domain_name?: string | null;
    created_at: string;
  }>;
  recentApiLogs: Array<{
    id: string;
    method: string;
    endpoint: string;
    status_code: number;
    duration_ms?: number | null;
    response_body?: unknown;
    created_at: string;
  }>;
  webhooks: Array<{
    id: string;
    endpoint_url: string;
    enabled: boolean;
    events: unknown;
    description?: string | null;
    created_at: string;
  }>;
  payments: Array<{
    id: string;
    reference_number: string;
    purpose: string;
    target_plan?: string | null;
    amount: string;
    currency: string;
    status: string;
    payment_mode?: string | null;
    created_at: string;
  }>;
}

type DrawerTab = "domains" | "emails" | "logs" | "inboxes" | "keys" | "payments";

function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? window.localStorage.getItem("auth_token") || "" : "";
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function formatRecipients(raw: unknown): string {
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

function toneForStatus(status: string): "success" | "warning" | "danger" | "info" | "neutral" {
  const s = (status || "").toLowerCase();
  if (["verified", "delivered", "sent", "success", "pass", "active"].includes(s)) return "success";
  if (["failed", "bounced", "complained", "fail", "error", "suspended"].includes(s)) return "danger";
  if (["pending", "warn", "initiated", "scheduled"].includes(s)) return "warning";
  return "neutral";
}

export default function UserDiagnosticsDrawer({
  userId,
  onClose,
  onUpdated,
  onImpersonate,
}: {
  userId: string | null;
  onClose: () => void;
  onUpdated: () => void;
  onImpersonate: (user: { id: string; email: string }) => void;
}) {
  const notify = useNotify();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<UserDiagnosticsPayload | null>(null);
  const [activeTab, setActiveTab] = useState<DrawerTab>("domains");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [dnsResults, setDnsResults] = useState<Record<string, DnsCheckResult>>({});

  // Inline plan & quota editor
  const [editPlan, setEditPlan] = useState<"free" | "pro" | "scale" | "enterprise">("free");
  const [editLimit, setEditLimit] = useState<string>("");

  const loadDiagnostics = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/diagnostics`, { headers: authHeaders() });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to load user diagnostics");
      setData(json.data);
      setEditPlan(json.data.user.plan);
      setEditLimit(
        json.data.user.custom_monthly_limit != null ? String(json.data.user.custom_monthly_limit) : ""
      );
    } catch (err) {
      notify.error("Could not load diagnostics", errorMessage(err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    if (userId) {
      setDnsResults({});
      setActiveTab("domains");
      void loadDiagnostics();
    } else {
      setData(null);
    }
  }, [userId, loadDiagnostics]);

  const handleSavePlanAndQuota = async () => {
    if (!data) return;
    setBusyAction("save_plan");
    try {
      const parsedLimit = editLimit.trim() === "" ? null : Number(editLimit.trim());
      if (parsedLimit !== null && (!Number.isInteger(parsedLimit) || parsedLimit < 10)) {
        throw new Error("Custom monthly limit must be an integer >= 10 (or leave blank for plan default).");
      }
      const res = await fetch(`/api/admin/users/${data.user.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({
          plan: editPlan,
          custom_monthly_limit: parsedLimit,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to update user");
      notify.success("Account updated", `${data.user.email} is now on ${editPlan.toUpperCase()}.`);
      await loadDiagnostics();
      onUpdated();
    } catch (err) {
      notify.error("Update failed", errorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const runAction = async (
    key: string,
    body: Record<string, unknown>,
    onSuccess?: (json: Record<string, unknown>) => void
  ) => {
    setBusyAction(key);
    try {
      const res = await fetch("/api/admin/troubleshoot/action", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Action failed");
      if (json.message) {
        notify.success("Action completed", json.message);
      }
      onSuccess?.(json);
    } catch (err) {
      notify.error("Action failed", errorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const subTabs: Array<{ key: DrawerTab; label: string; count: number; icon: React.ReactNode }> = data
    ? [
        { key: "domains", label: "Domains & DNS", count: data.domains.length, icon: <Globe size={13} /> },
        { key: "emails", label: "Emails", count: data.recentEmails.length, icon: <Mail size={13} /> },
        { key: "logs", label: "API & Inbound", count: data.recentApiLogs.length, icon: <AlertTriangle size={13} /> },
        { key: "inboxes", label: "Inboxes", count: data.inboxes.length, icon: <Inbox size={13} /> },
        { key: "keys", label: "Keys & Webhooks", count: data.apiKeys.length + data.webhooks.length, icon: <KeyRound size={13} /> },
        { key: "payments", label: "Payments", count: data.payments.length, icon: <CreditCard size={13} /> },
      ]
    : [];

  return (
    <Drawer
      open={Boolean(userId)}
      onClose={onClose}
      title={data ? `Troubleshoot: ${data.user.email}` : "User Diagnostics"}
      subtitle={
        data
          ? `${data.user.name || "No display name"} · Joined ${new Date(data.user.created_at).toLocaleDateString()}`
          : "Loading workspace diagnostics..."
      }
    >
      {loading && !data ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
          <Spinner />
        </div>
      ) : data ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Status + 1-click Support Actions */}
          <div
            style={{
              padding: 14,
              borderRadius: 10,
              background: "var(--bg-subtle)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <Badge tone={data.user.plan === "free" ? "neutral" : "success"}>
                  {data.user.plan.toUpperCase()}
                </Badge>
                <Badge tone={data.user.email_verified ? "success" : "warning"}>
                  {data.user.email_verified ? "Email Verified" : "Unverified Email"}
                </Badge>
                {data.user.is_suspended ? <Badge tone="danger">Suspended</Badge> : null}
                {data.user.is_admin ? <Badge tone="info">Admin</Badge> : null}
              </div>
              <Button size="sm" variant="secondary" onClick={() => void loadDiagnostics()} loading={loading}>
                <RefreshCw size={12} /> Refresh
              </Button>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Button
                size="sm"
                variant="primary"
                onClick={() => onImpersonate({ id: data.user.id, email: data.user.email })}
              >
                <UserCheck size={13} /> Impersonate Workspace
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busyAction === "reset_pw"}
                onClick={() =>
                  void runAction("reset_pw", {
                    action: "send_password_reset",
                    userId: data.user.id,
                  })
                }
              >
                <Send size={13} /> Send Password Reset
              </Button>
              {!data.user.email_verified ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busyAction === "verify_email"}
                  onClick={() =>
                    void runAction(
                      "verify_email",
                      { action: "verify_user_email", userId: data.user.id },
                      () => {
                        void loadDiagnostics();
                        onUpdated();
                      }
                    )
                  }
                >
                  <CheckCircle2 size={13} /> Mark Email Verified
                </Button>
              ) : null}
              {data.user.is_suspended ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busyAction === "unsuspend"}
                  onClick={() =>
                    void runAction(
                      "unsuspend",
                      { action: "unsuspend_user", userId: data.user.id },
                      () => {
                        void loadDiagnostics();
                        onUpdated();
                      }
                    )
                  }
                >
                  <ShieldAlert size={13} /> Unsuspend Account
                </Button>
              ) : null}
            </div>
          </div>

          {/* Plan & Custom Quota Quick Editor */}
          <div
            style={{
              padding: 14,
              borderRadius: 10,
              border: "1px solid var(--border-subtle)",
              background: "var(--bg-surface)",
              display: "grid",
              gridTemplateColumns: "1fr 1fr auto",
              gap: 10,
              alignItems: "end",
            }}
          >
            <Field label="Subscription Plan">
              <select
                className="rs-input"
                value={editPlan}
                onChange={(e) => setEditPlan(e.target.value as "free" | "pro" | "scale" | "enterprise")}
              >
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="scale">Scale</option>
                <option value="enterprise">Enterprise</option>
              </select>
            </Field>
            <Field label="Custom Monthly Limit (optional)">
              <input
                type="number"
                className="rs-input rs-mono"
                placeholder="Plan default"
                value={editLimit}
                onChange={(e) => setEditLimit(e.target.value)}
              />
            </Field>
            <Button
              size="sm"
              variant="primary"
              loading={busyAction === "save_plan"}
              onClick={() => void handleSavePlanAndQuota()}
              style={{ height: 38 }}
            >
              Save Plan
            </Button>
          </div>

          {/* Diagnostic Sub-tabs */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid var(--border-subtle)", paddingBottom: 10 }}>
            {subTabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 10px",
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: activeTab === t.key ? 600 : 500,
                  border: activeTab === t.key ? "1px solid var(--border-strong)" : "1px solid transparent",
                  background: activeTab === t.key ? "var(--bg-subtle)" : "transparent",
                  color: activeTab === t.key ? "var(--text-primary)" : "var(--text-secondary)",
                  cursor: "pointer",
                }}
              >
                {t.icon}
                <span>{t.label}</span>
                <span className="rs-mono" style={{ fontSize: 11, opacity: 0.75 }}>
                  ({t.count})
                </span>
              </button>
            ))}
          </div>

          {/* TAB: DOMAINS & DNS */}
          {activeTab === "domains" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {data.domains.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  This user has not added any domains yet.
                </div>
              ) : (
                data.domains.map((dom) => {
                  const dnsResult = dnsResults[dom.domain];
                  return (
                    <div
                      key={dom.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        border: "1px solid var(--border-subtle)",
                        background: "var(--bg-subtle)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13.5 }} className="rs-mono">
                            {dom.domain}
                          </div>
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                            Added {new Date(dom.created_at).toLocaleDateString()}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <Badge tone={toneForStatus(dom.status)}>{dom.status || "pending"}</Badge>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busyAction === `verify_${dom.id}`}
                            onClick={() =>
                              void runAction(
                                `verify_${dom.id}`,
                                { action: "verify_domain", domainId: dom.id },
                                () => void loadDiagnostics()
                              )
                            }
                          >
                            <RefreshCw size={12} /> Re-verify SES
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busyAction === `dns_${dom.domain}`}
                            onClick={() =>
                              void runAction(
                                `dns_${dom.domain}`,
                                { action: "check_dns", domain: dom.domain },
                                (json) => {
                                  if (json.data) {
                                    setDnsResults((prev) => ({
                                      ...prev,
                                      [dom.domain]: json.data as DnsCheckResult,
                                    }));
                                  }
                                }
                              )
                            }
                          >
                            <Search size={12} /> Check Live DNS
                          </Button>
                        </div>
                      </div>

                      {dnsResult ? (
                        <div
                          style={{
                            padding: 10,
                            borderRadius: 8,
                            background: "var(--bg-surface)",
                            border: "1px solid var(--border-subtle)",
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                            fontSize: 12,
                          }}
                        >
                          <div style={{ fontWeight: 600 }}>{dnsResult.summary}</div>
                          {dnsResult.checks.map((c) => (
                            <div key={c.id} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                              <span>
                                <strong>{c.title}:</strong> {c.summary}
                              </span>
                              <Badge tone={toneForStatus(c.status)}>{c.status}</Badge>
                            </div>
                          ))}
                          {dnsResult.customMailFrom ? (
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, borderTop: "1px solid var(--border-subtle)", paddingTop: 6 }}>
                              <span>
                                <strong>Custom MAIL FROM ({dnsResult.customMailFrom.host}):</strong>{" "}
                                {dnsResult.customMailFrom.mxRecords.length > 0
                                  ? dnsResult.customMailFrom.mxRecords.join(", ")
                                  : "No MX record found"}
                              </span>
                              <Badge tone={dnsResult.customMailFrom.ready ? "success" : "warning"}>
                                {dnsResult.customMailFrom.ready ? "Ready" : "Missing MX"}
                              </Badge>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          ) : null}

          {/* TAB: RECENT EMAILS */}
          {activeTab === "emails" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {data.recentEmails.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  No sent emails recorded for this user.
                </div>
              ) : (
                data.recentEmails.map((em) => (
                  <div
                    key={em.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-subtle)",
                      fontSize: 12.5,
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                      <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {em.subject || "(No subject)"}
                      </strong>
                      <Badge tone={toneForStatus(em.status)}>{em.status}</Badge>
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                      From <code className="rs-mono">{em.from_email}</code> →{" "}
                      <code className="rs-mono">{formatRecipients(em.to_emails)}</code>
                    </div>
                    {em.error_message ? (
                      <div style={{ fontSize: 11.5, color: "var(--danger)", marginTop: 2 }}>
                        Error: {em.error_message}
                      </div>
                    ) : null}
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {new Date(em.created_at).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {/* TAB: API & INBOUND LOGS */}
          {activeTab === "logs" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {data.recentApiLogs.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  No API or inbound delivery logs recorded for this user.
                </div>
              ) : (
                data.recentApiLogs.map((log) => (
                  <div
                    key={log.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-subtle)",
                      fontSize: 12,
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <code className="rs-mono" style={{ fontWeight: 600 }}>
                        {log.method} {log.endpoint}
                      </code>
                      <Badge tone={log.status_code >= 500 ? "danger" : log.status_code >= 400 ? "warning" : "success"}>
                        {log.status_code}
                      </Badge>
                    </div>
                    {log.response_body ? (
                      <code
                        className="rs-mono"
                        style={{
                          fontSize: 11,
                          color: "var(--text-secondary)",
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-word",
                        }}
                      >
                        {typeof log.response_body === "string"
                          ? log.response_body.slice(0, 260)
                          : JSON.stringify(log.response_body).slice(0, 260)}
                      </code>
                    ) : null}
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {new Date(log.created_at).toLocaleString()}
                      {log.duration_ms != null ? ` · ${log.duration_ms} ms` : ""}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {/* TAB: INBOXES */}
          {activeTab === "inboxes" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {data.inboxes.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  No inbound mailboxes configured for this user.
                </div>
              ) : (
                data.inboxes.map((ib) => (
                  <div
                    key={ib.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-subtle)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <div>
                      <div className="rs-mono" style={{ fontWeight: 600, fontSize: 13 }}>
                        {ib.address}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {ib.display_name || "Mailbox"} · {ib.message_count} messages
                      </div>
                    </div>
                    <Badge tone={ib.is_active ? "success" : "neutral"}>
                      {ib.is_active ? "Active" : "Paused"}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {/* TAB: KEYS & WEBHOOKS */}
          {activeTab === "keys" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 6 }}>
                  API Keys ({data.apiKeys.length})
                </div>
                {data.apiKeys.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>No API keys created.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {data.apiKeys.map((k) => (
                      <div
                        key={k.id}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          border: "1px solid var(--border-subtle)",
                          background: "var(--bg-subtle)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{k.key_name}</div>
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                            <code className="rs-mono">{k.key_prefix}…</code> ·{" "}
                            {k.last_used_at ? `Last used ${new Date(k.last_used_at).toLocaleDateString()}` : "Never used"}
                          </div>
                        </div>
                        <Badge tone={k.is_active ? "success" : "danger"}>
                          {k.is_active ? "Active" : "Revoked"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 6, display: "flex", alignItems: "center", gap: 5 }}>
                  <Webhook size={13} /> Webhooks ({data.webhooks.length})
                </div>
                {data.webhooks.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>No webhooks configured.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {data.webhooks.map((w) => (
                      <div
                        key={w.id}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          border: "1px solid var(--border-subtle)",
                          background: "var(--bg-subtle)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <code className="rs-mono" style={{ fontSize: 12, wordBreak: "break-all" }}>
                          {w.endpoint_url}
                        </code>
                        <Badge tone={w.enabled ? "success" : "neutral"}>{w.enabled ? "Enabled" : "Disabled"}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* TAB: PAYMENTS */}
          {activeTab === "payments" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {data.payments.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  No payment transactions found for this user.
                </div>
              ) : (
                data.payments.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-subtle)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        ${Number(p.amount).toFixed(2)} {p.currency} ·{" "}
                        {p.purpose === "plan_upgrade" ? `Plan Upgrade (${p.target_plan})` : "Domain Order"}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        <code className="rs-mono">{p.reference_number}</code> ·{" "}
                        {new Date(p.created_at).toLocaleString()}
                      </div>
                    </div>
                    <Badge tone={toneForStatus(p.status)}>{p.status}</Badge>
                  </div>
                ))
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </Drawer>
  );
}
