"use client";

import { useCallback, useEffect, useState } from "react";
import { Edit3, Eye, Plus, Radio, Send, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Audience, Broadcast } from "@/lib/database";
import { PageHeader } from "../ui/Layout";
import { Alert, Badge, Button, EmptyState, Field, Modal, Spinner } from "../ui/primitives";
import StatusBadge from "../ui/StatusBadge";
import ConfirmDialog from "../ui/ConfirmDialog";
import ViewToggle, { useViewMode } from "../ui/ViewToggle";
import { TemplatePickerSelect, type TemplateOption } from "../ui/TemplatePicker";
import { errorMessage, useNotify } from "../ui/toast";

const DEFAULT_HTML = `<!doctype html>
<html>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#ffffff; color:#111113; padding:32px; max-width:560px; margin:0 auto;">
    <h1 style="font-size:22px; margin-bottom:12px;">Hi {{first_name}},</h1>
    <p style="font-size:15px; line-height:1.6; color:#3f3f46;">
      Here are our latest product updates. Share announcements, changelogs, or newsletters directly with your audience.
    </p>
    <p style="margin-top:24px;">
      <a href="https://mail.baobabstack.co.zw" style="display:inline-block; background:#09090b; color:#ffffff; text-decoration:none; padding:10px 18px; border-radius:8px; font-weight:500;">
        Read the changelog →
      </a>
    </p>
  </body>
</html>`;

export default function BroadcastsTab() {
  const notify = useNotify();
  const [viewMode, setViewMode] = useViewMode("broadcasts");
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [verifiedDomain, setVerifiedDomain] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    audience_id: "",
    from_email: "",
    reply_to: "",
    subject: "",
    preview_text: "",
    html_content: DEFAULT_HTML,
    text_content: "",
  });

  const [toSend, setToSend] = useState<Broadcast | null>(null);
  const [sending, setSending] = useState(false);
  const [toDelete, setToDelete] = useState<Broadcast | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, aRes, dRes, tRes] = await Promise.all([
        api.getBroadcasts(),
        api.getAudiences(),
        api.getDomains(),
        api.getTemplates().catch(() => ({ data: [] })),
      ]);
      setBroadcasts(bRes.data || []);
      setAudiences(aRes.data || []);
      setTemplates(Array.isArray(tRes?.data) ? tRes.data : []);
      const verified = (dRes.data?.domains || []).find((d: { status: string; domain: string }) => d.status === "verified");
      if (verified) setVerifiedDomain(verified.domain);
    } catch (error) {
      notify.error("Couldn't load broadcasts", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setSelectedTemplateId("");
    setForm({
      name: "",
      audience_id: audiences[0]?.id ?? "",
      from_email: verifiedDomain ? `updates@${verifiedDomain}` : "",
      reply_to: "",
      subject: "",
      preview_text: "",
      html_content: DEFAULT_HTML,
      text_content: "",
    });
    api.getTemplates().then((r) => setTemplates(Array.isArray(r?.data) ? r.data : [])).catch(() => {});
    setEditorOpen(true);
  };

  const openEdit = (b: Broadcast) => {
    setEditingId(b.id);
    setSelectedTemplateId("");
    setForm({
      name: b.name,
      audience_id: b.audience_id || "",
      from_email: b.from_email || "",
      reply_to: b.reply_to || "",
      subject: b.subject || "",
      preview_text: b.preview_text || "",
      html_content: b.html_content || DEFAULT_HTML,
      text_content: b.text_content || "",
    });
    api.getTemplates().then((r) => setTemplates(Array.isArray(r?.data) ? r.data : [])).catch(() => {});
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        audience_id: form.audience_id || null,
        reply_to: form.reply_to || null,
        preview_text: form.preview_text || null,
      };
      if (editingId) {
        await api.updateBroadcast(editingId, payload);
        notify.success("Broadcast updated");
      } else {
        await api.createBroadcast(payload);
        notify.success("Broadcast created");
      }
      setEditorOpen(false);
      load();
    } catch (error) {
      notify.error("Couldn't save broadcast", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleSend = async () => {
    if (!toSend) return;
    setSending(true);
    try {
      const res = await api.sendBroadcast(toSend.id);
      notify.success(
        "Broadcast dispatched",
        `Sent to ${res.sent_count} contact(s)${res.failed_count ? `, ${res.failed_count} failed` : ""}.`
      );
      setToSend(null);
      load();
    } catch (error) {
      notify.error("Failed to send broadcast", errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteBroadcast(toDelete.id);
      setBroadcasts((list) => list.filter((b) => b.id !== toDelete.id));
      notify.success("Broadcast deleted");
      setToDelete(null);
    } catch (error) {
      notify.error("Couldn't delete broadcast", errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Broadcasts"
        description="Send marketing campaigns, newsletters, and product announcements to your Audiences."
        actions={
          <>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
            <Button variant="primary" onClick={openCreate}>
              <Plus size={15} /> Create broadcast
            </Button>
          </>
        }
      />

      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading broadcasts…" />
        </div>
      ) : broadcasts.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<Radio size={22} />}
            title="No broadcasts yet"
            description="Create a broadcast to design a campaign and send it to any Audience with {{first_name}} personalization."
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus size={15} /> Create broadcast
              </Button>
            }
          />
        </div>
      ) : viewMode === "cards" ? (
        <div className="rs-card-grid">
          {broadcasts.map((b) => (
            <div key={b.id} className="rs-item-card">
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14.5, color: "var(--text-primary)" }}>{b.name}</div>
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                    {b.subject || "(no subject)"}
                  </div>
                </div>
                <StatusBadge status={b.status} />
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                <Badge tone="neutral">{b.audience_name || "Unassigned"}</Badge>
                {b.status === "sent" ? (
                  <Badge tone="success">{b.sent_count}/{b.total_recipients} sent</Badge>
                ) : null}
              </div>

              <div className="rs-item-card-foot">
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {new Date(b.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  {b.status === "draft" || b.status === "scheduled" ? (
                    <>
                      <Button variant="primary" size="sm" onClick={() => setToSend(b)}>
                        <Send size={13} /> Send
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => openEdit(b)}>
                        <Edit3 size={13} /> Edit
                      </Button>
                    </>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => openEdit(b)}>
                      <Eye size={13} /> View
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" iconOnly aria-label={`Delete ${b.name}`} onClick={() => setToDelete(b)}>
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
            <table className="rs-table" aria-label="Broadcasts">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Audience</th>
                  <th>Status</th>
                  <th>Recipients</th>
                  <th>Created</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {broadcasts.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div style={{ fontWeight: 500, color: "var(--text-primary)" }}>{b.name}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{b.subject || "(no subject)"}</div>
                    </td>
                    <td>
                      <Badge tone="neutral">{b.audience_name || "Unassigned"}</Badge>
                    </td>
                    <td>
                      <StatusBadge status={b.status} />
                    </td>
                    <td style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                      {b.status === "sent" ? `${b.sent_count}/${b.total_recipients} sent` : "—"}
                    </td>
                    <td style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                      {new Date(b.created_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>
                    <td>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                        {b.status === "draft" || b.status === "scheduled" ? (
                          <>
                            <Button variant="primary" size="sm" onClick={() => setToSend(b)}>
                              <Send size={13} /> Send
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => openEdit(b)}>
                              <Edit3 size={13} /> Edit
                            </Button>
                          </>
                        ) : (
                          <Button variant="secondary" size="sm" onClick={() => openEdit(b)}>
                            <Eye size={13} /> View
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label={`Delete ${b.name}`}
                          onClick={() => setToDelete(b)}
                        >
                          <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Broadcast Split Editor Modal */}
      <Modal
        open={editorOpen}
        onClose={() => !saving && setEditorOpen(false)}
        size="xl"
        title={editingId ? "Edit Broadcast" : "Create Broadcast"}
        subtitle="Use {{first_name}}, {{last_name}}, or {{email}} to personalize for each subscriber."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditorOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="broadcast-form" variant="primary" loading={saving}>
              Save draft
            </Button>
          </>
        }
      >
        <form id="broadcast-form" onSubmit={handleSave}>
          {audiences.length === 0 ? (
            <div style={{ marginBottom: 14 }}>
              <Alert intent="warning" title="No audiences yet">
                Create an Audience with subscribed contacts on the Audiences tab before sending a broadcast.
              </Alert>
            </div>
          ) : null}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {templates.length > 0 ? (
                <Field
                  label="Start from Template (optional)"
                  hint="Pick any saved or domain-branded template to populate subject and HTML immediately."
                >
                  <TemplatePickerSelect
                    templates={templates}
                    value={selectedTemplateId}
                    preferredDomainName={verifiedDomain}
                    emptyLabel="Custom broadcast HTML"
                    onChange={(id, tpl) => {
                      setSelectedTemplateId(id);
                      if (tpl) {
                        setForm((f) => ({
                          ...f,
                          name: f.name || tpl.name,
                          from_email: tpl.domain_name ? `updates@${tpl.domain_name}` : f.from_email,
                          subject: tpl.subject || f.subject,
                          html_content: tpl.html_content || f.html_content,
                          text_content: tpl.text_content || f.text_content,
                        }));
                      }
                    }}
                  />
                </Field>
              ) : null}

              <Field label="Campaign name" required>
                <input
                  className="rs-input"
                  placeholder="December Product Update"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </Field>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field label="Audience">
                  <select
                    className="rs-select"
                    value={form.audience_id}
                    onChange={(e) => setForm({ ...form, audience_id: e.target.value })}
                  >
                    <option value="">Select audience…</option>
                    {audiences.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.contact_count ?? 0})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="From email" required>
                  <input
                    className="rs-input"
                    placeholder="updates@yourdomain.com"
                    value={form.from_email}
                    onChange={(e) => setForm({ ...form, from_email: e.target.value })}
                    required
                  />
                </Field>
              </div>

              <Field label="Subject" required>
                <input
                  className="rs-input"
                  placeholder="Introducing Broadcasts & Templates"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  required
                />
              </Field>

              <Field label="HTML Content" required>
                <textarea
                  className="rs-textarea rs-mono"
                  rows={12}
                  value={form.html_content}
                  onChange={(e) => setForm({ ...form, html_content: e.target.value })}
                  required
                />
              </Field>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="rs-label">Live Preview</span>
              <div
                style={{
                  flex: 1,
                  minHeight: 380,
                  borderRadius: 10,
                  border: "1px solid var(--border-subtle)",
                  overflow: "hidden",
                  background: "#ffffff",
                }}
              >
                <iframe
                  title="Broadcast live preview"
                  srcDoc={form.html_content
                    .replace(/\{\{\s*first_name\s*\}\}/gi, "Tariro")
                    .replace(/\{\{\s*last_name\s*\}\}/gi, "Moyo")
                    .replace(/\{\{\s*email\s*\}\}/gi, "tariro@example.com")}
                  sandbox=""
                  style={{ width: "100%", height: "100%", minHeight: 380, border: "none" }}
                />
              </div>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!toSend}
        title={`Send broadcast "${toSend?.name}" now?`}
        confirmLabel="Send broadcast"
        danger={false}
        busy={sending}
        onCancel={() => setToSend(null)}
        onConfirm={handleSend}
      >
        This will immediately email all subscribed contacts in{" "}
        <strong>{toSend?.audience_name || "the selected audience"}</strong>.
      </ConfirmDialog>

      <ConfirmDialog
        open={!!toDelete}
        title={`Delete "${toDelete?.name}"?`}
        busy={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={handleDelete}
      >
        This broadcast will be permanently deleted.
      </ConfirmDialog>
    </>
  );
}
