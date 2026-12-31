"use client";

import { useEffect, useState } from "react";
import { KeyRound, Plus, Shield, Trash2, X } from "lucide-react";
import { api } from "@/lib/api";
import { PageHeader } from "./ui/Layout";
import { Alert, Badge, Button, EmptyState, Field, Modal, Spinner, Tooltip } from "./ui/primitives";
import CopyField from "./ui/CopyField";
import ConfirmDialog from "./ui/ConfirmDialog";
import ViewToggle, { useViewMode } from "./ui/ViewToggle";
import { errorMessage, useNotify } from "./ui/toast";

interface Domain {
  id: string;
  domain: string;
  status: string;
}

interface ApiKey {
  id: string;
  domain_id: string | null;
  key_name: string;
  key_prefix: string;
  permissions: string[];
  permission_level?: "full_access" | "sending_access";
  is_sandbox?: boolean;
  last_used_at?: string;
  created_at: string;
  domains?: { domain: string } | null;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export default function ApiKeysTab() {
  const notify = useNotify();
  const [viewMode, setViewMode] = useViewMode("apikeys");

  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [permissionLevel, setPermissionLevel] = useState<"full_access" | "sending_access">("full_access");
  const [isSandbox, setIsSandbox] = useState(false);
  const [domainId, setDomainId] = useState("");
  const [keyName, setKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);

  const [toDelete, setToDelete] = useState<ApiKey | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [keysRes, domainsRes] = await Promise.all([api.getApiKeys(), api.getDomains()]);
        setApiKeys(keysRes.data.apiKeys);
        setDomains(domainsRes.data.domains.filter((d: Domain) => d.status === "verified"));
      } catch (error) {
        notify.error("Couldn't load API keys", errorMessage(error));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreate = () => {
    setPermissionLevel("full_access");
    setIsSandbox(false);
    setDomainId(domains[0]?.id ?? "");
    setKeyName("");
    setCreateOpen(true);
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    if (permissionLevel === "sending_access" && !domainId) return;

    setCreating(true);
    try {
      const targetDomain = permissionLevel === "full_access" ? null : domainId;
      const perms = permissionLevel === "full_access" ? ["send", "full_access"] : ["send"];
      const response = await api.createApiKey(targetDomain, keyName.trim(), perms, permissionLevel, isSandbox);
      const domain = domains.find((d) => d.id === targetDomain);
      setApiKeys((list) => [
        {
          ...response.data.apiKey,
          domains: response.data.apiKey.domains ?? (domain ? { domain: domain.domain } : null),
        },
        ...list,
      ]);
      setCreatedKey(response.data.apiKey.key);
      setCreateOpen(false);
      notify.success(
        isSandbox ? "Sandbox API key created" : "API key created",
        isSandbox
          ? "Emails sent with this key are captured safely without reaching real recipients."
          : "Copy it now — it will not be shown again."
      );
    } catch (error) {
      notify.error("Couldn't create API key", errorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteApiKey(toDelete.id);
      setApiKeys((list) => list.filter((k) => k.id !== toDelete.id));
      notify.success("API key revoked", `"${toDelete.key_name}" can no longer authenticate.`);
      setToDelete(null);
    } catch (error) {
      notify.error("Couldn't delete API key", errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="API Keys"
        description="Authenticate with the Baobab Mail REST API using scoped Bearer tokens."
        actions={
          <>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
            <Tooltip content="Generate a Full Access or single-domain Sending Access bm_... API key" position="bottom">
              <Button variant="primary" data-tour="apikeys-create" onClick={openCreate} disabled={loading}>
                <Plus size={15} /> Create API Key
              </Button>
            </Tooltip>
          </>
        }
      />

      {createdKey ? (
        <div style={{ marginBottom: 18 }}>
          <Alert
            intent="success"
            title="Your new API key"
            action={
              <Button variant="ghost" size="sm" iconOnly aria-label="Dismiss" onClick={() => setCreatedKey(null)}>
                <X size={15} />
              </Button>
            }
          >
            <p style={{ margin: "4px 0 10px" }}>
              Copy and store this token securely. For your protection, you won&apos;t be able to view it again.
            </p>
            <CopyField value={createdKey} />
          </Alert>
        </div>
      ) : null}

      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading API keys…" />
        </div>
      ) : apiKeys.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<KeyRound size={22} />}
            title="No API keys yet"
            description="Create a Full access or Sending access API key to integrate Baobab Mail with your app."
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus size={15} /> Create API Key
              </Button>
            }
          />
        </div>
      ) : viewMode === "cards" ? (
        <div className="rs-card-grid">
          {apiKeys.map((key) => {
            const isFull =
              key.permission_level === "full_access" ||
              key.permissions.includes("full_access") ||
              !key.domain_id;
            return (
              <div key={key.id} className="rs-item-card">
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <KeyRound size={15} style={{ color: "var(--accent)", flexShrink: 0 }} />
                    <span style={{ fontWeight: 600, fontSize: 14.5, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {key.key_name}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {key.is_sandbox ? <Badge tone="warning">Sandbox</Badge> : null}
                    <Badge tone={isFull ? "info" : "neutral"}>
                      {isFull ? "Full access" : "Sending access"}
                    </Badge>
                  </div>
                </div>

                <div className="rs-mono" style={{ fontSize: 12.5, color: "var(--text-secondary)", padding: "6px 10px", borderRadius: 8, background: "var(--bg-subtle)", border: "1px solid var(--border-subtle)" }}>
                  {key.key_prefix}_••••••••
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: 12.5, color: "var(--text-secondary)" }}>
                  <span>Scope: <strong>{key.domains?.domain ?? "All domains"}</strong></span>
                  <span>·</span>
                  <span>Last used: {key.last_used_at ? formatDate(key.last_used_at) : "Never"}</span>
                </div>

                <div className="rs-item-card-foot">
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Created {formatDate(key.created_at)}</span>
                  <Tooltip content="Revoke API key immediately">
                    <Button variant="ghost" size="sm" aria-label={`Delete ${key.key_name}`} onClick={() => setToDelete(key)}>
                      <Trash2 size={14} style={{ color: "var(--accent-rose)" }} /> Revoke
                    </Button>
                  </Tooltip>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label="API keys">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Token</th>
                  <th>Permission</th>
                  <th>Domain</th>
                  <th>Last Used</th>
                  <th>Created</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {apiKeys.map((key) => {
                  const isFull =
                    key.permission_level === "full_access" ||
                    key.permissions.includes("full_access") ||
                    !key.domain_id;
                  return (
                    <tr key={key.id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <KeyRound size={14} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
                          <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>{key.key_name}</span>
                        </div>
                      </td>
                      <td>
                        <span className="rs-mono" style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                          {key.key_prefix}_••••••••
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <Tooltip
                            content={
                              isFull
                                ? "Can manage domains, templates, webhooks, audiences, and send emails."
                                : "Can only send emails from its pinned domain."
                            }
                          >
                            <Badge tone={isFull ? "info" : "neutral"}>
                              {isFull ? "Full access" : "Sending access"}
                            </Badge>
                          </Tooltip>
                          {key.is_sandbox ? <Badge tone="warning">Sandbox</Badge> : null}
                        </div>
                      </td>
                      <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>
                        {key.domains?.domain ?? "All domains"}
                      </td>
                      <td style={{ color: "var(--text-muted)", fontSize: 13 }}>
                        {key.last_used_at ? formatDate(key.last_used_at) : "Never"}
                      </td>
                      <td style={{ color: "var(--text-muted)", fontSize: 13 }}>{formatDate(key.created_at)}</td>
                      <td>
                        <div style={{ display: "flex", justifyContent: "flex-end" }}>
                          <Tooltip content="Revoke API key immediately">
                            <Button
                              variant="ghost"
                              size="sm"
                              iconOnly
                              aria-label={`Delete ${key.key_name}`}
                              onClick={() => setToDelete(key)}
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
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => !creating && setCreateOpen(false)}
        title="Add API Key"
        subtitle="Choose a name and permission scope for this token."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-api-key-form"
              variant="primary"
              loading={creating}
              disabled={!keyName.trim() || (permissionLevel === "sending_access" && !domainId)}
            >
              Add
            </Button>
          </>
        }
      >
        <form id="create-api-key-form" onSubmit={create} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Field label="Name" required hint="Identify where this key is used, e.g. Production API.">
            <input
              type="text"
              className="rs-input"
              placeholder="Production app"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              required
            />
          </Field>

          <Field label="Permission">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <button
                type="button"
                onClick={() => setPermissionLevel("full_access")}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  textAlign: "left",
                  border: "1px solid",
                  borderColor: permissionLevel === "full_access" ? "var(--border-strong)" : "var(--border-subtle)",
                  background: permissionLevel === "full_access" ? "var(--bg-active)" : "var(--bg-input)",
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 500, fontSize: 13.5 }}>
                  <Shield size={14} /> Full access
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                  Create, read, update, and delete any resource across all domains.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPermissionLevel("sending_access")}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  textAlign: "left",
                  border: "1px solid",
                  borderColor: permissionLevel === "sending_access" ? "var(--border-strong)" : "var(--border-subtle)",
                  background: permissionLevel === "sending_access" ? "var(--bg-active)" : "var(--bg-input)",
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 500, fontSize: 13.5 }}>
                  <KeyRound size={14} /> Sending access
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                  Restricted to sending emails from one verified domain only.
                </div>
              </button>
            </div>
          </Field>

          {permissionLevel === "sending_access" ? (
            domains.length === 0 ? (
              <Alert intent="warning" title="No verified domains">
                Verify a domain on the Domains page first, or select Full access.
              </Alert>
            ) : (
              <Field label="Domain" required>
                <select className="rs-select" value={domainId} onChange={(e) => setDomainId(e.target.value)} required>
                  {domains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.domain}
                    </option>
                  ))}
                </select>
              </Field>
            )
          ) : null}

          <label
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              padding: 12,
              borderRadius: 10,
              border: "1px solid var(--border-subtle)",
              background: isSandbox ? "var(--bg-active)" : "var(--bg-input)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={isSandbox}
              onChange={(e) => setIsSandbox(e.target.checked)}
              style={{ marginTop: 3 }}
            />
            <div>
              <div style={{ fontWeight: 500, fontSize: 13.5, color: "var(--text-primary)" }}>
                Sandbox mode (capture without sending)
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                Safely stores emails in Emails → Sandbox without calling AWS SES, firing production webhooks, or consuming sending quota.
              </div>
            </div>
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        title={`Revoke "${toDelete?.key_name}"?`}
        confirmLabel="Revoke key"
        busy={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={remove}
      >
        Any service authenticating with this API key will immediately receive HTTP 401 errors. This cannot be undone.
      </ConfirmDialog>
    </>
  );
}
