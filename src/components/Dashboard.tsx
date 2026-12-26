"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Bell,
  ChevronUp,
  Compass,
  CreditCard,
  ExternalLink,
  FileCode2,
  GitBranch,
  Globe,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Radio,
  ScrollText,
  Search,
  Settings,
  Shield,
  ShieldBan,
  ShoppingCart,
  Users,
  Webhook,
  Wrench,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTour } from "@/contexts/TourContext";
import { LATEST_SHIPPED_RELEASE_ID, getUnreadReleaseCount } from "@/data/releases";
import { api } from "@/lib/api";
import { readDomainCart, subscribeDomainCart } from "@/lib/domain-cart";
import { site } from "@/config/site";
import BrandLogo from "./ui/BrandLogo";
import ThemeToggle from "./ui/ThemeToggle";
import { Badge, Button, Drawer, Tooltip } from "./ui/primitives";
import DomainsTab, { type ProviderInfo } from "./DomainsTab";
import ApiKeysTab from "./ApiKeysTab";
import EmailLogsTab from "./EmailLogsTab";
import OverviewTab from "./dashboard/OverviewTab";
import InboxesTab from "./dashboard/InboxesTab";
import BroadcastsTab from "./dashboard/BroadcastsTab";
import AutomationsTab from "./dashboard/AutomationsTab";
import TemplatesTab from "./dashboard/TemplatesTab";
import AudiencesTab from "./dashboard/AudiencesTab";
import SuppressionsTab from "./dashboard/SuppressionsTab";
import ApiLogsTab from "./dashboard/ApiLogsTab";
import MetricsTab from "./dashboard/MetricsTab";
import WebhooksTab from "./dashboard/WebhooksTab";
import SettingsTab, { type SettingsSection } from "./dashboard/SettingsTab";
import ProductTour, { PRODUCT_TOUR_STEPS } from "./dashboard/ProductTour";
import WhatsNewDrawer from "./dashboard/WhatsNewDrawer";
import CommandPalette from "./dashboard/CommandPalette";
import PesepayCheckoutModal from "./payments/PesepayCheckoutModal";
import { PENDING_UPGRADE_PLAN_KEY } from "./LoginPageClient";

type NavKey =
  | "overview"
  | "emails"
  | "inboxes"
  | "broadcasts"
  | "automations"
  | "templates"
  | "audiences"
  | "domains"
  | "suppressions"
  | "logs"
  | "metrics"
  | "webhooks"
  | "apikeys"
  | "settings";

const TOUR_STORAGE_KEY = "baobab-product-tour-seen";

const NAV_ITEMS: Array<{
  key: NavKey;
  label: string;
  tip: string;
  icon: React.ReactNode;
  group?: string;
}> = [
  {
    key: "overview",
    label: "Dashboard",
    tip: "Live KPIs, delivery trends, unread inbox mail, and domain health",
    icon: <LayoutDashboard size={16} />,
    group: "Overview",
  },
  {
    key: "emails",
    label: "Emails",
    tip: "Send, schedule, and inspect transactional emails",
    icon: <Mail size={16} />,
    group: "Messaging",
  },
  {
    key: "inboxes",
    label: "Inboxes",
    tip: "Receive, forward, and reply on custom domain mailboxes",
    icon: <Inbox size={16} />,
  },
  {
    key: "broadcasts",
    label: "Campaigns",
    tip: "Design, schedule, A/B test & track email campaigns",
    icon: <Radio size={16} />,
  },
  {
    key: "automations",
    label: "Automations",
    tip: "Event-triggered drip sequences, wait delays & conditions",
    icon: <GitBranch size={16} />,
  },
  {
    key: "templates",
    label: "Templates",
    tip: "Reusable HTML email templates with {{variables}}",
    icon: <FileCode2 size={16} />,
  },
  {
    key: "audiences",
    label: "Audiences",
    tip: "Subscriber lists & CSV import/export",
    icon: <Users size={16} />,
  },
  {
    key: "domains",
    label: "Domains",
    tip: "SPF/DKIM/DMARC DNS, Brand Kits, tracking, TLS & SMTP",
    icon: <Globe size={16} />,
    group: "Platform",
  },
  {
    key: "suppressions",
    label: "Suppressions",
    tip: "Auto-blocked hard bounces & complaints",
    icon: <ShieldBan size={16} />,
  },
  {
    key: "logs",
    label: "Logs",
    tip: "Full HTTP API request/response inspector",
    icon: <ScrollText size={16} />,
  },
  {
    key: "metrics",
    label: "Metrics",
    tip: "Deliverability, bounce rate & engagement charts",
    icon: <BarChart3 size={16} />,
  },
  {
    key: "webhooks",
    label: "Webhooks",
    tip: "Signed real-time event notifications",
    icon: <Webhook size={16} />,
  },
  {
    key: "apikeys",
    label: "API Keys",
    tip: "Manage Full access & Sending access tokens",
    icon: <KeyRound size={16} />,
  },
  {
    key: "settings",
    label: "Settings",
    tip: "Profile, Getting Started guide, billing, SDK endpoint, team & security",
    icon: <Settings size={16} />,
  },
];

export default function Dashboard() {
  const { user, logout, refreshUser } = useAuth();
  const tour = useTour();
  const [active, setActive] = useState<NavKey>("overview");
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("general");
  const [pendingTemplateId, setPendingTemplateId] = useState<string | null>(null);
  const [provider, setProvider] = useState<ProviderInfo | null>(null);
  const [usage, setUsage] = useState<{
    planId: string;
    planName: string;
    emailsThisMonth: number;
    monthlyLimit: number | null;
    monthlyPercent: number;
  } | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [impersonatingEmail, setImpersonatingEmail] = useState<string | null>(null);

  // Command palette, What's New drawer, Tools menu, quick Upgrade checkout & fallback local tour
  const [cmdOpen, setCmdOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [unreadReleases, setUnreadReleases] = useState(0);
  const [unreadSnapshot, setUnreadSnapshot] = useState(0);
  const [domainCartCount, setDomainCartCount] = useState(0);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);

  useEffect(() => {
    setDomainCartCount(readDomainCart().length);
    return subscribeDomainCart((items) => setDomainCartCount(items.length));
  }, []);
  const [upgradePlan, setUpgradePlan] = useState<{
    id: "pro" | "scale";
    name: string;
    price: number;
  } | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);

  const openUpgradeCheckout = useCallback((planId: "pro" | "scale") => {
    const fallbackPrice = planId === "scale" ? 49 : 15;
    const planName = planId === "scale" ? "Scale" : "Pro";
    setUpgradePlan({ id: planId, name: planName, price: fallbackPrice });
    if (typeof fetch !== "function") return;
    fetch("/api/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const livePrice = json?.data?.plans?.[planId]?.priceMonthly;
        if (typeof livePrice === "number" && livePrice > 0) {
          setUpgradePlan((curr) => (curr && curr.id === planId ? { ...curr, price: livePrice } : curr));
        }
      })
      .catch(() => {});
  }, []);

  const refreshUsage = useCallback(() => {
    api
      .getBilling?.()
      ?.then((r) => {
        const u = r?.data?.usage;
        if (u?.plan) {
          setUsage({
            planId: String(u.plan.id || "").toLowerCase(),
            planName: u.plan.name,
            emailsThisMonth: u.emailsThisMonth ?? 0,
            monthlyLimit: u.plan.monthlyEmailLimit ?? null,
            monthlyPercent: u.monthlyPercent ?? 0,
          });
        }
      })
      .catch(() => setUsage(null));
  }, []);

  // Hydrate initial ?tab=, ?upgrade=, impersonation state, and What's New unread count
  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const tabParam = sp.get("tab");
      if (tabParam && NAV_ITEMS.some((n) => n.key === tabParam)) {
        setActive(tabParam as NavKey);
      }

      const upgradeParam = (sp.get("upgrade") || "").toLowerCase();
      let pendingPlan: "pro" | "scale" | null =
        upgradeParam === "pro" || upgradeParam === "scale" ? upgradeParam : null;
      if (!pendingPlan) {
        try {
          const stored = (window.sessionStorage.getItem(PENDING_UPGRADE_PLAN_KEY) || "").toLowerCase();
          if (stored === "pro" || stored === "scale") pendingPlan = stored;
        } catch {
          // Ignore storage errors
        }
      }
      if (pendingPlan) {
        try {
          window.sessionStorage.removeItem(PENDING_UPGRADE_PLAN_KEY);
        } catch {
          // Ignore storage errors
        }
        if (sp.has("upgrade")) {
          const url = new URL(window.location.href);
          url.searchParams.delete("upgrade");
          window.history.replaceState({}, "", `${url.pathname}${url.search}`);
        }
        openUpgradeCheckout(pendingPlan);
      }

      const savedAdminToken = window.sessionStorage.getItem("baobab_superadmin_token");
      const impEmail = window.sessionStorage.getItem("baobab_impersonating_email");
      if (savedAdminToken && impEmail) {
        setImpersonatingEmail(impEmail);
      }

      try {
        const lastSeen = window.localStorage.getItem("baobab-whats-new-seen-id");
        setUnreadReleases(getUnreadReleaseCount(lastSeen));
      } catch {
        setUnreadReleases(0);
      }

      const onPopState = () => {
        const nextTab = new URLSearchParams(window.location.search).get("tab");
        if (nextTab && NAV_ITEMS.some((n) => n.key === nextTab)) {
          setActive(nextTab as NavKey);
        } else if (!nextTab) {
          setActive("overview");
        }
      };
      window.addEventListener("popstate", onPopState);
      return () => window.removeEventListener("popstate", onPopState);
    }
  }, [openUpgradeCheckout]);

  const openWhatsNew = useCallback(() => {
    setUnreadSnapshot(unreadReleases);
    setWhatsNewOpen(true);
    setUnreadReleases(0);
    try {
      if (LATEST_SHIPPED_RELEASE_ID) {
        window.localStorage.setItem("baobab-whats-new-seen-id", LATEST_SHIPPED_RELEASE_ID);
      }
    } catch {
      // Ignore storage errors
    }
  }, [unreadReleases]);

  const exitImpersonation = useCallback(async () => {
    if (typeof window === "undefined") return;
    const savedAdminToken = window.sessionStorage.getItem("baobab_superadmin_token");
    if (savedAdminToken) {
      window.localStorage.setItem("auth_token", savedAdminToken);
    }
    window.sessionStorage.removeItem("baobab_superadmin_token");
    window.sessionStorage.removeItem("baobab_impersonating_email");
    setImpersonatingEmail(null);
    await refreshUser?.();
    window.location.assign("/admin");
  }, [refreshUser]);

  useEffect(() => {
    api
      .getProvider()
      .then((r) => setProvider(r.data))
      .catch(() => setProvider(null));
    refreshUsage();

    // Reconcile return from Pesepay 3-D Secure / Mastercard / Zimswitch bank redirect
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const refNum = sp.get("referenceNumber");
      if (refNum) {
        const token = window.localStorage.getItem("auth_token") || "";
        fetch(`/api/payments/pesepay/status?referenceNumber=${encodeURIComponent(refNum)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => {
            if (json?.data?.fulfilled || json?.data?.status === "SUCCESS") {
              setSettingsSection("billing");
              setActive("settings");
              refreshUsage();
            }
          })
          .catch(() => {})
          .finally(() => {
            window.history.replaceState({}, "", "/?tab=settings");
          });
      }
    }
  }, [refreshUsage]);

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const syncTabUrl = useCallback((nextKey: NavKey) => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      if (url.pathname === "/") {
        url.searchParams.set("tab", nextKey);
        window.history.replaceState({}, "", `${url.pathname}${url.search}`);
      }
    } catch {
      // Ignore history API errors in restricted environments
    }
  }, []);

  const navigateTo = useCallback(
    (tab: string, subSection?: string) => {
      if (tab === "quickstart") {
        setSettingsSection("quickstart");
        setActive("settings");
        syncTabUrl("settings");
        return;
      }
      if (tab === "settings" && subSection) {
        setSettingsSection(subSection as SettingsSection);
        setActive("settings");
        syncTabUrl("settings");
        return;
      }
      const valid = NAV_ITEMS.find((n) => n.key === tab);
      if (valid) {
        setActive(valid.key);
        syncTabUrl(valid.key);
      }
    },
    [syncTabUrl]
  );

  // Register tab navigator with global routing-aware TourContext
  useEffect(() => {
    tour.registerTabNavigator((tab) => navigateTo(tab));
    return () => tour.registerTabNavigator(null);
  }, [tour, navigateTo]);

  const handleUseTemplate = useCallback(
    (templateId: string, target: "inboxes" | "emails" = "inboxes") => {
      setPendingTemplateId(templateId);
      setActive(target);
      syncTabUrl(target);
    },
    [syncTabUrl]
  );

  const startTour = useCallback(() => {
    if (tour.hasProvider) {
      tour.startTour("onboarding");
      return;
    }
    setTourStep(0);
    setTourOpen(true);
    const firstTab = PRODUCT_TOUR_STEPS[0].tab;
    navigateTo(firstTab === "quickstart" ? "overview" : firstTab);
  }, [tour, navigateTo]);

  const handleTourStep = useCallback(
    (nextIndex: number) => {
      setTourStep(nextIndex);
      const step = PRODUCT_TOUR_STEPS[nextIndex];
      if (step) navigateTo(step.tab === "quickstart" ? "overview" : step.tab);
    },
    [navigateTo]
  );

  const closeTour = useCallback(() => {
    setTourOpen(false);
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors
    }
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
              data-tour={`nav-${item.key}`}
              title={item.tip}
              aria-current={active === item.key ? "page" : undefined}
              onClick={() => {
                setActive(item.key);
                syncTabUrl(item.key);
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
        {usage ? (
          <button
            type="button"
            onClick={() => {
              setActive("settings");
              onSelect?.();
            }}
            title="View plan & usage details in Settings → Billing & Usage"
            style={{
              width: "100%",
              textAlign: "left",
              padding: "8px 10px",
              borderRadius: 8,
              background: "var(--bg-subtle)",
              border: "1px solid var(--border-subtle)",
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              gap: 5,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5 }}>
              <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{usage.planName} Plan</span>
              <span style={{ color: "var(--text-muted)" }}>
                {usage.emailsThisMonth.toLocaleString()}
                {usage.monthlyLimit !== null ? ` / ${usage.monthlyLimit.toLocaleString()}` : " sent"}
              </span>
            </div>
            {usage.monthlyLimit !== null ? (
              <div
                style={{
                  height: 5,
                  borderRadius: 999,
                  background: "var(--bg-surface)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, usage.monthlyPercent)}%`,
                    background:
                      usage.monthlyPercent >= 90
                        ? "var(--accent-rose)"
                        : usage.monthlyPercent >= 75
                        ? "var(--accent-amber)"
                        : "var(--accent)",
                    borderRadius: 999,
                  }}
                />
              </div>
            ) : null}
          </button>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "6px 8px",
              borderRadius: 8,
              background: "var(--bg-subtle)",
              border: "1px solid var(--border-subtle)",
              fontSize: 12,
            }}
          >
            <span style={{ color: "var(--text-muted)" }}>API Status</span>
            <Badge tone="success" dot>
              Operational
            </Badge>
          </div>
        )}

        {usage && (usage.planId === "free" || (usage.planId === "pro" && usage.monthlyPercent >= 80)) ? (
          <Button
            variant={usage.monthlyPercent >= 80 ? "primary" : "secondary"}
            size="sm"
            style={{ width: "100%", justifyContent: "center", fontSize: 12 }}
            onClick={() => {
              openUpgradeCheckout(usage.planId === "pro" ? "scale" : "pro");
              onSelect?.();
            }}
          >
            <CreditCard size={13} />
            {usage.planId === "pro"
              ? "Upgrade to Scale"
              : usage.monthlyPercent >= 80
              ? `Upgrade to Pro (${usage.monthlyPercent}% used)`
              : "Upgrade to Pro"}
          </Button>
        ) : null}

        <button
          type="button"
          className="rs-nav-item"
          data-tour="sidebar-whats-new"
          style={{ fontSize: 12.5, justifyContent: "space-between" }}
          onClick={() => {
            openWhatsNew();
            onSelect?.();
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Bell size={14} style={{ color: "var(--text-secondary)" }} />
            <span>What&apos;s New</span>
          </span>
          {unreadReleases > 0 ? (
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                padding: "1px 6px",
                borderRadius: 999,
                background: "var(--accent-emerald, #10b981)",
                color: "#ffffff",
                lineHeight: 1.4,
              }}
              aria-label={`${unreadReleases} unread updates`}
            >
              {unreadReleases}
            </span>
          ) : null}
        </button>

        <div style={{ position: "relative" }}>
          <button
            type="button"
            className="rs-nav-item"
            aria-expanded={toolsMenuOpen}
            style={{ fontSize: 12.5, justifyContent: "space-between", width: "100%" }}
            onClick={() => setToolsMenuOpen((o) => !o)}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Wrench size={14} />
              <span>Tools &amp; Resources</span>
            </span>
            <ChevronUp
              size={13}
              style={{
                color: "var(--text-muted)",
                transform: toolsMenuOpen ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 150ms ease",
              }}
            />
          </button>

          {toolsMenuOpen ? (
            <div
              role="menu"
              style={{
                marginTop: 4,
                padding: 5,
                borderRadius: 10,
                background: "var(--bg-subtle)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <button
                type="button"
                role="menuitem"
                className="rs-nav-item"
                style={{ fontSize: 12, padding: "6px 8px" }}
                onClick={() => {
                  setToolsMenuOpen(false);
                  startTour();
                  onSelect?.();
                }}
              >
                <Compass size={13} />
                <span>Product Tour</span>
              </button>
              <Link
                href="/domains"
                role="menuitem"
                className="rs-nav-item"
                style={{ textDecoration: "none", fontSize: 12, padding: "6px 8px" }}
                onClick={() => setToolsMenuOpen(false)}
              >
                <Globe size={13} />
                <span>Domain Store</span>
              </Link>
              <Link
                href="/dashboard"
                role="menuitem"
                className="rs-nav-item"
                style={{ textDecoration: "none", fontSize: 12, padding: "6px 8px" }}
                onClick={() => setToolsMenuOpen(false)}
              >
                <ExternalLink size={13} />
                <span>My Domains</span>
              </Link>
              <Link
                href="/docs"
                role="menuitem"
                className="rs-nav-item"
                style={{ textDecoration: "none", fontSize: 12, padding: "6px 8px" }}
                onClick={() => setToolsMenuOpen(false)}
              >
                <FileCode2 size={13} />
                <span>API Docs</span>
              </Link>
              <Link
                href="/tools/email-dns-checker"
                role="menuitem"
                className="rs-nav-item"
                style={{ textDecoration: "none", fontSize: 12, padding: "6px 8px" }}
                onClick={() => setToolsMenuOpen(false)}
              >
                <Search size={13} />
                <span>DNS Checker</span>
              </Link>
              {user?.is_super_admin || user?.is_admin ? (
                <Link
                  href="/admin"
                  role="menuitem"
                  className="rs-nav-item"
                  style={{
                    textDecoration: "none",
                    fontSize: 12,
                    padding: "6px 8px",
                    color: "var(--accent-emerald, #10b981)",
                    fontWeight: 600,
                  }}
                  onClick={() => setToolsMenuOpen(false)}
                >
                  <Shield size={13} />
                  <span>Super Admin Portal</span>
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
            padding: "8px 6px 4px",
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
          <div style={{ display: "inline-flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
            {user?.is_super_admin || user?.is_admin ? (
              <Tooltip content="Super Admin Portal">
                <Link
                  href="/admin"
                  aria-label="Super Admin Portal"
                  className="rs-btn rs-btn-ghost rs-btn-sm"
                  style={{ padding: "5px 6px", color: "var(--accent-emerald, #10b981)" }}
                >
                  <Shield size={15} />
                </Link>
              </Tooltip>
            ) : null}
            <Tooltip content="Sign out">
              <Button variant="ghost" size="sm" iconOnly aria-label="Sign out" onClick={logout}>
                <LogOut size={15} />
              </Button>
            </Tooltip>
          </div>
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
        {impersonatingEmail ? (
          <div
            role="status"
            style={{
              background: "#991b1b",
              color: "#ffffff",
              padding: "9px 18px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
              fontSize: 13,
            }}
          >
            <div>
              <strong>Super Admin Impersonation Active:</strong> Viewing workspace as{" "}
              <code style={{ background: "rgba(255,255,255,0.16)", padding: "2px 6px", borderRadius: 4 }}>
                {impersonatingEmail}
              </code>
            </div>
            <button
              type="button"
              onClick={exitImpersonation}
              style={{
                background: "#ffffff",
                color: "#991b1b",
                border: "none",
                borderRadius: 7,
                padding: "5px 12px",
                fontWeight: 600,
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              Return to Super Admin
            </button>
          </div>
        ) : null}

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

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {domainCartCount > 0 ? (
              <Link
                href="/domains?checkout=1"
                className="rs-btn rs-btn-secondary rs-btn-sm"
                style={{ textDecoration: "none" }}
                aria-label="Open domain cart checkout"
              >
                <ShoppingCart size={13} />
                <span>Cart ({domainCartCount})</span>
              </Link>
            ) : null}
            <Tooltip content="Quick jump & actions (Ctrl+K / ⌘K)" position="bottom">
              <Button variant="secondary" size="sm" data-tour="topbar-cmd" onClick={() => setCmdOpen(true)}>
                <Search size={13} />
                <span>Quick jump</span>
                <span className="rs-kbd">⌘K</span>
              </Button>
            </Tooltip>

            <Tooltip content="Take a 60-second interactive walkthrough" position="bottom">
              <Button variant="ghost" size="sm" data-tour="topbar-tour" onClick={startTour}>
                <Compass size={14} /> Tour
              </Button>
            </Tooltip>

            <ThemeToggle />

            <Tooltip content="REST API reference, Node/Python SDKs & interactive Send Playground" position="bottom">
              <Link
                href="/docs"
                className="rs-btn rs-btn-ghost rs-btn-sm"
                style={{ textDecoration: "none" }}
              >
                Docs
              </Link>
            </Tooltip>

            <Tooltip content="Compare Free, Pro, Scale & Enterprise email and domain plans" position="bottom">
              <Link
                href="/pricing"
                className="rs-btn rs-btn-ghost rs-btn-sm"
                style={{ textDecoration: "none" }}
              >
                Pricing
              </Link>
            </Tooltip>

            <Tooltip content="Sign out of your Baobab Mail workspace" position="bottom">
              <Button variant="ghost" size="sm" onClick={logout}>
                <LogOut size={14} /> Sign out
              </Button>
            </Tooltip>
          </div>
        </header>

        <main className="rs-dash-content">
          {active === "overview" && <OverviewTab onNavigate={navigateTo} />}
          {active === "emails" && (
            <EmailLogsTab
              initialTemplateId={pendingTemplateId}
              onConsumedInitialTemplate={() => setPendingTemplateId(null)}
            />
          )}
          {active === "inboxes" && (
            <InboxesTab
              onNavigate={navigateTo}
              initialTemplateId={pendingTemplateId}
              onConsumedInitialTemplate={() => setPendingTemplateId(null)}
            />
          )}
          {active === "broadcasts" && <BroadcastsTab />}
          {active === "automations" && <AutomationsTab />}
          {active === "templates" && <TemplatesTab onUseTemplate={handleUseTemplate} />}
          {active === "audiences" && <AudiencesTab />}
          {active === "domains" && <DomainsTab provider={provider} />}
          {active === "suppressions" && <SuppressionsTab />}
          {active === "logs" && <ApiLogsTab />}
          {active === "metrics" && <MetricsTab />}
          {active === "webhooks" && <WebhooksTab />}
          {active === "apikeys" && <ApiKeysTab />}
          {active === "settings" && (
            <SettingsTab
              provider={provider}
              initialSection={settingsSection}
              onNavigate={navigateTo}
              onStartTour={startTour}
            />
          )}
        </main>
      </div>

      {/* Fallback Product Tour for standalone renders without global TourProvider */}
      {!tour.hasProvider ? (
        <ProductTour
          open={tourOpen}
          stepIndex={tourStep}
          onStepChange={handleTourStep}
          onClose={closeTour}
        />
      ) : null}

      {/* What's New & Roadmap Drawer */}
      <WhatsNewDrawer
        open={whatsNewOpen}
        onClose={() => setWhatsNewOpen(false)}
        unreadCountBeforeOpen={unreadSnapshot}
      />

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onNavigate={navigateTo}
        onStartTour={startTour}
      />

      {/* Immediate In-App Plan Upgrade Checkout */}
      <PesepayCheckoutModal
        open={Boolean(upgradePlan)}
        onClose={() => setUpgradePlan(null)}
        title={upgradePlan ? `Upgrade to ${site.name} ${upgradePlan.name}` : "Upgrade Plan"}
        amountUsd={upgradePlan?.price ?? 15}
        purpose="plan_upgrade"
        plan={upgradePlan?.id}
        onSuccess={() => {
          setUpgradePlan(null);
          refreshUsage();
        }}
      />
    </div>
  );
}
