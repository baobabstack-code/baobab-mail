"use client";

import { useCallback, useEffect, useState } from "react";
import { Play, Plus, Trash2, Webhook as WebhookIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { OutboundWebhook, WebhookDelivery } from "@/lib/database";
import { PageHeader } from "../ui/Layout";
import { Badge, Button, Drawer, EmptyState, Field, Modal, Spinner, Switch, Tooltip } from "../ui/primitives";
import CopyField from "../ui/CopyField";
import ConfirmDialog from "../ui/ConfirmDialog";
import ViewToggle, { useViewMode } from "../ui/ViewToggle";
import { errorMessage, useNotify } from "../ui/toast";

const EVENT_GROUPS = [
  {
    label: "Email Events",
    events: [
      "email.sent",
      "email.delivered",
      "email.delivery_delayed",
      "email.complained",
      "email.bounced",
      "email.opened",
      "email.clicked",
    ],
  },
  {
    label: "Contact & Domain Events",
    events: ["contact.created", "contact.updated", "contact.deleted", "domain.created", "domain.updated", "domain.deleted"],
  },
];

interface WebhookRow extends OutboundWebhook {
  delivery_count?: number;
  failed_count?: number;
}

export default function WebhooksTab() {
  const notify = useNotify();
  const [viewMode, setViewMode] = useViewMode("webhooks");
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>(["email.sent", "email.delivered", "email.bounced"]);

  const [active, setActive] = useState<WebhookRow | null>(null);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [loadingDeliveries, setLoadingDeliveries] = useState(false);
  const [testEvent, setTestEvent] = useState("email.delivered");
  const [testing, setTesting] = useState(false);

  const [toDelete, setToDelete] = useState<WebhookRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getWebhooks();
      setWebhooks(res.data || []);
    } catch (error) {
      notify.error("Couldn't load webhooks", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (wh: WebhookRow) => {
    setActive(wh);
    setLoadingDeliveries(true);
    try {
      const res = await api.getWebhookDeliveries(wh.id);
      setDeliveries(res.data || []);
    } catch {
      setDeliveries([]);
    } finally {
      setLoadingDeliveries(false);
    }
  };

  const toggleEvent = (ev: string) => {
    setSelectedEvents((prev) => (prev.includes(ev) ? prev.filter((e) => e !== ev) : [...prev, ev]));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || selectedEvents.length === 0) return;
    setSaving(true);
    try {
      const res = await api.createWebhook({ endpoint_url: url.trim(), events: selectedEvents, description: description.trim() || undefined });
      setUrl("");
      setDescription("");
      setCreateOpen(false);
      notify.success("Webhook endpoint added");
      load();
      if (res.data) openDetail(res.data);
    } catch (error) {
      notify.error("Couldn't create webhook", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (wh: WebhookRow) => {
    try {
      await api.updateWebhook(wh.id, { enabled: !wh.enabled });
      setWebhooks((list) => list.map((w) => (w.id === wh.id ? { ...w, enabled: !w.enabled } : w)));
      if (active?.id === wh.id) setActive({ ...active, enabled: !wh.enabled });
      notify.success(wh.enabled ? "Webhook paused" : "Webhook enabled");
    } catch (error) {
      notify.error("Couldn't update webhook", errorMessage(error));
    }
  };

  const handleTest = async () => {
    if (!active) return;
    setTesting(true);
    try {
      const res = await api.testWebhook(active.id, testEvent);
      if (res.success) {
        notify.success("Test event delivered", `HTTP ${res.data?.responseStatus} in ${res.data?.durationMs}ms`);
      } else {
        notify.warning(
          "Test delivery failed",
          res.data?.responseStatus ? `HTTP ${res.data.responseStatus}` : res.data?.responseBody || "Endpoint unreachable"
        );
      }
      openDetail(active);
    } catch (error) {
      notify.error("Test delivery error", errorMessage(error));
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await api.deleteWebhook(toDelete.id);
      setWebhooks((list) => list.filter((w) => w.id !== toDelete.id));
      if (active?.id === toDelete.id) setActive(null);
      setToDelete(null);
      notify.success("Webhook deleted");
    } catch (error) {
      notify.error("Couldn't delete webhook", errorMessage(error));
    }
  };

  return (
    <>
      <PageHeader
        title="Webhooks"
        description="Subscribe your endpoints to real-time signed email and contact events (Svix HMAC-SHA256 format)."
        actions={
          <>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
            <Tooltip content="Register an HTTPS endpoint to receive HMAC-SHA256 signed delivery, bounce, open, and click events" position="bottom">
              <Button variant="primary" data-tour="webhooks-create" onClick={() => setCreateOpen(true)}>
                <Plus size={15} /> Add webhook
              </Button>
            </Tooltip>
          </>
        }
      />

      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading webhooks…" />
        </div>
      ) : webhooks.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<WebhookIcon size={22} />}
            title="No webhook endpoints yet"
            description="Receive real-time POST requests whenever emails are sent, delivered, bounced, opened, or clicked."
            action={
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus size={15} /> Add webhook
              </Button>
            }
          />
        </div>
      ) : viewMode === "cards" ? (
        <div className="rs-card-grid">
          {webhooks.map((wh) => (
            <div key={wh.id} className="rs-item-card rs-item-card-click" onClick={() => openDetail(wh)}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div className="rs-mono" style={{ fontWeight: 600, fontSize: 13, color: "var(--text-primary)", wordBreak: "break-all" }}>
                    {wh.endpoint_url}
                  </div>
                  {wh.description ? (
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 3 }}>{wh.description}</div>
                  ) : null}
                </div>
                <div onClick={(e) => e.stopPropagation()}>
                  <Switch
                    checked={wh.enabled}
                    ariaLabel={`Toggle webhook ${wh.endpoint_url}`}
                    onChange={() => toggleEnabled(wh)}
                  />
                </div>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {wh.events.slice(0, 4).map((ev) => (
                  <Badge key={ev} tone="neutral">
                    <span className="rs-mono">{ev}</span>
                  </Badge>
                ))}
                {wh.events.length > 4 ? <Badge tone="neutral">+{wh.events.length - 4}</Badge> : null}
              </div>

              <div className="rs-item-card-foot" onClick={(e) => e.stopPropagation()}>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {wh.delivery_count ?? 0} deliveries
                  {wh.failed_count ? <span style={{ color: "var(--accent-rose)", marginLeft: 6 }}>({wh.failed_count} failed)</span> : null}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <Button variant="secondary" size="sm" onClick={() => openDetail(wh)}>
                    <Play size={12} /> Inspect
                  </Button>
                  <Button variant="ghost" size="sm" iconOnly aria-label={`Delete webhook ${wh.endpoint_url}`} onClick={() => setToDelete(wh)}>
                    <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label="Webhooks">
              <thead>
                <tr>
                  <th>Endpoint</th>
                  <th>Events</th>
                  <th>Status</th>
                  <th>Deliveries</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {webhooks.map((wh) => (
                  <tr key={wh.id} className="rs-row-click" onClick={() => openDetail(wh)}>
                    <td style={{ maxWidth: 320 }}>
                      <div
                        className="rs-mono"
                        style={{
                          fontSize: 12.5,
                          color: "var(--text-primary)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {wh.endpoint_url}
                      </div>
                      {wh.description ? (
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{wh.description}</div>
                      ) : null}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {wh.events.slice(0, 3).map((ev) => (
                          <Badge key={ev} tone="neutral">
                            <span className="rs-mono">{ev}</span>
                          </Badge>
                        ))}
                        {wh.events.length > 3 ? <Badge tone="neutral">+{wh.events.length - 3}</Badge> : null}
                      </div>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <Switch
                        checked={wh.enabled}
                        ariaLabel={`Toggle webhook ${wh.endpoint_url}`}
                        onChange={() => toggleEnabled(wh)}
                      />
                    </td>
                    <td style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                      {wh.delivery_count ?? 0} total
                      {wh.failed_count ? (
                        <span style={{ color: "var(--accent-rose)", marginLeft: 6 }}>({wh.failed_count} failed)</span>
                      ) : null}
                    </td>
                    <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={`Delete webhook ${wh.endpoint_url}`}
                        onClick={() => setToDelete(wh)}
                      >
                        <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Webhook Modal */}
      <Modal
        open={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        size="lg"
        title="Add Webhook Endpoint"
        subtitle="We'll sign every payload using HMAC-SHA256 in the svix-signature header."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-webhook-form"
              variant="primary"
              loading={saving}
              disabled={!url.trim() || selectedEvents.length === 0}
            >
              Add webhook
            </Button>
          </>
        }
      >
        <form id="create-webhook-form" onSubmit={handleCreate} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Field label="Endpoint URL" required>
            <input
              type="url"
              className="rs-input"
              placeholder="https://api.yourdomain.com/webhooks/baobab"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
          </Field>
          <Field label="Description (optional)">
            <input
              className="rs-input"
              placeholder="Production delivery handler"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          {EVENT_GROUPS.map((group) => (
            <div key={group.label} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="rs-label">{group.label}</span>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 8 }}>
                {group.events.map((ev) => {
                  const checked = selectedEvents.includes(ev);
                  return (
                    <label
                      key={ev}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "8px 10px",
                        borderRadius: 8,
                        border: "1px solid",
                        borderColor: checked ? "var(--border-strong)" : "var(--border-subtle)",
                        background: checked ? "var(--bg-active)" : "var(--bg-input)",
                        cursor: "pointer",
                        fontSize: 12.5,
                      }}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggleEvent(ev)} />
                      <span className="rs-mono">{ev}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </form>
      </Modal>

      {/* Webhook Detail & Deliveries Drawer */}
      <Drawer
        open={!!active}
        onClose={() => setActive(null)}
        title="Webhook Endpoint"
        subtitle={active?.endpoint_url}
      >
        {active ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <CopyField label="Signing Secret (HMAC-SHA256)" value={active.signing_secret} mask />

            <div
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
              <span className="rs-label">Send Test Event</span>
              <div style={{ display: "flex", gap: 8 }}>
                <select className="rs-select" value={testEvent} onChange={(e) => setTestEvent(e.target.value)}>
                  {EVENT_GROUPS.flatMap((g) => g.events).map((ev) => (
                    <option key={ev} value={ev}>
                      {ev}
                    </option>
                  ))}
                </select>
                <Button variant="primary" loading={testing} onClick={handleTest}>
                  <Play size={13} /> Send test
                </Button>
              </div>
            </div>

            <div>
              <div className="rs-label" style={{ marginBottom: 10 }}>
                Recent Delivery Attempts
              </div>
              {loadingDeliveries ? (
                <Spinner />
              ) : deliveries.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
                  No deliveries yet. Click &ldquo;Send test&rdquo; above to verify your endpoint.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {deliveries.map((d) => (
                    <div
                      key={d.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <span className="rs-mono" style={{ fontSize: 12.5 }}>
                          {d.event_type}
                        </span>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          {d.duration_ms !== null && d.duration_ms !== undefined ? (
                            <span className="rs-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                              {d.duration_ms}ms
                            </span>
                          ) : null}
                          <Badge tone={d.success ? "success" : "danger"}>
                            {d.response_status ? `HTTP ${d.response_status}` : "Failed"}
                          </Badge>
                        </div>
                      </div>
                      {d.response_body ? (
                        <div
                          className="rs-mono"
                          style={{
                            fontSize: 11.5,
                            color: "var(--text-muted)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {d.response_body}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={!!toDelete}
        title="Delete webhook endpoint?"
        onCancel={() => setToDelete(null)}
        onConfirm={handleDelete}
      >
        We will stop sending events to <span className="rs-mono">{toDelete?.endpoint_url}</span> immediately.
      </ConfirmDialog>
    </>
  );
}
