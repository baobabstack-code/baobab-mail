"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, CheckCircle2, HelpCircle, Mail, MousePointerClick, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import { PageHeader, PanelCard } from "../ui/Layout";
import { Badge, EmptyState, Spinner, Tooltip } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";

interface MetricsData {
  range: string;
  summary: {
    total: number;
    sent: number;
    delivered: number;
    bounced: number;
    complained: number;
    failed: number;
    scheduled: number;
    opened: number;
    clicked: number;
    deliveryRate: number;
    bounceRate: number;
    complaintRate: number;
    openRate: number;
    clickRate: number;
  };
  series: Array<{
    bucket: string;
    total: number;
    delivered: number;
    sent: number;
    bounced: number;
    complained: number;
    failed: number;
  }>;
  byDomain: Array<{
    domain_id: string;
    domain: string;
    total: number;
    delivered: number;
    bounced: number;
    complained: number;
    failed: number;
  }>;
}

const RANGES = [
  { key: "24h", label: "Last 24h" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "90d", label: "Last 90 days" },
];

export default function MetricsTab() {
  const notify = useNotify();
  const [range, setRange] = useState("7d");
  const [domainId, setDomainId] = useState("");
  const [domains, setDomains] = useState<Array<{ id: string; domain: string }>>([]);
  const [data, setData] = useState<MetricsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getDomains()
      .then((r) => setDomains(r.data?.domains || []))
      .catch(() => setDomains([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getMetrics({ range, domain_id: domainId || undefined });
      setData(res.data);
    } catch (error) {
      notify.error("Couldn't load metrics", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, domainId]);

  useEffect(() => {
    load();
  }, [load]);

  const s = data?.summary;
  const maxVal = Math.max(1, ...(data?.series.map((p) => Number(p.total)) ?? [1]));

  return (
    <>
      <PageHeader
        title="Metrics"
        description="Monitor deliverability rate, bounces, complaints, opens, and clicks across all sending domains."
        actions={
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <select
              className="rs-select"
              style={{ width: 180 }}
              value={domainId}
              onChange={(e) => setDomainId(e.target.value)}
            >
              <option value="">All domains</option>
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.domain}
                </option>
              ))}
            </select>
            <div className="rs-segmented" data-tour="metrics-range" role="group" aria-label="Timeframe">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className="rs-seg-btn"
                  aria-pressed={range === r.key}
                  onClick={() => setRange(r.key)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        }
      />

      {loading ? (
        <Spinner label="Computing metrics…" />
      ) : !s ? (
        <EmptyState icon={<BarChart3 size={22} />} title="No metrics available" />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Primary 4 KPI cards */}
          <div className="rs-stat-grid">
            <div className="rs-stat-card">
              <div className="rs-stat-label">
                <span>Total Emails</span>
                <Mail size={14} />
              </div>
              <div className="rs-stat-value">{s.total.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {s.delivered.toLocaleString()} delivered · {s.scheduled.toLocaleString()} scheduled
              </div>
            </div>

            <div className="rs-stat-card">
              <div className="rs-stat-label">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  Deliverability
                  <Tooltip content="Percentage of sent emails accepted without hard bounce or failure. Aim for 98%+.">
                    <HelpCircle size={12} />
                  </Tooltip>
                </span>
                <CheckCircle2 size={14} style={{ color: "var(--accent-emerald)" }} />
              </div>
              <div className="rs-stat-value" style={{ color: "var(--accent-emerald)" }}>
                {s.deliveryRate}%
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {s.failed} failed sends
              </div>
            </div>

            <div className="rs-stat-card">
              <div className="rs-stat-label">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  Bounce Rate
                  <Tooltip content="Keep bounce rate below 2% and complaints below 0.1%. Hard bounces are automatically suppressed.">
                    <HelpCircle size={12} />
                  </Tooltip>
                </span>
                <ShieldAlert size={14} style={{ color: s.bounceRate > 2 ? "var(--accent-rose)" : "var(--text-muted)" }} />
              </div>
              <div
                className="rs-stat-value"
                style={{ color: s.bounceRate > 2 ? "var(--accent-rose)" : "var(--text-primary)" }}
              >
                {s.bounceRate}%
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {s.bounced} bounced · {s.complained} complaints ({s.complaintRate}%)
              </div>
            </div>

            <div className="rs-stat-card">
              <div className="rs-stat-label">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  Engagement
                  <Tooltip content="Enable Open and Click tracking in Domains → Settings to populate engagement stats.">
                    <HelpCircle size={12} />
                  </Tooltip>
                </span>
                <MousePointerClick size={14} style={{ color: "var(--accent-sky)" }} />
              </div>
              <div className="rs-stat-value">{s.openRate}%</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {s.opened} opened · {s.clicked} clicked ({s.clickRate}%)
              </div>
            </div>
          </div>

          {/* Volume Chart */}
          <PanelCard>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <div>
                <h2 className="rs-h3">Email Volume & Deliverability</h2>
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                  Sent & delivered vs bounced/failed over {RANGES.find((r) => r.key === range)?.label.toLowerCase()}
                </div>
              </div>
              <div style={{ display: "flex", gap: 12, fontSize: 12 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-secondary)" }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--accent-emerald)" }} />
                  Delivered / Sent
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-secondary)" }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: "var(--accent-rose)" }} />
                  Bounced / Failed
                </span>
              </div>
            </div>

            {data.series.length === 0 ? (
              <div style={{ padding: "44px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                No email activity in this time range yet. Send an email to populate deliverability charts.
              </div>
            ) : (
              <div style={{ width: "100%", overflowX: "auto" }}>
                <svg viewBox="0 0 720 200" style={{ width: "100%", height: 210, display: "block" }}>
                  {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
                    <line
                      key={frac}
                      x1="0"
                      x2="720"
                      y1={170 - frac * 150}
                      y2={170 - frac * 150}
                      stroke="var(--grid-line)"
                      strokeWidth="1"
                    />
                  ))}
                  {data.series.map((pt, idx) => {
                    const count = data.series.length;
                    const slot = 700 / Math.max(count, 1);
                    const barW = Math.min(34, Math.max(8, slot * 0.58));
                    const x = 10 + idx * slot + (slot - barW) / 2;
                    const good = Number(pt.delivered) + Number(pt.sent);
                    const bad = Number(pt.bounced) + Number(pt.failed) + Number(pt.complained);
                    const goodH = (good / maxVal) * 145;
                    const badH = (bad / maxVal) * 145;
                    const label = new Date(pt.bucket).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    });

                    return (
                      <g key={pt.bucket}>
                        <title>{`${label}: ${good} sent/delivered, ${bad} bounced/failed`}</title>
                        <rect
                          x={x}
                          y={170 - goodH}
                          width={barW}
                          height={Math.max(good > 0 ? 3 : 0, goodH)}
                          rx="3"
                          fill="#34d399"
                          opacity="0.88"
                        />
                        {bad > 0 ? (
                          <rect
                            x={x}
                            y={170 - goodH - badH}
                            width={barW}
                            height={Math.max(3, badH)}
                            rx="3"
                            fill="#fb7185"
                          />
                        ) : null}
                        {count <= 14 || idx % Math.ceil(count / 10) === 0 ? (
                          <text
                            x={x + barW / 2}
                            y="190"
                            textAnchor="middle"
                            fill="#71717a"
                            fontSize="10"
                          >
                            {label}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </PanelCard>

          {/* Per-Domain Breakdown */}
          <div className="rs-card" style={{ overflow: "hidden" }}>
            <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-subtle)" }}>
              <h2 className="rs-h3">Breakdown by Domain</h2>
            </div>
            {data.byDomain.length === 0 ? (
              <div style={{ padding: 28, color: "var(--text-muted)", fontSize: 13 }}>No domains configured yet.</div>
            ) : (
              <div className="rs-table-wrap">
                <table className="rs-table" aria-label="Domain metrics">
                  <thead>
                    <tr>
                      <th>Domain</th>
                      <th>Total</th>
                      <th>Delivered</th>
                      <th>Bounced</th>
                      <th>Failed</th>
                      <th>Health</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byDomain.map((row) => {
                      const bouncePct = row.total > 0 ? (row.bounced / row.total) * 100 : 0;
                      return (
                        <tr key={row.domain_id}>
                          <td style={{ fontWeight: 500 }}>{row.domain}</td>
                          <td>{row.total}</td>
                          <td style={{ color: "var(--accent-emerald)" }}>{row.delivered}</td>
                          <td style={{ color: row.bounced > 0 ? "var(--accent-rose)" : "var(--text-muted)" }}>
                            {row.bounced}
                          </td>
                          <td style={{ color: row.failed > 0 ? "var(--accent-amber)" : "var(--text-muted)" }}>
                            {row.failed}
                          </td>
                          <td>
                            <Badge tone={bouncePct > 3 ? "danger" : "success"}>
                              {bouncePct > 3 ? "Attention" : "Healthy"}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
