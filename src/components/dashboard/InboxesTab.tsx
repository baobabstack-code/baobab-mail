"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  AtSign,
  Code2,
  Eye,
  FileCode2,
  FileText,
  Forward,
  Globe,
  Inbox as InboxIcon,
  Mail,
  MailOpen,
  PenSquare,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings2,
  SlidersHorizontal,
  Smartphone,
  Star,
  Trash2,
  Upload,
  Webhook,
} from "lucide-react";
import { api } from "@/lib/api";
import { sanitizeEmailHtml } from "@/lib/html-sanitize";
import { repairUtf8Mojibake } from "@/lib/mojibake";
import { site } from "@/config/site";
import { PanelCard } from "../ui/Layout";
import { Alert, Badge, Button, Drawer, EmptyState, Field, Modal, Spinner, Tooltip } from "../ui/primitives";
import CopyField from "../ui/CopyField";
import BulkImportModal, { type BulkImportSummary } from "../ui/BulkImportModal";
import ConnectEmailAppModal from "./ConnectEmailAppModal";
import {
  TemplatePickerSelect,
  TemplateVariableInputs,
  buildTemplateVarDefaults,
  renderComposedTemplate,
  stripHtmlToText,
  type TemplateOption,
} from "../ui/TemplatePicker";
import { errorMessage, useNotify } from "../ui/toast";

const SAMPLE_INBOXES_CSV = `address,display_name,forward_to
hello@pianolingo.online,PianoLingo Hello,
support@pianolingo.online,PianoLingo Support,
billing@baobabstack.co.zw,Baobab Billing,`;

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

const AVATAR_PALETTE = [
  "#0284c7",
  "#7c3aed",
  "#059669",
  "#d97706",
  "#e11d48",
  "#2563eb",
  "#0d9488",
  "#9333ea",
];

function avatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

function getInitials(name?: string | null, email?: string): string {
  const source = (name || email || "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function InboxesTab({
  onNavigate,
  initialTemplateId,
  onConsumedInitialTemplate,
}: {
  onNavigate?: (tab: string) => void;
  initialTemplateId?: string | null;
  onConsumedInitialTemplate?: () => void;
}) {
  const notify = useNotify();

  const [domains, setDomains] = useState<DomainOption[]>([]);
  const [inboxes, setInboxes] = useState<InboxItem[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [messages, setMessages] = useState<MessageSummary[]>([]);
  const [loadingInboxes, setLoadingInboxes] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Filters
  const [selectedInboxId, setSelectedInboxId] = useState<string>("");
  const [folder, setFolder] = useState<"inbox" | "starred" | "sent" | "archived" | "trash">("inbox");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchText, setSearchText] = useState("");

  // Selected message & thread
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<FullMessage | null>(null);
  const [thread, setThread] = useState<ThreadMessage[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [viewMode, setViewMode] = useState<"html" | "text">("html");
  const [replyText, setReplyText] = useState("");
  const [replyTemplateId, setReplyTemplateId] = useState("");
  const [replyHtml, setReplyHtml] = useState("");
  const [replyVars, setReplyVars] = useState<Record<string, string>>({});
  const [replyEditHtml, setReplyEditHtml] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);

  // Gmail/Outlook bulk selection & keyboard refs
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const replyInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Compose Email modal (with instant template support)
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeSending, setComposeSending] = useState(false);
  const [composeMode, setComposeMode] = useState<"write" | "preview">("write");
  const [composeForm, setComposeForm] = useState({
    from: "",
    inbox_id: "",
    to: "",
    subject: "",
    html: "",
    text: "",
    template_id: "",
  });
  const [composeVars, setComposeVars] = useState<Record<string, string>>({});

  // Drawers & Modals
  const [manageOpen, setManageOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editingInbox, setEditingInbox] = useState<InboxItem | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectInboxId, setConnectInboxId] = useState<string | null>(null);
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
      const [domRes, inbRes, tplRes] = await Promise.all([
        api.getDomains(),
        api.getInboxes(),
        api.getTemplates().catch(() => ({ data: [] })),
      ]);
      const domList: DomainOption[] = domRes.data?.domains || [];
      setDomains(domList);
      setInboxes(inbRes.data?.inboxes || []);
      setTemplates(Array.isArray(tplRes?.data) ? tplRes.data : []);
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

  const totalUnread = useMemo(
    () => inboxes.reduce((sum, i) => sum + Number(i.unread_count || 0), 0),
    [inboxes]
  );

  const inboxesByDomain = useMemo(() => {
    const map = new Map<string, InboxItem[]>();
    for (const inb of inboxes) {
      const list = map.get(inb.domain_name) || [];
      list.push(inb);
      map.set(inb.domain_name, list);
    }
    return Array.from(map.entries());
  }, [inboxes]);

  const openMessage = async (msg: MessageSummary) => {
    setSelectedId(msg.id);
    setLoadingDetail(true);
    setReplyText("");
    setReplyTemplateId("");
    setReplyHtml("");
    setReplyVars({});
    setReplyEditHtml(false);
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
      local_part: "support",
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
      setManageOpen(false);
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

  const activeReplyTemplate = useMemo(
    () => templates.find((t) => t.id === replyTemplateId) || null,
    [templates, replyTemplateId]
  );

  const renderedReply = useMemo(
    () =>
      renderComposedTemplate(
        { html: replyHtml, text: replyText },
        replyVars,
        activeReplyTemplate?.variables
      ),
    [replyHtml, replyText, replyVars, activeReplyTemplate]
  );

  const handleSelectReplyTemplate = (id: string, tpl: TemplateOption | null) => {
    setReplyTemplateId(id);
    if (!tpl) {
      setReplyHtml("");
      setReplyVars({});
      setReplyEditHtml(false);
      return;
    }
    const senderRaw = (selectedMsg?.from_name || selectedMsg?.from_email?.split("@")[0] || "").trim();
    const firstName = senderRaw.split(/[\s._-]+/)[0] || "";
    const seed: Record<string, string> = {};
    if (firstName) seed.first_name = firstName.charAt(0).toUpperCase() + firstName.slice(1);
    if (selectedMsg?.from_email) seed.email = selectedMsg.from_email;
    setReplyHtml(tpl.html_content || "");
    setReplyText(tpl.text_content || "");
    setReplyVars(buildTemplateVarDefaults(tpl, seed));
    setReplyEditHtml(false);
  };

  const sendReply = async () => {
    if (!selectedMsg || sendingReply) return;
    const hasTemplateHtml = Boolean(replyTemplateId && renderedReply.html.trim());
    const hasPlainText = Boolean(replyText.trim());
    if (!hasTemplateHtml && !hasPlainText) return;

    setSendingReply(true);
    try {
      const payload = hasTemplateHtml
        ? {
            html: renderedReply.html,
            text: renderedReply.text || stripHtmlToText(renderedReply.html),
          }
        : { text: replyText.trim() };

      const res = await api.replyToInboxMessage(selectedMsg.id, payload);
      const sentReply: ThreadMessage = res.data.reply;
      setThread((t) => [...t, sentReply]);
      setReplyText("");
      setReplyTemplateId("");
      setReplyHtml("");
      setReplyVars({});
      setReplyEditHtml(false);
      notify.success(`Reply sent from ${selectedMsg.inbox_address}`);
    } catch (err) {
      notify.error("Couldn't send reply", errorMessage(err));
    } finally {
      setSendingReply(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendReply();
  };

  const resolveSenderForDomain = useCallback(
    (domainId?: string | null, domainName?: string | null) => {
      const matchingInbox =
        (domainId && inboxes.find((i) => i.domain_id === domainId && !i.is_catch_all)) ||
        (domainId && inboxes.find((i) => i.domain_id === domainId)) ||
        (domainName && inboxes.find((i) => i.domain_name.toLowerCase() === domainName.toLowerCase())) ||
        null;
      if (matchingInbox) {
        const addr = matchingInbox.is_catch_all
          ? `hello@${matchingInbox.domain_name}`
          : matchingInbox.address;
        const from = matchingInbox.display_name ? `${matchingInbox.display_name} <${addr}>` : addr;
        return { from, inbox_id: matchingInbox.id };
      }
      if (domainName) {
        return { from: `hello@${domainName}`, inbox_id: "" };
      }
      const curInbox = inboxes.find((i) => i.id === selectedInboxId) || inboxes[0] || null;
      if (curInbox) {
        const addr = curInbox.is_catch_all ? `hello@${curInbox.domain_name}` : curInbox.address;
        return {
          from: curInbox.display_name ? `${curInbox.display_name} <${addr}>` : addr,
          inbox_id: curInbox.id,
        };
      }
      const verified = domains.find((d) => d.status === "verified") || domains[0];
      return { from: verified ? `hello@${verified.domain}` : "", inbox_id: "" };
    },
    [inboxes, selectedInboxId, domains]
  );

  const openComposeModal = useCallback(
    async (preselectTemplateId?: string) => {
      // Always refresh templates so newly created ones appear right away
      let tplList = templates;
      try {
        const r = await api.getTemplates();
        if (Array.isArray(r?.data)) {
          tplList = r.data;
          setTemplates(tplList);
        }
      } catch {
        // Use cached list
      }

      const preTpl = preselectTemplateId ? tplList.find((t) => t.id === preselectTemplateId) || null : null;
      const sender = resolveSenderForDomain(preTpl?.domain_id, preTpl?.domain_name);

      if (preTpl) {
        setComposeForm({
          from: sender.from,
          inbox_id: sender.inbox_id,
          to: "",
          subject: preTpl.subject || "",
          html: preTpl.html_content || "",
          text: preTpl.text_content || "",
          template_id: preTpl.id,
        });
        setComposeVars(buildTemplateVarDefaults(preTpl));
        setComposeMode("preview");
      } else {
        setComposeForm({
          from: sender.from,
          inbox_id: sender.inbox_id,
          to: "",
          subject: "",
          html: "",
          text: "",
          template_id: "",
        });
        setComposeVars({});
        setComposeMode("write");
      }
      setComposeOpen(true);
    },
    [templates, resolveSenderForDomain]
  );

  useEffect(() => {
    if (!loadingInboxes && initialTemplateId) {
      void openComposeModal(initialTemplateId);
      onConsumedInitialTemplate?.();
    }
  }, [loadingInboxes, initialTemplateId, openComposeModal, onConsumedInitialTemplate]);

  const activeComposeTemplate = useMemo(
    () => templates.find((t) => t.id === composeForm.template_id) || null,
    [templates, composeForm.template_id]
  );

  const renderedCompose = useMemo(
    () =>
      renderComposedTemplate(
        { subject: composeForm.subject, html: composeForm.html, text: composeForm.text },
        composeVars,
        activeComposeTemplate?.variables
      ),
    [composeForm.subject, composeForm.html, composeForm.text, composeVars, activeComposeTemplate]
  );

  const handleSelectComposeTemplate = (id: string, tpl: TemplateOption | null) => {
    if (!tpl) {
      setComposeForm((f) => ({ ...f, template_id: "" }));
      setComposeVars({});
      return;
    }
    const sender = tpl.domain_id || tpl.domain_name ? resolveSenderForDomain(tpl.domain_id, tpl.domain_name) : null;
    setComposeForm((f) => ({
      ...f,
      template_id: id,
      from: sender?.from || f.from,
      inbox_id: sender?.inbox_id ?? f.inbox_id,
      subject: tpl.subject || f.subject,
      html: tpl.html_content || f.html,
      text: tpl.text_content || "",
    }));
    setComposeVars(buildTemplateVarDefaults(tpl));
    setComposeMode("preview");
  };

  const handleSendCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    const toList = composeForm.to
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (!composeForm.from.trim() || toList.length === 0) return;

    setComposeSending(true);
    try {
      const finalSubject = renderedCompose.subject.trim() || composeForm.subject.trim();
      const finalHtml = renderedCompose.html.trim() || undefined;
      const finalText = renderedCompose.text.trim() || (finalHtml ? stripHtmlToText(finalHtml) : undefined);

      await api.sendEmail({
        from: composeForm.from.trim(),
        to: toList,
        subject: finalSubject,
        html: finalHtml,
        text: finalText,
        template_id: composeForm.template_id || undefined,
        variables: Object.keys(composeVars).length > 0 ? composeVars : undefined,
        inbox_id: composeForm.inbox_id || undefined,
      });

      notify.success(`Email sent from ${composeForm.from.trim()}`);
      setComposeOpen(false);
      await loadMessages();
      await loadBase();
    } catch (err) {
      notify.error("Couldn't send email", errorMessage(err));
    } finally {
      setComposeSending(false);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : site.url;
  const inboundWebhookUrl = `${origin}/api/webhooks/inbound`;
  const selectedDomain = domains.find((d) => d.id === inboxForm.domain_id);
  const activeInbox = inboxes.find((i) => i.id === selectedInboxId) || null;

  const senderOptions = useMemo(() => {
    const opts: Array<{ label: string; from: string; inbox_id: string; domain_name: string }> = [];
    const seen = new Set<string>();
    for (const inb of inboxes) {
      const addr = inb.is_catch_all ? `hello@${inb.domain_name}` : inb.address;
      const from = inb.display_name ? `${inb.display_name} <${addr}>` : addr;
      if (!seen.has(addr.toLowerCase())) {
        seen.add(addr.toLowerCase());
        opts.push({
          label: inb.is_catch_all ? `${addr} (via ${inb.address})` : from,
          from,
          inbox_id: inb.id,
          domain_name: inb.domain_name,
        });
      }
    }
    for (const d of domains) {
      const addr = `hello@${d.domain}`;
      if (!seen.has(addr.toLowerCase())) {
        seen.add(addr.toLowerCase());
        opts.push({ label: addr, from: addr, inbox_id: "", domain_name: d.domain });
      }
    }
    return opts;
  }, [inboxes, domains]);

  const composeFromDomain = useMemo(() => {
    const m = composeForm.from.match(/@([a-zA-Z0-9.-]+)/);
    return m ? m[1].toLowerCase() : activeInbox?.domain_name || "";
  }, [composeForm.from, activeInbox]);

  const toggleSelectMessage = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === messages.length && messages.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(messages.map((m) => m.id));
    }
  };

  const handleBulkMessageAction = async (
    patch: { is_read?: boolean; is_starred?: boolean; folder?: "inbox" | "sent" | "archived" | "trash" },
    label: string
  ) => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedIds.map((id) => api.updateInboxMessage(id, patch)));
      notify.success(`${label} (${selectedIds.length})`);
      setSelectedIds([]);
      await Promise.all([loadMessages(), loadBase()]);
    } catch (err) {
      notify.error("Bulk action failed", errorMessage(err));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleForwardMessage = (msg: FullMessage) => {
    const defaultFrom =
      msg.inbox_address && !msg.inbox_address.startsWith("*@")
        ? msg.inbox_address
        : senderOptions[0]?.from || "";
    const cleanSubject = repairUtf8Mojibake(msg.subject);
    const fwdSubject = cleanSubject.toLowerCase().startsWith("fwd:")
      ? cleanSubject
      : `Fwd: ${cleanSubject}`;
    const bodyText = repairUtf8Mojibake(
      msg.text_content || (msg.html_content ? stripHtmlToText(msg.html_content) : "")
    );
    const quoted = [
      "",
      "---------- Forwarded message ----------",
      `From: ${msg.from_name ? `${msg.from_name} <${msg.from_email}>` : msg.from_email}`,
      `Date: ${new Date(msg.received_at).toLocaleString()}`,
      `Subject: ${cleanSubject}`,
      `To: ${msg.inbox_address}`,
      "",
      bodyText,
    ].join("\n");

    setComposeForm({
      from: defaultFrom,
      inbox_id: msg.inbox_id || "",
      to: "",
      subject: fwdSubject,
      text: quoted,
      html: "",
      template_id: "",
    });
    setComposeVars({});
    setComposeMode("write");
    setComposeOpen(true);
  };

  // Gmail / Outlook keyboard shortcuts (active when not typing in an input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (composeOpen || manageOpen || createOpen || bulkOpen || setupOpen || connectOpen) return;

      if (e.key === "c") {
        e.preventDefault();
        openComposeModal();
      } else if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "j" && messages.length > 0) {
        e.preventDefault();
        const idx = messages.findIndex((m) => m.id === selectedId);
        const next = messages[Math.min(messages.length - 1, idx + 1)];
        if (next) void openMessage(next);
      } else if (e.key === "k" && messages.length > 0) {
        e.preventDefault();
        const idx = messages.findIndex((m) => m.id === selectedId);
        const prev = messages[Math.max(0, idx <= 0 ? 0 : idx - 1)];
        if (prev) void openMessage(prev);
      } else if (e.key === "e" && selectedMsg) {
        e.preventDefault();
        void handleMessageAction(selectedMsg.id, { folder: "archived" });
      } else if (e.key === "s" && selectedMsg) {
        e.preventDefault();
        void handleMessageAction(selectedMsg.id, { is_starred: !selectedMsg.is_starred });
      } else if (e.key === "#" && selectedMsg) {
        e.preventDefault();
        void handleMessageAction(selectedMsg.id, { folder: "trash" });
      } else if (e.key === "r" && selectedMsg) {
        e.preventDefault();
        setReplyOpen(true);
        setTimeout(() => replyInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, selectedId, selectedMsg, composeOpen, manageOpen, createOpen, bulkOpen, setupOpen, connectOpen]);

  return (
    <>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: "-0.02em" }}>
            Inboxes
          </h1>
          {totalUnread > 0 ? <Badge tone="info">{totalUnread} unread</Badge> : null}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <Button variant="secondary" size="sm" onClick={() => setManageOpen(true)} disabled={domains.length === 0}>
            <SlidersHorizontal size={13} /> Manage ({inboxes.length})
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setConnectInboxId(activeInbox?.id || inboxes[0]?.id || null);
              setConnectOpen(true);
            }}
            disabled={inboxes.length === 0}
          >
            <Smartphone size={13} /> Connect App
          </Button>
          <Button variant="ghost" size="sm" onClick={openCreateModal} disabled={domains.length === 0}>
            <Plus size={13} /> New inbox
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setBulkOpen(true)} disabled={domains.length === 0}>
            <Upload size={13} /> Import
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSetupOpen(true)}>
            <Webhook size={13} /> Setup
          </Button>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            aria-label="Refresh inboxes"
            onClick={() => {
              loadBase();
              loadMessages();
            }}
            disabled={loadingInboxes || loadingMessages}
          >
            <RefreshCw size={13} />
          </Button>
        </div>
      </div>

      {!loadingInboxes && domains.length === 0 ? (
        <PanelCard>
          <EmptyState
            icon={<Globe size={24} />}
            title="Add a domain first"
            description="Every domain you add automatically gets a ready-to-use inbox (e.g. *@yourdomain.com), plus you can add dedicated mailboxes like support@ and billing@."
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
        <div className="rs-inbox-shell">
          {/* Gmail / Outlook 3-Pane Desktop Mail Client */}
          <div className="rs-mail-3pane" data-has-selection={Boolean(selectedId)}>
            {/* PANE 1: Left Mail Sidebar (Compose + Folders + Mailboxes) */}
            <aside className="rs-mail-rail" aria-label="Mail folders and mailboxes">
              <Button
                variant="primary"
                data-tour="inboxes-compose"
                title="Compose a new email from any custom domain mailbox (Shortcut: C)"
                onClick={() => openComposeModal()}
                disabled={domains.length === 0}
                style={{ width: "100%", justifyContent: "center", height: 38, borderRadius: 10 }}
              >
                <PenSquare size={14} /> Compose
              </Button>

              <div className="rs-mail-rail-section" role="group" aria-label="Folders">
                <div className="rs-mail-rail-heading">Folders</div>
                {(
                  [
                    ["inbox", "Inbox", <InboxIcon key="i" size={14} />, totalUnread],
                    ["starred", "Starred", <Star key="st" size={14} />, 0],
                    ["sent", "Sent", <Send key="s" size={14} />, 0],
                    ["archived", "Archive", <Archive key="a" size={14} />, 0],
                    ["trash", "Trash", <Trash2 key="t" size={14} />, 0],
                  ] as const
                ).map(([key, label, icon, count]) => (
                  <button
                    key={key}
                    type="button"
                    className="rs-mail-rail-btn"
                    data-active={folder === key}
                    onClick={() => {
                      setFolder(key);
                      setSelectedIds([]);
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                      {icon}
                      <span>{label}</span>
                    </span>
                    {count > 0 ? <span className="rs-mailbox-count">{count}</span> : null}
                  </button>
                ))}
              </div>

              <div className="rs-mail-rail-section" aria-label="Domain mailboxes">
                <div className="rs-mail-rail-heading">
                  <span>Account</span>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    title="Add new domain inbox"
                    style={{
                      background: "none",
                      border: "none",
                      color: "var(--text-secondary)",
                      cursor: "pointer",
                      padding: 2,
                      display: "inline-flex",
                    }}
                  >
                    <Plus size={13} />
                  </button>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "0 2px" }}>
                  <select
                    aria-label="Select mailbox"
                    className="rs-select"
                    value={selectedInboxId}
                    onChange={(e) => {
                      setSelectedInboxId(e.target.value);
                      if (folder !== "inbox" && folder !== "starred") setFolder("inbox");
                    }}
                    style={{ height: 32, fontSize: 12, flex: 1, minWidth: 0 }}
                  >
                    <option value="">All Mailboxes ({inboxes.length})</option>
                    {inboxes.map((inb) => (
                      <option key={inb.id} value={inb.id}>
                        {inb.address}
                        {inb.unread_count > 0 ? ` (${inb.unread_count})` : ""}
                      </option>
                    ))}
                  </select>
                  {activeInbox ? (
                    <button
                      type="button"
                      onClick={() => openEditModal(activeInbox)}
                      title={`Settings for ${activeInbox.address}`}
                      aria-label={`Settings for ${activeInbox.address}`}
                      style={{
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        borderRadius: 7,
                        color: "var(--text-secondary)",
                        cursor: "pointer",
                        height: 32,
                        width: 30,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Settings2 size={13} />
                    </button>
                  ) : null}
                </div>

                {/* Top 4 active/unread quick mailboxes */}
                {[...inboxes]
                  .sort((a, b) => (b.unread_count || 0) - (a.unread_count || 0))
                  .slice(0, 4)
                  .map((inb) => (
                    <button
                      key={inb.id}
                      type="button"
                      className="rs-mail-rail-btn"
                      data-active={selectedInboxId === inb.id}
                      onClick={() => {
                        setSelectedInboxId(selectedInboxId === inb.id ? "" : inb.id);
                        if (folder !== "inbox" && folder !== "starred") setFolder("inbox");
                      }}
                      title={inb.address}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                        <AtSign size={12} style={{ flexShrink: 0, opacity: 0.7 }} />
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12 }}>
                          {inb.address}
                        </span>
                      </span>
                      {inb.unread_count > 0 ? <span className="rs-mailbox-count">{inb.unread_count}</span> : null}
                    </button>
                  ))}

                {inboxes.length > 4 ? (
                  <button
                    type="button"
                    className="rs-mail-rail-btn"
                    onClick={() => setManageOpen(true)}
                    style={{ fontSize: 12, color: "var(--text-muted)" }}
                  >
                    <span>All {inboxes.length} mailboxes…</span>
                  </button>
                ) : null}
              </div>
            </aside>

            {/* PANE 2: Message List Column (Bulk Select + Search + Hover Quick Actions) */}
            <div className="rs-mail-list-col">
              <div className="rs-mail-list-head">
                <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
                  <input
                    type="checkbox"
                    aria-label="Select all messages"
                    checked={messages.length > 0 && selectedIds.length === messages.length}
                    onChange={toggleSelectAll}
                    style={{ cursor: "pointer", flexShrink: 0 }}
                  />

                  {selectedIds.length > 0 ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 4, flex: 1, flexWrap: "wrap" }}>
                      <Badge tone="info">{selectedIds.length} selected</Badge>
                      <Tooltip content="Mark as read">
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          disabled={bulkBusy}
                          aria-label="Mark selected as read"
                          onClick={() => handleBulkMessageAction({ is_read: true }, "Marked as read")}
                        >
                          <MailOpen size={14} />
                        </Button>
                      </Tooltip>
                      <Tooltip content="Mark as unread">
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          disabled={bulkBusy}
                          aria-label="Mark selected as unread"
                          onClick={() => handleBulkMessageAction({ is_read: false }, "Marked as unread")}
                        >
                          <Mail size={14} />
                        </Button>
                      </Tooltip>
                      <Tooltip content="Archive selected">
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          disabled={bulkBusy}
                          aria-label="Archive selected"
                          onClick={() => handleBulkMessageAction({ folder: "archived" }, "Archived")}
                        >
                          <Archive size={14} />
                        </Button>
                      </Tooltip>
                      <Tooltip content="Move selected to trash">
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          disabled={bulkBusy}
                          aria-label="Delete selected"
                          onClick={() => handleBulkMessageAction({ folder: "trash" }, "Moved to trash")}
                        >
                          <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                        </Button>
                      </Tooltip>
                    </div>
                  ) : (
                    <>
                      <div className="rs-input-wrap" style={{ flex: 1, minWidth: 0 }}>
                        <span className="rs-input-icon-left">
                          <Search size={13} />
                        </span>
                        <input
                          ref={searchInputRef}
                          type="search"
                          className="rs-input rs-input-with-left"
                          style={{ height: 32, fontSize: 12.5 }}
                          placeholder="Search mail (/)…"
                          value={searchText}
                          onChange={(e) => setSearchText(e.target.value)}
                        />
                      </div>
                      <Button
                        size="sm"
                        variant={unreadOnly ? "primary" : "secondary"}
                        onClick={() => setUnreadOnly((u) => !u)}
                        style={{ height: 32, padding: "0 9px", fontSize: 12 }}
                      >
                        Unread
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <div className="rs-inbox-list">
                {loadingMessages ? (
                  <Spinner label="Loading messages…" />
                ) : messages.length === 0 ? (
                  <div style={{ padding: "56px 24px", textAlign: "center", color: "var(--text-muted)", fontSize: 13.5 }}>
                    <Mail size={26} style={{ marginBottom: 10, opacity: 0.7 }} />
                    <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
                      {folder === "inbox" ? "Your inbox is all caught up" : `No messages in ${folder}`}
                    </div>
                    <p style={{ margin: "0 0 16px", fontSize: 12.5 }}>
                      {inboxes.length > 0
                        ? `Send a real email to ${activeInbox?.address || inboxes[0].address} or test delivery below.`
                        : "Create your first mailbox to receive emails."}
                    </p>
                    {inboxes.length > 0 && folder === "inbox" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={simulatingId === (activeInbox?.id || inboxes[0].id)}
                        onClick={() => {
                          const target = activeInbox || inboxes[0];
                          handleSimulateInbound(target.id, target.address);
                        }}
                      >
                        <Send size={13} /> Send test email
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  messages.map((m) => {
                    const isChecked = selectedIds.includes(m.id);
                    return (
                      <div
                        key={m.id}
                        className="rs-inbox-row"
                        data-unread={!m.is_read}
                        data-selected={selectedId === m.id || isChecked}
                        onClick={() => openMessage(m)}
                        style={{ padding: "11px 12px", gap: 10 }}
                      >
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectMessage(m.id);
                          }}
                          title={isChecked ? "Deselect" : "Select message"}
                          style={{ paddingTop: 2, cursor: "pointer", flexShrink: 0 }}
                        >
                          {isChecked ? (
                            <div
                              style={{
                                width: 30,
                                height: 30,
                                borderRadius: "50%",
                                background: "var(--accent)",
                                color: "#ffffff",
                                display: "grid",
                                placeItems: "center",
                                fontSize: 13,
                                fontWeight: 700,
                              }}
                            >
                              ✓
                            </div>
                          ) : (
                            <div
                              className="rs-inbox-avatar"
                              style={{ background: avatarColor(m.from_email), width: 30, height: 30, fontSize: 11 }}
                              aria-hidden="true"
                            >
                              {getInitials(m.from_name, m.from_email)}
                            </div>
                          )}
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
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
                                  color: "var(--text-primary)",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {m.from_name || m.from_email}
                              </span>
                            </div>

                            <span className="rs-mail-row-date" style={{ fontSize: 11, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                              {formatShortDate(m.received_at)}
                            </span>

                            {/* Gmail / Outlook Hover Quick Actions */}
                            <div className="rs-mail-row-actions" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                title={m.is_read ? "Mark unread" : "Mark read"}
                                aria-label={m.is_read ? "Mark unread" : "Mark read"}
                                onClick={() => handleMessageAction(m.id, { is_read: !m.is_read })}
                                style={{ background: "none", border: "none", padding: 3, cursor: "pointer", color: "var(--text-secondary)", display: "inline-flex" }}
                              >
                                {m.is_read ? <Mail size={12} /> : <MailOpen size={12} />}
                              </button>
                              <button
                                type="button"
                                title="Archive"
                                aria-label="Archive"
                                onClick={() => handleMessageAction(m.id, { folder: "archived" })}
                                style={{ background: "none", border: "none", padding: 3, cursor: "pointer", color: "var(--text-secondary)", display: "inline-flex" }}
                              >
                                <Archive size={12} />
                              </button>
                              <button
                                type="button"
                                title="Move to trash"
                                aria-label="Move to trash"
                                onClick={() => handleMessageAction(m.id, { folder: "trash" })}
                                style={{ background: "none", border: "none", padding: 3, cursor: "pointer", color: "var(--accent-rose)", display: "inline-flex" }}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          <div
                            style={{
                              fontSize: 12.5,
                              fontWeight: m.is_read ? 450 : 600,
                              color: "var(--text-primary)",
                              marginTop: 2,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {repairUtf8Mojibake(m.subject)}
                          </div>

                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 2 }}>
                            <span
                              style={{
                                fontSize: 12,
                                color: "var(--text-muted)",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                flex: 1,
                              }}
                            >
                              {repairUtf8Mojibake(m.snippet || m.from_email)}
                            </span>
                            <button
                              type="button"
                              aria-label={m.is_starred ? "Unstar message" : "Star message"}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMessageAction(m.id, { is_starred: !m.is_starred });
                              }}
                              style={{ background: "none", border: "none", cursor: "pointer", padding: 2, flexShrink: 0 }}
                            >
                              <Star
                                size={12}
                                style={{
                                  color: m.is_starred ? "var(--accent-amber)" : "var(--text-muted)",
                                  fill: m.is_starred ? "var(--accent-amber)" : "none",
                                  opacity: m.is_starred ? 1 : 0.55,
                                }}
                              />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* PANE 3: Reading Pane & Inline Reply */}
            <div className="rs-inbox-reader">
              {loadingDetail ? (
                <div style={{ margin: "auto" }}>
                  <Spinner label="Loading conversation…" />
                </div>
              ) : !selectedMsg ? (
                <div style={{ margin: "auto", textAlign: "center", color: "var(--text-muted)", padding: 40, maxWidth: 380 }}>
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 14,
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-subtle)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      marginBottom: 14,
                    }}
                  >
                    <MailOpen size={24} />
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
                    Select a conversation
                  </div>
                  <div style={{ fontSize: 13 }}>
                    Choose any message to read the full thread, reply inline, or forward — or press <code>C</code> to compose a new email.
                  </div>
                </div>
              ) : (
                <>
                  {/* Sticky Reader Header with Gmail / Outlook Action Bar */}
                  <div className="rs-inbox-reader-head">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
                        <Button
                          size="sm"
                          variant="ghost"
                          iconOnly
                          className="rs-mobile-only"
                          aria-label="Back to messages"
                          onClick={() => {
                            setSelectedId(null);
                            setSelectedMsg(null);
                          }}
                        >
                          <ArrowLeft size={16} />
                        </Button>
                        <div style={{ minWidth: 0 }}>
                          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, letterSpacing: "-0.015em", lineHeight: 1.3 }}>
                            {repairUtf8Mojibake(selectedMsg.subject)}
                          </h2>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6, fontSize: 12.5, color: "var(--text-secondary)" }}>
                            <span>
                              <strong>{selectedMsg.from_name || selectedMsg.from_email}</strong>
                              {selectedMsg.from_name ? ` <${selectedMsg.from_email}>` : ""}
                            </span>
                            <span>→</span>
                            <Badge tone="info">{selectedMsg.inbox_address}</Badge>
                            {thread.length > 1 ? <Badge tone="neutral">{thread.length} messages</Badge> : null}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0, flexWrap: "wrap" }}>
                        <Tooltip content="Reply (R)">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setReplyOpen(true);
                              setTimeout(() => replyInputRef.current?.focus(), 40);
                            }}
                          >
                            <Reply size={13} /> Reply
                          </Button>
                        </Tooltip>
                        <Tooltip content="Forward email">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleForwardMessage(selectedMsg)}
                          >
                            <Forward size={13} /> Forward
                          </Button>
                        </Tooltip>
                        {selectedMsg.html_content ? (
                          <Tooltip content={viewMode === "html" ? "Switch to plain text" : "Switch to HTML view"}>
                            <Button
                              size="sm"
                              variant="ghost"
                              iconOnly
                              aria-label="Toggle HTML or plain text"
                              onClick={() => setViewMode((v) => (v === "html" ? "text" : "html"))}
                            >
                              {viewMode === "html" ? <FileText size={14} /> : <Code2 size={14} />}
                            </Button>
                          </Tooltip>
                        ) : null}
                        <Tooltip content={selectedMsg.is_starred ? "Unstar (S)" : "Star (S)"}>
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
                        <Tooltip content="Archive (E)">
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
                        <Tooltip content="Move to trash (#)">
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
                  </div>

                  {/* Conversation Thread */}
                  <div className="rs-inbox-thread">
                    {thread.map((msg) => (
                      <div key={msg.id} className="rs-inbox-msg-card" data-direction={msg.direction}>
                        <div className="rs-inbox-msg-head">
                          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                            <div
                              className="rs-inbox-avatar"
                              style={{
                                width: 24,
                                height: 24,
                                fontSize: 10.5,
                                background:
                                  msg.direction === "outbound"
                                    ? "var(--accent)"
                                    : avatarColor(msg.from_email),
                              }}
                            >
                              {getInitials(msg.from_name, msg.from_email)}
                            </div>
                            <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                              {msg.from_name || msg.from_email}
                            </span>
                            {msg.direction === "outbound" ? <Badge tone="info">Sent reply</Badge> : null}
                          </div>
                          <span style={{ fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                            {new Date(msg.received_at).toLocaleString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>

                        <div style={{ padding: 14 }}>
                          {msg.html_content && viewMode === "html" ? (
                            <iframe
                              title={`Message ${msg.id}`}
                              srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8" /><base target="_blank" /><style>html,body{margin:0;padding:12px 14px;background:#ffffff;color:#18181b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;line-height:1.6;word-break:break-word;overflow-x:auto;}img{max-width:100%!important;height:auto!important;}table{max-width:100%!important;}a{cursor:pointer;}</style></head><body>${sanitizeEmailHtml(repairUtf8Mojibake(msg.html_content))}</body></html>`}
                              sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                              referrerPolicy="no-referrer"
                              onLoad={(e) => {
                                try {
                                  const iframe = e.currentTarget;
                                  const doc = iframe.contentDocument;
                                  if (doc?.documentElement) {
                                    doc.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((a) => {
                                      const href = (a.getAttribute("href") || "").trim();
                                      if (/^https?:\/\//i.test(href)) {
                                        a.setAttribute("target", "_blank");
                                        a.setAttribute("rel", "noopener noreferrer");
                                      } else if (!/^(mailto:|#)/i.test(href)) {
                                        a.setAttribute("href", "#");
                                      }
                                    });
                                    const h = Math.max(
                                      doc.body?.scrollHeight || 0,
                                      doc.documentElement.scrollHeight || 0
                                    );
                                    iframe.style.height = `${Math.max(380, Math.min(2400, h + 28))}px`;
                                  }
                                } catch {
                                  // Keep default height if measurement is unavailable
                                }
                              }}
                              style={{
                                width: "100%",
                                height: 500,
                                minHeight: 380,
                                border: "1px solid var(--border-subtle)",
                                borderRadius: 10,
                                background: "#ffffff",
                                display: "block",
                              }}
                            />
                          ) : (
                            <pre
                              style={{
                                margin: 0,
                                whiteSpace: "pre-wrap",
                                fontFamily: "inherit",
                                fontSize: 13.5,
                                lineHeight: 1.65,
                                color: "var(--text-primary)",
                              }}
                            >
                              {repairUtf8Mojibake(msg.text_content || "(empty message body)")}
                            </pre>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Gmail-Style Collapsible Reply Footer / Docked Inline Reply Composer */}
                  {!replyOpen ? (
                    <div
                      className="rs-inbox-reply-dock"
                      style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 18px" }}
                    >
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setReplyOpen(true);
                          setTimeout(() => replyInputRef.current?.focus(), 40);
                        }}
                      >
                        <Reply size={13} /> Reply
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleForwardMessage(selectedMsg)}
                      >
                        <Forward size={13} /> Forward
                      </Button>
                      <span style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--text-muted)" }}>
                        Press <code>R</code> to reply
                      </span>
                    </div>
                  ) : (
                  <form className="rs-inbox-reply-dock" onSubmit={handleSendReply}>
                    <div className="rs-inbox-reply-box">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12, color: "var(--text-muted)" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <Reply size={12} /> Reply as{" "}
                          <strong style={{ color: "var(--text-primary)" }}>
                            {selectedMsg.inbox_is_catch_all
                              ? `hello@${selectedMsg.domain_name}`
                              : selectedMsg.inbox_address}
                          </strong>{" "}
                          to <strong style={{ color: "var(--text-primary)" }}>{selectedMsg.reply_to || selectedMsg.from_email}</strong>
                        </span>

                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          {templates.length > 0 ? (
                            <div style={{ minWidth: 210, maxWidth: 280 }}>
                              <TemplatePickerSelect
                                templates={templates}
                                value={replyTemplateId}
                                onChange={handleSelectReplyTemplate}
                                preferredDomainId={selectedMsg.domain_id}
                                preferredDomainName={selectedMsg.domain_name}
                                emptyLabel="Use email template…"
                                compact
                                disabled={sendingReply}
                                ariaLabel="Insert template into reply"
                              />
                            </div>
                          ) : null}
                          {selectedMsg.domain_status !== "verified" ? (
                            <Badge tone="warning">Verify domain to reply</Badge>
                          ) : null}
                          <Button type="button" variant="ghost" size="sm" onClick={() => setReplyOpen(false)}>
                            Hide
                          </Button>
                        </div>
                      </div>

                      {replyTemplateId ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          <TemplateVariableInputs
                            variables={replyVars}
                            onChange={setReplyVars}
                            templateName={activeReplyTemplate?.name}
                            onClear={() => handleSelectReplyTemplate("", null)}
                            compact
                          />
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <span style={{ fontSize: 11.5, color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                              <FileCode2 size={12} /> Branded HTML template reply
                            </span>
                            <div className="rs-segmented">
                              <button
                                type="button"
                                className="rs-seg-btn"
                                aria-pressed={!replyEditHtml}
                                onClick={() => setReplyEditHtml(false)}
                              >
                                <Eye size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                                Preview
                              </button>
                              <button
                                type="button"
                                className="rs-seg-btn"
                                aria-pressed={replyEditHtml}
                                onClick={() => setReplyEditHtml(true)}
                              >
                                Edit HTML
                              </button>
                            </div>
                          </div>
                          {replyEditHtml ? (
                            <textarea
                              className="rs-textarea rs-mono"
                              rows={6}
                              value={replyHtml}
                              onChange={(e) => setReplyHtml(e.target.value)}
                              disabled={sendingReply}
                            />
                          ) : (
                            <iframe
                              title="Reply template preview"
                              srcDoc={renderedReply.html || "<p style='color:#71717a;font-family:sans-serif;'>Empty template</p>"}
                              sandbox=""
                              referrerPolicy="no-referrer"
                              style={{
                                width: "100%",
                                height: 180,
                                border: "1px solid var(--border-subtle)",
                                borderRadius: 8,
                                background: "#ffffff",
                              }}
                            />
                          )}
                        </div>
                      ) : (
                        <textarea
                          ref={replyInputRef}
                          placeholder="Write your reply… (Ctrl+Enter or ⌘+Enter to send)"
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                              e.preventDefault();
                              void sendReply();
                            }
                          }}
                          disabled={sendingReply}
                        />
                      )}

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                          {replyTemplateId
                            ? "Sends rich branded HTML + plain-text fallback with thread headers"
                            : "Delivered via verified SES domain with thread headers"}
                        </span>
                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          loading={sendingReply}
                          disabled={
                            selectedMsg.domain_status !== "verified" ||
                            (replyTemplateId ? !renderedReply.html.trim() : !replyText.trim())
                          }
                        >
                          <Send size={13} /> {replyTemplateId ? "Send template reply" : "Send reply"}
                        </Button>
                      </div>
                    </div>
                  </form>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manage Domain Mailboxes Drawer */}
      <Drawer
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        title="Domain Mailboxes"
        subtitle="Every domain automatically gets a default Catch-All inbox. Add dedicated addresses, forwarding, or auto-replies."
        footer={
          <Button
            variant="primary"
            onClick={() => {
              setManageOpen(false);
              openCreateModal();
            }}
          >
            <Plus size={14} /> Create new inbox
          </Button>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {inboxesByDomain.map(([domainName, list]) => (
            <div key={domainName} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase" }}>
                <Globe size={12} /> {domainName}
              </div>
              {list.map((inb) => (
                <div
                  key={inb.id}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-surface)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{inb.address}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                        {inb.is_catch_all ? <span>Catch-All</span> : <span>{inb.display_name || "Dedicated mailbox"}</span>}
                        <span>· {inb.total_count} msg</span>
                        {inb.forward_to ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <Forward size={11} /> {inb.forward_to}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 4 }}>
                      <Tooltip content="Connect to Gmail, Apple Mail, Outlook, or Thunderbird">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setManageOpen(false);
                            setConnectInboxId(inb.id);
                            setConnectOpen(true);
                          }}
                        >
                          <Smartphone size={12} /> Connect
                        </Button>
                      </Tooltip>
                      <Tooltip content="Send simulated test email">
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={simulatingId === inb.id}
                          onClick={() => handleSimulateInbound(inb.id, inb.address)}
                        >
                          <Send size={12} /> Test
                        </Button>
                      </Tooltip>
                      <Button
                        size="sm"
                        variant="ghost"
                        iconOnly
                        aria-label={`Edit ${inb.address}`}
                        onClick={() => {
                          setManageOpen(false);
                          openEditModal(inb);
                        }}
                      >
                        <Settings2 size={14} />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </Drawer>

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
        title="Inbound Receiving DNS"
        subtitle="Inbound mail works automatically once your domain's MX record points to Baobab Mail."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Alert intent="success" title="Already active for all verified domains">
            Every new domain automatically gets a default Catch-All inbox and includes the MX record below during
            1-click Auto-Configure DNS.
          </Alert>
          <CopyField label="MX Record (Host: @, Priority: 10)" value="inbound-smtp.us-east-1.amazonaws.com" />
          <CopyField label="Inbound Webhook Endpoint (Platform)" value={inboundWebhookUrl} />
        </div>
      </Modal>

      {/* Inbox Compose Email Modal (with instant Templates) */}
      <Modal
        open={composeOpen}
        onClose={() => !composeSending && setComposeOpen(false)}
        size="lg"
        title="Compose Email"
        subtitle="Send a new email or branded template straight from your domain inbox."
        footer={
          <>
            <Button variant="secondary" onClick={() => setComposeOpen(false)} disabled={composeSending}>
              Cancel
            </Button>
            <Button type="submit" form="inbox-compose-form" variant="primary" loading={composeSending}>
              <Send size={14} /> Send email
            </Button>
          </>
        }
      >
        <form id="inbox-compose-form" onSubmit={handleSendCompose} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <Field label="From Mailbox" required>
              {senderOptions.length > 0 ? (
                <select
                  className="rs-select"
                  value={composeForm.from}
                  onChange={(e) => {
                    const val = e.target.value;
                    const match = senderOptions.find((o) => o.from === val);
                    setComposeForm((f) => ({ ...f, from: val, inbox_id: match?.inbox_id || "" }));
                  }}
                >
                  {!senderOptions.some((o) => o.from === composeForm.from) && composeForm.from ? (
                    <option value={composeForm.from}>{composeForm.from}</option>
                  ) : null}
                  {senderOptions.map((opt) => (
                    <option key={opt.from} value={opt.from}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  className="rs-input"
                  placeholder="hello@yourdomain.com"
                  value={composeForm.from}
                  onChange={(e) => setComposeForm((f) => ({ ...f, from: e.target.value }))}
                  required
                />
              )}
            </Field>

            <Field label="To" required hint="Comma-separated for multiple recipients">
              <input
                type="text"
                className="rs-input"
                placeholder="recipient@example.com"
                value={composeForm.to}
                onChange={(e) => setComposeForm((f) => ({ ...f, to: e.target.value }))}
                required
              />
            </Field>
          </div>

          <Field
            label="Email Template"
            hint={
              templates.length > 0
                ? "Templates for the active domain appear first — pick one to load its branded design immediately."
                : "Create or generate branded templates on the Templates tab to use them here."
            }
          >
            <TemplatePickerSelect
              templates={templates}
              value={composeForm.template_id}
              onChange={handleSelectComposeTemplate}
              preferredDomainName={composeFromDomain}
              emptyLabel="Blank email (no template)"
              disabled={composeSending}
            />
          </Field>

          {composeForm.template_id ? (
            <TemplateVariableInputs
              variables={composeVars}
              onChange={setComposeVars}
              templateName={activeComposeTemplate?.name}
              onClear={() => handleSelectComposeTemplate("", null)}
            />
          ) : null}

          <Field label="Subject" required>
            <input
              type="text"
              className="rs-input"
              placeholder="Hello from our team"
              value={composeForm.subject}
              onChange={(e) => setComposeForm((f) => ({ ...f, subject: e.target.value }))}
              required
            />
          </Field>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span className="rs-label">Message Body (HTML)</span>
              <div className="rs-segmented">
                <button
                  type="button"
                  className="rs-seg-btn"
                  aria-pressed={composeMode === "write"}
                  onClick={() => setComposeMode("write")}
                >
                  Edit HTML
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
                placeholder="Write HTML or plain message content, or pick a template above…"
                value={composeForm.html}
                onChange={(e) => setComposeForm((f) => ({ ...f, html: e.target.value }))}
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
                {renderedCompose.subject ? (
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginBottom: 8 }}>
                    <strong>Subject preview:</strong> {renderedCompose.subject}
                  </div>
                ) : null}
                <iframe
                  title="Inbox compose preview"
                  srcDoc={
                    sanitizeEmailHtml(renderedCompose.html || "") ||
                    "<p style='color:#71717a;font-family:sans-serif;'>Select a template or write your message to preview it here.</p>"
                  }
                  sandbox=""
                  referrerPolicy="no-referrer"
                  style={{
                    width: "100%",
                    height: 260,
                    background: "#ffffff",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 8,
                  }}
                />
              </div>
            )}
          </div>
        </form>
      </Modal>

      <BulkImportModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Import Mailboxes"
        subtitle="Create up to 100 dedicated mailboxes across your domains from a CSV file or pasted list."
        placeholder={SAMPLE_INBOXES_CSV}
        sampleCsv={SAMPLE_INBOXES_CSV}
        sampleFilename="baobab-mailboxes-sample.csv"
        hint="CSV columns: address,display_name,forward_to (or one email address per line for domains in your workspace)."
        submitLabel="Import mailboxes"
        onImport={async (rawText): Promise<BulkImportSummary> => {
          const res = await api.bulkImportInboxes({ csv: rawText });
          const d = res.data;
          await loadBase();
          return {
            headline: `Processed ${d.total} mailbox${d.total === 1 ? "" : "es"}`,
            created: d.created,
            skipped: d.skipped,
            failed: d.failed,
            items: (d.results || []).map(
              (r: { address: string; status: "created" | "skipped" | "failed"; message?: string }) => ({
                label: r.address,
                status: r.status,
                message: r.message,
              })
            ),
          };
        }}
      />
      <ConnectEmailAppModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        inboxes={inboxes}
        initialInboxId={connectInboxId}
        onInboxUpdated={() => {
          loadBase();
        }}
      />
    </>
  );
}
