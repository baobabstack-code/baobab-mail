"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Mail,
  Monitor,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Smartphone,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { sanitizeEmailHtml } from "@/lib/html-sanitize";
import { repairUtf8Mojibake } from "@/lib/mojibake";
import { PageHeader } from "./ui/Layout";
import { Alert, Badge, Button, Drawer, EmptyState, Field, Modal, Spinner, Tooltip } from "./ui/primitives";
import StatusBadge from "./ui/StatusBadge";
import CopyField from "./ui/CopyField";
import ViewToggle, { useViewMode } from "./ui/ViewToggle";
import {
  TemplatePickerSelect,
  TemplateVariableInputs,
  buildTemplateVarDefaults,
  renderComposedTemplate,
  type TemplateOption,
} from "./ui/TemplatePicker";
import { errorMessage, useNotify } from "./ui/toast";

type Status = "pending" | "scheduled" | "sent" | "sandboxed" | "failed" | "delivered" | "bounced" | "complained" | "cancelled";

interface WebhookEvent {
  id: string;
  event_type: string;
  created_at: string;
}

interface EmailLog {
  id: string;
  from_email: string;
  to_emails: string[];
  cc_emails?: string[];
  bcc_emails?: string[];
  reply_to?: string[];
  subject: string;
  status: Status;
  last_event?: string;
  is_sandbox?: boolean;
  created_at: string;
  scheduled_at?: string | null;
  html_content?: string;
  text_content?: string;
  headers?: Record<string, string>;
  tags?: Array<{ name: string; value: string }>;
  error_message?: string;
  message_id?: string;
  ses_message_id?: string;
  provider?: string;
  domains?: { domain: string };
  api_keys?: { key_name: string } | null;
  webhook_events?: WebhookEvent[];
}

interface Domain {
  id: string;
  domain: string;
  status?: string;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const STATUSES: Status[] = ["delivered", "sent", "sandboxed", "scheduled", "bounced", "complained", "failed", "pending", "cancelled"];

function formatDateTime(value: string) {
  return new Date(value).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function EmailLogsTab({
  initialTemplateId,
  onConsumedInitialTemplate,
}: {
  initialTemplateId?: string | null;
  onConsumedInitialTemplate?: () => void;
} = {}) {
  const notify = useNotify();
  const [viewMode, setViewMode] = useViewMode("emails");

  const [emails, setEmails] = useState<EmailLog[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ domain_id: "", status: "", sandbox: "", q: "", page: 1, limit: 25 });
  const [searchDraft, setSearchDraft] = useState("");
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 25, total: 0, totalPages: 0 });

  const [selected, setSelected] = useState<EmailLog | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [view, setView] = useState<"html" | "text" | "headers" | "events">("html");
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "mobile">("desktop");

  // Send Email Modal state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMode, setComposeMode] = useState<"write" | "preview">("write");
  const [sending, setSending] = useState(false);
  const [composeVars, setComposeVars] = useState<Record<string, string>>({});
  const [compose, setCompose] = useState({
    from: "",
    to: "",
    cc: "",
    bcc: "",
    reply_to: "",
    subject: "",
    html: "<h1>Hello from Baobab Mail</h1>\n<p>Your transactional email infrastructure is live.</p>",
    text: "",
    scheduled_at: "",
    template_id: "",
    sandbox: false,
  });

  useEffect(() => {
    api
      .getDomains()
      .then((r) => {
        const list: Domain[] = r.data.domains;
        setDomains(list);
        const verified = list.find((d) => d.status === "verified");
        if (verified) {
          setCompose((c) => (c.from ? c : { ...c, from: `hello@${verified.domain}` }));
        }
      })
      .catch(() => setDomains([]));
    api
      .getTemplates()
      .then((r) => setTemplates(r.data || []))
      .catch(() => setTemplates([]));
  }, []);

  const refreshTemplates = useCallback(async (): Promise<TemplateOption[]> => {
    try {
      const r = await api.getTemplates();
      const list = Array.isArray(r?.data) ? r.data : [];
      setTemplates(list);
      return list;
    } catch {
      return templates;
    }
  }, [templates]);

  const applyTemplateToCompose = useCallback((id: string, tpl: TemplateOption | null) => {
    if (!tpl) {
      setCompose((c) => ({ ...c, template_id: "" }));
      setComposeVars({});
      return;
    }
    setCompose((c) => ({
      ...c,
      template_id: id,
      from: tpl.domain_name ? `hello@${tpl.domain_name}` : c.from,
      subject: tpl.subject || c.subject,
      html: tpl.html_content || c.html,
      text: tpl.text_content || "",
    }));
    setComposeVars(buildTemplateVarDefaults(tpl));
    setComposeMode("preview");
  }, []);

  const openComposeModal = useCallback(
    async (preselectTemplateId?: string) => {
      const latest = await refreshTemplates();
      if (preselectTemplateId) {
        const tpl = latest.find((t) => t.id === preselectTemplateId) || null;
        if (tpl) applyTemplateToCompose(tpl.id, tpl);
      }
      setComposeOpen(true);
    },
    [refreshTemplates, applyTemplateToCompose]
  );

  useEffect(() => {
    if (initialTemplateId) {
      void openComposeModal(initialTemplateId);
      onConsumedInitialTemplate?.();
    }
  }, [initialTemplateId, openComposeModal, onConsumedInitialTemplate]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === compose.template_id) || null,
    [templates, compose.template_id]
  );

  const renderedCompose = useMemo(
    () =>
      renderComposedTemplate(
        { subject: compose.subject, html: compose.html, text: compose.text },
        composeVars,
        activeTemplate?.variables
      ),
    [compose.subject, compose.html, compose.text, composeVars, activeTemplate]
  );

  const composeFromDomain = useMemo(() => {
    const m = compose.from.match(/@([a-zA-Z0-9.-]+)/);
    return m ? m[1].toLowerCase() : "";
  }, [compose.from]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.getEmailLogs(filters);
      setEmails(response.data.emails);
      setPagination(response.data.pagination);
    } catch (error) {
      notify.error("Couldn't load emails", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (email: EmailLog) => {
    setSelected(email);
    setLoadingDetail(true);
    try {
      const response = await api.getEmail(email.id);
      const detail: EmailLog = response.data.email;
      setSelected(detail);
      setView(detail.html_content ? "html" : detail.text_content ? "text" : "events");
    } catch (error) {
      notify.error("Couldn't load email details", errorMessage(error));
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCancelScheduled = async (email: EmailLog) => {
    try {
      await api.cancelEmail(email.id);
      notify.success("Scheduled email cancelled");
      setSelected((s) => (s ? { ...s, status: "cancelled" } : null));
      load();
    } catch (error) {
      notify.error("Couldn't cancel email", errorMessage(error));
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const toList = compose.to
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (!compose.from.trim() || toList.length === 0) return;

    setSending(true);
    try {
      const hasVars = Object.keys(composeVars).length > 0;
      const finalSubject = (hasVars ? renderedCompose.subject : compose.subject).trim() || undefined;
      const finalHtml = (hasVars ? renderedCompose.html : compose.html).trim() || undefined;
      const finalText = (hasVars ? renderedCompose.text : compose.text).trim() || undefined;

      const payload: Parameters<typeof api.sendEmail>[0] = {
        from: compose.from.trim(),
        to: toList,
        subject: finalSubject,
        html: finalHtml,
        text: finalText,
      };
      if (compose.cc.trim()) {
        payload.cc = compose.cc
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
      }
      if (compose.bcc.trim()) {
        payload.bcc = compose.bcc
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
      }
      if (compose.reply_to.trim()) {
        payload.reply_to = [compose.reply_to.trim()];
      }
      if (compose.scheduled_at) {
        payload.scheduled_at = new Date(compose.scheduled_at).toISOString();
      }
      if (compose.template_id) {
        payload.template_id = compose.template_id;
      }
      if (hasVars) {
        payload.variables = composeVars;
      }
      if (compose.sandbox) {
        payload.sandbox = true;
      }

      await api.sendEmail(payload);
      notify.success(
        compose.sandbox
          ? "Captured in Sandbox (not sent)"
          : compose.scheduled_at
            ? "Email scheduled"
            : "Email sent"
      );
      setComposeOpen(false);
      load();
    } catch (error) {
      notify.error("Failed to send email", errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const [processingScheduled, setProcessingScheduled] = useState(false);

  const handleProcessScheduled = async () => {
    setProcessingScheduled(true);
    try {
      const res = await api.processScheduledEmails();
      const sent = Number(res?.sent ?? 0);
      const failed = Number(res?.failed ?? 0);
      if (sent === 0 && failed === 0) {
        notify.info("No scheduled emails are due right now");
      } else {
        notify.success(
          `Processed scheduled queue`,
          `${sent} sent${failed > 0 ? `, ${failed} failed` : ""}`
        );
        load();
      }
    } catch (error) {
      notify.error("Couldn't process scheduled emails", errorMessage(error));
    } finally {
      setProcessingScheduled(false);
    }
  };

  const hasScheduled = emails.some((e) => e.status === "scheduled") || filters.status === "scheduled";
  const verifiedDomains = domains.filter((d) => d.status === "verified");

  return (
    <>
      <PageHeader
        title="Emails"
        description="Inspect every transactional and broadcast email, delivery timelines, and send test emails."
        actions={
          <>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
            {hasScheduled ? (
              <Tooltip content="Dispatch all scheduled emails whose send time has arrived">
                <Button variant="secondary" loading={processingScheduled} onClick={handleProcessScheduled}>
                  <Clock size={14} /> Send due scheduled
                </Button>
              </Tooltip>
            ) : null}
            <Tooltip content="Reload latest delivery statuses, opens, clicks, and bounces" position="bottom">
              <Button variant="secondary" onClick={load} disabled={loading}>
                <RefreshCw size={14} /> Refresh
              </Button>
            </Tooltip>
            <Tooltip content="Compose an immediate or scheduled email with live HTML & template preview" position="bottom">
              <Button variant="primary" data-tour="emails-send" onClick={() => openComposeModal()}>
                <Send size={14} /> Send email
              </Button>
            </Tooltip>
          </>
        }
      />

      {/* Filter Bar */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(200px, 1.5fr) minmax(150px, 1fr) minmax(140px, 1fr) auto",
          gap: 10,
          alignItems: "center",
          marginBottom: 16,
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFilters((f) => ({ ...f, q: searchDraft, page: 1 }));
          }}
          className="rs-input-wrap"
        >
          <span className="rs-input-icon-left">
            <Search size={14} />
          </span>
          <input
            type="search"
            className="rs-input rs-input-with-left"
            placeholder="Search by subject, recipient, or sender…"
            value={searchDraft}
            onChange={(e) => {
              setSearchDraft(e.target.value);
              if (e.target.value === "") setFilters((f) => ({ ...f, q: "", page: 1 }));
            }}
          />
        </form>

        <select
          className="rs-select"
          aria-label="Filter by domain"
          value={filters.domain_id}
          onChange={(e) => setFilters((f) => ({ ...f, domain_id: e.target.value, page: 1 }))}
        >
          <option value="">All domains</option>
          {domains.map((d) => (
            <option key={d.id} value={d.id}>
              {d.domain}
            </option>
          ))}
        </select>

        <select
          className="rs-select"
          aria-label="Filter by status"
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
        >
          <option value="">All statuses</option>
          {STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <select
          className="rs-select"
          aria-label="Filter by mode"
          value={filters.sandbox}
          onChange={(e) => setFilters((f) => ({ ...f, sandbox: e.target.value, page: 1 }))}
        >
          <option value="">All modes</option>
          <option value="false">Production</option>
          <option value="true">Sandbox</option>
        </select>

        <span style={{ fontSize: 12.5, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
          {pagination.total} emails
        </span>
      </div>

      {/* Emails Cards (default) or Table */}
      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading emails…" />
        </div>
      ) : emails.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<Mail size={22} />}
            title="No emails yet"
            description="Send your first email via the REST API, SMTP relay, or the Send email composer."
            action={
              <Button variant="primary" onClick={() => setComposeOpen(true)}>
                <Send size={14} /> Send test email
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {viewMode === "cards" ? (
            <div className="rs-card-grid">
              {emails.map((email) => (
                <button
                  key={email.id}
                  type="button"
                  className="rs-item-card rs-item-card-click"
                  onClick={() => openDetail(email)}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 14,
                        color: "var(--text-primary)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        minWidth: 0,
                      }}
                    >
                      {email.subject || "(no subject)"}
                    </div>
                    <StatusBadge status={email.status} />
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <strong>To:</strong> {email.to_emails.join(", ")}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    From: {email.from_email}
                  </div>
                  <div className="rs-item-card-foot" style={{ paddingTop: 8 }}>
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      {formatDateTime(email.created_at)}
                    </span>
                    <span style={{ fontSize: 12, color: "var(--accent)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Eye size={12} /> Inspect
                    </span>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="rs-card" style={{ overflow: "hidden" }}>
              <div className="rs-table-wrap">
                <table className="rs-table" aria-label="Emails">
                  <thead>
                    <tr>
                      <th>To</th>
                      <th>Status</th>
                      <th>Subject</th>
                      <th>Sent</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emails.map((email) => (
                      <tr
                        key={email.id}
                        className="rs-row-click"
                        tabIndex={0}
                        onClick={() => openDetail(email)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openDetail(email);
                          }
                        }}
                      >
                        <td style={{ maxWidth: 240 }}>
                          <div
                            style={{
                              fontWeight: 500,
                              color: "var(--text-primary)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {email.to_emails.join(", ")}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{email.from_email}</div>
                        </td>
                        <td>
                          <StatusBadge status={email.status} />
                        </td>
                        <td style={{ maxWidth: 320 }}>
                          <div
                            style={{
                              color: "var(--text-primary)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {email.subject || "(no subject)"}
                          </div>
                        </td>
                        <td style={{ color: "var(--text-muted)", fontSize: 12.5, whiteSpace: "nowrap" }}>
                          {formatDateTime(email.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {pagination.totalPages > 1 ? (
            <div
              className="rs-card"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "12px 16px",
                marginTop: 14,
              }}
            >
              <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={pagination.page <= 1}
                  onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                >
                  <ChevronLeft size={14} /> Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                >
                  Next <ChevronRight size={14} />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {/* Email Detail Drawer */}
      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.subject || "(no subject)"}
        subtitle={selected ? `Sent ${formatDateTime(selected.created_at)}` : undefined}
        footer={
          selected ? (
            <>
              <Tooltip content="Open composer pre-filled with this email">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setCompose({
                      from: selected.from_email,
                      to: selected.to_emails.join(", "),
                      cc: (selected.cc_emails || []).join(", "),
                      bcc: (selected.bcc_emails || []).join(", "),
                      reply_to: (selected.reply_to || []).join(", "),
                      subject: selected.subject || "",
                      html: selected.html_content || "",
                      text: selected.text_content || "",
                      scheduled_at: "",
                      template_id: "",
                      sandbox: Boolean(selected.is_sandbox),
                    });
                    setComposeMode("write");
                    setSelected(null);
                    setComposeOpen(true);
                  }}
                >
                  <RotateCcw size={14} /> Send again
                </Button>
              </Tooltip>
              {selected.status === "scheduled" ? (
                <Button variant="danger" onClick={() => handleCancelScheduled(selected)}>
                  <XCircle size={14} /> Cancel scheduled
                </Button>
              ) : null}
              <Button variant="primary" onClick={() => setSelected(null)}>
                Close
              </Button>
            </>
          ) : null
        }
      >
        {selected ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <StatusBadge status={selected.status} />
              {selected.scheduled_at ? (
                <Badge tone="info">
                  <Clock size={11} /> Scheduled {formatDateTime(selected.scheduled_at)}
                </Badge>
              ) : null}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 12,
                padding: 14,
                borderRadius: 10,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                fontSize: 13,
              }}
            >
              <div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>From</div>
                <div style={{ overflowWrap: "anywhere" }}>{selected.from_email}</div>
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>To</div>
                <div style={{ overflowWrap: "anywhere" }}>{selected.to_emails.join(", ")}</div>
              </div>
              {selected.cc_emails?.length ? (
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Cc</div>
                  <div>{selected.cc_emails.join(", ")}</div>
                </div>
              ) : null}
              {selected.api_keys?.key_name ? (
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>API Key</div>
                  <div>{selected.api_keys.key_name}</div>
                </div>
              ) : null}
            </div>

            {selected.error_message ? <Alert intent="error">{selected.error_message}</Alert> : null}

            <CopyField label="Email ID" value={selected.id} />
            {selected.message_id || selected.ses_message_id ? (
              <CopyField label="Message ID" value={(selected.message_id || selected.ses_message_id) as string} />
            ) : null}

            <div className="rs-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                className="rs-tab"
                aria-selected={view === "html"}
                disabled={!selected.html_content}
                onClick={() => setView("html")}
              >
                Preview
              </button>
              <button
                type="button"
                role="tab"
                className="rs-tab"
                aria-selected={view === "text"}
                disabled={!selected.text_content}
                onClick={() => setView("text")}
              >
                Plain Text
              </button>
              <button
                type="button"
                role="tab"
                className="rs-tab"
                aria-selected={view === "headers"}
                onClick={() => setView("headers")}
              >
                Headers & Tags
              </button>
              <button
                type="button"
                role="tab"
                className="rs-tab"
                aria-selected={view === "events"}
                onClick={() => setView("events")}
              >
                Timeline ({selected.webhook_events?.length ?? 0})
              </button>
            </div>

            {loadingDetail ? (
              <Spinner />
            ) : view === "html" && selected.html_content ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <div className="rs-segmented">
                    <Tooltip content="Desktop viewport">
                      <button
                        type="button"
                        className="rs-seg-btn"
                        aria-pressed={previewWidth === "desktop"}
                        onClick={() => setPreviewWidth("desktop")}
                      >
                        <Monitor size={13} />
                      </button>
                    </Tooltip>
                    <Tooltip content="Mobile viewport">
                      <button
                        type="button"
                        className="rs-seg-btn"
                        aria-pressed={previewWidth === "mobile"}
                        onClick={() => setPreviewWidth("mobile")}
                      >
                        <Smartphone size={13} />
                      </button>
                    </Tooltip>
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "center", background: "var(--bg-code-inset)", padding: 12, borderRadius: 10, border: "1px solid var(--border-subtle)" }}>
                  <iframe
                    title="Email HTML preview"
                    srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8" /><base target="_blank" /></head><body style="margin:0;padding:12px;background:#ffffff;">${sanitizeEmailHtml(repairUtf8Mojibake(selected.html_content))}</body></html>`}
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    referrerPolicy="no-referrer"
                    style={{
                      width: previewWidth === "mobile" ? 340 : "100%",
                      height: 420,
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 8,
                      background: "#ffffff",
                    }}
                  />
                </div>
              </div>
            ) : view === "text" && selected.text_content ? (
              <pre className="rs-code-pre" style={{ background: "var(--bg-code)", borderRadius: 10, border: "1px solid var(--border-subtle)" }}>
                {repairUtf8Mojibake(selected.text_content)}
              </pre>
            ) : view === "headers" ? (
              <pre className="rs-code-pre" style={{ background: "var(--bg-code)", borderRadius: 10, border: "1px solid var(--border-subtle)" }}>
                {JSON.stringify(
                  {
                    headers: selected.headers || {},
                    tags: selected.tags || [],
                    reply_to: selected.reply_to || [],
                  },
                  null,
                  2
                )}
              </pre>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {(selected.webhook_events ?? []).length === 0 ? (
                  <p style={{ color: "var(--text-muted)", fontSize: 13.5 }}>
                    No delivery events recorded yet. Delivery, bounce, open, and click events will appear here automatically.
                  </p>
                ) : (
                  selected.webhook_events!.map((ev) => (
                    <div
                      key={ev.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "10px 14px",
                        borderRadius: 8,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <StatusBadge status={ev.event_type.replace(/_/g, " ")} />
                      <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{formatDateTime(ev.created_at)}</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        ) : null}
      </Drawer>

      {/* Send Email Composer Modal */}
      <Modal
        open={composeOpen}
        onClose={() => !sending && setComposeOpen(false)}
        size="lg"
        title="Send Email"
        subtitle="Send an immediate or scheduled email directly from your verified domain."
        footer={
          <>
            <Button variant="secondary" onClick={() => setComposeOpen(false)} disabled={sending}>
              Cancel
            </Button>
            <Button type="submit" form="compose-email-form" variant="primary" loading={sending}>
              <Send size={14} /> {compose.scheduled_at ? "Schedule email" : "Send email"}
            </Button>
          </>
        }
      >
        <form id="compose-email-form" onSubmit={handleSend} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {verifiedDomains.length === 0 ? (
            <Alert intent="warning" title="No verified domain">
              Add and verify a domain on the Domains page before sending emails.
            </Alert>
          ) : null}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="From" required hint={verifiedDomains[0] ? `e.g. hello@${verifiedDomains[0].domain}` : undefined}>
              <input
                type="text"
                className="rs-input"
                placeholder="Acme <hello@yourdomain.com>"
                value={compose.from}
                onChange={(e) => setCompose({ ...compose, from: e.target.value })}
                required
              />
            </Field>
            <Field label="To" required hint="Comma-separated for multiple recipients">
              <input
                type="text"
                className="rs-input"
                placeholder="recipient@example.com"
                value={compose.to}
                onChange={(e) => setCompose({ ...compose, to: e.target.value })}
                required
              />
            </Field>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Template (optional)">
              <TemplatePickerSelect
                templates={templates}
                value={compose.template_id}
                onChange={applyTemplateToCompose}
                preferredDomainName={composeFromDomain}
                emptyLabel="Custom email (no template)"
                disabled={sending}
              />
            </Field>
            <Field label="Schedule at (optional)" hint="Leave blank to send immediately">
              <input
                type="datetime-local"
                className="rs-input"
                value={compose.scheduled_at}
                onChange={(e) => setCompose({ ...compose, scheduled_at: e.target.value })}
              />
            </Field>
          </div>

          {compose.template_id ? (
            <TemplateVariableInputs
              variables={composeVars}
              onChange={setComposeVars}
              templateName={activeTemplate?.name}
              onClear={() => applyTemplateToCompose("", null)}
            />
          ) : null}

          <Field label="Subject" required={!compose.template_id}>
            <input
              type="text"
              className="rs-input"
              placeholder="Welcome to Baobab Mail"
              value={compose.subject}
              onChange={(e) => setCompose({ ...compose, subject: e.target.value })}
              required={!compose.template_id}
            />
          </Field>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span className="rs-label">HTML Content</span>
              <div className="rs-segmented">
                <button
                  type="button"
                  className="rs-seg-btn"
                  aria-pressed={composeMode === "write"}
                  onClick={() => setComposeMode("write")}
                >
                  Write HTML
                </button>
                <button
                  type="button"
                  className="rs-seg-btn"
                  aria-pressed={composeMode === "preview"}
                  onClick={() => setComposeMode("preview")}
                >
                  <Eye size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  Live Preview
                </button>
              </div>
            </div>
            {composeMode === "write" ? (
              <textarea
                className="rs-textarea rs-mono"
                rows={7}
                value={compose.html}
                onChange={(e) => setCompose({ ...compose, html: e.target.value })}
              />
            ) : (
              <div
                style={{
                  background: "var(--bg-code-inset)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 10,
                  padding: 12,
                }}
              >
                {renderedCompose.subject && Object.keys(composeVars).length > 0 ? (
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginBottom: 8 }}>
                    <strong>Subject preview:</strong> {renderedCompose.subject}
                  </div>
                ) : null}
                <iframe
                  title="Composer HTML preview"
                  srcDoc={
                    sanitizeEmailHtml(
                      (Object.keys(composeVars).length > 0 ? renderedCompose.html : compose.html) ||
                        ""
                    ) || "<p style='color:#71717a;font-family:sans-serif;'>Empty HTML body</p>"
                  }
                  sandbox=""
                  style={{
                    width: "100%",
                    height: 240,
                    background: "#ffffff",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 8,
                  }}
                />
              </div>
            )}
          </div>

          <Field label="Plain Text Fallback (optional)">
            <textarea
              className="rs-textarea"
              rows={3}
              value={compose.text}
              onChange={(e) => setCompose({ ...compose, text: e.target.value })}
            />
          </Field>

          <label
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              padding: 11,
              borderRadius: 9,
              border: "1px solid var(--border-subtle)",
              background: compose.sandbox ? "var(--bg-active)" : "var(--bg-input)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={compose.sandbox}
              onChange={(e) => setCompose({ ...compose, sandbox: e.target.checked })}
              style={{ marginTop: 3 }}
            />
            <div>
              <div style={{ fontWeight: 500, fontSize: 13, color: "var(--text-primary)" }}>
                Capture in Sandbox (don&apos;t send real email)
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                Logs this message safely as <code>sandboxed</code> without calling AWS SES or using quota.
              </div>
            </div>
          </label>
        </form>
      </Modal>
    </>
  );
}
