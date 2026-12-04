"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Download, Plus, Search, Trash2, Upload, UserPlus, Users } from "lucide-react";
import { api } from "@/lib/api";
import type { Audience, Contact } from "@/lib/database";
import { PageHeader } from "../ui/Layout";
import { Button, EmptyState, Field, Modal, Spinner, Switch } from "../ui/primitives";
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

  // Add contact modal
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [addingContact, setAddingContact] = useState(false);
  const [contactForm, setContactForm] = useState({ email: "", first_name: "", last_name: "", unsubscribed: false });

  // CSV Import modal
  const [importOpen, setImportOpen] = useState(false);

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

  useEffect(() => {
    if (selectedAudience) {
      loadContacts(selectedAudience.id);
    }
  }, [selectedAudience, loadContacts]);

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

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAudience || !contactForm.email.trim()) return;
    setAddingContact(true);
    try {
      await api.addContact(selectedAudience.id, contactForm);
      setContactForm({ email: "", first_name: "", last_name: "", unsubscribed: false });
      setAddContactOpen(false);
      notify.success("Contact saved");
      loadContacts(selectedAudience.id);
      loadAudiences();
    } catch (error) {
      notify.error("Couldn't add contact", errorMessage(error));
    } finally {
      setAddingContact(false);
    }
  };

  const handleToggleUnsub = async (c: Contact) => {
    if (!selectedAudience) return;
    try {
      await api.updateContact(selectedAudience.id, c.id, { unsubscribed: !c.unsubscribed });
      setContacts((list) => list.map((item) => (item.id === c.id ? { ...item, unsubscribed: !c.unsubscribed } : item)));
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
      loadAudiences();
    } catch (error) {
      notify.error("Couldn't remove contact", errorMessage(error));
    }
  };

  const handleBulkContactsImport = async (rawText: string): Promise<BulkImportSummary> => {
    if (!selectedAudience) throw new Error("No audience selected");
    const parsed = parseCsvContacts(rawText);
    if (parsed.length === 0) {
      throw new Error("No valid contacts found. Use format: email,first_name,last_name");
    }
    const res = await api.importContacts(selectedAudience.id, parsed);
    await Promise.all([loadContacts(selectedAudience.id), loadAudiences()]);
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
    const header = "email,first_name,last_name,unsubscribed\n";
    const body = contacts
      .map((c) =>
        [c.email, c.first_name || "", c.last_name || "", String(c.unsubscribed)].map(csvCell).join(",")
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

  // Detail View: Contacts inside Selected Audience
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
          description="Manage subscribers, import CSV lists, and sync contacts via the Audiences API."
          actions={
            <>
              <ViewToggle mode={contactsView} onChange={setContactsView} />
              <Button variant="secondary" onClick={exportCsv} disabled={contacts.length === 0}>
                <Download size={14} /> Export CSV
              </Button>
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                <Upload size={14} /> Import CSV
              </Button>
              <Button variant="primary" onClick={() => setAddContactOpen(true)}>
                <UserPlus size={14} /> Add contact
              </Button>
            </>
          }
        />

        <div style={{ marginBottom: 16, maxWidth: 420 }}>
          <CopyField label="Audience ID" value={selectedAudience.id} />
        </div>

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
                <Button variant="primary" onClick={() => setAddContactOpen(true)}>
                  <UserPlus size={14} /> Add contact
                </Button>
              }
            />
          </div>
        ) : contactsView === "cards" ? (
          <div className="rs-card-grid">
            {contacts.map((c) => (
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
                <div className="rs-item-card-foot">
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text-muted)" }}>
                    <Switch
                      checked={!c.unsubscribed}
                      ariaLabel={`Toggle subscription for ${c.email}`}
                      onChange={() => handleToggleUnsub(c)}
                    />
                    <span>{c.unsubscribed ? "Unsubscribed" : "Subscribed"}</span>
                  </div>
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
            ))}
          </div>
        ) : (
          <div className="rs-card" style={{ overflow: "hidden" }}>
            <div className="rs-table-wrap">
              <table className="rs-table" aria-label="Contacts">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>First Name</th>
                    <th>Last Name</th>
                    <th>Status</th>
                    <th>Subscribed</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 500 }}>{c.email}</td>
                      <td style={{ color: "var(--text-secondary)" }}>{c.first_name || "—"}</td>
                      <td style={{ color: "var(--text-secondary)" }}>{c.last_name || "—"}</td>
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
                        <Button
                          variant="ghost"
                          size="sm"
                          iconOnly
                          aria-label={`Delete ${c.email}`}
                          onClick={() => handleDeleteContact(c)}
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

        {/* Add Contact Modal */}
        <Modal
          open={addContactOpen}
          onClose={() => !addingContact && setAddContactOpen(false)}
          title="Add Contact"
          footer={
            <>
              <Button variant="secondary" onClick={() => setAddContactOpen(false)} disabled={addingContact}>
                Cancel
              </Button>
              <Button type="submit" form="add-contact-form" variant="primary" loading={addingContact}>
                Add contact
              </Button>
            </>
          }
        >
          <form id="add-contact-form" onSubmit={handleAddContact} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Field label="Email" required>
              <input
                type="email"
                className="rs-input"
                placeholder="customer@example.com"
                value={contactForm.email}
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
          </form>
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
        description="Group your contacts into lists for Broadcasts and manage subscriber preferences."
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
