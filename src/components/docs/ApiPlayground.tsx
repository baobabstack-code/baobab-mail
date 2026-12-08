"use client";

import { useState } from "react";
import { Play, Copy, Check } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { site } from "@/config/site";
import { Button, Field, Badge } from "../ui/primitives";

export default function ApiPlayground() {
  const { user } = useAuth();
  const [apiKey, setApiKey] = useState("");
  const [from, setFrom] = useState("Baobab Mail <noreply@baobabmail.dev>");
  const [to, setTo] = useState(user?.email || "you@example.com");
  const [subject, setSubject] = useState("Hello from Baobab Mail Playground");
  const [html, setHtml] = useState("<h1>It works!</h1><p>Sent live from the Baobab Mail interactive playground.</p>");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ status: number; body: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const curlSnippet = `curl -X POST ${site.url}/api/emails \\
  -H "Authorization: Bearer ${apiKey || "bm_YOUR_API_KEY"}" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify({ from, to: [to], subject, html }).replace(/'/g, "'\\''")}'`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(curlSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setResult(null);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = apiKey.trim() || (typeof window !== "undefined" ? window.localStorage.getItem("auth_token") || "" : "");
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch("/api/emails", {
        method: "POST",
        headers,
        body: JSON.stringify({
          from: from.trim(),
          to: to
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          subject: subject.trim(),
          html,
        }),
      });
      const text = await res.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave raw text
      }
      setResult({ status: res.status, body: formatted });
    } catch (err: unknown) {
      setResult({
        status: 0,
        body: JSON.stringify({ error: (err as { message?: string })?.message || "Network error" }, null, 2),
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Interactive Send Email Playground</h3>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
            Fire a live <code>POST /api/emails</code> request using your signed-in session or a <code>bm_...</code> API key.
          </p>
        </div>
        <Badge tone={user ? "success" : "info"}>
          {user ? `Signed in as ${user.email}` : "Paste a bm_... API key"}
        </Badge>
      </div>

      <form onSubmit={handleSend} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        <Field label="API Key (optional if signed in)">
          <input
            type="password"
            className="rs-input rs-mono"
            placeholder={user ? "Using your active workspace session" : "bm_..."}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </Field>
        <Field label="From (verified domain)" required>
          <input
            type="text"
            className="rs-input"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            required
          />
        </Field>
        <Field label="To (recipient email)" required>
          <input
            type="email"
            className="rs-input"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            required
          />
        </Field>
        <Field label="Subject" required>
          <input
            type="text"
            className="rs-input"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
          />
        </Field>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label="HTML Body" required>
            <textarea
              className="rs-input rs-mono"
              rows={3}
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              required
            />
          </Field>
        </div>
        <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <Button type="submit" variant="primary" loading={sending}>
            <Play size={14} /> Send Test Email
          </Button>
          <Button type="button" variant="secondary" onClick={handleCopy}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied cURL" : "Copy cURL"}
          </Button>
        </div>
      </form>

      {result ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
            <span style={{ fontWeight: 600 }}>Live Response</span>
            <Badge tone={result.status >= 200 && result.status < 300 ? "success" : "danger"}>
              HTTP {result.status}
            </Badge>
          </div>
          <pre
            className="rs-mono"
            style={{
              margin: 0,
              padding: 12,
              borderRadius: 8,
              background: "var(--bg-muted, rgba(0,0,0,0.25))",
              border: "1px solid var(--border-subtle)",
              fontSize: 12,
              overflowX: "auto",
            }}
          >
            {result.body}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
