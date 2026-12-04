"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Code2, Edit3, FileCode2, Monitor, Plus, Smartphone, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Template } from "@/lib/database";
import { extractTemplateVariables, renderTemplateString } from "@/lib/template-engine";
import { PageHeader } from "../ui/Layout";
import { Badge, Button, EmptyState, Field, Modal, Spinner } from "../ui/primitives";
import StatusBadge from "../ui/StatusBadge";
import CopyField from "../ui/CopyField";
import ConfirmDialog from "../ui/ConfirmDialog";
import { errorMessage, useNotify } from "../ui/toast";

const STARTER_TEMPLATE = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:32px;max-width:540px;margin:0 auto;color:#111113;">
  <h1 style="font-size:22px;margin:0 0 12px;">Welcome to {{product_name}}, {{first_name}}!</h1>
  <p style="font-size:15px;line-height:1.6;color:#3f3f46;margin:0 0 20px;">
    Your workspace is ready. Click below to verify your account and start sending.
  </p>
  <a href="{{action_url}}" style="display:inline-block;background:#09090b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:500;">
    Verify Email →
  </a>
</div>`;

export default function TemplatesTab() {
  const notify = useNotify();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [testValues, setTestValues] = useState<Record<string, string>>({
    product_name: "Baobab Mail",
    first_name: "Tariro",
    action_url: "https://mail.baobabstack.co.zw",
  });
  const [form, setForm] = useState({
    name: "",
    alias: "",
    subject: "Welcome to {{product_name}}, {{first_name}}",
    html_content: STARTER_TEMPLATE,
    text_content: "",
    status: "published" as "draft" | "published",
  });

  const [snippetTemplate, setSnippetTemplate] = useState<Template | null>(null);
  const [toDelete, setToDelete] = useState<Template | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTemplates();
      setTemplates(res.data || []);
    } catch (error) {
      notify.error("Couldn't load templates", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const detectedVars = useMemo(
    () => extractTemplateVariables(form.subject, form.html_content, form.text_content),
    [form.subject, form.html_content, form.text_content]
  );

  const renderedPreview = useMemo(
    () => renderTemplateString(form.html_content, testValues, { escape: true }),
    [form.html_content, testValues]
  );

  const openCreate = () => {
    setEditingId(null);
    setForm({
      name: "",
      alias: "",
      subject: "Welcome to {{product_name}}, {{first_name}}",
      html_content: STARTER_TEMPLATE,
      text_content: "",
      status: "published",
    });
    setEditorOpen(true);
  };

  const openEdit = (t: Template) => {
    setEditingId(t.id);
    setForm({
      name: t.name,
      alias: t.alias || "",
      subject: t.subject,
      html_content: t.html_content,
      text_content: t.text_content || "",
      status: t.status,
    });
    const nextTests: Record<string, string> = {};
    for (const v of t.variables || []) {
      nextTests[v.key] = v.fallback || testValues[v.key] || v.key;
    }
    setTestValues((prev) => ({ ...prev, ...nextTests }));
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        variables: detectedVars.map((key) => ({ key, fallback: testValues[key] || "", type: "string" })),
      };
      if (editingId) {
        await api.updateTemplate(editingId, payload);
        notify.success("Template updated");
      } else {
        await api.createTemplate(payload);
        notify.success("Template created");
      }
      setEditorOpen(false);
      load();
    } catch (error) {
      notify.error("Couldn't save template", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteTemplate(toDelete.id);
      setTemplates((list) => list.filter((t) => t.id !== toDelete.id));
      notify.success("Template deleted");
      setToDelete(null);
    } catch (error) {
      notify.error("Couldn't delete template", errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Templates"
        description="Build reusable transactional email templates with {{variable}} substitution and live previews."
        actions={
          <Button variant="primary" onClick={openCreate}>
            <Plus size={15} /> Create template
          </Button>
        }
      />

      <div className="rs-card" style={{ overflow: "hidden" }}>
        {loading ? (
          <Spinner label="Loading templates…" />
        ) : templates.length === 0 ? (
          <EmptyState
            icon={<FileCode2 size={22} />}
            title="No templates yet"
            description="Author reusable HTML templates with dynamic variables and reference them by template_id in POST /api/emails."
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus size={15} /> Create template
              </Button>
            }
          />
        ) : (
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label="Templates">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Subject</th>
                  <th>Variables</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {templates.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 500, color: "var(--text-primary)" }}>{t.name}</div>
                      {t.alias ? (
                        <div className="rs-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                          {t.alias}
                        </div>
                      ) : null}
                    </td>
                    <td style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {t.subject}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {(t.variables || []).length === 0 ? (
                          <span style={{ color: "var(--text-muted)", fontSize: 12 }}>None</span>
                        ) : (
                          t.variables.slice(0, 4).map((v) => (
                            <Badge key={v.key} tone="neutral">
                              <span className="rs-mono">{`{{${v.key}}}`}</span>
                            </Badge>
                          ))
                        )}
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={t.status} />
                    </td>
                    <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>
                      {new Date(t.updated_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    </td>
                    <td>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                        <Button variant="secondary" size="sm" onClick={() => setSnippetTemplate(t)}>
                          <Code2 size={13} /> API
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => openEdit(t)}>
                          <Edit3 size={13} /> Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label={`Delete ${t.name}`}
                          onClick={() => setToDelete(t)}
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
        )}
      </div>

      {/* Split-Screen Template Editor Modal */}
      <Modal
        open={editorOpen}
        onClose={() => !saving && setEditorOpen(false)}
        size="xl"
        title={editingId ? "Edit Template" : "Create Template"}
        subtitle="Variables like {{first_name}} are detected automatically."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditorOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="template-form" variant="primary" loading={saving}>
              Save template
            </Button>
          </>
        }
      >
        <form id="template-form" onSubmit={handleSave}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field label="Template name" required>
                  <input
                    className="rs-input"
                    placeholder="Welcome Email"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </Field>
                <Field label="Status">
                  <select
                    className="rs-select"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as "draft" | "published" })}
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                  </select>
                </Field>
              </div>

              <Field label="Subject" required>
                <input
                  className="rs-input"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  required
                />
              </Field>

              <Field label="HTML Content" required>
                <textarea
                  className="rs-textarea rs-mono"
                  rows={11}
                  value={form.html_content}
                  onChange={(e) => setForm({ ...form, html_content: e.target.value })}
                  required
                />
              </Field>

              {detectedVars.length > 0 ? (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <span className="rs-label">Detected variables (preview values & fallbacks)</span>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {detectedVars.map((key) => (
                      <label key={key} className="rs-field">
                        <span className="rs-mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          {`{{${key}}}`}
                        </span>
                        <input
                          className="rs-input"
                          style={{ height: 32, fontSize: 12.5 }}
                          value={testValues[key] ?? ""}
                          placeholder={key}
                          onChange={(e) => setTestValues((prev) => ({ ...prev, [key]: e.target.value }))}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span className="rs-label">Live Preview</span>
                <div className="rs-segmented">
                  <button
                    type="button"
                    className="rs-seg-btn"
                    aria-pressed={viewport === "desktop"}
                    onClick={() => setViewport("desktop")}
                  >
                    <Monitor size={13} />
                  </button>
                  <button
                    type="button"
                    className="rs-seg-btn"
                    aria-pressed={viewport === "mobile"}
                    onClick={() => setViewport("mobile")}
                  >
                    <Smartphone size={13} />
                  </button>
                </div>
              </div>
              <div
                style={{
                  flex: 1,
                  minHeight: 400,
                  background: "var(--bg-code-inset)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 10,
                  padding: 16,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    width: "100%",
                    fontSize: 12,
                    color: "var(--text-secondary)",
                    paddingBottom: 8,
                    borderBottom: "1px solid var(--border-subtle)",
                  }}
                >
                  <strong>Subject:</strong> {renderTemplateString(form.subject, testValues)}
                </div>
                <iframe
                  title="Template preview"
                  srcDoc={renderedPreview}
                  sandbox=""
                  style={{
                    width: viewport === "mobile" ? 320 : "100%",
                    flex: 1,
                    minHeight: 340,
                    background: "#ffffff",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 8,
                    transition: "width 180ms ease",
                  }}
                />
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* API Snippet Modal */}
      <Modal
        open={!!snippetTemplate}
        onClose={() => setSnippetTemplate(null)}
        title={snippetTemplate ? `Use "${snippetTemplate.name}" via API` : "API Usage"}
        footer={
          <Button variant="primary" onClick={() => setSnippetTemplate(null)}>
            Close
          </Button>
        }
      >
        {snippetTemplate ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <CopyField label="Template ID" value={snippetTemplate.id} />
            <pre className="rs-code-pre" style={{ background: "var(--bg-code)", borderRadius: 10, border: "1px solid var(--border-subtle)" }}>
              {JSON.stringify(
                {
                  from: "hello@yourdomain.com",
                  to: ["user@example.com"],
                  template_id: snippetTemplate.id,
                  variables: Object.fromEntries(
                    (snippetTemplate.variables || []).map((v) => [v.key, v.fallback || `example_${v.key}`])
                  ),
                },
                null,
                2
              )}
            </pre>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        title={`Delete template "${toDelete?.name}"?`}
        busy={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={handleDelete}
      >
        API calls referencing this template ID will return 404.
      </ConfirmDialog>
    </>
  );
}
