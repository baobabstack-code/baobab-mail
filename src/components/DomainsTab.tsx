"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Globe,
  Mail,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { PageHeader, PanelCard } from "./ui/Layout";
import { Alert, Badge, Button, EmptyState, Field, Modal, Spinner, Switch, Tooltip } from "./ui/primitives";
import StatusBadge from "./ui/StatusBadge";
import CopyField from "./ui/CopyField";
import ConfirmDialog from "./ui/ConfirmDialog";
import { errorMessage, useNotify } from "./ui/toast";

export interface ProviderInfo {
  name: "ses" | "brevo";
  label: string;
  smtpMode: "per-domain" | "shared";
}

interface DnsRecord {
  type: string;
  name: string;
  value: string;
  ttl?: number;
  description?: string;
}

interface SmtpCredentials {
  username: string;
  password: string;
  server: string;
  port: number;
  shared?: boolean;
}

interface Domain {
  id: string;
  domain: string;
  status: "pending" | "verified" | "failed";
  provider?: string;
  region?: string;
  open_tracking?: boolean;
  click_tracking?: boolean;
  tls?: "opportunistic" | "enforced";
  dns_records: DnsRecord[];
  smtp_credentials?: SmtpCredentials;
  created_at: string;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function DomainsTab(_props: { provider?: ProviderInfo | null }) {
  void _props;
  const notify = useNotify();

  const [domains, setDomains] = useState<Domain[]>([]);
  const [loading, setLoading] = useState(true);
  const [newDomain, setNewDomain] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [dnsDomain, setDnsDomain] = useState<Domain | null>(null);
  const [settingsDomain, setSettingsDomain] = useState<Domain | null>(null);
  const [smtp, setSmtp] = useState<{ domain: Domain; credentials: SmtpCredentials } | null>(null);
  const [toDelete, setToDelete] = useState<Domain | null>(null);
  const [smtpToDelete, setSmtpToDelete] = useState<Domain | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await api.getDomains();
      setDomains(response.data.domains);
    } catch (error) {
      notify.error("Couldn't load domains", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const replaceDomain = (updated: Partial<Domain> & { id: string }) => {
    setDomains((list) => list.map((d) => (d.id === updated.id ? { ...d, ...updated } : d)));
    setDnsDomain((d) => (d && d.id === updated.id ? { ...d, ...updated } : d));
    setSettingsDomain((d) => (d && d.id === updated.id ? { ...d, ...updated } : d));
  };

  const addDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = newDomain.trim().toLowerCase();
    if (!value) return;
    setAdding(true);
    try {
      const response = await api.addDomain(value);
      const domain: Domain = response.data.domain;
      setDomains((list) => [domain, ...list.filter((d) => d.id !== domain.id)]);
      setNewDomain("");
      setDnsDomain(domain);
      notify.success("Domain added", "Add the DNS records below, then click Verify.");
    } catch (error) {
      notify.error("Couldn't add domain", errorMessage(error));
    } finally {
      setAdding(false);
    }
  };

  const verify = async (domain: Domain) => {
    setBusyId(domain.id);
    try {
      const response = await api.verifyDomain(domain.id);
      replaceDomain({ id: domain.id, status: response.data.status });
      if (response.data.verified) notify.success("Domain verified", `${domain.domain} is ready to send.`);
      else notify.info("Not verified yet", "DNS changes can take up to an hour to propagate. Try again shortly.");
    } catch (error) {
      notify.error("Verification failed", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const refreshDns = async (domain: Domain) => {
    setBusyId(domain.id);
    try {
      const response = await api.refreshDomainDns(domain.id);
      if (response.data?.dnsRecords) replaceDomain({ id: domain.id, dns_records: response.data.dnsRecords });
      notify.success("DNS records refreshed", response.message);
    } catch (error) {
      await load();
      notify.warning("Records refreshed", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const updateTracking = async (
    domain: Domain,
    patch: { open_tracking?: boolean; click_tracking?: boolean; tls?: "opportunistic" | "enforced" }
  ) => {
    setBusyId(domain.id);
    try {
      const res = await api.updateDomain(domain.id, patch);
      replaceDomain({ id: domain.id, ...(res.data?.domain ?? patch) });
      notify.success("Domain settings updated");
    } catch (error) {
      notify.error("Couldn't update domain", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusyId(toDelete.id);
    try {
      await api.deleteDomain(toDelete.id);
      setDomains((list) => list.filter((d) => d.id !== toDelete.id));
      notify.success("Domain deleted", `${toDelete.domain} and its domain-scoped API keys were removed.`);
      setToDelete(null);
    } catch (error) {
      notify.error("Couldn't delete domain", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const openSmtp = async (domain: Domain) => {
    if (domain.smtp_credentials) {
      setSmtp({ domain, credentials: domain.smtp_credentials });
      return;
    }
    setBusyId(domain.id);
    try {
      const response = await api.createSmtpCredentials(domain.id);
      const credentials: SmtpCredentials = response.credentials;
      if (!credentials.shared) {
        replaceDomain({ id: domain.id, smtp_credentials: credentials });
      }
      setSmtp({ domain, credentials });
    } catch (error) {
      notify.error("Couldn't load SMTP credentials", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const removeSmtp = async () => {
    if (!smtpToDelete) return;
    setBusyId(smtpToDelete.id);
    try {
      await api.deleteSmtpCredentials(smtpToDelete.id);
      replaceDomain({ id: smtpToDelete.id, smtp_credentials: undefined });
      if (smtp?.domain.id === smtpToDelete.id) setSmtp(null);
      notify.success("SMTP credentials removed");
      setSmtpToDelete(null);
    } catch (error) {
      notify.error("Couldn't remove SMTP credentials", errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Domains"
        description="Verify your sending domains with SPF, DKIM, and DMARC records and configure tracking and TLS."
      />

      <PanelCard style={{ marginBottom: 18 }}>
        <form
          onSubmit={addDomain}
          style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 12 }}
        >
          <Field label="Domain name" htmlFor="new-domain-input" className="rs-field" >
            <input
              id="new-domain-input"
              type="text"
              className="rs-input"
              style={{ minWidth: 280 }}
              placeholder="mail.yourdomain.com"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              disabled={adding}
            />
          </Field>
          <Button type="submit" variant="primary" loading={adding} disabled={!newDomain.trim()}>
            <Plus size={15} /> Add domain
          </Button>
        </form>
      </PanelCard>

      <div className="rs-card" style={{ overflow: "hidden" }}>
        {loading ? (
          <Spinner label="Loading domains…" />
        ) : domains.length === 0 ? (
          <EmptyState
            icon={<Globe size={22} />}
            title="No domains yet"
            description="Add a domain above to generate its SPF, DKIM, and DMARC DNS records."
          />
        ) : (
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label="Domains">
              <thead>
                <tr>
                  <th>Domain</th>
                  <th>Status</th>
                  <th>Region</th>
                  <th>Tracking</th>
                  <th>Added</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {domains.map((domain) => {
                  const busy = busyId === domain.id;
                  return (
                    <tr key={domain.id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <Globe size={15} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                          <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>{domain.domain}</span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={domain.status} />
                      </td>
                      <td>
                        <Badge tone="neutral">
                          <span className="rs-mono">{domain.region || "us-east-1"}</span>
                        </Badge>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6 }}>
                          {domain.open_tracking ? <Badge tone="info">Opens</Badge> : null}
                          {domain.click_tracking ? <Badge tone="info">Clicks</Badge> : null}
                          {!domain.open_tracking && !domain.click_tracking ? (
                            <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Off</span>
                          ) : null}
                        </div>
                      </td>
                      <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>
                        {formatDate(domain.created_at)}
                      </td>
                      <td>
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
                          {domain.status !== "verified" ? (
                            <Tooltip content="Check DNS records and verify this domain">
                              <Button
                                variant="primary"
                                size="sm"
                                loading={busy}
                                onClick={() => verify(domain)}
                              >
                                Verify
                              </Button>
                            </Tooltip>
                          ) : null}
                          <Tooltip content="View SPF, DKIM, and DMARC DNS records">
                            <Button variant="secondary" size="sm" onClick={() => setDnsDomain(domain)}>
                              DNS
                            </Button>
                          </Tooltip>
                          <Tooltip content="Tracking & TLS settings">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Settings for ${domain.domain}`}
                              onClick={() => setSettingsDomain(domain)}
                            >
                              <Settings2 size={14} />
                            </Button>
                          </Tooltip>
                          <Tooltip
                            content={
                              domain.status === "verified"
                                ? "View SMTP relay credentials (port 587)"
                                : "Verify domain first to unlock SMTP credentials"
                            }
                          >
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`SMTP for ${domain.domain}`}
                              disabled={busy}
                              onClick={() => openSmtp(domain)}
                            >
                              <Mail size={14} />
                            </Button>
                          </Tooltip>
                          <Tooltip content="Delete domain and domain-scoped keys">
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete ${domain.domain}`}
                              disabled={busy}
                              onClick={() => setToDelete(domain)}
                            >
                              <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                            </Button>
                          </Tooltip>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* DNS Records Modal */}
      <Modal
        open={!!dnsDomain}
        onClose={() => setDnsDomain(null)}
        size="lg"
        title={dnsDomain ? `DNS records for ${dnsDomain.domain}` : "DNS records"}
        subtitle="Publish these records at your DNS provider, then click Verify."
        footer={
          dnsDomain ? (
            <>
              <Button variant="secondary" loading={busyId === dnsDomain.id} onClick={() => refreshDns(dnsDomain)}>
                <RefreshCw size={14} /> Refresh records
              </Button>
              <Button variant="primary" loading={busyId === dnsDomain.id} onClick={() => verify(dnsDomain)}>
                <CheckCircle2 size={14} /> Verify domain
              </Button>
            </>
          ) : null
        }
      >
        {dnsDomain ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <StatusBadge status={dnsDomain.status} />
              <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                DNS propagation typically takes 5–30 minutes.
              </span>
            </div>
            {(dnsDomain.dns_records || []).length === 0 ? (
              <Alert intent="warning">
                No DNS records were returned yet. Click Refresh records to fetch the latest records.
              </Alert>
            ) : (
              dnsDomain.dns_records.map((rec, idx) => (
                <div
                  key={`${rec.type}-${rec.name}-${idx}`}
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Badge tone="info">{rec.type}</Badge>
                      <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}>
                        {rec.description || `${rec.type} record`}
                      </span>
                    </div>
                    {rec.ttl ? (
                      <span className="rs-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        TTL {rec.ttl}
                      </span>
                    ) : null}
                  </div>
                  <CopyField label="Host / Name" value={rec.name} />
                  <CopyField label="Value" value={rec.value} />
                </div>
              ))
            )}
          </div>
        ) : null}
      </Modal>

      {/* Tracking & TLS Settings Modal */}
      <Modal
        open={!!settingsDomain}
        onClose={() => setSettingsDomain(null)}
        title={settingsDomain ? `Configuration — ${settingsDomain.domain}` : "Domain configuration"}
        subtitle="Control click tracking, open tracking, and TLS policy."
        footer={
          <Button variant="primary" onClick={() => setSettingsDomain(null)}>
            Done
          </Button>
        }
      >
        {settingsDomain ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div>
                <div style={{ fontWeight: 500 }}>Click Tracking</div>
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                  Track when recipients click links inside your HTML emails.
                </div>
              </div>
              <Switch
                checked={!!settingsDomain.click_tracking}
                disabled={busyId === settingsDomain.id}
                ariaLabel="Toggle click tracking"
                onChange={(v) => updateTracking(settingsDomain, { click_tracking: v })}
              />
            </div>

            <div style={{ height: 1, background: "var(--border-subtle)" }} />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <div>
                <div style={{ fontWeight: 500 }}>Open Tracking</div>
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                  Track when recipients open messages via a tracking pixel.
                </div>
              </div>
              <Switch
                checked={!!settingsDomain.open_tracking}
                disabled={busyId === settingsDomain.id}
                ariaLabel="Toggle open tracking"
                onChange={(v) => updateTracking(settingsDomain, { open_tracking: v })}
              />
            </div>

            <div style={{ height: 1, background: "var(--border-subtle)" }} />

            <Field
              label="TLS Policy"
              hint="Opportunistic TLS attempts encrypted delivery and falls back if unsupported; Enforced requires TLS."
            >
              <select
                className="rs-select"
                value={settingsDomain.tls || "opportunistic"}
                disabled={busyId === settingsDomain.id}
                onChange={(e) =>
                  updateTracking(settingsDomain, { tls: e.target.value as "opportunistic" | "enforced" })
                }
              >
                <option value="opportunistic">Opportunistic TLS (recommended)</option>
                <option value="enforced">Enforced TLS</option>
              </select>
            </Field>
          </div>
        ) : null}
      </Modal>

      {/* SMTP Credentials Modal */}
      <Modal
        open={!!smtp}
        onClose={() => setSmtp(null)}
        title={smtp ? `SMTP credentials — ${smtp.domain.domain}` : "SMTP credentials"}
        subtitle="Connect any SMTP client, Nodemailer, or legacy application."
        footer={
          smtp ? (
            <>
              {!smtp.credentials.shared ? (
                <Button variant="danger" onClick={() => setSmtpToDelete(smtp.domain)}>
                  Revoke SMTP credentials
                </Button>
              ) : null}
              <Button variant="primary" onClick={() => setSmtp(null)}>
                Close
              </Button>
            </>
          ) : null
        }
      >
        {smtp ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {smtp.credentials.shared ? (
              <Alert intent="info" title="SMTP relay credentials">
                Use these credentials with STARTTLS on port {smtp.credentials.port} to send from{" "}
                {smtp.domain.domain}.
              </Alert>
            ) : (
              <Alert intent="success" title="Domain SMTP credentials">
                <ShieldCheck size={14} style={{ verticalAlign: "middle", marginRight: 4 }} />
                Scoped exclusively to {smtp.domain.domain}.
              </Alert>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
              <CopyField label="SMTP Host" value={smtp.credentials.server} />
              <CopyField label="Port (STARTTLS)" value={String(smtp.credentials.port)} />
            </div>
            <CopyField label="Username" value={smtp.credentials.username} />
            <CopyField label="Password" value={smtp.credentials.password} mask />
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        title={`Delete ${toDelete?.domain}?`}
        busy={busyId === toDelete?.id}
        onCancel={() => setToDelete(null)}
        onConfirm={remove}
      >
        This removes the domain and any API keys pinned to it. This cannot be undone.
      </ConfirmDialog>

      <ConfirmDialog
        open={!!smtpToDelete}
        title={`Revoke SMTP credentials for ${smtpToDelete?.domain}?`}
        confirmLabel="Revoke"
        busy={busyId === smtpToDelete?.id}
        onCancel={() => setSmtpToDelete(null)}
        onConfirm={removeSmtp}
      >
        Apps authenticating over SMTP with these credentials will stop sending immediately.
      </ConfirmDialog>
    </>
  );
}
