"use client";

import { useRef, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { Alert, Badge, Button, Field, Modal } from "./primitives";

export interface BulkImportSummary {
  headline: string;
  created?: number;
  imported?: number;
  skipped?: number;
  failed?: number;
  items?: Array<{ label: string; status: "created" | "skipped" | "failed"; message?: string }>;
}

interface BulkImportModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  placeholder: string;
  sampleCsv: string;
  sampleFilename: string;
  accept?: string;
  hint?: string;
  submitLabel?: string;
  extraControls?: React.ReactNode;
  onImport: (rawText: string) => Promise<BulkImportSummary>;
}

export default function BulkImportModal({
  open,
  onClose,
  title,
  subtitle,
  placeholder,
  sampleCsv,
  sampleFilename,
  accept = ".csv,.txt,.json",
  hint,
  submitLabel = "Import in bulk",
  extraControls,
  onImport,
}: BulkImportModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<BulkImportSummary | null>(null);

  const handleClose = () => {
    if (submitting) return;
    setError("");
    setSummary(null);
    onClose();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setRawText(content);
      setError("");
      setSummary(null);
    } catch {
      setError("Could not read selected file.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const downloadSample = () => {
    const blob = new Blob([sampleCsv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = sampleFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawText.trim()) {
      setError("Paste data or upload a CSV / TXT file first.");
      return;
    }
    setSubmitting(true);
    setError("");
    setSummary(null);
    try {
      const result = await onImport(rawText);
      setSummary(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk import failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={handleClose} size="lg" title={title} subtitle={subtitle}>
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "10px 12px",
            borderRadius: 10,
            background: "var(--bg-subtle)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-secondary)" }}>
            <FileSpreadsheet size={16} style={{ color: "var(--accent)" }} />
            <span>Upload a CSV / TXT / JSON file or paste rows below</span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              ref={fileRef}
              type="file"
              accept={accept}
              onChange={handleFile}
              style={{ display: "none" }}
            />
            <Button type="button" variant="secondary" size="sm" onClick={downloadSample}>
              <Download size={13} /> Sample CSV
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload size={13} /> Choose File
            </Button>
          </div>
        </div>

        {extraControls}

        <Field label="Data to import" hint={hint}>
          <textarea
            className="rs-textarea rs-mono"
            rows={8}
            placeholder={placeholder}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            style={{ fontSize: 12.5, lineHeight: 1.55 }}
          />
        </Field>

        {error ? <Alert intent="error">{error}</Alert> : null}

        {summary ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Alert intent="success" title={summary.headline}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                {typeof summary.created === "number" ? <Badge tone="success">{summary.created} created</Badge> : null}
                {typeof summary.imported === "number" ? <Badge tone="success">{summary.imported} imported</Badge> : null}
                {typeof summary.skipped === "number" && summary.skipped > 0 ? (
                  <Badge tone="neutral">{summary.skipped} skipped</Badge>
                ) : null}
                {typeof summary.failed === "number" && summary.failed > 0 ? (
                  <Badge tone="danger">{summary.failed} failed</Badge>
                ) : null}
              </div>
            </Alert>
            {summary.items && summary.items.length > 0 ? (
              <div
                style={{
                  maxHeight: 180,
                  overflowY: "auto",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 10,
                  padding: "6px 10px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  fontSize: 12.5,
                }}
              >
                {summary.items.slice(0, 50).map((it, idx) => (
                  <div
                    key={`${it.label}-${idx}`}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}
                  >
                    <span className="rs-mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {it.label}
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                      {it.message ? (
                        <span style={{ color: "var(--text-muted)", fontSize: 11.5 }}>{it.message}</span>
                      ) : null}
                      <Badge
                        tone={
                          it.status === "created" ? "success" : it.status === "skipped" ? "neutral" : "danger"
                        }
                      >
                        {it.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <Button type="button" variant="secondary" onClick={handleClose} disabled={submitting}>
            {summary ? "Done" : "Cancel"}
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            {summary ? <CheckCircle2 size={14} /> : <Upload size={14} />}
            {submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
