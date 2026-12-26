"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Clock,
  Edit3,
  GitBranch,
  Mail,
  Pause,
  Play,
  Plus,
  Send,
  SlidersHorizontal,
  Split,
  Target,
  Trash2,
  Webhook,
} from "lucide-react";
import { api } from "@/lib/api";
import type {
  Audience,
  Automation,
  AutomationEnrollment,
  AutomationStep,
  AutomationStepType,
  ContactEvent,
} from "@/lib/database";
import { site } from "@/config/site";
import { PageHeader, PanelCard } from "../ui/Layout";
import { Alert, Badge, Button, Drawer, EmptyState, Field, Modal, Spinner, Switch } from "../ui/primitives";
import CopyField from "../ui/CopyField";
import ConfirmDialog from "../ui/ConfirmDialog";
import { TemplatePickerSelect, type TemplateOption } from "../ui/TemplatePicker";
import { errorMessage, useNotify } from "../ui/toast";

interface AutomationRow extends Automation {
  audience_name?: string | null;
  steps?: AutomationStep[];
  enrollments?: AutomationEnrollment[];
}

interface DraftStep {
  localId: string;
  step_type: AutomationStepType;
  config: Record<string, unknown>;
}

const DEFAULT_STEP_HTML = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111113;">
  <h2 style="font-size:20px;margin:0 0 12px;">Hi {{first_name}},</h2>
  <p style="font-size:15px;line-height:1.6;color:#3f3f46;">Thanks for joining us. Here is your next step to get the most out of your account.</p>
  <p style="margin-top:24px;font-size:12px;color:#71717a;">Don't want these emails? <a href="{{unsubscribe_url}}">Unsubscribe</a>.</p>
</div>`;

const PRESETS: Array<{
  label: string;
  name: string;
  trigger_event: string;
  steps: Array<{ step_type: AutomationStepType; config: Record<string, unknown> }>;
}> = [
  {
    label: "Welcome 2-Step Onboarding",
    name: "Welcome Onboarding Sequence",
    trigger_event: "user.signed_up",
    steps: [
      {
        step_type: "send_email",
        config: {
          subject: "Welcome aboard, {{first_name}}",
          html_content: DEFAULT_STEP_HTML,
        },
      },
      { step_type: "delay", config: { amount: 2, unit: "days" } },
      {
        step_type: "send_email",
        config: {
          subject: "Quick tip to get started",
          html_content: DEFAULT_STEP_HTML,
        },
      },
    ],
  },
  {
    label: "Trial Follow-Up (Conditional)",
    name: "Trial Conversion Follow-Up",
    trigger_event: "trial.started",
    steps: [
      { step_type: "delay", config: { amount: 3, unit: "days" } },
      {
        step_type: "condition",
        config: { field: "plan", operator: "equals", value: "free", on_false: "stop" },
      },
      {
        step_type: "send_email",
        config: {
          subject: "Need help setting up your workspace?",
          html_content: DEFAULT_STEP_HTML,
        },
      },
    ],
  },
  {
    label: "Payment Receipt + Check-In",
    name: "Payment Thank-You & Check-In",
    trigger_event: "invoice.paid",
    steps: [
      {
        step_type: "send_email",
        config: {
          subject: "Thanks for your payment, {{first_name}}",
          html_content: DEFAULT_STEP_HTML,
        },
      },
      { step_type: "delay", config: { amount: 7, unit: "days" } },
      {
        step_type: "send_email",
        config: {
          subject: "How is everything going so far?",
          html_content: DEFAULT_STEP_HTML,
        },
      },
    ],
  },
];

let localCounter = 1;
function makeLocalId() {
  return `step_${Date.now()}_${localCounter++}`;
}

export default function AutomationsTab() {
  const notify = useNotify();
  const [automations, setAutomations] = useState<AutomationRow[]>([]);
  const [events, setEvents] = useState<ContactEvent[]>([]);
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [defaultFromEmail, setDefaultFromEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<"workflows" | "events">("workflows");
  const [drawerTab, setDrawerTab] = useState<"flow" | "enrollments">("flow");
  const [lifecycleStats, setLifecycleStats] = useState<{
    automations: Array<{
      id: string;
      enrolled: number;
      goal_converted: number;
      conversion_rate: number;
      emails_sent: number;
      opened: number;
      clicked: number;
    }>;
    engagement: {
      total: number;
      engaged: number;
      cooling: number;
      inactive: number;
      sunset: number;
    };
  } | null>(null);

  // Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    description: "",
    status: "draft" as "draft" | "active" | "paused",
    trigger_type: "event" as "event" | "contact_created",
    trigger_event: "user.signed_up",
    exit_event: "",
    audience_id: "",
    from_email: "",
    reply_to: "",
    allow_reentry: false,
  });
  const [steps, setSteps] = useState<DraftStep[]>([]);

  // Detail drawer
  const [inspectAuto, setInspectAuto] = useState<AutomationRow | null>(null);
  const [loadingInspect, setLoadingInspect] = useState(false);

  // Test trigger modal
  const [testAuto, setTestAuto] = useState<AutomationRow | null>(null);
  const [testEmail, setTestEmail] = useState("");
  const [testPropsRaw, setTestPropsRaw] = useState('{\n  "first_name": "Alex",\n  "plan": "free"\n}');
  const [triggering, setTriggering] = useState(false);

  // Delete confirm
  const [toDelete, setToDelete] = useState<AutomationRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, eRes, audRes, domRes, tplRes, lcRes] = await Promise.all([
        api.getAutomations(),
        api.getEvents().catch(() => ({ data: [] })),
        api.getAudiences().catch(() => ({ data: [] })),
        api.getDomains().catch(() => ({ data: { domains: [] } })),
        api.getTemplates().catch(() => ({ data: [] })),
        api.getLifecycleAnalytics().catch(() => null),
      ]);
      setAutomations(aRes.data || []);
      setEvents(eRes.data || []);
      setAudiences(audRes.data || []);
      setTemplates(tplRes.data || []);
      if (lcRes && Array.isArray(lcRes.automations)) {
        setLifecycleStats(lcRes);
      }
      const domains = (domRes.data?.domains || []) as Array<{ domain: string; status: string }>;
      const verified = domains.find((d) => d.status === "verified");
      if (verified) setDefaultFromEmail(`hello@${verified.domain}`);
    } catch (error) {
      notify.error("Couldn't load automations", errorMessage(error));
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
    setForm({
      name: "",
      description: "",
      status: "draft",
      trigger_type: "event",
      trigger_event: "user.signed_up",
      exit_event: "",
      audience_id: "",
      from_email: defaultFromEmail,
      reply_to: "",
      allow_reentry: false,
    });
    setSteps([
      {
        localId: makeLocalId(),
        step_type: "send_email",
        config: { subject: "Welcome, {{first_name}}", html_content: DEFAULT_STEP_HTML },
      },
    ]);
    setEditorOpen(true);
  };

  const openEdit = (row: AutomationRow) => {
    setEditingId(row.id);
    setForm({
      name: row.name,
      description: row.description || "",
      status: row.status,
      trigger_type: row.trigger_type,
      trigger_event: row.trigger_event,
      exit_event: row.exit_event || "",
      audience_id: row.audience_id || "",
      from_email: row.from_email || defaultFromEmail,
      reply_to: row.reply_to || "",
      allow_reentry: Boolean(row.allow_reentry),
    });
    setSteps(
      (row.steps || []).map((s) => ({
        localId: s.id || makeLocalId(),
        step_type: s.step_type,
        config: { ...(s.config || {}) },
      }))
    );
    setEditorOpen(true);
  };

  const applyPreset = (presetIndex: number) => {
    const p = PRESETS[presetIndex];
    if (!p) return;
    setForm((prev) => ({
      ...prev,
      name: prev.name || p.name,
      trigger_type: "event",
      trigger_event: p.trigger_event,
    }));
    setSteps(
      p.steps.map((s) => ({
        localId: makeLocalId(),
        step_type: s.step_type,
        config: { ...s.config },
      }))
    );
  };

  const addStep = (step_type: AutomationStepType) => {
    const config =
      step_type === "send_email"
        ? { subject: "", html_content: DEFAULT_STEP_HTML }
        : step_type === "delay"
          ? { amount: 1, unit: "days" }
          : step_type === "call_webhook"
            ? { url: "", method: "POST", body_template: "" }
            : step_type === "ab_split"
              ? {
                  split_percent: 50,
                  variant_a_subject: "Variant A subject",
                  variant_a_html: DEFAULT_STEP_HTML,
                  variant_b_subject: "Variant B subject",
                  variant_b_html: DEFAULT_STEP_HTML,
                }
              : { field: "plan", operator: "equals", value: "free", on_false: "stop" };
    setSteps((prev) => [...prev, { localId: makeLocalId(), step_type, config }]);
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    setSteps((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const updateStepConfig = (localId: string, patch: Record<string, unknown>) => {
    setSteps((prev) =>
      prev.map((s) => (s.localId === localId ? { ...s, config: { ...s.config, ...patch } } : s))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        status: form.status,
        trigger_type: form.trigger_type,
        trigger_event:
          form.trigger_type === "contact_created"
            ? "contact.created"
            : form.trigger_event.trim() || "user.signed_up",
        exit_event: form.exit_event.trim() || null,
        audience_id: form.audience_id || null,
        from_email: form.from_email.trim(),
        reply_to: form.reply_to.trim() || null,
        allow_reentry: form.allow_reentry,
        steps: steps.map((s) => ({ step_type: s.step_type, config: s.config })),
      };
      if (editingId) {
        await api.updateAutomation(editingId, payload);
        notify.success("Automation updated");
      } else {
        await api.createAutomation(payload);
        notify.success("Automation created");
      }
      setEditorOpen(false);
      await load();
    } catch (error) {
      notify.error("Failed to save automation", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (row: AutomationRow) => {
    const nextStatus = row.status === "active" ? "paused" : "active";
    try {
      await api.updateAutomation(row.id, { status: nextStatus });
      notify.success(`Automation ${nextStatus === "active" ? "activated" : "paused"}`);
      await load();
    } catch (error) {
      notify.error("Could not update status", errorMessage(error));
    }
  };

  const openInspect = async (row: AutomationRow) => {
    setInspectAuto(row);
    setLoadingInspect(true);
    try {
      const res = await api.getAutomation(row.id);
      if (res.data) setInspectAuto(res.data);
    } catch (error) {
      notify.error("Couldn't load enrollments", errorMessage(error));
    } finally {
      setLoadingInspect(false);
    }
  };

  const handleTrigger = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testAuto || !testEmail.trim()) return;
    setTriggering(true);
    try {
      let properties: Record<string, unknown> = {};
      if (testPropsRaw.trim()) {
        properties = JSON.parse(testPropsRaw);
      }
      const res = await api.triggerAutomation(testAuto.id, {
        email: testEmail.trim(),
        properties,
      });
      const sent = res.data?.emails_sent ?? 0;
      const delayed = res.data?.delayed ?? 0;
      notify.success(
        "Test trigger executed",
        `${sent} email(s) sent, ${delayed} enrollment step(s) queued.`
      );
      setTestAuto(null);
      await load();
    } catch (error) {
      notify.error("Test trigger failed", errorMessage(error));
    } finally {
      setTriggering(false);
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteAutomation(toDelete.id);
      notify.success("Automation deleted");
      setToDelete(null);
      await load();
    } catch (error) {
      notify.error("Delete failed", errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = automations.filter((a) => a.status === "active").length;
  const totalEnrolled = automations.reduce((sum, a) => sum + Number(a.enrolled_count || 0), 0);
  const totalCompleted = automations.reduce((sum, a) => sum + Number(a.completed_count || 0), 0);
  const totalGoalConverted = (lifecycleStats?.automations || []).reduce(
    (sum, a) => sum + Number(a.goal_converted || 0),
    0
  );
  const overallConversionRate =
    totalEnrolled > 0 ? ((totalGoalConverted / totalEnrolled) * 100).toFixed(1) : "0.0";

  const sampleCurl = `curl -X POST ${site.url}/api/events \\
  -H "Authorization: Bearer bm_YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "email": "customer@example.com",
    "event_name": "user.signed_up",
    "attributes": { "first_name": "Tinashe", "plan": "free" },
    "properties": { "source": "web" }
  }'`;

  return (
    <div className="rs-stack-lg">
      <PageHeader
        title="Automations"
        description="Trigger multi-step email sequences from API events or new audience contacts."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button
              variant={activeView === "workflows" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setActiveView("workflows")}
            >
              <GitBranch size={14} /> Workflows ({automations.length})
            </Button>
            <Button
              variant={activeView === "events" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setActiveView("events")}
            >
              <Activity size={14} /> Events ({events.length})
            </Button>
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus size={14} /> New automation
            </Button>
          </div>
        }
      />

      {/* Compact KPI Row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 12,
        }}
      >
        <PanelCard>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Active workflows</div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{activeCount}</div>
        </PanelCard>
        <PanelCard>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Total enrolled</div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{totalEnrolled}</div>
        </PanelCard>
        <PanelCard>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Completed</div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{totalCompleted}</div>
        </PanelCard>
        <PanelCard>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Goal conversions</div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
            {totalGoalConverted}
            <span style={{ fontSize: 12, fontWeight: 500, color: "var(--text-muted)", marginLeft: 6 }}>
              ({overallConversionRate}%)
            </span>
          </div>
        </PanelCard>
        <PanelCard>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Recent events</div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{events.length}</div>
        </PanelCard>
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
          <Spinner />
        </div>
      ) : activeView === "workflows" ? (
        <div className="rs-stack">
          {automations.length === 0 ? (
            <EmptyState
              icon={<GitBranch size={22} />}
              title="No automations yet"
              description="Send a welcome series, trial nudge, or payment receipt sequence automatically when your app posts to POST /api/events."
              action={
                <Button variant="primary" size="sm" onClick={openCreate}>
                  <Plus size={14} /> Create your first automation
                </Button>
              }
            />
          ) : (
            <div className="rs-stack">
              {automations.map((row) => (
                <PanelCard key={row.id}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 16,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ minWidth: 220, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: 15 }}>{row.name}</strong>
                        <Badge
                          tone={
                            row.status === "active"
                              ? "success"
                              : row.status === "paused"
                                ? "warning"
                                : "neutral"
                          }
                        >
                          {row.status}
                        </Badge>
                        <Badge tone="neutral">
                          {row.trigger_type === "contact_created"
                            ? "Contact created"
                            : `Event: ${row.trigger_event}`}
                        </Badge>
                        {row.exit_event ? (
                          <Badge tone="info">
                            <Target size={11} /> Goal: {row.exit_event}
                          </Badge>
                        ) : null}
                      </div>
                      {row.description ? (
                        <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
                          {row.description}
                        </p>
                      ) : null}
                      <div
                        style={{
                          display: "flex",
                          gap: 16,
                          flexWrap: "wrap",
                          marginTop: 10,
                          fontSize: 12.5,
                          color: "var(--text-muted)",
                        }}
                      >
                        <span>{(row.steps || []).length} step(s)</span>
                        <span>{row.enrolled_count} enrolled</span>
                        <span>{row.completed_count} completed</span>
                        {row.goal_converted_count ? (
                          <span>{row.goal_converted_count} converted</span>
                        ) : null}
                        {row.from_email ? <span>From {row.from_email}</span> : null}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Button variant="ghost" size="sm" onClick={() => handleToggleStatus(row)}>
                        {row.status === "active" ? <Pause size={13} /> : <Play size={13} />}
                        {row.status === "active" ? "Pause" : "Activate"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setTestAuto(row);
                          setTestEmail("");
                        }}
                      >
                        <Send size={13} /> Test
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openInspect(row)}>
                        <GitBranch size={13} /> Flow &amp; Activity
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openEdit(row)}>
                        <Edit3 size={13} /> Edit
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setToDelete(row)}>
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </div>
                </PanelCard>
              ))}
            </div>
          )}

          <PanelCard>
            <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 600 }}>Send events from your app</h3>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 0 }}>
              POST events with either a full-access or sending-only API key to update contact attributes and trigger matching active workflows immediately.
            </p>
            <CopyField value={sampleCurl} label="cURL example" />
          </PanelCard>
        </div>
      ) : (
        <PanelCard>
          <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 600 }}>Recent events</h3>
          {events.length === 0 ? (
            <EmptyState
              icon={<Activity size={20} />}
              title="No events recorded yet"
              description="POST to /api/events to ingest behavioral events and trigger automations."
            />
          ) : (
            <div className="rs-table-wrap">
              <table className="rs-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Email</th>
                    <th>Properties</th>
                    <th>Received</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((ev) => (
                    <tr key={ev.id}>
                      <td>
                        <Badge tone="neutral">{ev.event_name}</Badge>
                      </td>
                      <td style={{ fontSize: 13 }}>{ev.email}</td>
                      <td style={{ fontSize: 12, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                        {JSON.stringify(ev.properties || {})}
                      </td>
                      <td style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {new Date(ev.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PanelCard>
      )}

      {/* Automation Editor Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? "Edit automation" : "Create automation"}
        size="lg"
      >
        <form onSubmit={handleSave} className="rs-stack">
          {!editingId ? (
            <div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>
                Optional quick-start template
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {PRESETS.map((p, idx) => (
                  <Button
                    key={p.label}
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => applyPreset(idx)}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Name" required>
              <input
                className="rs-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Welcome onboarding"
                required
              />
            </Field>
            <Field label="Status">
              <select
                className="rs-input"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as "draft" | "active" | "paused" })}
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            </Field>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Trigger type">
              <select
                className="rs-input"
                value={form.trigger_type}
                onChange={(e) =>
                  setForm({ ...form, trigger_type: e.target.value as "event" | "contact_created" })
                }
              >
                <option value="event">API Event (POST /api/events)</option>
                <option value="contact_created">New Contact Added</option>
              </select>
            </Field>
            {form.trigger_type === "event" ? (
              <Field label="Event name" required>
                <input
                  className="rs-input"
                  value={form.trigger_event}
                  onChange={(e) => setForm({ ...form, trigger_event: e.target.value })}
                  placeholder="user.signed_up"
                  required
                />
              </Field>
            ) : (
              <Field label="Audience (optional)">
                <select
                  className="rs-input"
                  value={form.audience_id}
                  onChange={(e) => setForm({ ...form, audience_id: e.target.value })}
                >
                  <option value="">Any audience</option>
                  {audiences.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Default From email">
              <input
                className="rs-input"
                value={form.from_email}
                onChange={(e) => setForm({ ...form, from_email: e.target.value })}
                placeholder="hello@yourdomain.com"
              />
            </Field>
            <Field label="Reply-To (optional)">
              <input
                className="rs-input"
                value={form.reply_to}
                onChange={(e) => setForm({ ...form, reply_to: e.target.value })}
                placeholder="support@yourdomain.com"
              />
            </Field>
          </div>

          <Field
            label="Goal / Exit event (optional)"
            hint="If a contact triggers this event (e.g. subscription.upgraded), they automatically exit as goal_converted."
          >
            <input
              className="rs-input"
              value={form.exit_event}
              onChange={(e) => setForm({ ...form, exit_event: e.target.value })}
              placeholder="subscription.upgraded"
            />
          </Field>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              Allow same email to re-enter this automation
            </span>
            <Switch
              checked={form.allow_reentry}
              onChange={(checked) => setForm({ ...form, allow_reentry: checked })}
            />
          </div>

          <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 14 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <strong style={{ fontSize: 14 }}>Steps ({steps.length})</strong>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <Button type="button" variant="secondary" size="sm" onClick={() => addStep("send_email")}>
                  <Mail size={13} /> Send email
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => addStep("delay")}>
                  <Clock size={13} /> Wait delay
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => addStep("condition")}>
                  <SlidersHorizontal size={13} /> If condition
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => addStep("call_webhook")}>
                  <Webhook size={13} /> Webhook
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => addStep("ab_split")}>
                  <Split size={13} /> A/B split
                </Button>
              </div>
            </div>

            {steps.length === 0 ? (
              <Alert intent="info">Add at least one Send email, Wait delay, Condition, Webhook, or A/B split step.</Alert>
            ) : (
              <div className="rs-stack">
                {steps.map((step, idx) => (
                  <div
                    key={step.localId}
                    style={{
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 10,
                      padding: 12,
                      background: "var(--bg-subtle)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Badge tone="neutral">Step {idx + 1}</Badge>
                        <strong style={{ fontSize: 13 }}>
                          {step.step_type === "send_email"
                            ? "Send email"
                            : step.step_type === "delay"
                              ? "Wait delay"
                              : step.step_type === "call_webhook"
                                ? "Call webhook"
                                : step.step_type === "ab_split"
                                  ? "A/B split email"
                                  : "If condition"}
                        </strong>
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={idx === 0}
                          onClick={() => moveStep(idx, -1)}
                        >
                          <ArrowUp size={13} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={idx === steps.length - 1}
                          onClick={() => moveStep(idx, 1)}
                        >
                          <ArrowDown size={13} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSteps((prev) => prev.filter((s) => s.localId !== step.localId))}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    </div>

                    {step.step_type === "send_email" ? (
                      <div className="rs-stack">
                        {templates.length > 0 ? (
                          <Field label="Load from template (optional)">
                            <TemplatePickerSelect
                              templates={templates}
                              value=""
                              onChange={(_tplId, tpl) => {
                                if (!tpl) return;
                                updateStepConfig(step.localId, {
                                  subject: tpl.subject || step.config.subject,
                                  html_content: tpl.html_content || step.config.html_content,
                                  text_content: tpl.text_content || "",
                                });
                              }}
                            />
                          </Field>
                        ) : null}
                        <Field label="Subject (supports {{first_name}}, {{plan}}, etc.)">
                          <input
                            className="rs-input"
                            value={String(step.config.subject || "")}
                            onChange={(e) => updateStepConfig(step.localId, { subject: e.target.value })}
                            placeholder="Welcome aboard, {{first_name}}"
                          />
                        </Field>
                        <Field label="HTML content">
                          <textarea
                            className="rs-input"
                            rows={4}
                            style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}
                            value={String(step.config.html_content || "")}
                            onChange={(e) => updateStepConfig(step.localId, { html_content: e.target.value })}
                          />
                        </Field>
                      </div>
                    ) : step.step_type === "delay" ? (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <Field label="Wait for">
                          <input
                            type="number"
                            min={1}
                            max={90}
                            className="rs-input"
                            value={Number(step.config.amount ?? 1)}
                            onChange={(e) =>
                              updateStepConfig(step.localId, { amount: Number(e.target.value) || 1 })
                            }
                          />
                        </Field>
                        <Field label="Unit">
                          <select
                            className="rs-input"
                            value={String(step.config.unit || "hours")}
                            onChange={(e) => updateStepConfig(step.localId, { unit: e.target.value })}
                          >
                            <option value="minutes">Minutes</option>
                            <option value="hours">Hours</option>
                            <option value="days">Days</option>
                          </select>
                        </Field>
                      </div>
                    ) : step.step_type === "call_webhook" ? (
                      <div className="rs-stack">
                        <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 8 }}>
                          <Field label="Method">
                            <select
                              className="rs-input"
                              value={String(step.config.method || "POST")}
                              onChange={(e) => updateStepConfig(step.localId, { method: e.target.value })}
                            >
                              <option value="POST">POST</option>
                              <option value="PUT">PUT</option>
                            </select>
                          </Field>
                          <Field label="Webhook URL (Slack / Zapier / API)" required>
                            <input
                              className="rs-input rs-mono"
                              value={String(step.config.url || "")}
                              onChange={(e) => updateStepConfig(step.localId, { url: e.target.value })}
                              placeholder="https://hooks.slack.com/services/..."
                            />
                          </Field>
                        </div>
                        <Field
                          label="JSON body template (optional)"
                          hint="Leave blank for default event payload. Supports {{email}}, {{first_name}}, etc."
                        >
                          <textarea
                            className="rs-input rs-mono"
                            rows={3}
                            placeholder={'{"text": "New signup: {{email}}"}'}
                            value={String(step.config.body_template || "")}
                            onChange={(e) => updateStepConfig(step.localId, { body_template: e.target.value })}
                          />
                        </Field>
                      </div>
                    ) : step.step_type === "ab_split" ? (
                      <div className="rs-stack">
                        <Field label="Variant A traffic %" hint="10–90% (remainder receives Variant B)">
                          <input
                            type="number"
                            min={10}
                            max={90}
                            className="rs-input"
                            style={{ maxWidth: 140 }}
                            value={Number(step.config.split_percent ?? 50)}
                            onChange={(e) =>
                              updateStepConfig(step.localId, {
                                split_percent: Math.max(10, Math.min(90, Number(e.target.value) || 50)),
                              })
                            }
                          />
                        </Field>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                          <Field label="Variant A subject">
                            <input
                              className="rs-input"
                              value={String(step.config.variant_a_subject || "")}
                              onChange={(e) => updateStepConfig(step.localId, { variant_a_subject: e.target.value })}
                            />
                          </Field>
                          <Field label="Variant B subject">
                            <input
                              className="rs-input"
                              value={String(step.config.variant_b_subject || "")}
                              onChange={(e) => updateStepConfig(step.localId, { variant_b_subject: e.target.value })}
                            />
                          </Field>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                          <Field label="Variant A HTML">
                            <textarea
                              className="rs-input rs-mono"
                              rows={3}
                              value={String(step.config.variant_a_html || "")}
                              onChange={(e) => updateStepConfig(step.localId, { variant_a_html: e.target.value })}
                            />
                          </Field>
                          <Field label="Variant B HTML (optional)">
                            <textarea
                              className="rs-input rs-mono"
                              rows={3}
                              value={String(step.config.variant_b_html || "")}
                              onChange={(e) => updateStepConfig(step.localId, { variant_b_html: e.target.value })}
                            />
                          </Field>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                        <Field label="Field">
                          <input
                            className="rs-input"
                            value={String(step.config.field || "")}
                            onChange={(e) => updateStepConfig(step.localId, { field: e.target.value })}
                            placeholder="plan"
                          />
                        </Field>
                        <Field label="Operator">
                          <select
                            className="rs-input"
                            value={String(step.config.operator || "equals")}
                            onChange={(e) => updateStepConfig(step.localId, { operator: e.target.value })}
                          >
                            <option value="equals">equals</option>
                            <option value="not_equals">not equals</option>
                            <option value="contains">contains</option>
                            <option value="gt">greater than</option>
                            <option value="lt">less than</option>
                            <option value="exists">exists</option>
                            <option value="not_exists">does not exist</option>
                            <option value="in">in (CSV)</option>
                          </select>
                        </Field>
                        <Field label="Value">
                          <input
                            className="rs-input"
                            value={String(step.config.value ?? "")}
                            onChange={(e) => updateStepConfig(step.localId, { value: e.target.value })}
                            placeholder="free"
                          />
                        </Field>
                        <Field label="If false">
                          <select
                            className="rs-input"
                            value={String(step.config.on_false || "stop")}
                            onChange={(e) => updateStepConfig(step.localId, { on_false: e.target.value })}
                          >
                            <option value="stop">Exit workflow</option>
                            <option value="skip_next">Skip next step</option>
                          </select>
                        </Field>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
            <Button type="button" variant="ghost" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Save changes" : "Create automation"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Test Trigger Modal */}
      <Modal
        open={Boolean(testAuto)}
        onClose={() => setTestAuto(null)}
        title={testAuto ? `Test "${testAuto.name}"` : "Test automation"}
      >
        <form onSubmit={handleTrigger} className="rs-stack">
          <Field label="Recipient email" required>
            <input
              type="email"
              className="rs-input"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              placeholder="you@yourdomain.com"
              required
            />
          </Field>
          <Field label="Event properties / attributes (JSON)">
            <textarea
              className="rs-input"
              rows={5}
              style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}
              value={testPropsRaw}
              onChange={(e) => setTestPropsRaw(e.target.value)}
            />
          </Field>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button type="button" variant="ghost" onClick={() => setTestAuto(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={triggering}>
              <Send size={13} /> {triggering ? "Running..." : "Trigger now"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Flow & Enrollments Activity Drawer */}
      <Drawer
        open={Boolean(inspectAuto)}
        onClose={() => setInspectAuto(null)}
        title={inspectAuto ? `${inspectAuto.name}` : "Workflow"}
      >
        <div className="rs-segmented" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className="rs-seg-btn"
            aria-pressed={drawerTab === "flow"}
            onClick={() => setDrawerTab("flow")}
          >
            <GitBranch size={13} /> Visual flow
          </button>
          <button
            type="button"
            className="rs-seg-btn"
            aria-pressed={drawerTab === "enrollments"}
            onClick={() => setDrawerTab("enrollments")}
          >
            <Activity size={13} /> Enrollments ({inspectAuto?.enrollments?.length ?? 0})
          </button>
        </div>

        {loadingInspect ? (
          <div style={{ display: "flex", justifyContent: "center", padding: 32 }}>
            <Spinner />
          </div>
        ) : drawerTab === "flow" && inspectAuto ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 0 }}>
            {/* Trigger Node */}
            <div
              style={{
                border: "1px solid var(--text-primary)",
                borderRadius: 10,
                padding: 12,
                background: "var(--bg-surface)",
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--text-muted)" }}>
                Trigger
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 2 }}>
                {inspectAuto.trigger_type === "contact_created"
                  ? "New contact added"
                  : `Event: ${inspectAuto.trigger_event}`}
              </div>
            </div>

            {(inspectAuto.steps || []).map((st, idx) => (
              <div key={st.id || idx} style={{ display: "flex", flexDirection: "column", alignItems: "stretch" }}>
                <div style={{ display: "flex", justifyContent: "center", height: 18 }}>
                  <div style={{ width: 1, background: "var(--border-default)" }} />
                </div>
                <div
                  style={{
                    border: "1px solid var(--border-default)",
                    borderRadius: 10,
                    padding: 12,
                    background: "var(--bg-subtle)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <Badge tone="neutral">Step {idx + 1}</Badge>
                    <Badge tone={st.step_type === "ab_split" || st.step_type === "call_webhook" ? "info" : "neutral"}>
                      {st.step_type === "send_email"
                        ? "Send email"
                        : st.step_type === "delay"
                          ? "Wait"
                          : st.step_type === "call_webhook"
                            ? "Webhook"
                            : st.step_type === "ab_split"
                              ? "A/B Split"
                              : "Condition"}
                    </Badge>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-primary)", marginTop: 6 }}>
                    {st.step_type === "send_email"
                      ? String(st.config?.subject || "(no subject)")
                      : st.step_type === "delay"
                        ? `Wait ${String(st.config?.amount ?? 1)} ${String(st.config?.unit || "hours")}`
                        : st.step_type === "call_webhook"
                          ? `${String(st.config?.method || "POST")} ${String(st.config?.url || "")}`
                          : st.step_type === "ab_split"
                            ? `Split ${String(st.config?.split_percent ?? 50)}% A / ${100 - Number(st.config?.split_percent ?? 50)}% B`
                            : `${String(st.config?.field || "")} ${String(st.config?.operator || "equals")} ${String(st.config?.value ?? "")} → else ${String(st.config?.on_false || "stop")}`}
                  </div>
                </div>
              </div>
            ))}

            {inspectAuto.exit_event ? (
              <>
                <div style={{ display: "flex", justifyContent: "center", height: 18 }}>
                  <div style={{ width: 1, background: "var(--border-default)" }} />
                </div>
                <div
                  style={{
                    border: "1px dashed var(--text-primary)",
                    borderRadius: 10,
                    padding: 12,
                    background: "var(--bg-surface)",
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "var(--text-muted)" }}>
                    Goal Exit
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>
                    Exits on event: {inspectAuto.exit_event}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        ) : (inspectAuto?.enrollments || []).length === 0 ? (
          <EmptyState
            icon={<Activity size={20} />}
            title="No enrollments yet"
            description="Activate this automation and trigger an event, or click Test to enroll a recipient."
          />
        ) : (
          <div className="rs-stack">
            {(inspectAuto?.enrollments || []).map((en) => (
              <div
                key={en.id}
                style={{
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 8,
                  padding: 12,
                  fontSize: 13,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong>{en.email}</strong>
                  <Badge
                    tone={
                      en.exited_reason === "goal_converted" || en.status === "completed"
                        ? "success"
                        : en.status === "failed"
                          ? "danger"
                          : en.status === "exited"
                            ? "warning"
                            : "neutral"
                    }
                  >
                    {en.exited_reason === "goal_converted" ? "converted" : en.status}
                  </Badge>
                </div>
                <div style={{ color: "var(--text-muted)", fontSize: 12, marginTop: 4 }}>
                  Step index: {en.current_step_order} · Next run:{" "}
                  {new Date(en.next_run_at).toLocaleString()}
                </div>
                {en.last_error ? (
                  <div style={{ color: "var(--danger, #dc2626)", fontSize: 12, marginTop: 4 }}>
                    {en.last_error}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(toDelete)}
        onCancel={() => setToDelete(null)}
        onConfirm={handleDelete}
        busy={deleting}
        danger
        title="Delete automation?"
        confirmLabel="Delete"
      >
        {`This will permanently remove "${toDelete?.name || ""}" and its enrollment history.`}
      </ConfirmDialog>
    </div>
  );
}
