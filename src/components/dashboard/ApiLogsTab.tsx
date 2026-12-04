"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ScrollText, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { ApiRequestLog } from "@/lib/database";
import { PageHeader } from "../ui/Layout";
import { Badge, Button, Drawer, EmptyState, Spinner } from "../ui/primitives";
import ViewToggle, { useViewMode } from "../ui/ViewToggle";
import { errorMessage, useNotify } from "../ui/toast";

interface LogRow extends ApiRequestLog {
  api_key_name?: string | null;
}

function statusTone(code: number): "success" | "warning" | "danger" | "neutral" {
  if (code >= 200 && code < 300) return "success";
  if (code >= 400 && code < 500) return "warning";
  if (code >= 500) return "danger";
  return "neutral";
}

export default function ApiLogsTab() {
  const notify = useNotify();
  const [viewMode, setViewMode] = useViewMode("apilogs");
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<LogRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getApiLogs({
        status: statusFilter || undefined,
        method: methodFilter || undefined,
        q: search || undefined,
      });
      setLogs(res.data?.logs || []);
    } catch (error) {
      notify.error("Couldn't load API logs", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, methodFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="Logs"
        description="Inspect every API request, HTTP status code, latency, and full JSON request/response payload."
        actions={
          <>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
            <Button variant="secondary" onClick={load} disabled={loading}>
              <RefreshCw size={14} /> Refresh
            </Button>
          </>
        }
      />

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
        <div className="rs-input-wrap" style={{ flex: "1 1 240px" }}>
          <span className="rs-input-icon-left">
            <Search size={14} />
          </span>
          <input
            type="search"
            className="rs-input rs-input-with-left"
            placeholder="Filter by endpoint (e.g. /api/emails)…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="rs-select"
          style={{ width: 150 }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="2xx">2xx Success</option>
          <option value="4xx">4xx Client error</option>
          <option value="5xx">5xx Server error</option>
        </select>
        <select
          className="rs-select"
          style={{ width: 140 }}
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
        >
          <option value="">All methods</option>
          <option value="POST">POST</option>
          <option value="GET">GET</option>
          <option value="PATCH">PATCH</option>
          <option value="DELETE">DELETE</option>
        </select>
      </div>

      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading API logs…" />
        </div>
      ) : logs.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<ScrollText size={22} />}
            title="No API requests recorded yet"
            description="Every call made to /api/emails, /api/emails/batch, and /api/audiences will appear here with full request and response payloads."
          />
        </div>
      ) : viewMode === "cards" ? (
        <div className="rs-card-grid">
          {logs.map((log) => (
            <button
              key={log.id}
              type="button"
              className="rs-item-card rs-item-card-click"
              onClick={() => setSelected(log)}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Badge tone="neutral">
                    <span className="rs-mono">{log.method}</span>
                  </Badge>
                  <Badge tone={statusTone(log.status_code)}>{log.status_code}</Badge>
                </div>
                <span className="rs-mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {log.duration_ms !== null && log.duration_ms !== undefined ? `${log.duration_ms}ms` : "—"}
                </span>
              </div>
              <div className="rs-mono" style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", wordBreak: "break-all" }}>
                {log.endpoint}
              </div>
              <div className="rs-item-card-foot" style={{ paddingTop: 8 }}>
                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                  {new Date(log.created_at).toLocaleString()}
                </span>
                <span style={{ fontSize: 12, color: "var(--accent)" }}>Inspect →</span>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label="API request logs">
              <thead>
                <tr>
                  <th>Endpoint</th>
                  <th>Status</th>
                  <th>Method</th>
                  <th>Latency</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} className="rs-row-click" onClick={() => setSelected(log)}>
                    <td className="rs-mono" style={{ fontSize: 12.5, color: "var(--text-primary)" }}>
                      {log.endpoint}
                    </td>
                    <td>
                      <Badge tone={statusTone(log.status_code)}>{log.status_code}</Badge>
                    </td>
                    <td>
                      <Badge tone="neutral">
                        <span className="rs-mono">{log.method}</span>
                      </Badge>
                    </td>
                    <td className="rs-mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {log.duration_ms !== null && log.duration_ms !== undefined ? `${log.duration_ms}ms` : "—"}
                    </td>
                    <td style={{ fontSize: 12.5, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.method} ${selected.endpoint}` : "API Log"}
        subtitle={selected ? new Date(selected.created_at).toLocaleString() : undefined}
      >
        {selected ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Badge tone={statusTone(selected.status_code)}>HTTP {selected.status_code}</Badge>
              {selected.duration_ms !== null && selected.duration_ms !== undefined ? (
                <Badge tone="neutral">{selected.duration_ms}ms</Badge>
              ) : null}
              {selected.api_key_name ? <Badge tone="info">Key: {selected.api_key_name}</Badge> : null}
              {selected.ip_address ? <Badge tone="neutral">IP: {selected.ip_address}</Badge> : null}
            </div>

            {selected.user_agent ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                <strong>User-Agent:</strong> <span className="rs-mono">{selected.user_agent}</span>
              </div>
            ) : null}

            <div>
              <div className="rs-label" style={{ marginBottom: 6 }}>
                Request Body
              </div>
              <pre
                className="rs-code-pre"
                style={{
                  background: "var(--bg-code)",
                  borderRadius: 10,
                  border: "1px solid var(--border-subtle)",
                  maxHeight: 260,
                }}
              >
                {selected.request_body ? JSON.stringify(selected.request_body, null, 2) : "(empty)"}
              </pre>
            </div>

            <div>
              <div className="rs-label" style={{ marginBottom: 6 }}>
                Response Body
              </div>
              <pre
                className="rs-code-pre"
                style={{
                  background: "var(--bg-code)",
                  borderRadius: 10,
                  border: "1px solid var(--border-subtle)",
                  maxHeight: 260,
                }}
              >
                {selected.response_body ? JSON.stringify(selected.response_body, null, 2) : "(empty)"}
              </pre>
            </div>
          </div>
        ) : null}
      </Drawer>
    </>
  );
}
