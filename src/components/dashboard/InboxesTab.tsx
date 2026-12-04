"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Forward,
  Globe,
  Inbox as InboxIcon,
  Mail,
  MailOpen,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  Webhook,
} from "lucide-react";
import { api } from "@/lib/api";
import { site } from "@/config/site";
import { PageHeader, PanelCard } from "../ui/Layout";
import { Alert, Badge, Button, EmptyState, Field, Modal, Spinner, Tooltip } from "../ui/primitives";
import CopyField from "../ui/CopyField";
import { errorMessage, useNotify } from "../ui/toast";

interface DomainOption {
  id: string;
  domain: string;
  status?: string;
}

interface InboxItem {
  id: string;
  domain_id: string;
  domain_name: string;
  domain_status: string;
  local_part: string;
  address: string;
  display_name?: string;
  is_catch_all: boolean;
  forward_to?: string | null;
  auto_reply_enabled: boolean;
  auto_reply_subject?: string | null;
  auto_reply_body?: string | null;
  is_active: boolean;
  unread_count: number;
  total_count: number;
}

interface MessageSummary {
  id: string;
  inbox_id: string;
  domain_id: string;
  direction: "inbound" | "outbound";
  from_email: string;
  from_name?: string | null;
  to_emails: string[];
  subject: string;
  snippet?: string;
  folder: "inbox" | "sent" | "archived" | "trash";
  is_read: boolean;
  is_starred: boolean;
  thread_id?: string | null;
  received_at: string;
  inbox_address: string;
  domain_name: string;
}

interface ThreadMessage {
  id: string;
  direction: "inbound" | "outbound";
  from_email: string;
  from_name?: string | null;
  to_emails: string[];
  subject: string;
  text_content?: string | null;
  html_content?: string | null;
  received_at: string;
}

interface FullMessage extends ThreadMessage {
  inbox_id: string;
  domain_id: string;
  inbox_address: string;
  inbox_display_name?: string | null;
  inbox_is_catch_all: boolean;
  domain_name: string;
  domain_status: string;
  folder: "inbox" | "sent" | "archived" | "trash";
  is_read: boolean;
  is_starred: boolean;
  reply_to?: string | null;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function InboxesTab({ onNavigate }: { onNavigate?: (tab: string) => void }) {
  const notify = useNotify();

  const [domains, setDomains] = useState<DomainOption[]>([]);
  const [inboxes, setInboxes] = useState<InboxItem[]>([]);
  const [messages, setMessages] = useState<MessageSummary[]>([]);
  const [loadingInboxes, setLoadingInboxes] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Filters
  const [selectedInboxId, setSelectedInboxId] = useState<string>("");
  const [folder, setFolder] = useState<"inbox" | "sent" | "archived" | "trash" | "starred">("inbox");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchText, setSearchText] = useState("");

  // Selected message & thread
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<FullMessage | null>(null);
  const [thread, setThread] = useState<ThreadMessage[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [viewMode, setViewMode] = useState<"html" | "text">("html");
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [editingInbox, setEditingInbox] = useState<InboxItem | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [savingInbox, setSavingInbox] = useState(false);
  const [simulatingId, setSimulatingId] = useState<string | null>(null);

  const [inboxForm, setInboxForm] = useState({
    domain_id: "",
    local_part: "hello",
    is_catch_all: false,
    display_name: "",
    forward_to: "",
    auto_reply_enabled: false,
    auto_reply_subject: "",
    auto_reply_body: "",
  });

  const loadBase = useCallback(async () => {
    setLoadingInboxes(true);
    try {
      const [domRes, inbRes] = await Promise.all([api.getDomains(), api.getInboxes()]);
      const domList: DomainOption[] = domRes.data?.domains || [];
      setDomains(domList);
      setInboxes(inbRes.data?.inboxes || []);
      if (domList.length > 0) {
        setInboxForm((f) => (f.domain_id ? f : { ...f, domain_id: domList[0].id }));
      }
    } catch (err) {
      notify.error("Couldn't load inboxes", errorMessage(err));
    } finally {
      setLoadingInboxes(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadMessages = useCallback(async () => {
    setLoadingMessages(true);
    try {
      const params: Record<string, string> = {};
      if (selectedInboxId) params.inbox_id = selectedInboxId;
      if (folder === "starred") {
        params.starred = "1";
      } else {
        params.folder = folder;
      }
      if (unreadOnly) params.unread = "1";
      if (searchText.trim()) params.q = searchText.trim();

      const res = await api.getInboxMessages(params);
      setMessages(res.data?.messages || []);
    } catch (err) {
      notify.error("Couldn't load messages", errorMessage(err));
    } finally {
      setLoadingMessages(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInboxId, folder, unreadOnly, searchText]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  const openMessage = async (msg: MessageSummary) => {
    setSelectedId(msg.id);
    setLoadingDetail(true);
    setReplyText("");
    try {
      const res = await api.getInboxMessage(msg.id);
      const detail: FullMessage = res.data.message;
      setSelectedMsg(detail);
      setThread(res.data.thread || [detail]);
      setViewMode(detail.html_content ? "html" : "text");
      if (!msg.is_read) {
        setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, is_read: true } : m)));
        setInboxes((list) =>
          list.map((i) =>
            i.id === msg.inbox_id ? { ...i, unread_count: Math.max(0, i.unread_count - 1) } : i
          )
        );
      }
    } catch (err) {
      notify.error("Couldn't open message", errorMessage(err));
    } finally {
      setLoadingDetail(false);
    }
  };

  const openCreateModal = () => {
    setEditingInbox(null);
    setInboxForm({
      domain_id: domains[0]?.id || "",
      local_part: "hello",
      is_catch_all: false,
      display_name: "",
      forward_to: "",
      auto_reply_enabled: false,
      auto_reply_subject: "",
      auto_reply_body: "",
    });
    setCreateOpen(true);
  };

  const openEditModal = (inb: InboxItem) => {
    setEditingInbox(inb);
    setInboxForm({
      domain_id: inb.domain_id,
      local_part: inb.local_part,
      is_catch_all: inb.is_catch_all,
      display_name: inb.display_name || "",
      forward_to: inb.forward_to || "",
      auto_reply_enabled: Boolean(inb.auto_reply_enabled),
      auto_reply_subject: inb.auto_reply_subject || "",
      auto_reply_body: inb.auto_reply_body || "",
    });
    setCreateOpen(true);
  };

  const handleSaveInbox = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInbox(true);
    try {
      if (editingInbox) {
        await api.updateInbox(editingInbox.id, {
          display_name: inboxForm.display_name,
          forward_to: inboxForm.forward_to || null,
          auto_reply_enabled: inboxForm.auto_reply_enabled,
          auto_reply_subject: inboxForm.auto_reply_subject,
          auto_reply_body: inboxForm.auto_reply_body,
        });
        notify.success(`Updated ${editingInbox.address}`);
      } else {
        const res = await api.createInbox({
          domain_id: inboxForm.domain_id,
          local_part: inboxForm.is_catch_all ? "*" : inboxForm.local_part,
          is_catch_all: inboxForm.is_catch_all,
          display_name: inboxForm.display_name,
          forward_to: inboxForm.forward_to || undefined,
          auto_reply_enabled: inboxForm.auto_reply_enabled,
          auto_reply_subject: inboxForm.auto_reply_subject || undefined,
          auto_reply_body: inboxForm.auto_reply_body || undefined,
        });
        notify.success(`Created inbox ${res.data?.inbox?.address}`);
      }
      setCreateOpen(false);
      loadBase();
    } catch (err) {
      notify.error("Couldn't save inbox", errorMessage(err));
    } finally {
      setSavingInbox(false);
    }
  };

  const handleDeleteInbox = async (inb: InboxItem) => {
    try {
      await api.deleteInbox(inb.id);
      if (selectedInboxId === inb.id) setSelectedInboxId("");
      notify.success(`Deleted inbox ${inb.address}`);
      loadBase();
      loadMessages();
    } catch (err) {
      notify.error("Couldn't delete inbox", errorMessage(err));
    }
  };

  const handleSimulateInbound = async (inboxId: string, address: string) => {
    setSimulatingId(inboxId);
    try {
      await api.simulateInboundMessage({ inbox_id: inboxId });
      notify.success(`Test email delivered to ${address}`);
      await loadBase();
      await loadMessages();
    } catch (err) {
      notify.error("Test delivery failed", errorMessage(err));
    } finally {
      setSimulatingId(null);
    }
  };

  const handleMessageAction = async (
    msgId: string,
    patch: { is_read?: boolean; is_starred?: boolean; folder?: "inbox" | "sent" | "archived" | "trash" }
  ) => {
    try {
      await api.updateInboxMessage(msgId, patch);
      if (patch.folder) {
        setSelectedMsg(null);
        setSelectedId(null);
        loadMessages();
        loadBase();
      } else {
        setMessages((list) => list.map((m) => (m.id === msgId ? { ...m, ...patch } : m)));
        setSelectedMsg((cur) => (cur && cur.id === msgId ? { ...cur, ...patch } : cur));
        if (patch.is_read !== undefined) loadBase();
      }
    } catch (err) {
      notify.error("Action failed", errorMessage(err));
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMsg || !replyText.trim()) return;
    setSendingReply(true);
    try {
      const res = await api.replyToInboxMessage(selectedMsg.id, { text: replyText.trim() });
      const sentReply: ThreadMessage = res.data.reply;
      setThread((t) => [...t, sentReply]);
      setReplyText("");
      notify.success(`Reply sent from ${selectedMsg.inbox_address}`);
    } catch (err) {
      notify.error("Couldn't send reply", errorMessage(err));
    } finally {
      setSendingReply(false);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : site.url;
  const inboundWebhookUrl = `${origin}/api/webhooks/inbound`;
  const selectedDomain = domains.find((d) => d.id === inboxForm.domain_id);

  return (
    <>
      <PageHeader
        title="Inboxes"
        description="Create custom mailboxes and catch-all inboxes linked to your domains, receive mail, auto-forward, and reply directly."
        actions={
          <>
            <Button variant="secondary" onClick={() => setSetupOpen(true)}>
              <Webhook size={14} /> Inbound DNS & Webhook
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                loadBase();
                loadMessages();
              }}
              disabled={loadingInboxes || loadingMessages}
            >
              <RefreshCw size={14} /> Refresh
            </Button>
            <Button variant="primary" onClick={openCreateModal} disabled={domains.length === 0}>
              <Plus size={14} /> Create inbox
            </Button>
          </>
        }
      />

      {!loadingInboxes && domains.length === 0 ? (
        <PanelCard>
          <EmptyState
            icon={<Globe size={24} />}
            title="Add a domain first"
            description="Inboxes link directly to the domains you add in Baobab Mail (e.g. support@yourdomain.com or *@yourdomain.com)."
            action={
              onNavigate ? (
                <Button variant="primary" onClick={() => onNavigate("domains")}>
                  <Plus size={14} /> Go to Domains
                </Button>
              ) : undefined
            }
          />
        </PanelCard>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(220px, 250px) minmax(280px, 340px) minmax(320px, 1fr)",
            gap: 14,
            alignItems: "start",
          }}
        >
          {/* Left Column: Folders & Domain-Linked Mailboxes */}
          <div className="rs-card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", padding: "2px 8px" }}>
                Folders
              </div>
              {(
                [
                  ["inbox", "Inbox", <InboxIcon key="i" size={14} />],
                  ["starred", "Starred", <Star key="st" size={14} />],
                  ["sent", "Sent Replies", <Send key="s" size={14} />],
                  ["archived", "Archived", <Archive key="a" size={14} />],
                  ["trash", "Trash", <Trash2 key="t" size={14} />],
                ] as const
              ).map(([key, label, icon]) => (
                <button
                  key={key}
                  type="button"
                  className="rs-nav-item"
                  aria-current={folder === key && !selectedInboxId ? "page" : undefined}
                  onClick={() => {
                    setFolder(key);
                    setSelectedInboxId("");
                  }}
                >
                  {icon}
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 6px" }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase" }}>
                  Domain Inboxes ({inboxes.length})
                </span>
                <Tooltip content="Create a new inbox linked to a domain">
                  <Button variant="ghost" size="sm" iconOnly aria-label="Add inbox" onClick={openCreateModal}>
                    <Plus size={13} />
                  </Button>
                </Tooltip>
              </div>

              {loadingInboxes ? (
                <Spinner />
              ) : inboxes.length === 0 ? (
                <div style={{ padding: "12px 8px", fontSize: 12.5, color: "var(--text-muted)" }}>
                  No inboxes yet. Create one like <code>hello@{domains[0]?.domain}</code>.
                </div>
              ) : (
                inboxes.map((inb) => (
                  <div
                    key={inb.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      borderRadius: 8,
                      padding: "6px 8px",
                      background: selectedInboxId === inb.id ? "var(--bg-subtle)" : "transparent",
                      border:
                        selectedInboxId === inb.id
                          ? "1px solid var(--border-strong)"
                          : "1px solid transparent",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedInboxId(selectedInboxId === inb.id ? "" : inb.id);
                        setFolder("inbox");
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        background: "none",
                        border: "none",
                        padding: 0,
                        textAlign: "left",
                        cursor: "pointer",
                        color: "var(--text-primary)",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: inb.unread_count > 0 ? 600 : 500,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {inb.address}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", display: "flex", gap: 6, alignItems: "center" }}>
                        {inb.is_catch_all ? <span>Catch-all</span> : <span>{inb.display_name || inb.domain_name}</span>}
                        {inb.forward_to ? (
                          <span title={`Forwards to ${inb.forward_to}`} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                            <Forward size={10} /> fwd
                          </span>
                        ) : null}
                      </div>
                    </button>
                    {inb.unread_count > 0 ? <Badge tone="info">{inb.unread_count}</Badge> : null}
                    <Tooltip content="Send simulated test email to this inbox">
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={`Simulate email to ${inb.address}`}
                        loading={simulatingId === inb.id}
                        onClick={() => handleSimulateInbound(inb.id, inb.address)}
                      >
                        <Sparkles size={12} />
                      </Button>
                    </Tooltip>
                    <Tooltip content="Inbox forwarding & auto-reply settings">
                      <Button
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={`Configure ${inb.address}`}
                        onClick={() => openEditModal(inb)}
                      >
                        <Settings2 size={12} />
                      </Button>
                    </Tooltip>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Middle Column: Message List */}
          <div className="rs-card" style={{ overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 520 }}>
            <div style={{ padding: 10, borderBottom: "1px solid var(--border-subtle)", display: "flex", gap: 8, alignItems: "center" }}>
              <div className="rs-input-wrap" style={{ flex: 1 }}>
                <span className="rs-input-icon-left">
                  <Search size={13} />
                </span>
                <input
                  type="search"
                  className="rs-input rs-input-with-left"
                  style={{ height: 34, fontSize: 13 }}
                  placeholder="Search messages…"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
              </div>
              <Button
                size="sm"
                variant={unreadOnly ? "primary" : "ghost"}
                onClick={() => setUnreadOnly((u) => !u)}
              >
                Unread
              </Button>
            </div>

            {loadingMessages ? (
              <Spinner label="Loading messages…" />
            ) : messages.length === 0 ? (
              <div style={{ padding: "44px 16px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                <Mail size={22} style={{ marginBottom: 8 }} />
                <div style={{ fontWeight: 500, color: "var(--text-primary)", marginBottom: 4 }}>No messages here</div>
                <div>
                  {inboxes.length > 0
                    ? "Click the sparkle icon next to any inbox to test delivery, or configure your MX / Inbound Webhook."
                    : "Create your first domain-linked inbox on the left to start receiving email."}
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", maxHeight: 620, overflowY: "auto" }}>
                {messages.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => openMessage(m)}
                    style={{
                      padding: "11px 12px",
                      borderBottom: "1px solid var(--border-subtle)",
                      cursor: "pointer",
                      background:
                        selectedId === m.id
                          ? "var(--bg-subtle)"
                          : !m.is_read
                          ? "var(--bg-surface)"
                          : "transparent",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        {!m.is_read ? (
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              background: "var(--accent)",
                              flexShrink: 0,
                            }}
                          />
                        ) : null}
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: m.is_read ? 500 : 700,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {m.from_name || m.from_email}
                        </span>
                      </div>
                      <span style={{ fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                        {formatShortDate(m.received_at)}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: m.is_read ? 400 : 600,
                        marginTop: 2,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {m.subject}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--text-muted)",
                        marginTop: 2,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {m.snippet || m.inbox_address}
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 5 }}>
                      <Badge tone="neutral">{m.inbox_address}</Badge>
                      <button
                        type="button"
                        aria-label={m.is_starred ? "Unstar" : "Star"}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMessageAction(m.id, { is_starred: !m.is_starred });
                        }}
                        style={{ background: "none", border: "none", cursor: "pointer", padding: 2 }}
                      >
                        <Star
                          size={13}
                          style={{
                            color: m.is_starred ? "var(--accent-amber)" : "var(--text-muted)",
                            fill: m.is_starred ? "var(--accent-amber)" : "none",
                          }}
                        />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Message Reader & Inline Reply */}
          <div className="rs-card" style={{ padding: 18, minHeight: 520, display: "flex", flexDirection: "column", gap: 14 }}>
            {loadingDetail ? (
              <Spinner label="Loading conversation…" />
            ) : !selectedMsg ? (
              <div style={{ margin: "auto", textAlign: "center", color: "var(--text-muted)", fontSize: 13.5, padding: 32 }}>
                <MailOpen size={26} style={{ marginBottom: 8 }} />
                <div>Select a message to read and reply from your domain inbox.</div>
              </div>
            ) : (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", paddingBottom: 12, borderBottom: "1px solid var(--border-subtle)" }}>
                  <div style={{ minWidth: 0 }}>
                    <h2 className="rs-h3" style={{ margin: "0 0 6px" }}>
                      {selectedMsg.subject}
                    </h2>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, color: "var(--text-secondary)" }}>
                      <span>
                        <strong>From:</strong> {selectedMsg.from_name ? `${selectedMsg.from_name} <${selectedMsg.from_email}>` : selectedMsg.from_email}
                      </span>
                      <Badge tone="info">{selectedMsg.inbox_address}</Badge>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4 }}>
                    <Tooltip content={selectedMsg.is_starred ? "Unstar" : "Star"}>
                      <Button
                        size="sm"
                        variant="ghost"
                        iconOnly
                        aria-label="Toggle star"
                        onClick={() => handleMessageAction(selectedMsg.id, { is_starred: !selectedMsg.is_starred })}
                      >
                        <Star
                          size={14}
                          style={{
                            color: selectedMsg.is_starred ? "var(--accent-amber)" : undefined,
                            fill: selectedMsg.is_starred ? "var(--accent-amber)" : "none",
                          }}
                        />
                      </Button>
                    </Tooltip>
                    <Tooltip content="Mark as unread">
                      <Button
                        size="sm"
                        variant="ghost"
                        iconOnly
                        aria-label="Mark unread"
                        onClick={() => handleMessageAction(selectedMsg.id, { is_read: false })}
                      >
                        <Mail size={14} />
                      </Button>
                    </Tooltip>
                    <Tooltip content="Archive">
                      <Button
                        size="sm"
                        variant="ghost"
                        iconOnly
                        aria-label="Archive"
                        onClick={() => handleMessageAction(selectedMsg.id, { folder: "archived" })}
                      >
                        <Archive size={14} />
                      </Button>
                    </Tooltip>
                    <Tooltip content="Move to trash">
                      <Button
                        size="sm"
                        variant="ghost"
                        iconOnly
                        aria-label="Move to trash"
                        onClick={() => handleMessageAction(selectedMsg.id, { folder: "trash" })}
                      >
                        <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                      </Button>
                    </Tooltip>
                  </div>
                </div>

                {/* Thread messages */}
                <div style={{ display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
                  {thread.map((msg) => (
                    <div
                      key={msg.id}
                      style={{
                        padding: 14,
                        borderRadius: 10,
                        border: "1px solid var(--border-subtle)",
                        background: msg.direction === "outbound" ? "var(--bg-subtle)" : "var(--bg-surface)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, fontSize: 12, color: "var(--text-muted)" }}>
                        <span>
                          <strong style={{ color: "var(--text-primary)" }}>{msg.from_name || msg.from_email}</strong>{" "}
                          {msg.direction === "outbound" ? "(Sent reply)" : ""}
                        </span>
                        <span>{new Date(msg.received_at).toLocaleString()}</span>
                      </div>
                      {msg.html_content && viewMode === "html" ? (
                        <iframe
                          title={`Message ${msg.id}`}
                          srcDoc={msg.html_content}
                          sandbox=""
                          referrerPolicy="no-referrer"
                          style={{
                            width: "100%",
                            minHeight: 160,
                            border: "1px solid var(--border-subtle)",
                            borderRadius: 8,
                            background: "#ffffff",
                          }}
                        />
                      ) : (
                        <pre
                          style={{
                            margin: 0,
                            whiteSpace: "pre-wrap",
                            fontFamily: "inherit",
                            fontSize: 13.5,
                            lineHeight: 1.55,
                            color: "var(--text-primary)",
                          }}
                        >
                          {msg.text_content || "(empty body)"}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>

                {/* Inline Reply Composer */}
                <form
                  onSubmit={handleSendReply}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    paddingTop: 12,
                    borderTop: "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
                    <span style={{ color: "var(--text-secondary)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Reply size={13} /> Replying from <strong>{selectedMsg.inbox_address}</strong> to{" "}
                      <strong>{selectedMsg.reply_to || selectedMsg.from_email}</strong>
                    </span>
                    {selectedMsg.domain_status !== "verified" ? (
                      <Badge tone="warning">Verify domain to send</Badge>
                    ) : null}
                  </div>
                  <textarea
                    className="rs-textarea"
                    rows={3}
                    placeholder="Write your reply…"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    disabled={sendingReply}
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      loading={sendingReply}
                      disabled={!replyText.trim() || selectedMsg.domain_status !== "verified"}
                    >
                      <Send size={13} /> Send reply
                    </Button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Inbox Modal */}
      <Modal
        open={createOpen}
        onClose={() => !savingInbox && setCreateOpen(false)}
        title={editingInbox ? `Edit Inbox · ${editingInbox.address}` : "Create Domain Inbox"}
        subtitle="Link a custom mailbox or catch-all address to any domain added in your workspace."
        footer={
          <div style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
            {editingInbox ? (
              <Button
                variant="danger"
                onClick={() => {
                  const target = editingInbox;
                  setCreateOpen(false);
                  handleDeleteInbox(target);
                }}
              >
                <Trash2 size={14} /> Delete inbox
              </Button>
            ) : (
              <span />
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={savingInbox}>
                Cancel
              </Button>
              <Button type="submit" form="inbox-form" variant="primary" loading={savingInbox}>
                {editingInbox ? "Save settings" : "Create inbox"}
              </Button>
            </div>
          </div>
        }
      >
        <form id="inbox-form" onSubmit={handleSaveInbox} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {!editingInbox ? (
            <>
              <Field label="Linked Domain" required>
                <select
                  className="rs-select"
                  value={inboxForm.domain_id}
                  onChange={(e) => setInboxForm({ ...inboxForm, domain_id: e.target.value })}
                  required
                >
                  {domains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.domain} ({d.status || "pending"})
                    </option>
                  ))}
                </select>
              </Field>

              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={inboxForm.is_catch_all}
                  onChange={(e) => setInboxForm({ ...inboxForm, is_catch_all: e.target.checked })}
                />
                <span>
                  <strong>Catch-All Inbox</strong> — receive emails sent to any address at{" "}
                  <code>*@{selectedDomain?.domain || "yourdomain.com"}</code>
                </span>
              </label>

              {!inboxForm.is_catch_all ? (
                <Field label="Mailbox Address" required hint="e.g. hello, support, billing, nyasha">
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      className="rs-input"
                      placeholder="support"
                      value={inboxForm.local_part}
                      onChange={(e) => setInboxForm({ ...inboxForm, local_part: e.target.value })}
                      required
                    />
                    <span style={{ fontSize: 13.5, color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                      @{selectedDomain?.domain || "domain.com"}
                    </span>
                  </div>
                </Field>
              ) : null}
            </>
          ) : null}

          <Field label="Display Name (used when replying)">
            <input
              className="rs-input"
              placeholder="Baobab Support"
              value={inboxForm.display_name}
              onChange={(e) => setInboxForm({ ...inboxForm, display_name: e.target.value })}
            />
          </Field>

          <Field label="Auto-Forward To (optional)" hint="Automatically forward every incoming email to another address">
            <input
              type="email"
              className="rs-input"
              placeholder="nyasha@baobabstack.co.zw"
              value={inboxForm.forward_to}
              onChange={(e) => setInboxForm({ ...inboxForm, forward_to: e.target.value })}
            />
          </Field>

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={inboxForm.auto_reply_enabled}
              onChange={(e) => setInboxForm({ ...inboxForm, auto_reply_enabled: e.target.checked })}
            />
            <span>Enable automatic reply (auto-responder)</span>
          </label>

          {inboxForm.auto_reply_enabled ? (
            <>
              <Field label="Auto-reply subject">
                <input
                  className="rs-input"
                  placeholder="We received your message"
                  value={inboxForm.auto_reply_subject}
                  onChange={(e) => setInboxForm({ ...inboxForm, auto_reply_subject: e.target.value })}
                />
              </Field>
              <Field label="Auto-reply body">
                <textarea
                  className="rs-textarea"
                  rows={3}
                  placeholder="Thanks for reaching out! Our team will get back to you shortly."
                  value={inboxForm.auto_reply_body}
                  onChange={(e) => setInboxForm({ ...inboxForm, auto_reply_body: e.target.value })}
                />
              </Field>
            </>
          ) : null}
        </form>
      </Modal>

      {/* Inbound DNS & Webhook Setup Modal */}
      <Modal
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        size="lg"
        title="Receive Live Emails in Your Domain Inboxes"
        subtitle="Route incoming emails on your custom domains directly into Baobab Mail via AWS SES Receiving or Cloudflare Email Routing."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Alert intent="info" title="Option 1: Amazon SES Inbound Receipt Rule → SNS (Recommended)">
            1. Add the MX record below on your domain DNS.<br />
            2. In AWS SES (<code>us-east-1</code>) → <strong>Email Receiving</strong>, create a Receipt Rule matching your
            domain and add an <strong>SNS Topic</strong> action.<br />
            3. Subscribe that SNS topic to the HTTPS webhook endpoint below — Baobab Mail confirms it automatically!
          </Alert>
          <CopyField label="MX Record Value (Priority 10, Host @)" value="inbound-smtp.us-east-1.amazonaws.com" />
          <CopyField label="Inbound Webhook Endpoint (AWS SNS or Cloudflare Worker)" value={inboundWebhookUrl} />
          <Alert intent="success" title="Option 2: Cloudflare Email Workers">
            If your domain uses Cloudflare DNS, enable Email Routing and POST incoming messages as JSON{" "}
            <code>{`{ "from", "to", "subject", "raw" }`}</code> to the same endpoint with{" "}
            <code>Authorization: Bearer $INBOUND_WEBHOOK_SECRET</code>.
          </Alert>
        </div>
      </Modal>
    </>
  );
}
