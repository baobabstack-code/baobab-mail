"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Download,
  Edit3,
  Filter,
  Plus,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Audience, Contact, Segment, SegmentOperator, SegmentRule } from "@/lib/database";
import { PageHeader, PanelCard } from "../ui/Layout";
import { Badge, Button, EmptyState, Field, Modal, Spinner, Switch } from "../ui/primitives";
import StatusBadge from "../ui/StatusBadge";
import CopyField from "../ui/CopyField";
import ConfirmDialog from "../ui/ConfirmDialog";
import BulkImportModal, { type BulkImportSummary } from "../ui/BulkImportModal";
import ViewToggle, { useViewMode } from "../ui/ViewToggle";
import { errorMessage, useNotify } from "../ui/toast";

const SAMPLE_CONTACTS_CSV = `email,first_name,last_name
alice@example.com,Alice,Moyo
bob@example.com,Bob,Ndlovu`;

const SAMPLE_AUDIENCES_CSV = `name
PianoLingo Students
Scholaris Parents
FarmerFlow Growers`;

function parseCsvContacts(raw: string): Array<{ email: string; first_name?: string; last_name?: string }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: Array<{ email: string; first_name?: string; last_name?: string }> = [];

  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((p) => p.trim().replace(/^"|"$/g, ""));
    if (i === 0 && parts[0]?.toLowerCase() === "email") continue;
    if (parts[0] && parts[0].includes("@")) {
      rows.push({
        email: parts[0],
        first_name: parts[1] || undefined,
        last_name: parts[2] || undefined,
      });
    }
  }
  return rows;
}

function parseAttributesJson(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  const parsed = JSON.parse(trimmed);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Attributes must be a valid JSON object (e.g. {\"plan\": \"pro\"})");
  }
  return parsed as Record<string, unknown>;
}

function formatAttributeBadges(attrs?: Record<string, unknown> | null): string[] {
  if (!attrs || typeof attrs !== "object") return [];
  return Object.entries(attrs)
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${String(v)}`);
}

export default function AudiencesTab() {
  const notify = useNotify();
  const [audiencesView, setAudiencesView] = useViewMode("audiences");
  const [contactsView, setContactsView] = useViewMode("contacts");
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAudience, setSelectedAudience] = useState<Audience | null>(null);

  // Audience modal
  const [createAudienceOpen, setCreateAudienceOpen] = useState(false);
  const [bulkAudiencesOpen, setBulkAudiencesOpen] = useState(false);
  const [audienceName, setAudienceName] = useState("");
  const [creatingAudience, setCreatingAudience] = useState(false);
  const [audienceToDelete, setAudienceToDelete] = useState<Audience | null>(null);

  // Contacts state
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [contactSearch, setContactSearch] = useState("");
  const [contactFilter, setContactFilter] = useState("");

  // Segments state
  const [segments, setSegments] = useState<Segment[]>([]);
  const [segmentModalOpen, setSegmentModalOpen] = useState(false);
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [savingSegment, setSavingSegment] = useState(false);
  const [segmentForm, setSegmentForm] = useState<{
    name: string;
    description: string;
    match_type: "all" | "any";
    rules: SegmentRule[];
  }>({
    name: "",
    description: "",
    match_type: "all",
    rules: [{ field: "plan", operator: "equals", value: "free" }],
  });
  const [previewSegment, setPreviewSegment] = useState<{ name: string; count: number; contacts: Contact[] } | null>(null);

  // Add/Edit contact modal
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [addingContact, setAddingContact] = useState(false);
  const [contactForm, setContactForm] = useState({
    email: "",
    first_name: "",
    last_name: "",
    unsubscribed: false,
    attributesJson: "",
  });

  // CSV Import modal
  const [importOpen, setImportOpen] = useState(false);

  // Automated Sunset Policy modal
  const [sunsetModalOpen, setSunsetModalOpen] = useState(false);
  const [savingSunset, setSavingSunset] = useState(false);
  const [sunsetForm, setSunsetForm] = useState({
    sunset_enabled: false,
    sunset_after_days: 90,
    sunset_min_sends: 3,
    sunset_action: "tag_inactive" as "tag_inactive" | "unsubscribe",
  });

  const openSunsetModal = () => {
    if (!selectedAudience) return;
    setSunsetForm({
      sunset_enabled: Boolean(selectedAudience.sunset_enabled),
      sunset_after_days: Number(selectedAudience.sunset_after_days) || 90,
      sunset_min_sends: Number(selectedAudience.sunset_min_sends) || 3,
      sunset_action: selectedAudience.sunset_action === "unsubscribe" ? "unsubscribe" : "tag_inactive",
    });
    setSunsetModalOpen(true);
  };

  const handleSaveSunset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAudience) return;
    setSavingSunset(true);
    try {
      const res = await api.updateAudience(selectedAudience.id, sunsetForm);
      const updated = (res.data || { ...selectedAudience, ...sunsetForm }) as Audience;
      setSelectedAudience((prev) => (prev ? { ...prev, ...updated } : prev));
      setAudiences((list) => list.map((a) => (a.id === selectedAudience.id ? { ...a, ...updated } : a)));
      setSunsetModalOpen(false);
      notify.success("Sunset policy saved");
    } catch (error) {
      notify.error("Couldn't save sunset policy", errorMessage(error));
    } finally {
      setSavingSunset(false);
    }
  };

  const loadAudiences = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAudiences();
      setAudiences(res.data || []);
    } catch (error) {
      notify.error("Couldn't load audiences", errorMessage(error));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadAudiences();
  }, [loadAudiences]);

  const loadContacts = useCallback(
    async (audienceId: string) => {
      setLoadingContacts(true);
      try {
        const res = await api.getContacts(audienceId, {
          q: contactSearch || undefined,
          unsubscribed: contactFilter || undefined,
        });
        setContacts(res.data || []);
      } catch (error) {
        notify.error("Couldn't load contacts", errorMessage(error));
      } finally {
        setLoadingContacts(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contactSearch, contactFilter]
  );

  const loadSegments = useCallback(async (audienceId: string) => {
    try {
      const res = await api.getSegments(audienceId);
      setSegments(res.data || []);
    } catch {
      setSegments([]);
    }
  }, []);

  useEffect(() => {
    if (selectedAudience) {
      loadContacts(selectedAudience.id);
      loadSegments(selectedAudience.id);
    }
  }, [selectedAudience, loadContacts, loadSegments]);

  const handleCreateAudience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audienceName.trim()) return;
    setCreatingAudience(true);
    try {
      await api.createAudience(audienceName.trim());
      setAudienceName("");
      setCreateAudienceOpen(false);
      notify.success("Audience created");
      loadAudiences();
    } catch (error) {
      notify.error("Couldn't create audience", errorMessage(error));
    } finally {
      setCreatingAudience(false);
    }
  };

  const handleDeleteAudience = async () => {
    if (!audienceToDelete) return;
    try {
      await api.deleteAudience(audienceToDelete.id);
      setAudiences((list) => list.filter((a) => a.id !== audienceToDelete.id));
      if (selectedAudience?.id === audienceToDelete.id) setSelectedAudience(null);
      setAudienceToDelete(null);
      notify.success("Audience deleted");
    } catch (error) {
      notify.error("Couldn't delete audience", errorMessage(error));
    }
  };

  const openAddContact = () => {
    setEditingContact(null);
    setContactForm({ email: "", first_name: "", last_name: "", unsubscribed: false, attributesJson: "" });
    setAddContactOpen(true);
  };

  const openEditContact = (c: Contact) => {
    setEditingContact(c);
    setContactForm({
      email: c.email,
      first_name: c.first_name || "",
      last_name: c.last_name || "",
      unsubscribed: Boolean(c.unsubscribed),
      attributesJson:
        c.attributes && Object.keys(c.attributes).length > 0
          ? JSON.stringify(c.attributes, null, 2)
          : "",
    });
    setAddContactOpen(true);
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAudience) return;
    setAddingContact(true);
    try {
      const attributes = parseAttributesJson(contactForm.attributesJson);
      if (editingContact) {
        await api.updateContact(selectedAudience.id, editingContact.id, {
          first_name: contactForm.first_name,
          last_name: contactForm.last_name,
          unsubscribed: contactForm.unsubscribed,
          attributes,
        });
        notify.success("Contact updated");
      } else {
        if (!contactForm.email.trim()) return;
        await api.addContact(selectedAudience.id, {
          email: contactForm.email,
          first_name: contactForm.first_name,
          last_name: contactForm.last_name,
          unsubscribed: contactForm.unsubscribed,
          attributes,
        });
        notify.success("Contact saved");
      }
      setAddContactOpen(false);
      await Promise.all([loadContacts(selectedAudience.id), loadSegments(selectedAudience.id), loadAudiences()]);
    } catch (error) {
      notify.error("Couldn't save contact", errorMessage(error));
    } finally {
      setAddingContact(false);
    }
  };

  const handleToggleUnsub = async (c: Contact) => {
    if (!selectedAudience) return;
    try {
      await api.updateContact(selectedAudience.id, c.id, { unsubscribed: !c.unsubscribed });
      setContacts((list) => list.map((item) => (item.id === c.id ? { ...item, unsubscribed: !c.unsubscribed } : item)));
      loadSegments(selectedAudience.id);
      notify.success(c.unsubscribed ? "Contact resubscribed" : "Contact unsubscribed");
    } catch (error) {
      notify.error("Couldn't update contact", errorMessage(error));
    }
  };

  const handleDeleteContact = async (c: Contact) => {
    if (!selectedAudience) return;
    try {
      await api.deleteContact(selectedAudience.id, c.id);
      setContacts((list) => list.filter((item) => item.id !== c.id));
      notify.success("Contact removed");
      loadSegments(selectedAudience.id);
      loadAudiences();
    } catch (error) {
      notify.error("Couldn't remove contact", errorMessage(error));
    }
  };

  const openCreateSegment = () => {
    setEditingSegmentId(null);
    setSegmentForm({
      name: "",
      description: "",
      match_type: "all",
      rules: [{ field: "plan", operator: "equals", value: "free" }],
    });
    setSegmentModalOpen(true);
  };

  const openEditSegment = (seg: Segment) => {
    setEditingSegmentId(seg.id);
    setSegmentForm({
      name: seg.name,
      description: seg.description || "",
      match_type: seg.match_type === "any" ? "any" : "all",
      rules: seg.rules?.length ? seg.rules : [{ field: "plan", operator: "equals", value: "" }],
    });
    setSegmentModalOpen(true);
  };

  const handleSaveSegment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAudience || !segmentForm.name.trim()) return;
    setSavingSegment(true);
    try {
      const payload = {
        audience_id: selectedAudience.id,
        name: segmentForm.name.trim(),
        description: segmentForm.description.trim() || null,
        match_type: segmentForm.match_type,
        rules: segmentForm.rules.filter((r) => r.field.trim()),
      };
      if (editingSegmentId) {
        await api.updateSegment(editingSegmentId, payload);
        notify.success("Segment updated");
      } else {
        await api.createSegment(payload);
        notify.success("Segment created");
      }
      setSegmentModalOpen(false);
      await loadSegments(selectedAudience.id);
    } catch (error) {
      notify.error("Couldn't save segment", errorMessage(error));
    } finally {
      setSavingSegment(false);
    }
  };

  const handleDeleteSegment = async (seg: Segment) => {
    if (!selectedAudience) return;
    try {
      await api.deleteSegment(seg.id);
      notify.success("Segment deleted");
      await loadSegments(selectedAudience.id);
    } catch (error) {
      notify.error("Couldn't delete segment", errorMessage(error));
    }
  };

  const handlePreviewSegment = async (seg: Segment) => {
    try {
      const res = await api.getSegment(seg.id);
      if (res.data) {
        setPreviewSegment({
          name: seg.name,
          count: res.data.matched_count ?? 0,
          contacts: res.data.contacts || [],
        });
      }
    } catch (error) {
      notify.error("Couldn't preview segment", errorMessage(error));
    }
  };

  const handleBulkContactsImport = async (rawText: string): Promise<BulkImportSummary> => {
    if (!selectedAudience) throw new Error("No audience selected");
    const parsed = parseCsvContacts(rawText);
    if (parsed.length === 0) {
      throw new Error("No valid contacts found. Use format: email,first_name,last_name");
    }
    const res = await api.importContacts(selectedAudience.id, parsed);
    await Promise.all([loadContacts(selectedAudience.id), loadSegments(selectedAudience.id), loadAudiences()]);
    return {
      headline: `Imported contacts into ${selectedAudience.name}`,
      imported: res.imported ?? parsed.length,
    };
  };

  const handleBulkAudiencesImport = async (rawText: string): Promise<BulkImportSummary> => {
    const res = await api.bulkImportAudiences({ text: rawText });
    const d = res.data;
    await loadAudiences();
    return {
      headline: `Processed ${d.total} audience${d.total === 1 ? "" : "s"}`,
      created: d.created,
      skipped: d.skipped,
    };
  };

  const csvCell = (val: string) => {
    const s = val.replace(/"/g, '""');
    return /[",\n\r]/.test(s) ? `"${s}"` : s;
  };

  const exportCsv = () => {
    const header = "email,first_name,last_name,unsubscribed,attributes\n";
    const body = contacts
      .map((c) =>
        [
          c.email,
          c.first_name || "",
          c.last_name || "",
          String(c.unsubscribed),
          JSON.stringify(c.attributes || {}),
        ]
          .map(csvCell)
          .join(",")
      )
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(selectedAudience?.name || "contacts").toLowerCase().replace(/\s+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Detail View: Contacts & Dynamic Segments inside Selected Audience
  if (selectedAudience) {
    return (
      <>
        <div style={{ marginBottom: 12 }}>
          <Button variant="ghost" size="sm" onClick={() => setSelectedAudience(null)}>
            <ArrowLeft size={14} /> All Audiences
          </Button>
        </div>

        <PageHeader
          title={selectedAudience.name}
          description="Manage subscribers, custom attributes, dynamic segments, and CSV lists."
          actions={
            <>
              <ViewToggle mode={contactsView} onChange={setContactsView} />
              <Button variant="secondary" onClick={openSunsetModal}>
                Sunset policy{selectedAudience.sunset_enabled ? " (On)" : ""}
              </Button>
              <Button variant="secondary" onClick={openCreateSegment}>
                <Filter size={14} /> New segment
              </Button>
              <Button variant="secondary" onClick={exportCsv} disabled={contacts.length === 0}>
                <Download size={14} /> Export CSV
              </Button>
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                <Upload size={14} /> Import CSV
              </Button>
              <Button variant="primary" onClick={openAddContact}>
                <UserPlus size={14} /> Add contact
              </Button>
            </>
          }
        />

        <div style={{ marginBottom: 16, maxWidth: 420 }}>
          <CopyField label="Audience ID" value={selectedAudience.id} />
        </div>

        {/* Dynamic Segments Panel */}
        <PanelCard style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Filter size={14} />
              <strong style={{ fontSize: 13.5 }}>Dynamic Segments ({segments.length})</strong>
            </div>
            <Button variant="ghost" size="sm" onClick={openCreateSegment}>
              <Plus size={13} /> Add segment
            </Button>
          </div>
          {segments.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
              Create attribute-based rules (e.g., <code>plan = free</code>) to target subsets of this audience in Campaigns.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10 }}>
              {segments.map((seg) => (
                <div
                  key={seg.id}
                  style={{
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 8,
                    padding: 10,
                    background: "var(--bg-subtle)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong style={{ fontSize: 13 }}>{seg.name}</strong>
                    <Badge tone="neutral">{seg.matched_count ?? 0} match</Badge>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>
                    Match {seg.match_type}: {(seg.rules || []).length} rule(s)
                  </div>
                  <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
                    <Button variant="ghost" size="sm" onClick={() => handlePreviewSegment(seg)}>
                      Preview
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => openEditSegment(seg)}>
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDeleteSegment(seg)}>
                      <Trash2 size={12} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </PanelCard>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
          <div className="rs-input-wrap" style={{ flex: "1 1 260px" }}>
            <span className="rs-input-icon-left">
              <Search size={14} />
            </span>
            <input
              type="search"
              className="rs-input rs-input-with-left"
              placeholder="Search contacts by email or name…"
              value={contactSearch}
              onChange={(e) => setContactSearch(e.target.value)}
            />
          </div>
          <select
            className="rs-select"
            style={{ width: 180 }}
            value={contactFilter}
            onChange={(e) => setContactFilter(e.target.value)}
          >
            <option value="">All contacts</option>
            <option value="false">Subscribed</option>
            <option value="true">Unsubscribed</option>
          </select>
        </div>

        {loadingContacts ? (
          <div className="rs-card">
            <Spinner label="Loading contacts…" />
          </div>
        ) : contacts.length === 0 ? (
          <div className="rs-card">
            <EmptyState
              icon={<Users size={22} />}
              title="No contacts yet"
              description="Add a contact individually, import a CSV list, or call POST /api/audiences/:id/contacts."
              action={
                <Button variant="primary" onClick={openAddContact}>
                  <UserPlus size={14} /> Add contact
                </Button>
              }
            />
          </div>
        ) : contactsView === "cards" ? (
          <div className="rs-card-grid">
            {contacts.map((c) => {
              const attrBadges = formatAttributeBadges(c.attributes);
              return (
                <div key={c.id} className="rs-item-card">
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: "var(--text-primary)", wordBreak: "break-all" }}>
                        {c.email}
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                        {[c.first_name, c.last_name].filter(Boolean).join(" ") || "No name set"}
                      </div>
                    </div>
                    <StatusBadge status={c.unsubscribed ? "unsubscribed" : "subscribed"} />
                  </div>
                  {attrBadges.length > 0 ? (
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 8 }}>
                      {attrBadges.map((b) => (
                        <Badge key={b} tone="neutral">
                          {b}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  <div className="rs-item-card-foot">
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text-muted)" }}>
                      <Switch
                        checked={!c.unsubscribed}
                        ariaLabel={`Toggle subscription for ${c.email}`}
                        onChange={() => handleToggleUnsub(c)}
                      />
                      <span>{c.unsubscribed ? "Unsubscribed" : "Subscribed"}</span>
                    </div>
                    <div style={{ display: "flex", gap: 4 }}>
                      <Button variant="ghost" size="sm" iconOnly aria-label={`Edit ${c.email}`} onClick={() => openEditContact(c)}>
                        <Edit3 size={13} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={`Delete ${c.email}`}
                        onClick={() => handleDeleteContact(c)}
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
            <div className="rs-table-wrap">
              <table className="rs-table" aria-label="Contacts">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Name</th>
                    <th>Engagement</th>
                    <th>Attributes</th>
                    <th>Status</th>
                    <th>Subscribed</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {contacts.map((c) => {
                    const attrBadges = formatAttributeBadges(c.attributes);
                    const tier = c.engagement_tier || "new";
                    const score = typeof c.engagement_score === "number" ? c.engagement_score : 50;
                    const tierTone =
                      tier === "engaged"
                        ? "success"
                        : tier === "inactive"
                          ? "danger"
                          : tier === "cooling"
                            ? "warning"
                            : "neutral";
                    return (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 500 }}>{c.email}</td>
                        <td style={{ color: "var(--text-secondary)" }}>
                          {[c.first_name, c.last_name].filter(Boolean).join(" ") || "—"}
                        </td>
                        <td>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <Badge tone={tierTone}>{tier}</Badge>
                            <span className="rs-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                              {score}
                            </span>
                          </div>
                        </td>
                        <td>
                          {attrBadges.length > 0 ? (
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                              {attrBadges.map((b) => (
                                <Badge key={b} tone="neutral">
                                  {b}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <span style={{ color: "var(--text-muted)", fontSize: 12 }}>—</span>
                          )}
                        </td>
                        <td>
                          <StatusBadge status={c.unsubscribed ? "unsubscribed" : "subscribed"} />
                        </td>
                        <td>
                          <Switch
                            checked={!c.unsubscribed}
                            ariaLabel={`Toggle subscription for ${c.email}`}
                            onChange={() => handleToggleUnsub(c)}
                          />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: 4 }}>
                            <Button
                              variant="ghost"
                              size="sm"
                              iconOnly
                              aria-label={`Edit ${c.email}`}
                              onClick={() => openEditContact(c)}
                            >
                              <Edit3 size={13} />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              iconOnly
                              aria-label={`Delete ${c.email}`}
                              onClick={() => handleDeleteContact(c)}
                            >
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

        {/* Add / Edit Contact Modal */}
        <Modal
          open={addContactOpen}
          onClose={() => !addingContact && setAddContactOpen(false)}
          title={editingContact ? "Edit Contact" : "Add Contact"}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAddContactOpen(false)} disabled={addingContact}>
                Cancel
              </Button>
              <Button type="submit" form="add-contact-form" variant="primary" loading={addingContact}>
                {editingContact ? "Save changes" : "Add contact"}
              </Button>
            </>
          }
        >
          <form id="add-contact-form" onSubmit={handleSaveContact} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Field label="Email" required>
              <input
                type="email"
                className="rs-input"
                placeholder="customer@example.com"
                value={contactForm.email}
                disabled={Boolean(editingContact)}
                onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                required
              />
            </Field>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field label="First name">
                <input
                  className="rs-input"
                  value={contactForm.first_name}
                  onChange={(e) => setContactForm({ ...contactForm, first_name: e.target.value })}
                />
              </Field>
              <Field label="Last name">
                <input
                  className="rs-input"
                  value={contactForm.last_name}
                  onChange={(e) => setContactForm({ ...contactForm, last_name: e.target.value })}
                />
              </Field>
            </div>
            <Field
              label="Custom attributes (JSON)"
              hint='Optional key/value properties used for dynamic segments and {{variables}}, e.g. {"plan":"pro","country":"ZW"}.'
            >
              <textarea
                className="rs-textarea rs-mono"
                rows={4}
                placeholder={'{\n  "plan": "free",\n  "country": "ZW"\n}'}
                value={contactForm.attributesJson}
                onChange={(e) => setContactForm({ ...contactForm, attributesJson: e.target.value })}
              />
            </Field>
          </form>
        </Modal>

        {/* Segment Builder Modal */}
        <Modal
          open={segmentModalOpen}
          onClose={() => !savingSegment && setSegmentModalOpen(false)}
          title={editingSegmentId ? "Edit Segment" : "Create Dynamic Segment"}
          size="md"
          footer={
            <>
              <Button variant="secondary" onClick={() => setSegmentModalOpen(false)} disabled={savingSegment}>
                Cancel
              </Button>
              <Button type="submit" form="segment-form" variant="primary" loading={savingSegment}>
                {editingSegmentId ? "Save segment" : "Create segment"}
              </Button>
            </>
          }
        >
          <form id="segment-form" onSubmit={handleSaveSegment} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Field label="Segment name" required>
              <input
                className="rs-input"
                placeholder="Free plan users in Zimbabwe"
                value={segmentForm.name}
                onChange={(e) => setSegmentForm({ ...segmentForm, name: e.target.value })}
                required
              />
            </Field>
            <Field label="Match condition">
              <select
                className="rs-select"
                value={segmentForm.match_type}
                onChange={(e) =>
                  setSegmentForm({ ...segmentForm, match_type: e.target.value as "all" | "any" })
                }
              >
                <option value="all">Match ALL rules (AND)</option>
                <option value="any">Match ANY rule (OR)</option>
              </select>
            </Field>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>Rules</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setSegmentForm((s) => ({
                      ...s,
                      rules: [...s.rules, { field: "", operator: "equals", value: "" }],
                    }))
                  }
                >
                  <Plus size={12} /> Add rule
                </Button>
              </div>
              {segmentForm.rules.map((rule, idx) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 120px 1fr auto", gap: 6, alignItems: "center" }}>
                  <input
                    className="rs-input"
                    placeholder="field (e.g. plan)"
                    value={rule.field}
                    onChange={(e) =>
                      setSegmentForm((s) => ({
                        ...s,
                        rules: s.rules.map((r, i) => (i === idx ? { ...r, field: e.target.value } : r)),
                      }))
                    }
                  />
                  <select
                    className="rs-select"
                    value={rule.operator}
                    onChange={(e) =>
                      setSegmentForm((s) => ({
                        ...s,
                        rules: s.rules.map((r, i) =>
                          i === idx ? { ...r, operator: e.target.value as SegmentOperator } : r
                        ),
                      }))
                    }
                  >
                    <option value="equals">equals</option>
                    <option value="not_equals">not equals</option>
                    <option value="contains">contains</option>
                    <option value="not_contains">not contains</option>
                    <option value="gt">&gt;</option>
                    <option value="gte">&gt;=</option>
                    <option value="lt">&lt;</option>
                    <option value="lte">&lt;=</option>
                    <option value="exists">exists</option>
                    <option value="not_exists">missing</option>
                    <option value="in">in (CSV)</option>
                  </select>
                  <input
                    className="rs-input"
                    placeholder="value"
                    disabled={rule.operator === "exists" || rule.operator === "not_exists"}
                    value={Array.isArray(rule.value) ? rule.value.join(",") : String(rule.value ?? "")}
                    onChange={(e) =>
                      setSegmentForm((s) => ({
                        ...s,
                        rules: s.rules.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)),
                      }))
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    iconOnly
                    onClick={() =>
                      setSegmentForm((s) => ({
                        ...s,
                        rules: s.rules.filter((_, i) => i !== idx),
                      }))
                    }
                  >
                    <Trash2 size={12} />
                  </Button>
                </div>
              ))}
            </div>
          </form>
        </Modal>

        {/* Automated Sunset Policy Modal */}
        <Modal
          open={sunsetModalOpen}
          onClose={() => !savingSunset && setSunsetModalOpen(false)}
          title="Automated Sunset Policy"
          subtitle="Protect sender reputation by automatically tagging or unsubscribing stale, unengaged contacts via the scheduled cron."
          size="md"
          footer={
            <>
              <Button variant="secondary" onClick={() => setSunsetModalOpen(false)} disabled={savingSunset}>
                Cancel
              </Button>
              <Button type="submit" form="sunset-policy-form" variant="primary" loading={savingSunset}>
                Save policy
              </Button>
            </>
          }
        >
          <form id="sunset-policy-form" onSubmit={handleSaveSunset} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>Enable sunset policy</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Evaluated automatically every 5 minutes by your cron job.
                </div>
              </div>
              <Switch
                checked={sunsetForm.sunset_enabled}
                onChange={(checked) => setSunsetForm((f) => ({ ...f, sunset_enabled: checked }))}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field label="Inactive after (days)" hint="7–365 days since last open/click">
                <input
                  type="number"
                  min={7}
                  max={365}
                  className="rs-input"
                  value={sunsetForm.sunset_after_days}
                  onChange={(e) =>
                    setSunsetForm((f) => ({
                      ...f,
                      sunset_after_days: Math.max(7, Math.min(365, Number(e.target.value) || 90)),
                    }))
                  }
                />
              </Field>
              <Field label="Minimum emails sent" hint="1–100 sends before evaluating">
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="rs-input"
                  value={sunsetForm.sunset_min_sends}
                  onChange={(e) =>
                    setSunsetForm((f) => ({
                      ...f,
                      sunset_min_sends: Math.max(1, Math.min(100, Number(e.target.value) || 3)),
                    }))
                  }
                />
              </Field>
            </div>

            <Field label="Action">
              <select
                className="rs-select"
                value={sunsetForm.sunset_action}
                onChange={(e) =>
                  setSunsetForm((f) => ({
                    ...f,
                    sunset_action: e.target.value === "unsubscribe" ? "unsubscribe" : "tag_inactive",
                  }))
                }
              >
                <option value="tag_inactive">Tag as inactive (keep subscribed for re-engagement)</option>
                <option value="unsubscribe">Auto-unsubscribe inactive contacts</option>
              </select>
            </Field>
          </form>
        </Modal>

        {/* Segment Preview Modal */}
        <Modal
          open={Boolean(previewSegment)}
          onClose={() => setPreviewSegment(null)}
          title={previewSegment ? `${previewSegment.name} (${previewSegment.count} matched)` : "Segment preview"}
          size="md"
          footer={
            <Button variant="primary" onClick={() => setPreviewSegment(null)}>
              Close
            </Button>
          }
        >
          {previewSegment && previewSegment.contacts.length === 0 ? (
            <div style={{ fontSize: 13, color: "var(--text-muted)" }}>No active contacts currently match this segment.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 340, overflowY: "auto" }}>
              {(previewSegment?.contacts || []).map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 6,
                    border: "1px solid var(--border-subtle)",
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                  }}
                >
                  <span>{c.email}</span>
                  <span style={{ color: "var(--text-muted)" }}>
                    {[c.first_name, c.last_name].filter(Boolean).join(" ") || "—"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Modal>

        {/* CSV Import Modal */}
        <BulkImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          title={`Bulk Import Contacts into ${selectedAudience.name}`}
          subtitle="Upload a CSV file or paste rows with columns: email,first_name,last_name"
          placeholder={SAMPLE_CONTACTS_CSV}
          sampleCsv={SAMPLE_CONTACTS_CSV}
          sampleFilename="baobab-contacts-sample.csv"
          hint="Duplicate emails will automatically update existing contact names."
          submitLabel="Import contacts"
          onImport={handleBulkContactsImport}
        />
      </>
    );
  }

  // Master View: Audiences List
  return (
    <>
      <PageHeader
        title="Audiences"
        description="Group your contacts into lists, store custom attributes, and build dynamic segments for Campaigns."
        actions={
          <>
            <ViewToggle mode={audiencesView} onChange={setAudiencesView} />
            <Button variant="secondary" onClick={() => setBulkAudiencesOpen(true)}>
              <Upload size={14} /> Bulk import
            </Button>
            <Button variant="primary" onClick={() => setCreateAudienceOpen(true)}>
              <Plus size={15} /> Create audience
            </Button>
          </>
        }
      />

      {loading ? (
        <div className="rs-card">
          <Spinner label="Loading audiences…" />
        </div>
      ) : audiences.length === 0 ? (
        <div className="rs-card">
          <EmptyState
            icon={<Users size={22} />}
            title="No audiences yet"
            description="Create your first Audience to store contacts and send Broadcast campaigns."
            action={
              <Button variant="primary" onClick={() => setCreateAudienceOpen(true)}>
                <Plus size={15} /> Create audience
              </Button>
            }
          />
        </div>
      ) : audiencesView === "cards" ? (
        <div className="rs-card-grid">
          {audiences.map((a) => (
            <div
              key={a.id}
              className="rs-item-card rs-item-card-click"
              onClick={() => setSelectedAudience(a)}
            >
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 15, color: "var(--text-primary)" }}>{a.name}</div>
                <Users size={15} style={{ color: "var(--accent)", flexShrink: 0 }} />
              </div>
              <div style={{ display: "flex", gap: 18, fontSize: 13 }}>
                <div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: "var(--text-primary)" }}>{a.contact_count ?? 0}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Contacts</div>
                </div>
                <div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: "var(--text-secondary)" }}>{a.unsubscribed_count ?? 0}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Unsubscribed</div>
                </div>
              </div>
              <div className="rs-item-card-foot" onClick={(e) => e.stopPropagation()}>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Created {new Date(a.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <Button variant="secondary" size="sm" onClick={() => setSelectedAudience(a)}>
                    Open
                  </Button>
                  <Button variant="ghost" size="sm" iconOnly aria-label={`Delete ${a.name}`} onClick={() => setAudienceToDelete(a)}>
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
            <table className="rs-table" aria-label="Audiences">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contacts</th>
                  <th>Unsubscribed</th>
                  <th>Created</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {audiences.map((a) => (
                  <tr
                    key={a.id}
                    className="rs-row-click"
                    onClick={() => setSelectedAudience(a)}
                  >
                    <td style={{ fontWeight: 500, color: "var(--text-primary)" }}>{a.name}</td>
                    <td>{a.contact_count ?? 0}</td>
                    <td style={{ color: "var(--text-muted)" }}>{a.unsubscribed_count ?? 0}</td>
                    <td style={{ color: "var(--text-muted)", fontSize: 12.5 }}>
                      {new Date(a.created_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>
                    <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={`Delete ${a.name}`}
                        onClick={() => setAudienceToDelete(a)}
                      >
                        <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={createAudienceOpen}
        onClose={() => !creatingAudience && setCreateAudienceOpen(false)}
        title="Create Audience"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateAudienceOpen(false)} disabled={creatingAudience}>
              Cancel
            </Button>
            <Button type="submit" form="create-audience-form" variant="primary" loading={creatingAudience}>
              Create
            </Button>
          </>
        }
      >
        <form id="create-audience-form" onSubmit={handleCreateAudience}>
          <Field label="Audience name" required hint="e.g. Newsletter Subscribers, Beta Users, Customers">
            <input
              className="rs-input"
              placeholder="General Subscribers"
              value={audienceName}
              onChange={(e) => setAudienceName(e.target.value)}
              required
            />
          </Field>
        </form>
      </Modal>

      <BulkImportModal
        open={bulkAudiencesOpen}
        onClose={() => setBulkAudiencesOpen(false)}
        title="Bulk Create Audiences"
        subtitle="Create up to 100 subscriber audiences at once from a CSV / TXT file or pasted list."
        placeholder={SAMPLE_AUDIENCES_CSV}
        sampleCsv={SAMPLE_AUDIENCES_CSV}
        sampleFilename="baobab-audiences-sample.csv"
        hint="Enter one audience name per line or upload a CSV with a 'name' column."
        submitLabel="Create audiences"
        onImport={handleBulkAudiencesImport}
      />

      <ConfirmDialog
        open={!!audienceToDelete}
        title={`Delete audience "${audienceToDelete?.name}"?`}
        onCancel={() => setAudienceToDelete(null)}
        onConfirm={handleDeleteAudience}
      >
        All contacts inside this audience will also be permanently deleted.
      </ConfirmDialog>
    </>
  );
}
