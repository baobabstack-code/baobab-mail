"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Search, ShieldBan, Trash2, Upload } from "lucide-react";
import { api } from "@/lib/api";
import type { Suppression, SuppressionReason } from "@/lib/database";
import { PageHeader } from "../ui/Layout";
import { Alert, Badge, Button, EmptyState, Field, Modal, Spinner, Tooltip } from "../ui/primitives";
import ConfirmDialog from "../ui/ConfirmDialog";
import BulkImportModal, { type BulkImportSummary } from "../ui/BulkImportModal";
import ViewToggle, { useViewMode } from "../ui/ViewToggle";
import { errorMessage, useNotify } from "../ui/toast";

const SAMPLE_SUPPRESSIONS_CSV = `email,reason,note
bounced@example.com,hard_bounce,Legacy hard bounce
optout@example.com,unsubscribe,Requested opt-out`;

const REASON_META: Record<
  SuppressionReason,
  { label: string; tone: "danger" | "warning" | "info" | "neutral"; hint: string }
> = {
  hard_bounce: {
    label: "Hard bounce",
    tone: "danger",
    hint: "Mailbox rejected delivery permanently. Automatically suppressed to protect sender reputation.",
  },
  complaint: {
    label: "Spam complaint",
    tone: "warning",
    hint: "Recipient marked a message as spam. Automatically suppressed to keep complaint rate < 0.1%.",
  },
  unsubscribe: {
    label: "Unsubscribed",
    tone: "info",
    hint: "Recipient opted out of email communications.",
  },
  manual: {
    label: "Manual block",
    tone: "neutral",
    hint: "Manually added to prevent sending to this address.",
  },
};

export default function SuppressionsTab() {
  const notify = useNotify();
  const [viewMode, setViewMode] = useViewMode("suppressions");
  const [items, setItems] = useState<Suppression[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [reasonFilter, setReasonFilter] = useState("");

  const [addOpen, setAddOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkDefaultReason, setBulkDefaultReason] = useState<SuppressionReason>("manual");
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState<SuppressionReason>("manual");
  const [note, setNote] = useState("");

  const [toDelete, setToDelete] = useState<Suppression | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSuppressions({
        q: search || undefined,
        reason: reasonFilter || undefined,
      });
      setItems(res.data || []);
    } catch (error) {
      notify.error("Couldn't load suppression list", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, reasonFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSaving(true);
    try {
      await api.addSuppression({
        email: email.trim().toLowerCase(),
        reason,
        note: note.trim() || undefined,
      });
      setEmail("");
      setNote("");
      setReason("manual");
      setAddOpen(false);
      notify.success("Address suppressed", "Future sends to this address will be blocked automatically.");
      load();
    } catch (error) {
      notify.error("Couldn't add suppression", errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSuppressions = async (rawText: string): Promise<BulkImportSummary> => {
    const res = await api.bulkImportSuppressions({ csv: rawText, default_reason: bulkDefaultReason });
    const d = res.data;
    await load();
    return {
      headline: `Processed ${d.total} address${d.total === 1 ? "" : "es"}`,
      imported: d.imported,
      failed: d.invalid,
    };
  };

  const handleRemove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteSuppression(toDelete.id);
      setItems((list) => list.filter((i) => i.id !== toDelete.id));
      notify.success("Suppression removed", `${toDelete.email} can receive emails again.`);
      setToDelete(null);
    } catch (error) {
      notify.error("Couldn't remove suppression", errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Suppressions"
        description="Automatically block hard bounces, spam complaints, and opted-out addresses to protect deliverability."
        actions={
          <>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
            <Button variant="secondary" onClick={load} disabled={loading}>
              <RefreshCw size={14} /> Refresh
            </Button>
            <Button variant="secondary" onClick={() => setBulkOpen(true)}>
              <Upload size={14} /> Bulk import
            </Button>
            <Button variant="primary" onClick={() => setAddOpen(true)}>
              <Plus size={15} /> Add address
            </Button>
          </>
        }
      />

      <div style={{ marginBottom: 16 }}>
        <Alert intent="info" title="Automatic sender reputation protection">
          Any recipient listed here is automatically blocked across single API sends, batch sends, and Broadcasts.
          Hard bounces and spam complaints are added automatically when delivery events arrive.
        </Alert>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
        <div className="rs-input-wrap" style={{ flex: "1 1 260px" }}>
          <span className="rs-input-icon-left">
            <Search size={14} />
          </span>
          <input
            type="search"
            className="rs-input rs-input-with-left"
            placeholder="Search suppressed emails or notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="rs-select"
          aria-label="Filter by suppression reason"
          style={{ width: 190 }}
          value={reasonFilter}
          onChange={(e) => setReasonFilter(e.target.value)}
        >
          <option value="">All reasons</option>
          <option value="hard_bounce">Hard bounce</option>
          <option value="complaint">Spam complaint</option>
          <option value="unsubscribe">Unsubscribed</option>
          <option value="manual">Manual block</option>
        </select>
      </div>

      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading suppression list…" />
        </div>
      ) : items.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<ShieldBan size={22} />}
            title="Suppression list is clean"
            description="No bounced, complained, or manually blocked email addresses yet. That's a great sign for your deliverability."
            action={
              <Button variant="secondary" onClick={() => setAddOpen(true)}>
                <Plus size={14} /> Suppress an address
              </Button>
            }
          />
        </div>
      ) : viewMode === "cards" ? (
        <div className="rs-card-grid">
          {items.map((item) => {
            const meta = REASON_META[item.reason] || REASON_META.manual;
            return (
              <div key={item.id} className="rs-item-card">
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-primary)", wordBreak: "break-all" }}>
                    {item.email}
                  </div>
                  <Tooltip content={meta.hint}>
                    <Badge tone={meta.tone} dot>
                      {meta.label}
                    </Badge>
                  </Tooltip>
                </div>
                <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  {item.note || "Automatically enforced across API sends and broadcasts."}
                </div>
                <div className="rs-item-card-foot">
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Added {new Date(item.created_at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}
                  </span>
                  <Tooltip content="Remove from suppression list to allow sending again">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${item.email} from suppression list`}
                      onClick={() => setToDelete(item)}
                    >
                      <Trash2 size={14} style={{ color: "var(--accent-rose)" }} /> Remove
                    </Button>
                  </Tooltip>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label="Suppression list">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Reason</th>
                  <th>Details</th>
                  <th>Added</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const meta = REASON_META[item.reason] || REASON_META.manual;
                  return (
                    <tr key={item.id}>
                      <td style={{ fontWeight: 500, color: "var(--text-primary)" }}>{item.email}</td>
                      <td>
                        <Tooltip content={meta.hint}>
                          <Badge tone={meta.tone} dot>
                            {meta.label}
                          </Badge>
                        </Tooltip>
                      </td>
                      <td style={{ color: "var(--text-secondary)", fontSize: 13, maxWidth: 320 }}>
                        <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {item.note || "—"}
                        </div>
                      </td>
                      <td style={{ color: "var(--text-muted)", fontSize: 12.5, whiteSpace: "nowrap" }}>
                        {new Date(item.created_at).toLocaleDateString(undefined, {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <Tooltip content="Remove from suppression list to allow sending again">
                          <Button
                            variant="ghost"
                            size="sm"
                            iconOnly
                            aria-label={`Remove ${item.email} from suppression list`}
                            onClick={() => setToDelete(item)}
                          >
                            <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                          </Button>
                        </Tooltip>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={addOpen}
        onClose={() => !saving && setAddOpen(false)}
        title="Add to Suppression List"
        subtitle="Block future emails to this recipient across API sends and broadcasts."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="add-suppression-form" variant="primary" loading={saving}>
              Suppress address
            </Button>
          </>
        }
      >
        <form id="add-suppression-form" onSubmit={handleAdd} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Field label="Email address" required>
            <input
              type="email"
              className="rs-input"
              placeholder="bounce@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <Field label="Reason">
            <select
              className="rs-select"
              value={reason}
              onChange={(e) => setReason(e.target.value as SuppressionReason)}
            >
              <option value="manual">Manual block</option>
              <option value="hard_bounce">Hard bounce</option>
              <option value="complaint">Spam complaint</option>
              <option value="unsubscribe">Unsubscribed</option>
            </select>
          </Field>
          <Field label="Note (optional)">
            <input
              className="rs-input"
              placeholder="e.g. Requested removal via support ticket"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </form>
      </Modal>

      <BulkImportModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Import Suppressions"
        subtitle="Import up to 500 bounced, complained, or opted-out email addresses from a CSV file or pasted list."
        placeholder={SAMPLE_SUPPRESSIONS_CSV}
        sampleCsv={SAMPLE_SUPPRESSIONS_CSV}
        sampleFilename="baobab-suppressions-sample.csv"
        hint="Paste one email per line or CSV columns: email,reason,note (valid reasons: hard_bounce, complaint, unsubscribe, manual)."
        submitLabel="Import suppressions"
        extraControls={
          <Field label="Default reason (used when row omits reason)">
            <select
              className="rs-select"
              value={bulkDefaultReason}
              onChange={(e) => setBulkDefaultReason(e.target.value as SuppressionReason)}
            >
              <option value="manual">Manual block</option>
              <option value="hard_bounce">Hard bounce</option>
              <option value="complaint">Spam complaint</option>
              <option value="unsubscribe">Unsubscribed</option>
            </select>
          </Field>
        }
        onImport={handleBulkSuppressions}
      />

      <ConfirmDialog
        open={!!toDelete}
        title={`Remove ${toDelete?.email} from suppressions?`}
        confirmLabel="Allow sending"
        danger={false}
        busy={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={handleRemove}
      >
        Emails will be allowed to send to <strong>{toDelete?.email}</strong> again. Only remove addresses you know are
        valid and opted in.
      </ConfirmDialog>
    </>
  );
}
