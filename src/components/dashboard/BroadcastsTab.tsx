"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Calendar,
  Clock,
  Copy,
  Edit3,
  Eye,
  Mail,
  Monitor,
  MousePointerClick,
  Plus,
  Radio,
  Search,
  Send,
  Smartphone,
  Trash2,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Audience, Broadcast, BroadcastAbConfig, Domain, Segment } from "@/lib/database";
import { PageHeader } from "../ui/Layout";
import { Alert, Badge, Button, EmptyState, Field, Modal, Spinner, Switch, Tooltip } from "../ui/primitives";
import StatusBadge from "../ui/StatusBadge";
import ConfirmDialog from "../ui/ConfirmDialog";
import ViewToggle, { useViewMode } from "../ui/ViewToggle";
import VisualEmailBuilder from "../ui/VisualEmailBuilder";
import { TemplatePickerSelect, type TemplateOption } from "../ui/TemplatePicker";
import { errorMessage, useNotify } from "../ui/toast";

interface CampaignRow extends Broadcast {
  audience_contact_count?: number;
  delivered_count?: number;
  opened_count?: number;
  clicked_count?: number;
  bounced_count?: number;
  complained_count?: number;
  variant_a_sent?: number;
  variant_a_opened?: number;
  variant_a_clicked?: number;
  variant_b_sent?: number;
  variant_b_opened?: number;
  variant_b_clicked?: number;
}

const DEFAULT_HTML = `<!doctype html>
<html>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#ffffff; color:#111113; padding:32px; max-width:560px; margin:0 auto;">
    <h1 style="font-size:22px; margin-bottom:12px;">Hi {{first_name}},</h1>
    <p style="font-size:15px; line-height:1.6; color:#3f3f46;">
      Here are our latest product updates. Share announcements, changelogs, or newsletters directly with your audience.
    </p>
    <p style="margin-top:24px;">
      <a href="https://baobabmail.dev" style="display:inline-block; background:#09090b; color:#ffffff; text-decoration:none; padding:10px 18px; border-radius:8px; font-weight:500;">
        Read the changelog →
      </a>
    </p>
    <p style="margin-top:32px; font-size:12px; color:#71717a;">
      Don&apos;t want these updates? <a href="{{unsubscribe_url}}" style="color:#52525b;">Unsubscribe</a>.
    </p>
  </body>
</html>`;

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function pct(part: number, whole: number): string {
  if (!whole) return "0%";
  return `${((part / whole) * 100).toFixed(1)}%`;
}

function renderPreviewHtml(html: string): string {
  return (html || "")
    .replace(/\{\{\s*first_name\s*\}\}/gi, "Alex")
    .replace(/\{\{\s*last_name\s*\}\}/gi, "Taylor")
    .replace(/\{\{\s*email\s*\}\}/gi, "alex@example.com")
    .replace(/\{\{\s*unsubscribe_url\s*\}\}/gi, "#unsubscribe");
}

export default function BroadcastsTab() {
  const notify = useNotify();
  const [viewMode, setViewMode] = useViewMode("broadcasts");
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [domainsList, setDomainsList] = useState<Domain[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [verifiedDomain, setVerifiedDomain] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<"all" | "draft" | "scheduled" | "testing" | "sent">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingReadOnly, setEditingReadOnly] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [bodyMode, setBodyMode] = useState<"code" | "visual">("code");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    audience_id: "",
    segment_id: "",
    from_email: "",
    reply_to: "",
    subject: "",
    preview_text: "",
    html_content: DEFAULT_HTML,
    text_content: "",
    scheduled_at: "",
    ab_test_enabled: false,
    variant_b_subject: "",
    variant_b_html_content: "",
    test_percent: 20,
    winner_metric: "open_rate" as "open_rate" | "click_rate",
    wait_hours: 4,
  });

  const [testEmail, setTestEmail] = useState("");
  const [sendingTest, setSendingTest] = useState(false);

  const [analyticsCampaign, setAnalyticsCampaign] = useState<CampaignRow | null>(null);
  const [sendingWinner, setSendingWinner] = useState(false);
  const [toSend, setToSend] = useState<CampaignRow | null>(null);
  const [sending, setSending] = useState(false);
  const [toDelete, setToDelete] = useState<CampaignRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, aRes, sRes, dRes, tRes] = await Promise.all([
        api.getBroadcasts(),
        api.getAudiences(),
        api.getSegments().catch(() => ({ data: [] })),
        api.getDomains(),
        api.getTemplates().catch(() => ({ data: [] })),
      ]);
      setCampaigns(bRes.data || []);
      setAudiences(aRes.data || []);
      setSegments(Array.isArray(sRes?.data) ? sRes.data : []);
      setTemplates(Array.isArray(tRes?.data) ? tRes.data : []);
      const allDomains = (dRes.data?.domains || []) as Domain[];
      setDomainsList(allDomains);
      const verified = allDomains.find((d) => d.status === "verified");
      if (verified) setVerifiedDomain(verified.domain);
    } catch (error) {
      notify.error("Couldn't load campaigns", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const kpis = useMemo(() => {
    const total = campaigns.length;
    const drafts = campaigns.filter((c) => c.status === "draft").length;
    const scheduled = campaigns.filter((c) => c.status === "scheduled").length;
    const sentList = campaigns.filter((c) => c.status === "sent");
    const totalSent = sentList.reduce((acc, c) => acc + (Number(c.sent_count) || 0), 0);
    const totalOpened = sentList.reduce((acc, c) => acc + (Number(c.opened_count) || 0), 0);
    const totalClicked = sentList.reduce((acc, c) => acc + (Number(c.clicked_count) || 0), 0);
    return { total, drafts, scheduled, sentCount: sentList.length, totalSent, totalOpened, totalClicked };
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.subject || "").toLowerCase().includes(q) ||
        (c.audience_name || "").toLowerCase().includes(q)
      );
    });
  }, [campaigns, statusFilter, searchQuery]);

  const openCreate = () => {
    setEditingId(null);
    setEditingReadOnly(false);
    setSelectedTemplateId("");
    setForm({
      name: "",
      audience_id: audiences[0]?.id ?? "",
      segment_id: "",
      from_email: verifiedDomain ? `updates@${verifiedDomain}` : "",
      reply_to: "",
      subject: "",
      preview_text: "",
      html_content: DEFAULT_HTML,
      text_content: "",
      scheduled_at: "",
      ab_test_enabled: false,
      variant_b_subject: "",
      variant_b_html_content: "",
      test_percent: 20,
      winner_metric: "open_rate",
      wait_hours: 4,
    });
    api
      .getTemplates()
      .then((r) => setTemplates(Array.isArray(r?.data) ? r.data : []))
      .catch(() => {});
    setEditorOpen(true);
  };

  const openEdit = (c: CampaignRow) => {
    const ab = (c.ab_config || null) as BroadcastAbConfig | null;
    setEditingId(c.id);
    setEditingReadOnly(c.status === "sent" || c.status === "sending" || c.status === "testing");
    setSelectedTemplateId("");
    setForm({
      name: c.name,
      audience_id: c.audience_id || "",
      segment_id: c.segment_id || "",
      from_email: c.from_email || "",
      reply_to: c.reply_to || "",
      subject: c.subject || "",
      preview_text: c.preview_text || "",
      html_content: c.html_content || DEFAULT_HTML,
      text_content: c.text_content || "",
      scheduled_at: toLocalDateTimeInput(c.scheduled_at),
      ab_test_enabled: Boolean(c.ab_test_enabled),
      variant_b_subject: ab?.variant_b_subject || "",
      variant_b_html_content: ab?.variant_b_html_content || "",
      test_percent: ab?.test_percent || 20,
      winner_metric: ab?.winner_metric || "open_rate",
      wait_hours: ab?.wait_hours || 4,
    });
    api
      .getTemplates()
      .then((r) => setTemplates(Array.isArray(r?.data) ? r.data : []))
      .catch(() => {});
    setEditorOpen(true);
  };

  const handleDuplicate = async (c: CampaignRow) => {
    try {
      await api.createBroadcast({
        name: `${c.name} (Copy)`,
        audience_id: c.audience_id || null,
        segment_id: c.segment_id || null,
        from_email: c.from_email || "",
        reply_to: c.reply_to || null,
        subject: c.subject || "",
        preview_text: c.preview_text || null,
        html_content: c.html_content || DEFAULT_HTML,
        text_content: c.text_content || "",
        scheduled_at: null,
        ab_test_enabled: Boolean(c.ab_test_enabled),
        ab_config: c.ab_test_enabled ? c.ab_config || null : null,
      });
      notify.success("Campaign duplicated", "Opened as a new draft.");
      load();
    } catch (error) {
      notify.error("Couldn't duplicate campaign", errorMessage(error));
    }
  };

  const saveCurrentForm = async (): Promise<string | null> => {
    if (!form.name.trim()) return null;
    const scheduledIso = form.scheduled_at ? new Date(form.scheduled_at).toISOString() : null;
    const abEnabled = form.ab_test_enabled && Boolean(form.variant_b_subject.trim());
    const payload = {
      name: form.name.trim(),
      audience_id: form.audience_id || null,
      segment_id: form.segment_id || null,
      from_email: form.from_email.trim(),
      reply_to: form.reply_to.trim() || null,
      subject: form.subject,
      preview_text: form.preview_text.trim() || null,
      html_content: form.html_content,
      text_content: form.text_content,
      scheduled_at: scheduledIso,
      status: scheduledIso ? "scheduled" : "draft",
      ab_test_enabled: abEnabled,
      ab_config: abEnabled
        ? {
            variant_b_subject: form.variant_b_subject.trim(),
            variant_b_html_content: form.variant_b_html_content.trim() || null,
            test_percent: Math.min(50, Math.max(10, Number(form.test_percent) || 20)),
            winner_metric: form.winner_metric,
            wait_hours: Math.min(72, Math.max(1, Number(form.wait_hours) || 4)),
          }
        : null,
    };
    if (editingId) {
      await api.updateBroadcast(editingId, payload);
      return editingId;
    }
    const created = await api.createBroadcast(payload);
    const newId = created?.id || created?.data?.id || null;
    if (newId) setEditingId(newId);
    return newId;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || editingReadOnly) return;
    setSaving(true);
    try {
      await saveCurrentForm();
      notify.success(
        form.scheduled_at
          ? "Campaign scheduled"
          : editingId
          ? "Campaign updated"
          : "Campaign draft created",
        form.scheduled_at
          ? `Will launch automatically on ${new Date(form.scheduled_at).toLocaleString()}.`
          : undefined
      );
      setEditorOpen(false);
      load();
    } catch (error) {
      notify.error("Couldn't save campaign", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!testEmail.trim()) {
      notify.error("Enter a test email address");
      return;
    }
    setSendingTest(true);
    try {
      let targetId = editingId;
      if (!editingReadOnly) {
        targetId = await saveCurrentForm();
      }
      if (!targetId) {
        throw new Error("Please enter a campaign name first.");
      }
      await api.sendTestBroadcast(targetId, testEmail.trim());
      notify.success("Test email sent!", `Delivered preview to ${testEmail.trim()}.`);
      load();
    } catch (error) {
      notify.error("Test send failed", errorMessage(error));
    } finally {
      setSendingTest(false);
    }
  };

  const handleSend = async () => {
    if (!toSend) return;
    setSending(true);
    try {
      const res = await api.sendBroadcast(toSend.id);
      if (res.ab_testing) {
        notify.success(
          "A/B test launched!",
          `Sent sample to ${res.sent_count} contact(s). Winner will deploy automatically after the wait window.`
        );
      } else {
        notify.success(
          "Campaign launched!",
          `Sent to ${res.sent_count} contact(s)${res.failed_count ? `, ${res.failed_count} failed` : ""}.`
        );
      }
      setToSend(null);
      load();
    } catch (error) {
      notify.error("Failed to launch campaign", errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const handlePickAbWinner = async (campaignId: string, winner?: "A" | "B") => {
    setSendingWinner(true);
    try {
      const res = await api.selectAbWinner(campaignId, winner);
      notify.success(
        `Winner Variant ${res.winner} sent!`,
        `Delivered to ${res.sent_count} remaining recipient(s).`
      );
      setAnalyticsCampaign(null);
      load();
    } catch (error) {
      notify.error("Could not finalize A/B test", errorMessage(error));
    } finally {
      setSendingWinner(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteBroadcast(toDelete.id);
      setCampaigns((list) => list.filter((b) => b.id !== toDelete.id));
      notify.success("Campaign deleted");
      setToDelete(null);
    } catch (error) {
      notify.error("Couldn't delete campaign", errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Design, schedule, test, and track email marketing campaigns to your Audiences."
        actions={
          <>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
            <Tooltip content="Create a personalized broadcast campaign with live preview, test sends, and automatic unsubscribe handling" position="bottom">
              <Button variant="primary" data-tour="broadcasts-create" onClick={openCreate}>
                <Plus size={15} /> New campaign
              </Button>
            </Tooltip>
          </>
        }
      />

      {/* Top Campaigns KPI Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div className="rs-card" style={{ padding: "14px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: "var(--text-muted)", fontSize: 12 }}>
            <span>Total Campaigns</span>
            <Radio size={14} />
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
            {kpis.total}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
            {kpis.drafts} draft · {kpis.scheduled} scheduled · {kpis.sentCount} sent
          </div>
        </div>

        <div className="rs-card" style={{ padding: "14px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: "var(--text-muted)", fontSize: 12 }}>
            <span>Campaign Emails Sent</span>
            <Mail size={14} />
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
            {kpis.totalSent.toLocaleString()}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
            Across {kpis.sentCount} launched campaign{kpis.sentCount === 1 ? "" : "s"}
          </div>
        </div>

        <div className="rs-card" style={{ padding: "14px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: "var(--text-muted)", fontSize: 12 }}>
            <span>Avg Open Rate</span>
            <Eye size={14} />
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
            {pct(kpis.totalOpened, kpis.totalSent)}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
            {kpis.totalOpened.toLocaleString()} unique opens tracked
          </div>
        </div>

        <div className="rs-card" style={{ padding: "14px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", color: "var(--text-muted)", fontSize: 12 }}>
            <span>Avg Click Rate</span>
            <MousePointerClick size={14} />
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
            {pct(kpis.totalClicked, kpis.totalSent)}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
            {kpis.totalClicked.toLocaleString()} tracked link clicks
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      {campaigns.length > 0 ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
          }}
        >
          <div className="rs-segmented">
            {(
              [
                ["all", `All (${kpis.total})`],
                ["draft", `Draft (${kpis.drafts})`],
                ["scheduled", `Scheduled (${kpis.scheduled})`],
                ["testing", `Testing (${campaigns.filter((c) => c.status === "testing").length})`],
                ["sent", `Sent (${kpis.sentCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="rs-seg-btn"
                aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ position: "relative", minWidth: 220, flex: "0 1 280px" }}>
            <Search
              size={14}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--text-muted)",
              }}
            />
            <input
              className="rs-input"
              placeholder="Search campaigns…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: 32, height: 34 }}
            />
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading campaigns…" />
        </div>
      ) : campaigns.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<Radio size={22} />}
            title="No campaigns yet"
            description="Create a campaign to design, test, schedule, and track newsletters or product launches to any Audience."
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus size={15} /> Create your first campaign
              </Button>
            }
          />
        </div>
      ) : filteredCampaigns.length === 0 ? (
        <div className="rs-card" style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)", fontSize: 13.5 }}>
          No campaigns match your current filter.
        </div>
      ) : viewMode === "cards" ? (
        <div className="rs-card-grid">
          {filteredCampaigns.map((c) => {
            const sentNum = Number(c.sent_count) || 0;
            const openedNum = Number(c.opened_count) || 0;
            const clickedNum = Number(c.clicked_count) || 0;
            return (
              <div key={c.id} className="rs-item-card">
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14.5, color: "var(--text-primary)" }}>{c.name}</div>
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                      {c.subject || "(no subject)"}
                    </div>
                  </div>
                  <StatusBadge status={c.status} />
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <Badge tone="neutral">
                    <Users size={11} style={{ marginRight: 4 }} />
                    {c.audience_name || "Unassigned"}
                    {typeof c.audience_contact_count === "number" && c.audience_id
                      ? ` (${c.audience_contact_count})`
                      : ""}
                  </Badge>
                  {c.status === "scheduled" && c.scheduled_at ? (
                    <Badge tone="info">
                      <Clock size={11} style={{ marginRight: 4 }} />
                      {new Date(c.scheduled_at).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </Badge>
                  ) : null}
                  {c.status === "sent" ? (
                    <>
                      <Badge tone="success">{sentNum}/{c.total_recipients} sent</Badge>
                      <Badge tone="info">Open {pct(openedNum, sentNum)}</Badge>
                      <Badge tone="neutral">Click {pct(clickedNum, sentNum)}</Badge>
                    </>
                  ) : null}
                </div>

                <div className="rs-item-card-foot">
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {new Date(c.created_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                  <div style={{ display: "flex", gap: 5 }}>
                    {c.status === "draft" || c.status === "scheduled" ? (
                      <>
                        <Button variant="primary" size="sm" onClick={() => setToSend(c)}>
                          <Send size={13} /> Launch
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => openEdit(c)}>
                          <Edit3 size={13} /> Edit
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button variant="secondary" size="sm" onClick={() => setAnalyticsCampaign(c)}>
                          <BarChart3 size={13} /> Analytics
                        </Button>
                        <Button variant="ghost" size="sm" iconOnly title="View content" onClick={() => openEdit(c)}>
                          <Eye size={14} />
                        </Button>
                      </>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      title="Duplicate campaign"
                      aria-label={`Duplicate ${c.name}`}
                      onClick={() => handleDuplicate(c)}
                    >
                      <Copy size={14} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      iconOnly
                      aria-label={`Delete ${c.name}`}
                      onClick={() => setToDelete(c)}
                    >
                      <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table className="rs-table" aria-label="Campaigns">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Audience</th>
                  <th>Status</th>
                  <th>Performance</th>
                  <th style={{ width: 220, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCampaigns.map((c) => {
                  const sentNum = Number(c.sent_count) || 0;
                  const openedNum = Number(c.opened_count) || 0;
                  const clickedNum = Number(c.clicked_count) || 0;
                  return (
                    <tr key={c.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{c.name}</div>
                        <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                          {c.subject || "(no subject)"}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: 13 }}>{c.audience_name || "Unassigned"}</div>
                        {typeof c.audience_contact_count === "number" && c.audience_id ? (
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                            {c.audience_contact_count} active contact{c.audience_contact_count === 1 ? "" : "s"}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <StatusBadge status={c.status} />
                        {c.status === "scheduled" && c.scheduled_at ? (
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>
                            {new Date(c.scheduled_at).toLocaleString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {c.status === "sent" ? (
                          <div style={{ fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>
                            <div>
                              <strong>{sentNum}</strong> sent · <strong>{pct(openedNum, sentNum)}</strong> open ·{" "}
                              <strong>{pct(clickedNum, sentNum)}</strong> click
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>—</span>
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: 5 }}>
                          {c.status === "draft" || c.status === "scheduled" ? (
                            <>
                              <Button variant="primary" size="sm" onClick={() => setToSend(c)}>
                                <Send size={13} /> Launch
                              </Button>
                              <Button variant="secondary" size="sm" onClick={() => openEdit(c)}>
                                <Edit3 size={13} /> Edit
                              </Button>
                            </>
                          ) : (
                            <Button variant="secondary" size="sm" onClick={() => setAnalyticsCampaign(c)}>
                              <BarChart3 size={13} /> Analytics
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" iconOnly title="Duplicate" onClick={() => handleDuplicate(c)}>
                            <Copy size={14} />
                          </Button>
                          <Button variant="ghost" size="sm" iconOnly aria-label={`Delete ${c.name}`} onClick={() => setToDelete(c)}>
                            <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                          </Button>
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

      {/* Split-Pane Campaign Composer Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingReadOnly ? "Campaign Snapshot" : editingId ? "Edit campaign" : "New campaign"}
        subtitle={
          editingReadOnly
            ? "This campaign has already been sent. Duplicate it to create a fresh editable copy."
            : "Compose your email, preview on desktop & mobile, send a test, or schedule it automatically."
        }
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditorOpen(false)}>
              {editingReadOnly ? "Close" : "Cancel"}
            </Button>
            {!editingReadOnly ? (
              <Button variant="primary" loading={saving} onClick={handleSave}>
                {form.scheduled_at ? (
                  <>
                    <Calendar size={14} /> Save &amp; Schedule
                  </>
                ) : editingId ? (
                  "Save changes"
                ) : (
                  "Save draft"
                )}
              </Button>
            ) : null}
          </>
        }
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.15fr) minmax(0, 1fr)",
            gap: 20,
            alignItems: "start",
          }}
        >
          {/* Left: Form */}
          <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 13 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="Campaign name" required>
                <input
                  className="rs-input"
                  placeholder="December Product Launch"
                  value={form.name}
                  disabled={editingReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
              </Field>
              <Field label="Target audience" required>
                <select
                  className="rs-select"
                  value={form.audience_id}
                  disabled={editingReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, audience_id: e.target.value, segment_id: "" }))}
                >
                  <option value="">Select an audience…</option>
                  {audiences.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {form.audience_id ? (
              <Field
                label="Segment (optional)"
                hint="Target only contacts matching a dynamic rule segment inside this audience."
              >
                <select
                  className="rs-select"
                  value={form.segment_id}
                  disabled={editingReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, segment_id: e.target.value }))}
                >
                  <option value="">All active contacts in audience</option>
                  {segments
                    .filter((s) => s.audience_id === form.audience_id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({typeof s.matched_count === "number" ? `${s.matched_count} matched` : `${s.rules?.length ?? 0} rules`})
                      </option>
                    ))}
                </select>
              </Field>
            ) : null}

            {!editingReadOnly && templates.length > 0 ? (
              <TemplatePickerSelect
                templates={templates}
                value={selectedTemplateId}
                onChange={(tplId, tpl) => {
                  setSelectedTemplateId(tplId);
                  if (!tpl) return;
                  setForm((f) => ({
                    ...f,
                    subject: tpl.subject || f.subject,
                    html_content: tpl.html_content || f.html_content,
                    text_content: tpl.text_content || f.text_content,
                  }));
                  notify.success(`Loaded template "${tpl.name}"`);
                }}
              />
            ) : null}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="From address" required>
                <input
                  className="rs-input rs-mono"
                  placeholder={verifiedDomain ? `updates@${verifiedDomain}` : "updates@yourdomain.com"}
                  value={form.from_email}
                  disabled={editingReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, from_email: e.target.value }))}
                  required
                />
              </Field>
              <Field label="Reply-To (optional)">
                <input
                  className="rs-input rs-mono"
                  placeholder="support@yourdomain.com"
                  value={form.reply_to}
                  disabled={editingReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, reply_to: e.target.value }))}
                />
              </Field>
            </div>

            <Field label="Subject line" required>
              <input
                className="rs-input"
                placeholder="Introducing Campaigns & Live Analytics"
                value={form.subject}
                disabled={editingReadOnly}
                onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                required
              />
            </Field>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="Preview text (inbox snippet)">
                <input
                  className="rs-input"
                  placeholder="See what's new in Baobab Mail…"
                  value={form.preview_text}
                  disabled={editingReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, preview_text: e.target.value }))}
                />
              </Field>
              <Field
                label="Schedule launch (optional)"
                hint="Leave blank to save as Draft"
              >
                <input
                  type="datetime-local"
                  className="rs-input"
                  value={form.scheduled_at}
                  disabled={editingReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, scheduled_at: e.target.value }))}
                />
              </Field>
            </div>

            {/* A/B Test Configuration */}
            <div
              style={{
                border: "1px solid var(--border-default)",
                borderRadius: 10,
                padding: "11px 13px",
                background: "var(--bg-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}>
                    A/B Test (Variant A vs. Variant B)
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    Split a sample audience, measure opens or clicks, and auto-send the winner to the remainder.
                  </div>
                </div>
                <Switch
                  checked={form.ab_test_enabled}
                  onChange={(checked) => {
                    if (!editingReadOnly) {
                      setForm((f) => ({ ...f, ab_test_enabled: checked }));
                    }
                  }}
                />
              </div>

              {form.ab_test_enabled ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 6, borderTop: "1px solid var(--border-subtle)" }}>
                  <Field label="Variant B subject line" required>
                    <input
                      className="rs-input"
                      placeholder="Try an alternate subject line to test…"
                      value={form.variant_b_subject}
                      disabled={editingReadOnly}
                      onChange={(e) => setForm((f) => ({ ...f, variant_b_subject: e.target.value }))}
                    />
                  </Field>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                    <Field label="Test sample %" hint="10–50%">
                      <input
                        type="number"
                        min={10}
                        max={50}
                        className="rs-input"
                        value={form.test_percent}
                        disabled={editingReadOnly}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            test_percent: Math.max(10, Math.min(50, Number(e.target.value) || 20)),
                          }))
                        }
                      />
                    </Field>
                    <Field label="Winner metric">
                      <select
                        className="rs-select"
                        value={form.winner_metric}
                        disabled={editingReadOnly}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            winner_metric: e.target.value === "click_rate" ? "click_rate" : "open_rate",
                          }))
                        }
                      >
                        <option value="open_rate">Open rate</option>
                        <option value="click_rate">Click rate</option>
                      </select>
                    </Field>
                    <Field label="Wait (hours)" hint="1–72h">
                      <input
                        type="number"
                        min={1}
                        max={72}
                        className="rs-input"
                        value={form.wait_hours}
                        disabled={editingReadOnly}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            wait_hours: Math.max(1, Math.min(72, Number(e.target.value) || 4)),
                          }))
                        }
                      />
                    </Field>
                  </div>

                  <Field
                    label="Variant B HTML body (optional)"
                    hint="Leave blank to reuse Variant A HTML and test only the subject line."
                  >
                    <textarea
                      className="rs-textarea rs-mono"
                      rows={4}
                      placeholder="Optional alternate HTML for Variant B…"
                      value={form.variant_b_html_content}
                      disabled={editingReadOnly}
                      onChange={(e) => setForm((f) => ({ ...f, variant_b_html_content: e.target.value }))}
                    />
                  </Field>
                </div>
              ) : null}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span className="rs-label">HTML body</span>
                {!editingReadOnly ? (
                  <div className="rs-segmented">
                    <button
                      type="button"
                      className="rs-seg-btn"
                      aria-pressed={bodyMode === "code"}
                      onClick={() => setBodyMode("code")}
                    >
                      Code (HTML)
                    </button>
                    <button
                      type="button"
                      className="rs-seg-btn"
                      aria-pressed={bodyMode === "visual"}
                      onClick={() => setBodyMode("visual")}
                    >
                      Visual Builder
                    </button>
                  </div>
                ) : null}
              </div>
              {bodyMode === "visual" && !editingReadOnly ? (
                <VisualEmailBuilder
                  domains={domainsList}
                  onChangeHtml={(html) => setForm((f) => ({ ...f, html_content: html }))}
                />
              ) : (
                <Field
                  label=""
                  hint="Supports {{first_name}}, {{last_name}}, {{email}}, custom contact attributes as {{variable}}, and {{unsubscribe_url}}."
                >
                  <textarea
                    className="rs-textarea rs-mono"
                    rows={9}
                    value={form.html_content}
                    disabled={editingReadOnly}
                    onChange={(e) => setForm((f) => ({ ...f, html_content: e.target.value }))}
                  />
                </Field>
              )}
            </div>

            {/* Inline Test Send Bar */}
            <div
              style={{
                background: "var(--bg-subtle)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 10,
                padding: "10px 12px",
                display: "flex",
                gap: 8,
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <input
                type="email"
                className="rs-input"
                placeholder="Send a test email to you@domain.com…"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                style={{ flex: 1, minWidth: 180, height: 34 }}
              />
              <Button type="button" variant="secondary" size="sm" loading={sendingTest} onClick={handleSendTest}>
                <Send size={13} /> Send test
              </Button>
            </div>
          </form>

          {/* Right: Live Preview Pane */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-muted)" }}>
                Live Preview
              </span>
              <div className="rs-segmented">
                <button
                  type="button"
                  className="rs-seg-btn"
                  aria-pressed={previewDevice === "desktop"}
                  onClick={() => setPreviewDevice("desktop")}
                >
                  <Monitor size={13} /> Desktop
                </button>
                <button
                  type="button"
                  className="rs-seg-btn"
                  aria-pressed={previewDevice === "mobile"}
                  onClick={() => setPreviewDevice("mobile")}
                >
                  <Smartphone size={13} /> Mobile
                </button>
              </div>
            </div>

            <div
              style={{
                background: "var(--bg-subtle)",
                border: "1px solid var(--border-default)",
                borderRadius: 12,
                padding: 12,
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
                  borderBottom: "1px solid var(--border-subtle)",
                  paddingBottom: 8,
                }}
              >
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>Subject:</strong>{" "}
                  {form.subject ? renderPreviewHtml(form.subject) : "(no subject)"}
                </div>
                {form.preview_text ? (
                  <div style={{ color: "var(--text-muted)", marginTop: 2 }}>{form.preview_text}</div>
                ) : null}
              </div>

              <iframe
                title="Campaign live preview"
                sandbox=""
                srcDoc={renderPreviewHtml(form.html_content)}
                style={{
                  width: previewDevice === "mobile" ? 340 : "100%",
                  maxWidth: "100%",
                  height: 440,
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 8,
                  background: "#ffffff",
                  transition: "width 160ms ease",
                }}
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Campaign Analytics Modal */}
      <Modal
        open={Boolean(analyticsCampaign)}
        onClose={() => setAnalyticsCampaign(null)}
        title={analyticsCampaign ? `Campaign Analytics — ${analyticsCampaign.name}` : "Campaign Analytics"}
        subtitle={
          analyticsCampaign?.sent_at
            ? `Launched ${new Date(analyticsCampaign.sent_at).toLocaleString()} to ${analyticsCampaign.audience_name || "Audience"}`
            : undefined
        }
        size="md"
        footer={
          <Button variant="primary" onClick={() => setAnalyticsCampaign(null)}>
            Close
          </Button>
        }
      >
        {analyticsCampaign ? (() => {
          const sentNum = Math.max(Number(analyticsCampaign.sent_count) || 0, 0);
          const delivered = Number(analyticsCampaign.delivered_count) || sentNum;
          const opened = Number(analyticsCampaign.opened_count) || 0;
          const clicked = Number(analyticsCampaign.clicked_count) || 0;
          const bounced = Number(analyticsCampaign.bounced_count) || 0;
          const complained = Number(analyticsCampaign.complained_count) || 0;
          const denom = Math.max(sentNum, 1);

          const bars = [
            { label: "Sent", count: sentNum, color: "#6366f1", rate: "100%" },
            { label: "Delivered", count: delivered, color: "#10b981", rate: pct(delivered, denom) },
            { label: "Opened", count: opened, color: "#0ea5e9", rate: pct(opened, denom) },
            { label: "Clicked", count: clicked, color: "#f59e0b", rate: pct(clicked, denom) },
            { label: "Bounced", count: bounced, color: "#ef4444", rate: pct(bounced, denom) },
            { label: "Complaints", count: complained, color: "#e11d48", rate: pct(complained, denom) },
          ];

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Alert intent="info">
                Enable Open &amp; Click Tracking on your sending domain under <strong>Domains</strong> to capture live open and click rates on every campaign.
              </Alert>

              {analyticsCampaign.ab_test_enabled ? (() => {
                const abCfg = (analyticsCampaign.ab_config || null) as BroadcastAbConfig | null;
                const aSent = Number(analyticsCampaign.variant_a_sent) || 0;
                const aOpened = Number(analyticsCampaign.variant_a_opened) || 0;
                const aClicked = Number(analyticsCampaign.variant_a_clicked) || 0;
                const bSent = Number(analyticsCampaign.variant_b_sent) || 0;
                const bOpened = Number(analyticsCampaign.variant_b_opened) || 0;
                const bClicked = Number(analyticsCampaign.variant_b_clicked) || 0;
                const winner = abCfg?.winner_variant ?? null;
                const metric = abCfg?.winner_metric || "open_rate";
                const samplePct = abCfg?.test_percent || 20;

                return (
                  <div
                    style={{
                      border: "1px solid var(--border-default)",
                      borderRadius: 10,
                      padding: 12,
                      background: "var(--bg-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>A/B Test Scorecard</div>
                        <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                          {samplePct}% test sample · Winner by {metric === "click_rate" ? "click rate" : "open rate"}
                        </div>
                      </div>
                      {winner ? (
                        <Badge tone="success">Winner: Variant {winner}</Badge>
                      ) : analyticsCampaign.status === "testing" ? (
                        <Badge tone="info">Testing in progress</Badge>
                      ) : null}
                    </div>

                    <div style={{ overflowX: "auto" }}>
                      <table className="rs-table" style={{ fontSize: 12.5 }}>
                        <thead>
                          <tr>
                            <th>Variant</th>
                            <th>Subject</th>
                            <th style={{ textAlign: "right" }}>Sent</th>
                            <th style={{ textAlign: "right" }}>Opened</th>
                            <th style={{ textAlign: "right" }}>Open %</th>
                            <th style={{ textAlign: "right" }}>Clicked</th>
                            <th style={{ textAlign: "right" }}>Click %</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>
                              <strong>A</strong>{" "}
                              {winner === "A" ? <Badge tone="success">Winner</Badge> : null}
                            </td>
                            <td style={{ maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {analyticsCampaign.subject || "—"}
                            </td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{aSent}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{aOpened}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{pct(aOpened, aSent)}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{aClicked}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{pct(aClicked, aSent)}</td>
                          </tr>
                          <tr>
                            <td>
                              <strong>B</strong>{" "}
                              {winner === "B" ? <Badge tone="success">Winner</Badge> : null}
                            </td>
                            <td style={{ maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {abCfg?.variant_b_subject || "—"}
                            </td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{bSent}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{bOpened}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{pct(bOpened, bSent)}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{bClicked}</td>
                            <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{pct(bClicked, bSent)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {analyticsCampaign.status === "testing" ? (
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
                        <Button
                          variant="primary"
                          size="sm"
                          loading={sendingWinner}
                          disabled={sendingWinner}
                          onClick={() => handlePickAbWinner(analyticsCampaign.id)}
                        >
                          Auto-pick leader &amp; send
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={sendingWinner}
                          onClick={() => handlePickAbWinner(analyticsCampaign.id, "A")}
                        >
                          Send Variant A
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={sendingWinner}
                          onClick={() => handlePickAbWinner(analyticsCampaign.id, "B")}
                        >
                          Send Variant B
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })() : null}

              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {bars.map((b) => (
                  <div key={b.label} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span style={{ fontWeight: 500 }}>{b.label}</span>
                      <span className="rs-mono" style={{ color: "var(--text-secondary)" }}>
                        <strong style={{ color: "var(--text-primary)" }}>{b.count.toLocaleString()}</strong> ({b.rate})
                      </span>
                    </div>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 999,
                        background: "var(--bg-subtle)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          height: "100%",
                          width: `${Math.min(100, Math.round((b.count / denom) * 100))}%`,
                          background: b.color,
                          borderRadius: 999,
                          transition: "width 240ms ease",
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })() : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(toSend)}
        onCancel={() => setToSend(null)}
        onConfirm={handleSend}
        busy={sending}
        title="Launch campaign now?"
        confirmLabel="Launch campaign"
      >
        {toSend
          ? `This will immediately send "${toSend.name}" to all active, unsuppressed contacts in ${
              toSend.audience_name || "the selected audience"
            } with automatic List-Unsubscribe headers.`
          : ""}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(toDelete)}
        onCancel={() => setToDelete(null)}
        onConfirm={handleDelete}
        busy={deleting}
        danger
        title="Delete campaign?"
        confirmLabel="Delete campaign"
      >
        {toDelete ? `Permanently delete "${toDelete.name}"? Already-sent logs will be kept.` : ""}
      </ConfirmDialog>
    </>
  );
}
