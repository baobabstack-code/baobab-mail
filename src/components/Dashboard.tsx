"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  ExternalLink,
  FileCode2,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  Menu,
  Radio,
  ScrollText,
  Settings,
  Users,
  Webhook,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { site } from "@/config/site";
import BrandLogo from "./ui/BrandLogo";
import { Badge, Button, Drawer } from "./ui/primitives";
import DomainsTab, { type ProviderInfo } from "./DomainsTab";
import ApiKeysTab from "./ApiKeysTab";
import EmailLogsTab from "./EmailLogsTab";
import BroadcastsTab from "./dashboard/BroadcastsTab";
import TemplatesTab from "./dashboard/TemplatesTab";
import AudiencesTab from "./dashboard/AudiencesTab";
import ApiLogsTab from "./dashboard/ApiLogsTab";
import MetricsTab from "./dashboard/MetricsTab";
import WebhooksTab from "./dashboard/WebhooksTab";
import SettingsTab from "./dashboard/SettingsTab";

type NavKey =
  | "emails"
  | "broadcasts"
  | "templates"
  | "audiences"
  | "domains"
  | "logs"
  | "metrics"
  | "webhooks"
  | "apikeys"
  | "settings";

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ReactNode; group?: string }> = [
  { key: "emails", label: "Emails", icon: <Mail size={16} />, group: "Messaging" },
  { key: "broadcasts", label: "Broadcasts", icon: <Radio size={16} /> },
  { key: "templates", label: "Templates", icon: <FileCode2 size={16} /> },
  { key: "audiences", label: "Audiences", icon: <Users size={16} /> },
  { key: "domains", label: "Domains", icon: <Globe size={16} />, group: "Platform" },
  { key: "logs", label: "Logs", icon: <ScrollText size={16} /> },
  { key: "metrics", label: "Metrics", icon: <BarChart3 size={16} /> },
  { key: "webhooks", label: "Webhooks", icon: <Webhook size={16} /> },
  { key: "apikeys", label: "API Keys", icon: <KeyRound size={16} /> },
  { key: "settings", label: "Settings", icon: <Settings size={16} /> },
];

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [active, setActive] = useState<NavKey>("emails");
  const [provider, setProvider] = useState<ProviderInfo | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    api
      .getProvider()
      .then((r) => setProvider(r.data))
      .catch(() => setProvider(null));
  }, []);

  const currentNav = NAV_ITEMS.find((n) => n.key === active);

  const renderNav = (onSelect?: () => void) => (
    <>
      <div className="rs-sidebar-head">
        <BrandLogo href="/" />
      </div>

      <nav className="rs-sidebar-nav" aria-label="Dashboard navigation">
        {NAV_ITEMS.map((item) => (
          <div key={item.key}>
            {item.group ? <div className="rs-nav-group-label">{item.group}</div> : null}
            <button
              type="button"
              className="rs-nav-item"
              aria-current={active === item.key ? "page" : undefined}
              onClick={() => {
                setActive(item.key);
                onSelect?.();
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          </div>
        ))}
      </nav>

      <div className="rs-sidebar-foot">
        {provider ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "6px 8px",
              borderRadius: 8,
              background: "rgba(255,255,255,0.03)",
              border: "1px solid var(--border-subtle)",
              fontSize: 12,
            }}
          >
            <span style={{ color: "var(--text-muted)" }}>Provider</span>
            <Badge tone="success" dot>
              {provider.label}
            </Badge>
          </div>
        ) : null}

        <Link
          href="/tools/email-dns-checker"
          className="rs-nav-item"
          style={{ textDecoration: "none", fontSize: 12.5 }}
        >
          <ExternalLink size={14} />
          <span>DNS Readiness Checker</span>
        </Link>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "8px 8px 4px",
            borderTop: "1px solid var(--border-subtle)",
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 500,
                color: "var(--text-primary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user?.name || "Workspace"}
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: "var(--text-muted)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user?.email}
            </div>
          </div>
          <Button variant="ghost" size="sm" iconOnly aria-label="Sign out" onClick={logout} title="Sign out">
            <LogOut size={15} />
          </Button>
        </div>
      </div>
    </>
  );

  return (
    <div className="rs-dash">
      {/* Desktop Persistent Sidebar */}
      <aside className="rs-sidebar">{renderNav()}</aside>

      {/* Mobile Sidebar Drawer */}
      <Drawer open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title={site.name} size="sm">
        <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
          {renderNav(() => setMobileNavOpen(false))}
        </div>
      </Drawer>

      {/* Main Content Area */}
      <div className="rs-dash-main">
        <header className="rs-dash-topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              className="rs-mobile-only"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={18} />
            </Button>
            <span style={{ fontSize: 13.5, fontWeight: 500, color: "var(--text-secondary)" }}>
              {currentNav?.label}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Link
              href="/pricing"
              className="rs-btn rs-btn-ghost rs-btn-sm"
              style={{ textDecoration: "none" }}
            >
              Pricing
            </Link>
            <Button variant="ghost" size="sm" onClick={logout}>
              <LogOut size={14} /> Sign out
            </Button>
          </div>
        </header>

        <main className="rs-dash-content">
          {active === "emails" && <EmailLogsTab />}
          {active === "broadcasts" && <BroadcastsTab />}
          {active === "templates" && <TemplatesTab />}
          {active === "audiences" && <AudiencesTab />}
          {active === "domains" && <DomainsTab provider={provider} />}
          {active === "logs" && <ApiLogsTab />}
          {active === "metrics" && <MetricsTab />}
          {active === "webhooks" && <WebhooksTab />}
          {active === "apikeys" && <ApiKeysTab />}
          {active === "settings" && <SettingsTab provider={provider} />}
        </main>
      </div>
    </div>
  );
}
