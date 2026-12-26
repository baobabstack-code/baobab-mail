"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Code2,
  Edit3,
  FileCode2,
  Globe,
  Monitor,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  Send,
  Smartphone,
  Sun,
  Layers,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Domain, Template } from "@/lib/database";
import { extractTemplateVariables, renderTemplateString } from "@/lib/template-engine";
import {
  TEMPLATE_BLUEPRINTS,
  normalizeBrandProfile,
  type BrandTheme,
  type DomainBrandProfile,
  type TemplateBlueprintKey,
} from "@/lib/brand-templates";
import { PageHeader } from "../ui/Layout";
import { Alert, Badge, Button, EmptyState, Field, Modal, Spinner, Switch, Tooltip } from "../ui/primitives";
import StatusBadge from "../ui/StatusBadge";
import CopyField from "../ui/CopyField";
import ConfirmDialog from "../ui/ConfirmDialog";
import BulkImportModal, { type BulkImportSummary } from "../ui/BulkImportModal";
import ViewToggle, { useViewMode } from "../ui/ViewToggle";
import VisualEmailBuilder from "../ui/VisualEmailBuilder";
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

const CORE_BLUEPRINTS: TemplateBlueprintKey[] = ["welcome", "verification", "password_reset", "invoice_receipt"];
const ALL_BLUEPRINTS: TemplateBlueprintKey[] = TEMPLATE_BLUEPRINTS.map((b) => b.key);

const SAMPLE_TEMPLATES_CSV = `name,subject,domain,category,html_content,status
PianoLingo Welcome,Welcome to PianoLingo {{first_name}}!,pianolingo.online,welcome,"<h1>Welcome {{first_name}}!</h1><p>Start your first piano lesson today.</p>",published
Scholaris Parent Alert,Term update for {{student_name}},scholaris.co.zw,newsletter,"<h2>Term Update</h2><p>Hi {{first_name}}, view progress for {{student_name}}.</p>",published`;

export default function TemplatesTab({
  onUseTemplate,
}: {
  onUseTemplate?: (templateId: string, target?: "inboxes" | "emails") => void;
} = {}) {
  const notify = useNotify();
  const [viewMode, setViewMode] = useViewMode("templates");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [loading, setLoading] = useState(true);
  const [domainFilter, setDomainFilter] = useState<string>("all");

  // Single editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [editorMode, setEditorMode] = useState<"code" | "visual">("code");
  const [previewTheme, setPreviewTheme] = useState<"light" | "dark">("light");
  const [testValues, setTestValues] = useState<Record<string, string>>({
    product_name: "Baobab Mail",
    first_name: "Tariro",
    action_url: "https://baobabmail.dev",
  });
  const [form, setForm] = useState({
    name: "",
    alias: "",
    domain_id: "" as string,
    category: "custom",
    from_email: "",
    subject: "Welcome to {{product_name}}, {{first_name}}",
    html_content: STARTER_TEMPLATE,
    text_content: "",
    status: "published" as "draft" | "published",
  });

  // Branded Template Generator modal state
  const [genOpen, setGenOpen] = useState(false);
  const [selectedDomainIds, setSelectedDomainIds] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<TemplateBlueprintKey[]>(CORE_BLUEPRINTS);
  const [autoScanMissing, setAutoScanMissing] = useState(true);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [scanningBrand, setScanningBrand] = useState(false);
  const [savingBrandOnly, setSavingBrandOnly] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [brandDraft, setBrandDraft] = useState<DomainBrandProfile | null>(null);
  const [scanNotes, setScanNotes] = useState<string[]>([]);

  // Bulk import modal state
  const [bulkOpen, setBulkOpen] = useState(false);

  const [snippetTemplate, setSnippetTemplate] = useState<Template | null>(null);
  const [toDelete, setToDelete] = useState<Template | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, domRes] = await Promise.all([api.getTemplates(), api.getDomains()]);
      setTemplates(tplRes.data || []);
      setDomains(domRes.data?.domains || []);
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

  const filteredTemplates = useMemo(() => {
    if (domainFilter === "all") return templates;
    if (domainFilter === "unassigned") return templates.filter((t) => !t.domain_id);
    return templates.filter((t) => t.domain_id === domainFilter);
  }, [templates, domainFilter]);

  const templateCountsByDomain = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of templates) {
      const key = t.domain_id || "unassigned";
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [templates]);

  const detectedVars = useMemo(
    () => extractTemplateVariables(form.subject, form.html_content, form.text_content),
    [form.subject, form.html_content, form.text_content]
  );

  const renderedPreview = useMemo(
    () => renderTemplateString(form.html_content, testValues, { escape: true }),
    [form.html_content, testValues]
  );

  // Sync brand draft whenever exactly 1 domain is selected in the generator
  const singleSelectedDomain = useMemo(() => {
    if (selectedDomainIds.length !== 1) return null;
    return domains.find((d) => d.id === selectedDomainIds[0]) || null;
  }, [selectedDomainIds, domains]);

  useEffect(() => {
    if (singleSelectedDomain) {
      setBrandDraft(
        normalizeBrandProfile(
          singleSelectedDomain.domain,
          singleSelectedDomain.brand_profile as Partial<DomainBrandProfile> | null
        )
      );
      setScanNotes([]);
    } else {
      setBrandDraft(null);
      setScanNotes([]);
    }
  }, [singleSelectedDomain]);

  const openGenerator = (preselectDomainId?: string) => {
    if (domains.length === 0) {
      notify.info("Add a domain first", "Add at least one domain to generate brand-matched email templates.");
      return;
    }
    const targetId = preselectDomainId || (domainFilter !== "all" && domainFilter !== "unassigned" ? domainFilter : domains[0].id);
    setSelectedDomainIds([targetId]);
    setSelectedCategories(CORE_BLUEPRINTS);
    setOverwriteExisting(false);
    setAutoScanMissing(true);
    setGenOpen(true);
  };

  const toggleDomainSelection = (id: string) => {
    setSelectedDomainIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleCategory = (key: TemplateBlueprintKey) => {
    setSelectedCategories((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleScanWebsite = async () => {
    if (!singleSelectedDomain) return;
    setScanningBrand(true);
    setScanNotes([]);
    try {
      const res = await api.extractDomainBrand(singleSelectedDomain.id, true);
      const profile = res.data?.brand_profile as DomainBrandProfile;
      if (profile) {
        setBrandDraft(profile);
        setDomains((prev) =>
          prev.map((d) =>
            d.id === singleSelectedDomain.id
              ? { ...d, brand_profile: profile as unknown as Record<string, unknown> }
              : d
          )
        );
      }
      setScanNotes(res.data?.notes || []);
      notify.success(
        res.data?.scanned ? "Website brand scanned!" : "Smart defaults prepared",
        `Loaded colors and product info for ${singleSelectedDomain.domain}.`
      );
    } catch (err) {
      notify.error("Brand scan failed", errorMessage(err));
    } finally {
      setScanningBrand(false);
    }
  };

  const handleSaveBrandOnly = async () => {
    if (!singleSelectedDomain || !brandDraft) return;
    setSavingBrandOnly(true);
    try {
      const res = await api.updateDomainBrand(singleSelectedDomain.id, brandDraft as unknown as Record<string, unknown>);
      const saved = res.data?.brand_profile;
      if (saved) {
        setDomains((prev) =>
          prev.map((d) => (d.id === singleSelectedDomain.id ? { ...d, brand_profile: saved } : d))
        );
      }
      notify.success("Brand kit saved", `Updated brand profile for ${singleSelectedDomain.domain}.`);
    } catch (err) {
      notify.error("Couldn't save brand kit", errorMessage(err));
    } finally {
      setSavingBrandOnly(false);
    }
  };

  const handleGenerateTemplates = async () => {
    if (selectedDomainIds.length === 0 || selectedCategories.length === 0) {
      notify.error("Select at least one domain and one template type.");
      return;
    }
    setGenerating(true);
    try {
      const res = await api.generateBrandedTemplates({
        domain_ids: selectedDomainIds,
        categories: selectedCategories,
        auto_scan_missing: autoScanMissing,
        overwrite_existing: overwriteExisting,
        status: "published",
        brand_override:
          singleSelectedDomain && brandDraft
            ? (brandDraft as unknown as Record<string, unknown>)
            : undefined,
      });
      const d = res.data;
      notify.success(
        "Branded templates generated!",
        `${d.created_count} created, ${d.updated_count} updated${d.skipped_count ? `, ${d.skipped_count} skipped` : ""} across ${d.domains?.length || selectedDomainIds.length} domain(s).`
      );
      setGenOpen(false);
      if (selectedDomainIds.length === 1) {
        setDomainFilter(selectedDomainIds[0]);
      }
      load();
    } catch (err) {
      notify.error("Generation failed", errorMessage(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleBulkImportTemplates = async (rawText: string): Promise<BulkImportSummary> => {
    const trimmed = rawText.trim();
    const payload = trimmed.startsWith("[") || trimmed.startsWith("{")
      ? { templates: Array.isArray(JSON.parse(trimmed)) ? JSON.parse(trimmed) : [JSON.parse(trimmed)] }
      : { csv: rawText };

    const res = await api.bulkImportTemplates(payload);
    const d = res.data;
    await load();
    return {
      headline: `Processed ${d.total} template${d.total === 1 ? "" : "s"}`,
      created: d.created,
      failed: d.failed,
      items: (d.errors || []).map((e: { name: string; error: string }) => ({
        label: e.name,
        status: "failed" as const,
        message: e.error,
      })),
    };
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({
      name: "",
      alias: "",
      domain_id: domainFilter !== "all" && domainFilter !== "unassigned" ? domainFilter : "",
      category: "custom",
      from_email: "",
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
      domain_id: t.domain_id || "",
      category: t.category || "custom",
      from_email: t.from_email || "",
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

  const saveTemplate = async (andUseInInbox = false) => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        domain_id: form.domain_id || null,
        from_email: form.from_email.trim() || null,
        variables: detectedVars.map((key) => ({ key, fallback: testValues[key] || "", type: "string" })),
      };
      let savedId = editingId;
      if (editingId) {
        await api.updateTemplate(editingId, payload);
        notify.success("Template updated");
      } else {
        const created = await api.createTemplate(payload);
        savedId = created?.data?.id || created?.id || null;
        notify.success("Template created — ready to use in Inbox & Emails");
      }
      setEditorOpen(false);
      await load();
      if (andUseInInbox && savedId && onUseTemplate) {
        onUseTemplate(savedId, "inboxes");
      }
    } catch (error) {
      notify.error("Couldn't save template", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveTemplate(false);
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
        description="Build custom HTML templates or auto-generate brand-matched email suites across every domain."
        actions={
          <>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
            <Button variant="secondary" onClick={() => setBulkOpen(true)}>
              <Upload size={14} /> Bulk import
            </Button>
            <Tooltip content="Write a custom HTML template with {{variable}} placeholders and fallback defaults" position="bottom">
              <Button variant="secondary" onClick={openCreate}>
                <Plus size={15} /> Create template
              </Button>
            </Tooltip>
            <Tooltip content="Auto-generate an on-brand template using your domain's extracted Brand Kit colors and logo" position="bottom">
              <Button variant="primary" data-tour="templates-create" onClick={() => openGenerator()}>
                <Layers size={15} /> Generate by domain
              </Button>
            </Tooltip>
          </>
        }
      />

      {/* Domain Filter Strip */}
      {domains.length > 0 ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            overflowX: "auto",
            paddingBottom: 14,
            marginBottom: 4,
          }}
        >
          <button
            type="button"
            className="rs-mailbox-pill"
            data-active={domainFilter === "all" ? "true" : "false"}
            onClick={() => setDomainFilter("all")}
          >
            <Globe size={13} />
            <span>All domains</span>
            <span className="rs-mailbox-count">{templates.length}</span>
          </button>
          {domains.map((d) => {
            const bp = d.brand_profile as Partial<DomainBrandProfile> | null | undefined;
            const dotColor = bp?.primary_color || "#6366f1";
            const count = templateCountsByDomain.get(d.id) || 0;
            return (
              <button
                key={d.id}
                type="button"
                className="rs-mailbox-pill"
                data-active={domainFilter === d.id ? "true" : "false"}
                onClick={() => setDomainFilter(d.id)}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: dotColor,
                    display: "inline-block",
                    flexShrink: 0,
                  }}
                />
                <span>{d.domain}</span>
                {count > 0 ? <span className="rs-mailbox-count">{count}</span> : null}
              </button>
            );
          })}
          {(templateCountsByDomain.get("unassigned") || 0) > 0 ? (
            <button
              type="button"
              className="rs-mailbox-pill"
              data-active={domainFilter === "unassigned" ? "true" : "false"}
              onClick={() => setDomainFilter("unassigned")}
            >
              <span>General</span>
              <span className="rs-mailbox-count">{templateCountsByDomain.get("unassigned")}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading templates…" />
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<FileCode2 size={22} />}
            title={domainFilter === "all" ? "No templates yet" : "No templates for this domain yet"}
            description={
              domainFilter === "all"
                ? "Auto-generate professional email suites matched to each domain's brand colors and product description, or create custom HTML templates."
                : "Generate a complete set of brand-matched Welcome, OTP Verification, Password Reset, and Receipt templates for this domain in one click."
            }
            action={
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                <Button variant="primary" onClick={() => openGenerator()}>
                  <Layers size={15} /> Generate branded templates
                </Button>
                <Button variant="secondary" onClick={openCreate}>
                  <Plus size={15} /> Create manually
                </Button>
              </div>
            }
          />
        </div>
      ) : viewMode === "cards" ? (
        <div className="rs-card-grid">
          {filteredTemplates.map((t) => (
            <div
              key={t.id}
              className="rs-item-card"
              style={{ borderTop: `3px solid ${t.brand_primary_color || "#6366f1"}` }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14.5, color: "var(--text-primary)" }}>{t.name}</div>
                  {t.alias ? (
                    <div className="rs-mono" style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                      {t.alias}
                    </div>
                  ) : null}
                </div>
                <StatusBadge status={t.status} />
              </div>

              <div style={{ fontSize: 13, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <strong>Subject:</strong> {t.subject}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                {t.domain_name ? (
                  <Badge tone="info">
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 999,
                        background: t.brand_primary_color || "#6366f1",
                        display: "inline-block",
                      }}
                    />
                    {t.domain_name}
                  </Badge>
                ) : null}
                {(t.variables || []).slice(0, 3).map((v) => (
                  <Badge key={v.key} tone="neutral">
                    <span className="rs-mono">{`{{${v.key}}}`}</span>
                  </Badge>
                ))}
              </div>

              <div className="rs-item-card-foot">
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Updated {new Date(t.updated_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                </span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {onUseTemplate ? (
                    <Button variant="primary" size="sm" onClick={() => onUseTemplate(t.id, "inboxes")}>
                      <Send size={13} /> Use
                    </Button>
                  ) : null}
                  <Button variant="secondary" size="sm" onClick={() => setSnippetTemplate(t)}>
                    <Code2 size={13} /> API
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => openEdit(t)}>
                    <Edit3 size={13} /> Edit
                  </Button>
                  <Button variant="ghost" size="sm" iconOnly aria-label={`Delete ${t.name}`} onClick={() => setToDelete(t)}>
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
            <table className="rs-table" aria-label="Templates">
              <thead>
                <tr>
                  <th>Name & Domain</th>
                  <th>Subject</th>
                  <th>Variables</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTemplates.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>{t.name}</span>
                        {t.domain_name ? (
                          <Badge tone="neutral">
                            <span
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: 999,
                                background: t.brand_primary_color || "#6366f1",
                                display: "inline-block",
                              }}
                            />
                            {t.domain_name}
                          </Badge>
                        ) : null}
                      </div>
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
                        {onUseTemplate ? (
                          <Button variant="primary" size="sm" onClick={() => onUseTemplate(t.id, "inboxes")}>
                            <Send size={13} /> Use
                          </Button>
                        ) : null}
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
        </div>
      )}

      {/* Generate Brand-Matched Domain Email Templates Modal */}
      <Modal
        open={genOpen}
        onClose={() => !generating && setGenOpen(false)}
        size="xl"
        title="Generate Branded Email Templates by Domain"
        subtitle="Scan your website's brand colors, logo, and theme — then generate professional, responsive email suites for one domain or all domains in bulk."
        footer={
          <>
            <Button variant="secondary" onClick={() => setGenOpen(false)} disabled={generating}>
              Cancel
            </Button>
            {singleSelectedDomain && brandDraft ? (
              <Button variant="secondary" onClick={handleSaveBrandOnly} loading={savingBrandOnly} disabled={generating}>
                <Palette size={14} /> Save Brand Kit
              </Button>
            ) : null}
            <Button
              variant="primary"
              onClick={handleGenerateTemplates}
              loading={generating}
              disabled={selectedDomainIds.length === 0 || selectedCategories.length === 0}
            >
              <Layers size={14} /> Generate {selectedDomainIds.length * selectedCategories.length} Template
              {selectedDomainIds.length * selectedCategories.length === 1 ? "" : "s"}
            </Button>
          </>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {/* Step 1: Select Domain(s) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span className="rs-label">1. Select Domain(s) ({selectedDomainIds.length} selected)</span>
              <div style={{ display: "flex", gap: 6 }}>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedDomainIds(domains.map((d) => d.id))}
                >
                  Select all ({domains.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedDomainIds(domains[0] ? [domains[0].id] : [])}
                >
                  Single domain
                </Button>
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {domains.map((d) => {
                const active = selectedDomainIds.includes(d.id);
                const bp = d.brand_profile as Partial<DomainBrandProfile> | null | undefined;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggleDomainSelection(d.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      padding: "6px 12px",
                      borderRadius: 999,
                      border: `1px solid ${active ? "var(--accent)" : "var(--border-subtle)"}`,
                      background: active ? "var(--bg-active)" : "var(--bg-surface)",
                      color: active ? "var(--text-primary)" : "var(--text-secondary)",
                      fontSize: 12.5,
                      fontWeight: active ? 600 : 500,
                      cursor: "pointer",
                    }}
                  >
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: 999,
                        background: bp?.primary_color || "#6366f1",
                      }}
                    />
                    <span>{d.domain}</span>
                    {active ? <Check size={13} style={{ color: "var(--accent)" }} /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Brand Kit Customization (single domain) OR Multi-domain Auto-Scan */}
          {singleSelectedDomain && brandDraft ? (
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-surface)",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      background: brandDraft.primary_color,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#ffffff",
                      fontWeight: 700,
                      fontSize: 15,
                    }}
                  >
                    {brandDraft.brand_name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>
                      2. Brand Kit for <span className="rs-mono">{singleSelectedDomain.domain}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      Auto-pull brand colors, logo, and theme from https://{singleSelectedDomain.domain} or customize below.
                    </div>
                  </div>
                </div>
                <Button type="button" variant="secondary" size="sm" loading={scanningBrand} onClick={handleScanWebsite}>
                  <RefreshCw size={13} /> Scan Website Brand
                </Button>
              </div>

              {scanNotes.length > 0 ? (
                <Alert intent="info">{scanNotes.join(" ")}</Alert>
              ) : null}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
                <Field label="Brand / Product Name">
                  <input
                    className="rs-input"
                    value={brandDraft.brand_name}
                    onChange={(e) => setBrandDraft({ ...brandDraft, brand_name: e.target.value })}
                    placeholder="PianoLingo"
                  />
                </Field>
                <Field label="Email Theme Style">
                  <select
                    className="rs-select"
                    value={brandDraft.theme}
                    onChange={(e) => setBrandDraft({ ...brandDraft, theme: e.target.value as BrandTheme })}
                  >
                    <option value="light">Crisp Light Card</option>
                    <option value="dark">Obsidian Dark Mode</option>
                    <option value="bold">Bold Brand Hero Banner</option>
                    <option value="minimal">Minimal Editorial</option>
                  </select>
                </Field>
                <Field label="Primary Brand Color">
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      type="color"
                      value={brandDraft.primary_color}
                      onChange={(e) => setBrandDraft({ ...brandDraft, primary_color: e.target.value })}
                      style={{ width: 40, height: 36, padding: 2, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "transparent", cursor: "pointer" }}
                    />
                    <input
                      className="rs-input rs-mono"
                      value={brandDraft.primary_color}
                      onChange={(e) => setBrandDraft({ ...brandDraft, primary_color: e.target.value })}
                    />
                  </div>
                </Field>
                <Field label="Accent Color">
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      type="color"
                      value={brandDraft.accent_color}
                      onChange={(e) => setBrandDraft({ ...brandDraft, accent_color: e.target.value })}
                      style={{ width: 40, height: 36, padding: 2, borderRadius: 8, border: "1px solid var(--border-subtle)", background: "transparent", cursor: "pointer" }}
                    />
                    <input
                      className="rs-input rs-mono"
                      value={brandDraft.accent_color}
                      onChange={(e) => setBrandDraft({ ...brandDraft, accent_color: e.target.value })}
                    />
                  </div>
                </Field>
              </div>

              <Field label="What does this product do?" hint="Used to craft domain-specific onboarding, feature highlight, and reminder copy.">
                <textarea
                  className="rs-textarea"
                  rows={2}
                  value={brandDraft.product_description}
                  onChange={(e) => setBrandDraft({ ...brandDraft, product_description: e.target.value })}
                  placeholder="e.g. Interactive piano lessons, chord practice, and music ear training built for learners everywhere."
                />
              </Field>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
                <Field label="Logo URL (optional)">
                  <input
                    className="rs-input"
                    value={brandDraft.logo_url}
                    onChange={(e) => setBrandDraft({ ...brandDraft, logo_url: e.target.value })}
                    placeholder={`https://${singleSelectedDomain.domain}/logo.png`}
                  />
                </Field>
                <Field label="Default Sender Email">
                  <input
                    className="rs-input"
                    value={brandDraft.sender_email}
                    onChange={(e) => setBrandDraft({ ...brandDraft, sender_email: e.target.value })}
                  />
                </Field>
                <Field label="Footer Text">
                  <input
                    className="rs-input"
                    value={brandDraft.footer_text}
                    onChange={(e) => setBrandDraft({ ...brandDraft, footer_text: e.target.value })}
                  />
                </Field>
              </div>
            </div>
          ) : (
            <Alert intent="info" title={`Bulk Cross-Domain Mode (${selectedDomainIds.length} domains selected)`}>
              Each domain will use its saved Brand Kit. Enable auto-scan below to automatically inspect each domain&apos;s
              live website for brand colors, logo, theme, and product description before generating templates.
            </Alert>
          )}

          {/* Step 3: Select Template Blueprints */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span className="rs-label">3. Choose Email Templates to Generate ({selectedCategories.length} selected)</span>
              <div style={{ display: "flex", gap: 6 }}>
                <Button type="button" size="sm" variant="ghost" onClick={() => setSelectedCategories(CORE_BLUEPRINTS)}>
                  Core 4
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setSelectedCategories(ALL_BLUEPRINTS)}>
                  Select all 7
                </Button>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10 }}>
              {TEMPLATE_BLUEPRINTS.map((bp) => {
                const picked = selectedCategories.includes(bp.key);
                return (
                  <button
                    key={bp.key}
                    type="button"
                    onClick={() => toggleCategory(bp.key)}
                    style={{
                      textAlign: "left",
                      padding: "11px 13px",
                      borderRadius: 10,
                      border: `1px solid ${picked ? "var(--accent)" : "var(--border-subtle)"}`,
                      background: picked ? "var(--bg-active)" : "var(--bg-surface)",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ fontWeight: 600, fontSize: 13, color: "var(--text-primary)" }}>{bp.label}</span>
                      {picked ? <Check size={14} style={{ color: "var(--accent)", flexShrink: 0 }} /> : null}
                    </div>
                    <span style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                      {bp.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 20, paddingTop: 4 }}>
            {selectedDomainIds.length > 1 ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-secondary)" }}>
                <Switch
                  checked={autoScanMissing}
                  onChange={setAutoScanMissing}
                  ariaLabel="Auto-scan unscanned websites for brand colors and descriptions"
                />
                <span>Auto-scan unscanned websites for brand colors &amp; descriptions</span>
              </div>
            ) : null}
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-secondary)" }}>
              <Switch
                checked={overwriteExisting}
                onChange={setOverwriteExisting}
                ariaLabel="Overwrite existing templates for selected domains and types"
              />
              <span>Overwrite existing templates for selected domain(s) &amp; types</span>
            </div>
          </div>
        </div>
      </Modal>

      {/* Bulk Import Templates Modal */}
      <BulkImportModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Import Email Templates"
        subtitle="Upload a CSV or JSON array to import up to 100 email templates at once (automatically linked to matching domains)."
        placeholder={SAMPLE_TEMPLATES_CSV}
        sampleCsv={SAMPLE_TEMPLATES_CSV}
        sampleFilename="baobab-templates-sample.csv"
        hint="CSV columns: name,subject,domain,category,html_content,text_content,status — or paste a JSON array of templates."
        submitLabel="Import templates"
        onImport={handleBulkImportTemplates}
      />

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
            {onUseTemplate ? (
              <Button
                type="button"
                variant="secondary"
                loading={saving}
                disabled={!form.name.trim() || !form.subject.trim()}
                onClick={() => void saveTemplate(true)}
              >
                <Send size={13} /> Save &amp; Use in Inbox
              </Button>
            ) : null}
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

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field label="Domain (optional)">
                  <select
                    className="rs-select"
                    value={form.domain_id}
                    onChange={(e) => setForm({ ...form, domain_id: e.target.value })}
                  >
                    <option value="">General (all domains)</option>
                    {domains.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.domain}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Default From Email (optional)">
                  <input
                    className="rs-input"
                    placeholder="PianoLingo <hello@pianolingo.online>"
                    value={form.from_email}
                    onChange={(e) => setForm({ ...form, from_email: e.target.value })}
                  />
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

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <span className="rs-label">Email Content</span>
                  <div className="rs-segmented">
                    <button
                      type="button"
                      className="rs-seg-btn"
                      aria-pressed={editorMode === "code"}
                      onClick={() => setEditorMode("code")}
                    >
                      <Code2 size={13} /> Code (HTML)
                    </button>
                    <button
                      type="button"
                      className="rs-seg-btn"
                      aria-pressed={editorMode === "visual"}
                      onClick={() => setEditorMode("visual")}
                    >
                      <Layers size={13} /> Visual Builder
                    </button>
                  </div>
                </div>
                {editorMode === "visual" ? (
                  <VisualEmailBuilder
                    domains={domains}
                    onChangeHtml={(html) => setForm((f) => ({ ...f, html_content: html }))}
                  />
                ) : (
                  <textarea
                    className="rs-textarea rs-mono"
                    rows={11}
                    value={form.html_content}
                    onChange={(e) => setForm({ ...form, html_content: e.target.value })}
                    required
                  />
                )}
              </div>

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
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span className="rs-label">Live Preview</span>
                <div style={{ display: "flex", gap: 6 }}>
                  <div className="rs-segmented">
                    <button
                      type="button"
                      className="rs-seg-btn"
                      aria-pressed={previewTheme === "light"}
                      onClick={() => setPreviewTheme("light")}
                      title="Light mode preview"
                    >
                      <Sun size={13} />
                    </button>
                    <button
                      type="button"
                      className="rs-seg-btn"
                      aria-pressed={previewTheme === "dark"}
                      onClick={() => setPreviewTheme("dark")}
                      title="Dark mode preview"
                    >
                      <Moon size={13} />
                    </button>
                  </div>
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
              </div>
              <div
                style={{
                  flex: 1,
                  minHeight: 400,
                  background: previewTheme === "dark" ? "#09090b" : "var(--bg-code-inset)",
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
                    color: previewTheme === "dark" ? "#d4d4d8" : "var(--text-secondary)",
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
                    background: previewTheme === "dark" ? "#18181b" : "#ffffff",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 8,
                    transition: "width 180ms ease",
                    filter: previewTheme === "dark" ? "invert(0.92) hue-rotate(180deg)" : "none",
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
                  from: snippetTemplate.from_email || (snippetTemplate.domain_name ? `hello@${snippetTemplate.domain_name}` : "hello@yourdomain.com"),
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
