"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Compass,
  ExternalLink,
  FileCode2,
  Globe,
  KeyRound,
  Mail,
  Moon,
  Radio,
  ScrollText,
  Search,
  Settings,
  ShieldBan,
  Sparkles,
  Sun,
  Users,
  Webhook,
} from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";

interface CommandItem {
  id: string;
  label: string;
  group: "Navigate" | "Actions";
  keywords: string;
  icon: React.ReactNode;
  run: () => void;
}

export default function CommandPalette({
  open,
  onClose,
  onNavigate,
  onStartTour,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: string) => void;
  onStartTour: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  const [queryText, setQueryText] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<CommandItem[]>(
    () => [
      {
        id: "quickstart",
        label: "Getting Started & How to Use",
        group: "Navigate",
        keywords: "docs guide quickstart sdk curl smtp onboarding",
        icon: <Sparkles size={15} />,
        run: () => onNavigate("quickstart"),
      },
      {
        id: "emails",
        label: "Emails — Compose & Inspect",
        group: "Navigate",
        keywords: "send compose logs transactional schedule",
        icon: <Mail size={15} />,
        run: () => onNavigate("emails"),
      },
      {
        id: "inboxes",
        label: "Inboxes — Domain Mailboxes & Inbound Mail",
        group: "Navigate",
        keywords: "inbox receive mailbox catch-all reply forward",
        icon: <Mail size={15} />,
        run: () => onNavigate("inboxes"),
      },
      {
        id: "domains",
        label: "Domains — DNS, Tracking & SMTP",
        group: "Navigate",
        keywords: "dns spf dkim dmarc verify smtp tls",
        icon: <Globe size={15} />,
        run: () => onNavigate("domains"),
      },
      {
        id: "apikeys",
        label: "API Keys",
        group: "Navigate",
        keywords: "tokens bearer secret auth key",
        icon: <KeyRound size={15} />,
        run: () => onNavigate("apikeys"),
      },
      {
        id: "templates",
        label: "Templates",
        group: "Navigate",
        keywords: "html variables preview",
        icon: <FileCode2 size={15} />,
        run: () => onNavigate("templates"),
      },
      {
        id: "broadcasts",
        label: "Campaigns",
        group: "Navigate",
        keywords: "campaigns broadcasts newsletter bulk schedule",
        icon: <Radio size={15} />,
        run: () => onNavigate("broadcasts"),
      },
      {
        id: "audiences",
        label: "Audiences & Contacts",
        group: "Navigate",
        keywords: "subscribers csv import export list",
        icon: <Users size={15} />,
        run: () => onNavigate("audiences"),
      },
      {
        id: "suppressions",
        label: "Suppressions",
        group: "Navigate",
        keywords: "bounce complaint blocklist unsubscribe",
        icon: <ShieldBan size={15} />,
        run: () => onNavigate("suppressions"),
      },
      {
        id: "webhooks",
        label: "Webhooks",
        group: "Navigate",
        keywords: "svix hmac events notifications",
        icon: <Webhook size={15} />,
        run: () => onNavigate("webhooks"),
      },
      {
        id: "logs",
        label: "API Logs",
        group: "Navigate",
        keywords: "http debug request response json",
        icon: <ScrollText size={15} />,
        run: () => onNavigate("logs"),
      },
      {
        id: "metrics",
        label: "Deliverability Metrics",
        group: "Navigate",
        keywords: "analytics charts bounce rate opens clicks",
        icon: <BarChart3 size={15} />,
        run: () => onNavigate("metrics"),
      },
      {
        id: "settings",
        label: "Workspace Settings",
        group: "Navigate",
        keywords: "profile team password sdk",
        icon: <Settings size={15} />,
        run: () => onNavigate("settings"),
      },
      {
        id: "toggle-theme",
        label: theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme",
        group: "Actions",
        keywords: "theme dark light mode appearance",
        icon: theme === "dark" ? <Sun size={15} /> : <Moon size={15} />,
        run: () => toggleTheme(),
      },
      {
        id: "product-tour",
        label: "Start Interactive Product Tour",
        group: "Actions",
        keywords: "walkthrough tutorial onboarding help",
        icon: <Compass size={15} />,
        run: () => onStartTour(),
      },
      {
        id: "domains-beta",
        label: "Open Domain Store (Beta) — Search & Register",
        group: "Actions",
        keywords: "buy register domain reseller dna beta search cart",
        icon: <ExternalLink size={15} />,
        run: () => {
          window.location.href = "/domains-beta";
        },
      },
      {
        id: "customer-domains-dashboard",
        label: "Open My Registered Domains Dashboard (Beta)",
        group: "Actions",
        keywords: "nameservers whois privacy auto renew registered domains",
        icon: <ExternalLink size={15} />,
        run: () => {
          window.location.href = "/dashboard";
        },
      },
      {
        id: "admin-pricing",
        label: "Open Admin TLD Pricing Panel (Beta)",
        group: "Actions",
        keywords: "admin tld wholesale markup retail pricing",
        icon: <ExternalLink size={15} />,
        run: () => {
          window.location.href = "/admin";
        },
      },
      {
        id: "api-docs",
        label: "Open API Documentation & SDK Guide",
        group: "Actions",
        keywords: "docs api reference curl sdk webhooks smtp",
        icon: <ExternalLink size={15} />,
        run: () => {
          window.location.href = "/docs";
        },
      },
      {
        id: "dns-checker",
        label: "Open Email DNS Readiness Checker",
        group: "Actions",
        keywords: "tool spf dkim dmarc check",
        icon: <ExternalLink size={15} />,
        run: () => {
          window.location.href = "/tools/email-dns-checker";
        },
      },
    ],
    [onNavigate, onStartTour, theme, toggleTheme]
  );

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) => it.label.toLowerCase().includes(q) || it.keywords.toLowerCase().includes(q)
    );
  }, [items, queryText]);

  useEffect(() => {
    if (open) {
      setQueryText("");
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].run();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="rs-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rs-modal" style={{ maxWidth: 540 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 16px",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <Search size={16} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => {
              setQueryText(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to a page or run an action…"
            style={{
              flex: 1,
              border: "none",
              outline: "none",
              background: "transparent",
              fontSize: 14,
              color: "var(--text-primary)",
            }}
          />
          <span className="rs-kbd">ESC</span>
        </div>

        <div style={{ padding: 8, maxHeight: 380, overflowY: "auto" }}>
          {filtered.length === 0 ? (
            <div style={{ padding: "28px 12px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
              No matching commands.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className="rs-cmd-item"
                data-active={idx === activeIndex}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  item.run();
                  onClose();
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                  <span style={{ color: "var(--text-secondary)", display: "inline-flex" }}>{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{item.group}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
