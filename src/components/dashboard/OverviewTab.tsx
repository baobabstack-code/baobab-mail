"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  FileCode2,
  Globe,
  Inbox,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import type { Domain, EmailLog, Template } from "@/lib/database";
import { PageHeader, PanelCard } from "../ui/Layout";
import { Badge, Button, InfoTip, Spinner, Tooltip } from "../ui/primitives";
import StatusBadge from "../ui/StatusBadge";

interface OverviewProps {
  onNavigate: (tab: string, subSection?: string) => void;
}

interface InboxMsg {
  id: string;
  from_email: string;
  from_name?: string | null;
  subject: string;
  snippet?: string;
  inbox_address: string;
  is_read: boolean;
  received_at: string;
}

interface MetricDay {
  date: string;
  sent: number;
  delivered: number;
  bounced: number;
}

function greetingLabel(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function OverviewTab({ onNavigate }: OverviewProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [domains, setDomains] = useState<Domain[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [recentEmails, setRecentEmails] = useState<EmailLog[]>([]);
  const [inboxMessages, setInboxMessages] = useState<InboxMsg[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [inboxCount, setInboxCount] = useState(0);
  const [audienceCount, setAudienceCount] = useState(0);

  const [metricsTotals, setMetricsTotals] = useState({
    sent: 0,
    delivered: 0,
    bounced: 0,
    complained: 0,
    opened: 0,
    clicked: 0,
    deliveryRate: 100,
  });
  const [dailySeries, setDailySeries] = useState<MetricDay[]>([]);
  const [billingUsage, setBillingUsage] = useState<{
    planName: string;
    emailsThisMonth: number;
    monthlyLimit: number | null;
    monthlyPercent: number;
  } | null>(null);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const [domRes, tplRes, emailRes, inbRes, msgRes, metRes, billRes, audRes] = await Promise.allSettled([
        api.getDomains(),
        api.getTemplates(),
        api.getEmailLogs({ page: 1, limit: 6 }),
        api.getInboxes(),
        api.getInboxMessages({ folder: "inbox" }),
        api.getMetrics({ range: "30d" }),
        api.getBilling(),
        api.getAudiences(),
      ]);

      if (domRes.status === "fulfilled") {
        setDomains(domRes.value?.data?.domains || []);
      }
      if (tplRes.status === "fulfilled") {
        setTemplates(tplRes.value?.data || []);
      }
      if (emailRes.status === "fulfilled") {
        const list = emailRes.value?.data?.emails || emailRes.value?.data || [];
        setRecentEmails(Array.isArray(list) ? list.slice(0, 6) : []);
      }
      if (inbRes.status === "fulfilled") {
        setTotalUnread(Number(inbRes.value?.data?.totalUnread || 0));
        setInboxCount((inbRes.value?.data?.inboxes || []).length);
      }
      if (msgRes.status === "fulfilled") {
        const msgs = msgRes.value?.data?.messages || [];
        setInboxMessages(Array.isArray(msgs) ? msgs.slice(0, 6) : []);
      }
      if (audRes.status === "fulfilled") {
        setAudienceCount((audRes.value?.data || []).length);
      }
      if (metRes.status === "fulfilled") {
        const m = metRes.value?.data || metRes.value || {};
        const totals = m.summary || m.totals || {};
        const sent = Number(totals.total ?? totals.sent ?? 0);
        const delivered = Number(totals.delivered || 0);
        const bounced = Number(totals.bounced || 0);
        const complained = Number(totals.complained || 0);
        const opened = Number(totals.opened || 0);
        const clicked = Number(totals.clicked || 0);
        const deliveryRate =
          typeof totals.deliveryRate === "number" && sent > 0
            ? totals.deliveryRate
            : sent > 0
            ? Math.round(((delivered || Math.max(0, sent - bounced)) / sent) * 1000) / 10
            : 100;
        setMetricsTotals({ sent, delivered, bounced, complained, opened, clicked, deliveryRate });

        const series = Array.isArray(m.series)
          ? m.series
          : Array.isArray(m.timeseries)
          ? m.timeseries
          : Array.isArray(m.daily)
          ? m.daily
          : [];
        setDailySeries(
          series.slice(-14).map((pt: Record<string, unknown>) => ({
            date: String(pt.bucket || pt.date || pt.day || "").slice(0, 10),
            sent: Number(pt.total ?? pt.sent ?? 0),
            delivered: Number(pt.delivered || 0),
            bounced: Number(pt.bounced || 0),
          }))
        );
      }
      if (billRes.status === "fulfilled") {
        const u = billRes.value?.data?.usage;
        if (u?.plan) {
          setBillingUsage({
            planName: u.plan.name,
            emailsThisMonth: u.emailsThisMonth ?? 0,
            monthlyLimit: u.plan.monthlyEmailLimit ?? null,
            monthlyPercent: u.monthlyPercent ?? 0,
          });
        }
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const verifiedDomains = domains.filter((d) => d.status === "verified");
  const pendingDomains = domains.filter((d) => d.status !== "verified");
  const maxBar = Math.max(1, ...dailySeries.map((d) => d.sent));
  const firstName = (user?.name || user?.email || "").split(/[\s@]/)[0];

  return (
    <>
      <PageHeader
        title={`${greetingLabel()}${firstName ? `, ${firstName}` : ""}`}
        description="Live overview of your domains, inbox activity, transactional delivery, and branded templates."
        actions={
          <>
            <Tooltip content="Reload live metrics, inbox counts, and domain statuses" position="bottom">
              <Button variant="secondary" size="sm" onClick={() => loadAll(true)} loading={refreshing}>
                <RefreshCw size={14} /> Refresh
              </Button>
            </Tooltip>
            <Tooltip content="Generate on-brand HTML templates from your domain's Brand Kit" position="bottom">
              <Button variant="secondary" size="sm" onClick={() => onNavigate("templates")}>
                <FileCode2 size={14} /> Branded Templates
              </Button>
            </Tooltip>
            <Tooltip content="Open the transactional email composer with live HTML preview" position="bottom">
              <Button variant="primary" size="sm" data-tour="overview-send" onClick={() => onNavigate("emails")}>
                <Send size={14} /> Send Email
              </Button>
            </Tooltip>
          </>
        }
      />

      {loading ? (
        <PanelCard>
          <Spinner label="Loading workspace command center…" />
        </PanelCard>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Compact setup notice only when user has no verified domains yet */}
          {verifiedDomains.length === 0 ? (
            <div
              className="rs-card"
              style={{
                padding: "14px 18px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
                borderColor: "rgba(56, 189, 248, 0.35)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Globe size={16} style={{ color: "var(--text-primary)" }} />
                <span style={{ fontSize: 13.5, color: "var(--text-primary)" }}>
                  Verify your first domain to unlock sending, custom inboxes, and branded templates.
                </span>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <Button size="sm" variant="secondary" onClick={() => onNavigate("settings", "quickstart")}>
                  Setup Guide
                </Button>
                <Button size="sm" variant="primary" onClick={() => onNavigate("domains")}>
                  <Plus size={14} /> Add Domain
                </Button>
              </div>
            </div>
          ) : null}

          {/* Primary KPI Cards Grid */}
          <div className="rs-card-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))" }}>
            <button
              type="button"
              className="rs-item-card rs-item-card-click"
              onClick={() => onNavigate("emails")}
            >
              <div className="rs-stat-label">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  Emails Sent (30d)
                  <InfoTip content="Total transactional and campaign emails sent over the last 30 days, along with delivery & bounce counts." />
                </span>
                <Mail size={15} style={{ color: "var(--accent)" }} />
              </div>
              <div className="rs-stat-value">{metricsTotals.sent.toLocaleString()}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-muted)" }}>
                <Badge tone="success">{metricsTotals.deliveryRate}% delivered</Badge>
                {metricsTotals.bounced > 0 ? (
                  <Badge tone="danger">{metricsTotals.bounced} bounced</Badge>
                ) : null}
              </div>
            </button>

            <button
              type="button"
              className="rs-item-card rs-item-card-click"
              onClick={() => onNavigate("inboxes")}
            >
              <div className="rs-stat-label">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  Inbox Messages
                  <InfoTip content="Unread messages received on your custom domain mailboxes (e.g. support@ or sales@yourdomain.com)." />
                </span>
                <Inbox size={15} style={{ color: "var(--text-secondary)" }} />
              </div>
              <div className="rs-stat-value">{totalUnread.toLocaleString()}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-muted)" }}>
                <Badge tone={totalUnread > 0 ? "info" : "neutral"}>
                  {totalUnread > 0 ? `${totalUnread} unread` : "All caught up"}
                </Badge>
                <span>{inboxCount} mailboxes</span>
              </div>
            </button>

            <button
              type="button"
              className="rs-item-card rs-item-card-click"
              onClick={() => onNavigate("domains")}
            >
              <div className="rs-stat-label">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  Sending Domains
                  <InfoTip content="Domains verified with SPF, DKIM, and DMARC records for authenticated outbound sending and inbound webmail." />
                </span>
                <Globe size={15} style={{ color: "var(--text-secondary)" }} />
              </div>
              <div className="rs-stat-value">
                {verifiedDomains.length}
                <span style={{ fontSize: 16, fontWeight: 500, color: "var(--text-muted)" }}>
                  {" "}/ {domains.length}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-muted)" }}>
                <Badge tone="success" dot>{verifiedDomains.length} verified</Badge>
                {pendingDomains.length > 0 ? <Badge tone="warning">{pendingDomains.length} pending</Badge> : null}
              </div>
            </button>

            <button
              type="button"
              className="rs-item-card rs-item-card-click"
              onClick={() => onNavigate("templates")}
            >
              <div className="rs-stat-label">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  Templates &amp; Audiences
                  <InfoTip content="Reusable HTML templates with {{variable}} placeholders and subscriber contact lists for campaigns." />
                </span>
                <FileCode2 size={15} style={{ color: "var(--text-secondary)" }} />
              </div>
              <div className="rs-stat-value">{templates.length}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-muted)" }}>
                <span>{templates.filter((t) => t.domain_id).length} domain-branded</span>
                <span>·</span>
                <span>{audienceCount} audiences</span>
              </div>
            </button>

            <button
              type="button"
              className="rs-item-card rs-item-card-click"
              onClick={() => onNavigate("settings", "billing")}
            >
              <div className="rs-stat-label">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  Workspace Plan
                  <InfoTip content="Your active plan tier and monthly email sending allowance. Click to manage billing or upgrade." />
                </span>
                <ShieldCheck size={15} style={{ color: "var(--accent-emerald)" }} />
              </div>
              <div className="rs-stat-value" style={{ fontSize: 22, marginTop: 2 }}>
                {billingUsage?.planName || "Active"}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {billingUsage
                  ? billingUsage.monthlyLimit === null
                    ? `${billingUsage.emailsThisMonth.toLocaleString()} sent · Unlimited quota`
                    : `${billingUsage.emailsThisMonth.toLocaleString()} / ${billingUsage.monthlyLimit.toLocaleString()} this month`
                  : "All systems operational"}
              </div>
            </button>
          </div>

          {/* 14-Day Send Volume + Quick Actions Row */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
            <PanelCard style={{ gridColumn: "span 1" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 7 }}>
                    <TrendingUp size={15} style={{ color: "var(--accent)" }} />
                    14-Day Delivery Activity
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {metricsTotals.opened} opens · {metricsTotals.clicked} clicks · {metricsTotals.complained} complaints
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => onNavigate("metrics")}>
                  Metrics <ArrowRight size={13} />
                </Button>
              </div>

              {dailySeries.length === 0 ? (
                <div style={{ padding: "36px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  Send your first email to see live daily delivery trends here.
                </div>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${dailySeries.length}, minmax(0, 1fr))`,
                    gap: 6,
                    alignItems: "end",
                    height: 120,
                    paddingTop: 12,
                  }}
                >
                  {dailySeries.map((pt) => {
                    const pct = Math.max(8, Math.round((pt.sent / maxBar) * 100));
                    return (
                      <div
                        key={pt.date}
                        title={`${pt.date}: ${pt.sent} sent, ${pt.delivered} delivered, ${pt.bounced} bounced`}
                        style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" }}
                      >
                        <div
                          style={{
                            width: "100%",
                            height: `${pt.sent === 0 ? 6 : pct}%`,
                            borderRadius: 5,
                            background: pt.bounced > 0 ? "var(--accent-amber)" : pt.sent > 0 ? "var(--accent)" : "var(--bg-subtle)",
                            opacity: pt.sent > 0 ? 0.9 : 0.6,
                            transition: "height 220ms ease",
                          }}
                        />
                        <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                          {pt.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </PanelCard>

            {/* Quick Workspace Actions Card */}
            <PanelCard>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", marginBottom: 12 }}>
                Quick Actions
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(185px, 1fr))", gap: 10 }}>
                <button type="button" className="rs-item-card rs-item-card-click" style={{ padding: 13 }} onClick={() => onNavigate("inboxes")}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <Inbox size={16} style={{ color: "#38bdf8" }} />
                    {totalUnread > 0 ? <Badge tone="info">{totalUnread}</Badge> : null}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13.5, marginTop: 6 }}>Open Webmail</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Read & reply on domain inboxes</div>
                </button>

                <button type="button" className="rs-item-card rs-item-card-click" style={{ padding: 13 }} onClick={() => onNavigate("templates")}>
                  <FileCode2 size={16} style={{ color: "var(--text-primary)" }} />
                  <div style={{ fontWeight: 600, fontSize: 13.5, marginTop: 6 }}>Brand Templates</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Scan colors & generate suites</div>
                </button>

                <button type="button" className="rs-item-card rs-item-card-click" style={{ padding: 13 }} onClick={() => onNavigate("domains")}>
                  <Globe size={16} style={{ color: "var(--accent-emerald)" }} />
                  <div style={{ fontWeight: 600, fontSize: 13.5, marginTop: 6 }}>Domains & DNS</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Bulk import, Brand Kit & SMTP</div>
                </button>

                <Link
                  href="/docs/swagger"
                  className="rs-item-card rs-item-card-click"
                  style={{ padding: 13, textDecoration: "none", color: "inherit" }}
                >
                  <BookOpen size={16} style={{ color: "var(--accent-amber)" }} />
                  <div style={{ fontWeight: 600, fontSize: 13.5, marginTop: 6 }}>Swagger API</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Test all 118 endpoints live</div>
                </Link>
              </div>
            </PanelCard>
          </div>

          {/* Live Feeds: Recent Inbox Messages + Recent Outbound Emails */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 16 }}>
            <PanelCard>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 7 }}>
                  <Inbox size={15} style={{ color: "#38bdf8" }} />
                  Latest Inbox Mail
                </div>
                <Button variant="ghost" size="sm" onClick={() => onNavigate("inboxes")}>
                  Open Inboxes <ArrowRight size={13} />
                </Button>
              </div>

              {inboxMessages.length === 0 ? (
                <div style={{ padding: "28px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  No inbound messages yet. Incoming emails to any verified domain appear here automatically.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {inboxMessages.map((msg) => (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => onNavigate("inboxes")}
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: "1px solid var(--border-subtle)",
                        background: msg.is_read ? "var(--bg-surface)" : "rgba(56, 189, 248, 0.05)",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ fontWeight: msg.is_read ? 500 : 700, fontSize: 13, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {msg.from_name || msg.from_email}
                        </span>
                        <span style={{ fontSize: 11.5, color: "var(--text-muted)", flexShrink: 0 }}>
                          {relTime(msg.received_at)}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {msg.subject || "(no subject)"}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>→ {msg.inbox_address}</div>
                    </button>
                  ))}
                </div>
              )}
            </PanelCard>

            <PanelCard>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 7 }}>
                  <BarChart3 size={15} style={{ color: "var(--accent)" }} />
                  Recent Outbound Emails
                </div>
                <Button variant="ghost" size="sm" onClick={() => onNavigate("emails")}>
                  View all <ArrowRight size={13} />
                </Button>
              </div>

              {recentEmails.length === 0 ? (
                <div style={{ padding: "28px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                  No outbound emails sent yet. Click <strong>Send Email</strong> above to send a test.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {recentEmails.map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() => onNavigate("emails")}
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: "1px solid var(--border-subtle)",
                        background: "var(--bg-surface)",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: 5,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ fontWeight: 600, fontSize: 13, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {em.subject || "(no subject)"}
                        </span>
                        <StatusBadge status={em.status} />
                      </div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12, color: "var(--text-muted)" }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          To: {Array.isArray(em.to_emails) ? em.to_emails.join(", ") : ""}
                        </span>
                        <span style={{ flexShrink: 0 }}>{relTime(em.created_at)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </PanelCard>
          </div>

          {/* Domains & Brand Health Card Grid */}
          {domains.length > 0 ? (
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <h2 className="rs-h3" style={{ fontSize: 16, margin: 0 }}>
                  Your Domains ({domains.length})
                </h2>
                <Button variant="ghost" size="sm" onClick={() => onNavigate("domains")}>
                  Manage all <ArrowRight size={13} />
                </Button>
              </div>
              <div className="rs-card-grid">
                {domains.slice(0, 8).map((dom) => {
                  const bp = dom.brand_profile as { primary_color?: string; brand_name?: string } | null | undefined;
                  const color = bp?.primary_color || "#6366f1";
                  const tplCount = templates.filter((t) => t.domain_id === dom.id).length;
                  return (
                    <button
                      key={dom.id}
                      type="button"
                      className="rs-item-card rs-item-card-click"
                      style={{ borderTop: `3px solid ${color}` }}
                      onClick={() => onNavigate("domains")}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ fontWeight: 600, fontSize: 14, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {dom.domain}
                        </span>
                        {dom.status === "verified" ? (
                          <CheckCircle2 size={15} style={{ color: "var(--accent-emerald)", flexShrink: 0 }} />
                        ) : (
                          <Clock size={15} style={{ color: "var(--accent-amber)", flexShrink: 0 }} />
                        )}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                        <StatusBadge status={dom.status} />
                        <Badge tone="neutral">{tplCount} template{tplCount === 1 ? "" : "s"}</Badge>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
