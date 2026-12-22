"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Globe,
  History,
  Inbox,
  KeyRound,
  LogOut,
  Mail,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  Trash2,
  UserCheck,
  Users,
  Wrench,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import BrandLogo from "../ui/BrandLogo";
import ThemeToggle from "../ui/ThemeToggle";
import ViewToggle, { useViewMode } from "../ui/ViewToggle";
import { PanelCard } from "../ui/Layout";
import { Alert, Badge, Button, Drawer, Field, Modal, Spinner } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";
import AdminPricingPanel from "../reseller/AdminPricingPanel";
import TroubleshootingTab from "./TroubleshootingTab";
import UserDiagnosticsDrawer from "./UserDiagnosticsDrawer";

type AdminTab = "overview" | "users" | "troubleshoot" | "roles" | "settings" | "payments" | "pricing" | "audit";

interface AdminOverviewData {
  actor: {
    userId: string;
    email: string;
    name: string;
    isOwnerSuperAdmin: boolean;
    permissions: string[];
  };
  stats: {
    total_users: number;
    verified_users: number;
    paid_users: number;
    new_users_7d: number;
    total_domains: number;
    verified_domains: number;
    total_inboxes: number;
    emails_30d: number;
    delivered_30d: number;
    bounced_30d: number;
    total_campaigns: number;
    total_transactions: number;
    successful_transactions: number;
    total_revenue_usd: string;
  };
  recentUsers: Array<{
    id: string;
    email: string;
    name?: string | null;
    plan: string;
    email_verified: boolean;
    created_at: string;
  }>;
  recentPayments: Array<{
    id: string;
    reference_number: string;
    purpose: string;
    target_plan?: string | null;
    amount: string;
    currency: string;
    status: string;
    payment_mode: string;
    created_at: string;
    user_email?: string | null;
  }>;
}

interface AdminUserRow {
  id: string;
  email: string;
  name?: string | null;
  plan: "free" | "pro" | "scale" | "enterprise";
  email_verified: boolean;
  is_admin: boolean;
  custom_monthly_limit?: number | null;
  is_suspended?: boolean;
  created_at: string;
  domain_count: number;
  inbox_count: number;
  emails_30d: number;
  roles: Array<{ id: string; name: string }>;
}

interface AdminRoleRow {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  is_system: boolean;
  member_count: number;
}

interface PermissionDef {
  key: string;
  label: string;
  description: string;
}

interface PlatformSettings {
  signups_enabled: boolean;
  block_disposable_signups: boolean;
  maintenance_mode: boolean;
  maintenance_banner: string;
  pesepay_enabled: boolean;
  github_oauth_enabled: boolean;
  google_oauth_enabled: boolean;
  free_monthly_limit: number;
  free_daily_limit: number;
  free_domain_limit: number;
  free_inbox_limit: number;
  free_contact_limit: number;
  pro_price_usd: number;
  pro_monthly_limit: number;
  pro_domain_limit: number;
  pro_inbox_limit: number;
  pro_contact_limit: number;
  scale_price_usd: number;
  scale_monthly_limit: number;
  scale_contact_limit: number;
  pass_fees_to_customer: boolean;
  pesepay_customer_pays_fee: boolean;
  bank_fee_percent: number;
  bank_fee_flat_usd: number;
  bank_fee_label: string;
  tax_rate_percent: number;
  tax_label: string;
}

interface AuditLogRow {
  id: string;
  actor_email: string;
  action: string;
  target_type?: string | null;
  target_id?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}

function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? window.localStorage.getItem("auth_token") || "" : "";
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export default function SuperAdminPortal() {
  const { user, loading: authLoading, refreshUser, logout } = useAuth();
  const router = useRouter();
  const notify = useNotify();

  const [tab, setTab] = useState<AdminTab>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [usersView, setUsersView] = useViewMode("admin-users");
  const [rolesView, setRolesView] = useViewMode("admin-roles");
  const [paymentsView, setPaymentsView] = useViewMode("admin-payments");
  const [auditView, setAuditView] = useViewMode("admin-audit");
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [userPlanFilter, setUserPlanFilter] = useState<"all" | AdminUserRow["plan"]>("all");
  const [inspectUserId, setInspectUserId] = useState<string | null>(null);
  const [roles, setRoles] = useState<AdminRoleRow[]>([]);
  const [permissions, setPermissions] = useState<PermissionDef[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  // Role modal state
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<AdminRoleRow | null>(null);
  const [roleForm, setRoleForm] = useState<{ name: string; description: string; permissions: string[] }>({
    name: "",
    description: "",
    permissions: [],
  });
  const [savingRole, setSavingRole] = useState(false);

  // User role assignment modal
  const [assignUser, setAssignUser] = useState<AdminUserRow | null>(null);
  const [assignRoleIds, setAssignRoleIds] = useState<string[]>([]);
  const [savingUser, setSavingUser] = useState(false);

  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setForbidden(false);
    try {
      const ovRes = await fetch("/api/admin/overview", { headers: authHeaders() });
      if (ovRes.status === 401) {
        router.replace("/login?next=/admin");
        return;
      }
      if (ovRes.status === 403) {
        setForbidden(true);
        setLoading(false);
        return;
      }
      const ovJson = await ovRes.json();
      if (!ovRes.ok) throw new Error(ovJson?.error || "Failed to load Super Admin portal");
      setOverview(ovJson.data);

      const [uRes, rRes, sRes, aRes] = await Promise.all([
        fetch("/api/admin/users", { headers: authHeaders() }).then((r) => (r.ok ? r.json() : { data: [] })),
        fetch("/api/admin/roles", { headers: authHeaders() }).then((r) => (r.ok ? r.json() : { data: { roles: [], availablePermissions: [] } })),
        fetch("/api/admin/settings", { headers: authHeaders() }).then((r) => (r.ok ? r.json() : { data: null })),
        fetch("/api/admin/audit", { headers: authHeaders() }).then((r) => (r.ok ? r.json() : { data: [] })),
      ]);

      setUsers(Array.isArray(uRes?.data) ? uRes.data : []);
      setRoles(Array.isArray(rRes?.data?.roles) ? rRes.data.roles : []);
      setPermissions(Array.isArray(rRes?.data?.availablePermissions) ? rRes.data.availablePermissions : []);
      setSettings(sRes?.data || null);
      setAuditLogs(Array.isArray(aRes?.data) ? aRes.data : []);
    } catch (err) {
      notify.error("Failed to load Super Admin data", errorMessage(err));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login?next=/admin");
      return;
    }
    void loadAll();
  }, [authLoading, user, router, loadAll]);

  const handlePlanChange = async (targetUser: AdminUserRow, nextPlan: AdminUserRow["plan"]) => {
    try {
      const res = await fetch(`/api/admin/users/${targetUser.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ plan: nextPlan }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to update plan");
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, plan: nextPlan } : u)));
      notify.success("Plan updated", `${targetUser.email} is now on ${nextPlan.toUpperCase()}.`);
    } catch (err) {
      notify.error("Plan update failed", errorMessage(err));
    }
  };

  const handleToggleVerified = async (targetUser: AdminUserRow) => {
    const next = !targetUser.email_verified;
    try {
      const res = await fetch(`/api/admin/users/${targetUser.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ email_verified: next }),
      });
      if (!res.ok) throw new Error("Failed to update verification status");
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, email_verified: next } : u)));
      notify.success(next ? "Account verified" : "Verification revoked", targetUser.email);
    } catch (err) {
      notify.error("Update failed", errorMessage(err));
    }
  };

  const handleToggleSuspend = async (targetUser: AdminUserRow) => {
    const next = !targetUser.is_suspended;
    try {
      const res = await fetch(`/api/admin/users/${targetUser.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ is_suspended: next }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to update suspension status");
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, is_suspended: next } : u)));
      notify.success(next ? "Account suspended" : "Account reactivated", targetUser.email);
    } catch (err) {
      notify.error("Update failed", errorMessage(err));
    }
  };

  const handleSetCustomLimit = async (targetUser: AdminUserRow) => {
    const raw = window.prompt(
      `Set custom monthly email limit for ${targetUser.email} (leave blank to reset to plan default):`,
      targetUser.custom_monthly_limit ? String(targetUser.custom_monthly_limit) : ""
    );
    if (raw === null) return;
    const trimmed = raw.trim();
    const customLimit = trimmed === "" ? null : Number(trimmed);
    if (customLimit !== null && (!Number.isInteger(customLimit) || customLimit < 10)) {
      notify.error("Invalid limit", "Enter a whole number >= 10, or leave blank for plan default.");
      return;
    }
    try {
      const res = await fetch(`/api/admin/users/${targetUser.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ custom_monthly_limit: customLimit }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to set custom limit");
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, custom_monthly_limit: customLimit } : u))
      );
      notify.success(
        customLimit ? `Custom limit: ${customLimit.toLocaleString()}/mo` : "Reset to plan default",
        targetUser.email
      );
    } catch (err) {
      notify.error("Update failed", errorMessage(err));
    }
  };

  const handleImpersonate = async (targetUser: AdminUserRow) => {
    setImpersonatingId(targetUser.id);
    try {
      const res = await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ userId: targetUser.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Impersonation failed");

      const currentToken = window.localStorage.getItem("auth_token") || "";
      if (currentToken && !window.sessionStorage.getItem("baobab_superadmin_token")) {
        window.sessionStorage.setItem("baobab_superadmin_token", currentToken);
      }
      window.sessionStorage.setItem("baobab_impersonating_email", targetUser.email);
      window.localStorage.setItem("auth_token", json.data.token);
      await refreshUser();
      notify.success(`Now impersonating ${targetUser.email}`, "Click Return to Super Admin anytime.");
      router.push("/dashboard");
    } catch (err) {
      notify.error("Could not impersonate user", errorMessage(err));
    } finally {
      setImpersonatingId(null);
    }
  };

  const openAssignRoles = (targetUser: AdminUserRow) => {
    setAssignUser(targetUser);
    setAssignRoleIds((targetUser.roles || []).map((r) => r.id));
  };

  const handleSaveUserRoles = async () => {
    if (!assignUser) return;
    setSavingUser(true);
    try {
      const res = await fetch(`/api/admin/users/${assignUser.id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ role_ids: assignRoleIds }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to assign roles");
      notify.success("Roles updated", `Updated admin roles for ${assignUser.email}.`);
      setAssignUser(null);
      void loadAll();
    } catch (err) {
      notify.error("Failed to assign roles", errorMessage(err));
    } finally {
      setSavingUser(false);
    }
  };

  const openCreateRole = () => {
    setEditingRole(null);
    setRoleForm({ name: "", description: "", permissions: ["users:read"] });
    setRoleModalOpen(true);
  };

  const openEditRole = (role: AdminRoleRow) => {
    setEditingRole(role);
    setRoleForm({
      name: role.name,
      description: role.description || "",
      permissions: Array.isArray(role.permissions) ? role.permissions : [],
    });
    setRoleModalOpen(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRole(true);
    try {
      const url = editingRole ? `/api/admin/roles/${editingRole.id}` : "/api/admin/roles";
      const method = editingRole ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify(roleForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to save role");
      notify.success(editingRole ? "Role updated" : "Role created", roleForm.name);
      setRoleModalOpen(false);
      void loadAll();
    } catch (err) {
      notify.error("Could not save role", errorMessage(err));
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = async (role: AdminRoleRow) => {
    try {
      const res = await fetch(`/api/admin/roles/${role.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to delete role");
      notify.success("Role deleted", role.name);
      void loadAll();
    } catch (err) {
      notify.error("Could not delete role", errorMessage(err));
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to save settings");
      setSettings(json.data);
      notify.success("Platform settings saved", "Live configuration updated immediately — no redeploy needed.");
      void loadAll();
    } catch (err) {
      notify.error("Failed to save settings", errorMessage(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const planCounts = {
    all: users.length,
    free: users.filter((u) => (u.plan || "free") === "free").length,
    pro: users.filter((u) => u.plan === "pro").length,
    scale: users.filter((u) => u.plan === "scale").length,
    enterprise: users.filter((u) => u.plan === "enterprise").length,
  };

  const filteredUsers = users.filter((u) => {
    if (userPlanFilter !== "all" && (u.plan || "free") !== userPlanFilter) return false;
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      (u.name || "").toLowerCase().includes(q) ||
      u.plan.toLowerCase().includes(q)
    );
  });

  const navItems: Array<{
    key: AdminTab;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    group?: string;
    badge?: number;
  }> = [
    {
      key: "overview",
      label: "Overview",
      subtitle: "Platform KPIs, recent signups, and recent Pesepay transactions.",
      icon: <Activity size={15} />,
      group: "Platform",
    },
    {
      key: "users",
      label: "Users & Impersonate",
      subtitle: "Manage accounts, plans, custom email quotas, suspensions, diagnostics, and 1-click impersonation.",
      icon: <Users size={15} />,
      group: "Accounts & Access",
      badge: users.length,
    },
    {
      key: "troubleshoot",
      label: "Troubleshoot & Support",
      subtitle: "Live system health, stuck domains, DNS/MAIL FROM checks, failed emails, and inbound delivery diagnostics.",
      icon: <Wrench size={15} />,
    },
    {
      key: "roles",
      label: "Roles & RBAC",
      subtitle: "Create custom admin roles and assign granular platform permissions.",
      icon: <KeyRound size={15} />,
      badge: roles.length,
    },
    {
      key: "settings",
      label: "Pricing, Limits & Flags",
      subtitle: "Edit subscription plan prices, quotas, and signup/feature flags live without a PR.",
      icon: <Sliders size={15} />,
      group: "Pricing & Controls",
    },
    {
      key: "payments",
      label: "Payments & Revenue",
      subtitle: "Monitor Pesepay EcoCash, InnBucks, O'mari, Visa, Mastercard & Zimswitch transactions.",
      icon: <CreditCard size={15} />,
    },
    {
      key: "pricing",
      label: "Costs & TLD Pricing",
      subtitle: "Live AWS SES operating costs, gross margins, and African & global TLD retail pricing.",
      icon: <DollarSign size={15} />,
    },
    {
      key: "audit",
      label: "Audit Log",
      subtitle: "Immutable trail of every Super Admin action, role change, and impersonation session.",
      icon: <History size={15} />,
      group: "Governance",
      badge: auditLogs.length,
    },
  ];

  const activeNav = navItems.find((item) => item.key === tab) || navItems[0];
  const actorEmail = overview?.actor?.email || user?.email || "";
  const actorInitial = (actorEmail[0] || "A").toUpperCase();

  const renderSidebar = (onSelect?: () => void) => (
    <>
      <div className="rs-sidebar-head" style={{ justifyContent: "space-between", gap: 8 }}>
        <BrandLogo href="/admin" />
        <Badge tone="success">Admin</Badge>
      </div>

      <nav className="rs-sidebar-nav" aria-label="Super Admin navigation">
        {navItems.map((item) => (
          <div key={item.key}>
            {item.group ? <div className="rs-nav-group-label">{item.group}</div> : null}
            <button
              type="button"
              className="rs-nav-item"
              aria-current={tab === item.key ? "page" : undefined}
              onClick={() => {
                setTab(item.key);
                onSelect?.();
              }}
              style={{ justifyContent: "space-between" }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
                {item.icon}
                <span>{item.label}</span>
              </span>
              {typeof item.badge === "number" && item.badge > 0 ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "1px 6px",
                    borderRadius: 999,
                    background: "var(--bg-subtle)",
                    border: "1px solid var(--border-subtle)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          </div>
        ))}
      </nav>

      <div className="rs-sidebar-foot" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Link
          href="/"
          className="rs-btn rs-btn-secondary rs-btn-sm"
          style={{ textDecoration: "none", justifyContent: "center", width: "100%" }}
          onClick={onSelect}
        >
          <ArrowLeft size={13} /> Back to Workspace
        </Link>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            padding: "8px 10px",
            borderRadius: 8,
            background: "var(--bg-subtle)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 7,
              background: "var(--accent)",
              color: "var(--accent-fg)",
              display: "grid",
              placeItems: "center",
              fontSize: 12,
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            {actorInitial}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: "var(--text-primary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              title={actorEmail}
            >
              {actorEmail || "Super Admin"}
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 4 }}>
              <Shield size={10} /> Platform Super Admin
            </div>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="rs-dash">
      {/* Desktop Persistent Sidebar */}
      <aside className="rs-sidebar">{renderSidebar()}</aside>

      {/* Mobile Sidebar Drawer */}
      <Drawer open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title="Super Admin Portal" size="sm">
        <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
          {renderSidebar(() => setMobileNavOpen(false))}
        </div>
      </Drawer>

      {/* Main Portal Area */}
      <div className="rs-dash-main">
        <header className="rs-dash-topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              className="rs-mobile-only"
              aria-label="Open admin navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={18} />
            </Button>
            <Badge tone="success">
              <Shield size={11} style={{ marginRight: 4 }} /> Super Admin
            </Badge>
            <span
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: "var(--text-primary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {activeNav.label}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Button variant="secondary" size="sm" onClick={loadAll} loading={loading}>
              <RefreshCw size={13} /> Refresh
            </Button>
            <ThemeToggle />
            <Button variant="ghost" size="sm" onClick={logout}>
              <LogOut size={14} /> Sign out
            </Button>
          </div>
        </header>

        <main className="rs-dash-content">
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>
                {activeNav.label}
              </h1>
              <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "var(--text-secondary)" }}>
                {activeNav.subtitle}
              </p>
            </div>

            {forbidden ? (
              <Alert intent="error" title="Super Admin Access Required">
                You are signed in as {user?.email || "a guest"}. This control center is restricted to platform Super Admins and authorized RBAC roles.
              </Alert>
            ) : loading && !overview && tab !== "pricing" ? (
              <div className="rs-card">
                <Spinner label="Loading Super Admin Control Center…" />
              </div>
            ) : (
              <>
                {tab === "pricing" ? <AdminPricingPanel embedded /> : null}

                {/* TAB 1: OVERVIEW */}
              {tab === "overview" && overview ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
                    {[
                      {
                        label: "Total Users",
                        value: overview.stats.total_users.toLocaleString(),
                        sub: `${overview.stats.paid_users} paid · +${overview.stats.new_users_7d} this week`,
                        icon: <Users size={15} />,
                      },
                      {
                        label: "Verified Domains",
                        value: `${overview.stats.verified_domains} / ${overview.stats.total_domains}`,
                        sub: "Active sending domains",
                        icon: <Globe size={15} />,
                      },
                      {
                        label: "Custom Inboxes",
                        value: overview.stats.total_inboxes.toLocaleString(),
                        sub: `${overview.stats.total_campaigns} campaigns created`,
                        icon: <Inbox size={15} />,
                      },
                      {
                        label: "Emails (30d)",
                        value: overview.stats.emails_30d.toLocaleString(),
                        sub: `${overview.stats.delivered_30d} delivered · ${overview.stats.bounced_30d} bounced`,
                        icon: <Mail size={15} />,
                      },
                      {
                        label: "Pesepay Revenue",
                        value: `$${Number(overview.stats.total_revenue_usd || 0).toFixed(2)}`,
                        sub: `${overview.stats.successful_transactions} paid orders`,
                        icon: <DollarSign size={15} />,
                      },
                    ].map((card) => (
                      <div key={card.label} className="rs-card" style={{ padding: "16px 18px" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)" }}>
                          <span>{card.label}</span>
                          {card.icon}
                        </div>
                        <div style={{ fontSize: 25, fontWeight: 700, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
                          {card.value}
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>{card.sub}</div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
                    <PanelCard>
                      <div style={{ marginBottom: 14 }}>
                        <div style={{ fontWeight: 600, fontSize: 15 }}>Newest Accounts</div>
                        <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                          Most recent signups across Baobab Mail.
                        </div>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {overview.recentUsers.map((u) => (
                          <div
                            key={u.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              paddingBottom: 8,
                              borderBottom: "1px solid var(--border-subtle)",
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 600 }}>{u.email}</div>
                              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                {u.name || "—"} · {new Date(u.created_at).toLocaleDateString()}
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <Badge tone={u.plan === "free" ? "neutral" : "success"}>{u.plan}</Badge>
                              <Badge tone={u.email_verified ? "info" : "warning"}>
                                {u.email_verified ? "Verified" : "Pending"}
                              </Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    </PanelCard>

                    <PanelCard>
                      <div style={{ marginBottom: 14 }}>
                        <div style={{ fontWeight: 600, fontSize: 15 }}>Recent Pesepay Transactions</div>
                        <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                          Live EcoCash, InnBucks &amp; Card payments.
                        </div>
                      </div>
                      {overview.recentPayments.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>No transactions yet.</p>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          {overview.recentPayments.slice(0, 8).map((p) => (
                            <div
                              key={p.id}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                                paddingBottom: 8,
                                borderBottom: "1px solid var(--border-subtle)",
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 600 }}>{p.user_email || "Customer"}</div>
                                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                  {p.purpose === "plan_upgrade" ? `Plan: ${p.target_plan}` : "Domain Order"} ·{" "}
                                  <code className="rs-mono">{p.reference_number.slice(0, 14)}</code>
                                </div>
                              </div>
                              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                <span className="rs-mono" style={{ fontSize: 13, fontWeight: 600 }}>
                                  ${Number(p.amount).toFixed(2)}
                                </span>
                                <Badge tone={p.status === "SUCCESS" ? "success" : p.status === "INITIATED" ? "info" : "danger"}>
                                  {p.status}
                                </Badge>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </PanelCard>
                  </div>
                </div>
              ) : null}

              {/* TAB 2: USERS & IMPERSONATION */}
              {tab === "users" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div style={{ position: "relative", minWidth: 260, flex: "0 1 360px" }}>
                      <Search
                        size={14}
                        style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }}
                      />
                      <input
                        className="rs-input"
                        placeholder="Search by email, name, or plan…"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        style={{ paddingLeft: 32 }}
                      />
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                        Showing {filteredUsers.length} of {users.length} accounts
                      </span>
                      <ViewToggle mode={usersView} onChange={setUsersView} />
                    </div>
                  </div>

                  {/* Plan tier quick filter pills */}
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {(
                      [
                        { key: "all", label: "All Plans" },
                        { key: "free", label: "Free" },
                        { key: "pro", label: `Pro ($${settings?.pro_price_usd ?? 15})` },
                        { key: "scale", label: `Scale ($${settings?.scale_price_usd ?? 49})` },
                        { key: "enterprise", label: "Enterprise" },
                      ] as const
                    ).map((pill) => {
                      const active = userPlanFilter === pill.key;
                      return (
                        <button
                          key={pill.key}
                          type="button"
                          onClick={() => setUserPlanFilter(pill.key)}
                          style={{
                            padding: "5px 11px",
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: active ? 600 : 500,
                            border: active ? "1px solid var(--border-strong)" : "1px solid var(--border-subtle)",
                            background: active ? "var(--bg-subtle)" : "transparent",
                            color: active ? "var(--text-primary)" : "var(--text-secondary)",
                            cursor: "pointer",
                          }}
                        >
                          {pill.label}{" "}
                          <span className="rs-mono" style={{ opacity: 0.7 }}>
                            ({planCounts[pill.key]})
                          </span>
                        </button>
                      );
                    })}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setTab("settings")}
                      style={{ marginLeft: "auto", fontSize: 12 }}
                    >
                      <Sliders size={12} /> Adjust Plan Pricing
                    </Button>
                  </div>

                  {filteredUsers.length === 0 ? (
                    <div className="rs-card" style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)", fontSize: 13.5 }}>
                      No accounts match the current search or plan filter.
                    </div>
                  ) : usersView === "cards" ? (
                    <div className="rs-card-grid">
                      {filteredUsers.map((u) => (
                        <div key={u.id} className="rs-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 600,
                                  fontSize: 14,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                                title={u.email}
                              >
                                {u.email}
                              </div>
                              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                                {u.name || "—"} · Joined {new Date(u.created_at).toLocaleDateString()}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleToggleVerified(u)}
                              style={{ background: "none", border: "none", padding: 0, cursor: "pointer", flexShrink: 0 }}
                              title="Click to toggle verified status"
                            >
                              <Badge tone={u.email_verified ? "success" : "warning"}>
                                {u.email_verified ? "Verified" : "Unverified"}
                              </Badge>
                            </button>
                          </div>

                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "1fr 1fr",
                              gap: 8,
                              padding: "10px 12px",
                              borderRadius: 8,
                              background: "var(--bg-subtle)",
                              border: "1px solid var(--border-subtle)",
                              fontSize: 12,
                            }}
                          >
                            <div>
                              <div style={{ color: "var(--text-muted)", fontSize: 11 }}>Emails (30d)</div>
                              <div style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums", marginTop: 2 }}>
                                {u.emails_30d.toLocaleString()}
                              </div>
                            </div>
                            <div>
                              <div style={{ color: "var(--text-muted)", fontSize: 11 }}>Resources</div>
                              <div style={{ fontWeight: 600, marginTop: 2 }}>
                                {u.domain_count}d · {u.inbox_count}i
                              </div>
                            </div>
                          </div>

                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                            <select
                              className="rs-select"
                              value={u.plan || "free"}
                              onChange={(e) => handlePlanChange(u, e.target.value as AdminUserRow["plan"])}
                              style={{ height: 30, fontSize: 12, minWidth: 118 }}
                            >
                              <option value="free">Free</option>
                              <option value="pro">Pro (${settings?.pro_price_usd ?? 15})</option>
                              <option value="scale">Scale (${settings?.scale_price_usd ?? 49})</option>
                              <option value="enterprise">Enterprise</option>
                            </select>

                            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                              {(u.roles || []).map((r) => (
                                <Badge key={r.id} tone="info">
                                  {r.name}
                                </Badge>
                              ))}
                              {u.is_suspended ? <Badge tone="danger">Suspended</Badge> : null}
                              {u.custom_monthly_limit ? (
                                <Badge tone="info">{u.custom_monthly_limit.toLocaleString()}/mo</Badge>
                              ) : null}
                            </div>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                              marginTop: "auto",
                              paddingTop: 10,
                              borderTop: "1px solid var(--border-subtle)",
                            }}
                          >
                            <Button variant="secondary" size="sm" onClick={() => setInspectUserId(u.id)}>
                              <Wrench size={12} /> Troubleshoot
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => handleSetCustomLimit(u)}>
                              Limit
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => handleToggleSuspend(u)}>
                              {u.is_suspended ? "Unsuspend" : "Suspend"}
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => openAssignRoles(u)}>
                              <KeyRound size={12} /> Roles
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              loading={impersonatingId === u.id}
                              onClick={() => handleImpersonate(u)}
                              style={{ marginLeft: "auto" }}
                            >
                              <UserCheck size={12} /> Impersonate
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rs-card" style={{ overflow: "hidden" }}>
                      <div style={{ overflowX: "auto" }}>
                        <table className="rs-table" aria-label="Platform users">
                          <thead>
                            <tr>
                              <th>User</th>
                              <th>Plan</th>
                              <th>Usage (30d)</th>
                              <th>Admin Roles</th>
                              <th>Status</th>
                              <th style={{ textAlign: "right" }}>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredUsers.map((u) => (
                              <tr key={u.id}>
                                <td>
                                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{u.email}</div>
                                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                    {u.name || "—"} · Joined {new Date(u.created_at).toLocaleDateString()}
                                  </div>
                                </td>
                                <td>
                                  <select
                                    className="rs-select"
                                    value={u.plan || "free"}
                                    onChange={(e) => handlePlanChange(u, e.target.value as AdminUserRow["plan"])}
                                    style={{ height: 30, fontSize: 12, minWidth: 110 }}
                                  >
                                    <option value="free">Free</option>
                                    <option value="pro">Pro (${settings?.pro_price_usd ?? 15})</option>
                                    <option value="scale">Scale (${settings?.scale_price_usd ?? 49})</option>
                                    <option value="enterprise">Enterprise</option>
                                  </select>
                                </td>
                                <td style={{ fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>
                                  <div>{u.emails_30d.toLocaleString()} emails</div>
                                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                    {u.domain_count} domains · {u.inbox_count} inboxes
                                  </div>
                                </td>
                                <td>
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                    {(u.roles || []).length === 0 ? (
                                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Customer</span>
                                    ) : (
                                      u.roles.map((r) => (
                                        <Badge key={r.id} tone="info">
                                          {r.name}
                                        </Badge>
                                      ))
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleVerified(u)}
                                      style={{ background: "none", border: "none", padding: 0, cursor: "pointer" }}
                                      title="Click to toggle verified status"
                                    >
                                      <Badge tone={u.email_verified ? "success" : "warning"}>
                                        {u.email_verified ? "Verified" : "Unverified"}
                                      </Badge>
                                    </button>
                                    {u.is_suspended ? <Badge tone="danger">Suspended</Badge> : null}
                                    {u.custom_monthly_limit ? (
                                      <Badge tone="info">{u.custom_monthly_limit.toLocaleString()}/mo</Badge>
                                    ) : null}
                                  </div>
                                </td>
                                <td style={{ textAlign: "right" }}>
                                  <div style={{ display: "inline-flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>
                                    <Button variant="secondary" size="sm" onClick={() => setInspectUserId(u.id)}>
                                      <Wrench size={12} /> Troubleshoot
                                    </Button>
                                    <Button variant="secondary" size="sm" onClick={() => handleSetCustomLimit(u)}>
                                      Limit
                                    </Button>
                                    <Button variant="secondary" size="sm" onClick={() => handleToggleSuspend(u)}>
                                      {u.is_suspended ? "Unsuspend" : "Suspend"}
                                    </Button>
                                    <Button variant="secondary" size="sm" onClick={() => openAssignRoles(u)}>
                                      <KeyRound size={12} /> Roles
                                    </Button>
                                    <Button
                                      variant="primary"
                                      size="sm"
                                      loading={impersonatingId === u.id}
                                      onClick={() => handleImpersonate(u)}
                                    >
                                      <UserCheck size={12} /> Impersonate
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}

              {/* TAB 3: ROLES & RBAC */}
              {tab === "roles" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
                      Create custom RBAC roles with granular permissions and assign them to any team member under <strong>Users</strong>.
                    </p>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <ViewToggle mode={rolesView} onChange={setRolesView} />
                      <Button variant="primary" size="sm" onClick={openCreateRole}>
                        <Plus size={14} /> Create Role
                      </Button>
                    </div>
                  </div>

                  {rolesView === "cards" ? (
                    <div className="rs-card-grid">
                      {roles.map((role) => (
                        <div key={role.id} className="rs-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 15, display: "flex", alignItems: "center", gap: 6 }}>
                                {role.name}
                                {role.is_system ? <Badge tone="neutral">System</Badge> : <Badge tone="info">Custom</Badge>}
                              </div>
                              <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4 }}>
                                {role.description || "No description"}
                              </div>
                            </div>
                            <Badge tone="neutral">{role.member_count} assigned</Badge>
                          </div>

                          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                            {(role.permissions || []).map((p) => (
                              <code
                                key={p}
                                className="rs-mono"
                                style={{
                                  fontSize: 11,
                                  padding: "2px 7px",
                                  borderRadius: 6,
                                  background: "var(--bg-subtle)",
                                  border: "1px solid var(--border-subtle)",
                                }}
                              >
                                {p}
                              </code>
                            ))}
                          </div>

                          {role.name !== "Super Admin" ? (
                            <div style={{ display: "flex", gap: 8, marginTop: "auto", paddingTop: 8, borderTop: "1px solid var(--border-subtle)" }}>
                              <Button variant="secondary" size="sm" onClick={() => openEditRole(role)}>
                                <Settings size={12} /> Edit Permissions
                              </Button>
                              {!role.is_system ? (
                                <Button variant="ghost" size="sm" onClick={() => handleDeleteRole(role)}>
                                  <Trash2 size={13} style={{ color: "var(--accent-rose)" }} /> Delete
                                </Button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rs-card" style={{ overflow: "hidden" }}>
                      <div style={{ overflowX: "auto" }}>
                        <table className="rs-table" aria-label="Admin RBAC roles">
                          <thead>
                            <tr>
                              <th>Role</th>
                              <th>Type</th>
                              <th>Permissions</th>
                              <th>Assigned</th>
                              <th style={{ textAlign: "right" }}>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {roles.map((role) => (
                              <tr key={role.id}>
                                <td>
                                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{role.name}</div>
                                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                                    {role.description || "No description"}
                                  </div>
                                </td>
                                <td>
                                  {role.is_system ? <Badge tone="neutral">System</Badge> : <Badge tone="info">Custom</Badge>}
                                </td>
                                <td>
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                    {(role.permissions || []).map((p) => (
                                      <code
                                        key={p}
                                        className="rs-mono"
                                        style={{
                                          fontSize: 11,
                                          padding: "2px 6px",
                                          borderRadius: 5,
                                          background: "var(--bg-subtle)",
                                          border: "1px solid var(--border-subtle)",
                                        }}
                                      >
                                        {p}
                                      </code>
                                    ))}
                                  </div>
                                </td>
                                <td style={{ fontVariantNumeric: "tabular-nums" }}>{role.member_count}</td>
                                <td style={{ textAlign: "right" }}>
                                  {role.name !== "Super Admin" ? (
                                    <div style={{ display: "inline-flex", gap: 6 }}>
                                      <Button variant="secondary" size="sm" onClick={() => openEditRole(role)}>
                                        <Settings size={12} /> Edit
                                      </Button>
                                      {!role.is_system ? (
                                        <Button variant="ghost" size="sm" onClick={() => handleDeleteRole(role)}>
                                          <Trash2 size={13} style={{ color: "var(--accent-rose)" }} />
                                        </Button>
                                      ) : null}
                                    </div>
                                  ) : (
                                    <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Protected</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}

              {/* TAB 4: LIVE PLATFORM SETTINGS & FEATURE FLAGS */}
              {tab === "settings" && settings ? (
                <form onSubmit={handleSaveSettings} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <PanelCard>
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>Feature Flags &amp; Access Controls</div>
                      <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                        Toggle platform-wide features live in PostgreSQL without opening a PR or redeploying.
                      </div>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
                      {(
                        [
                          ["signups_enabled", "Allow New Signups", "Enable or pause public account registration"],
                          ["block_disposable_signups", "Block Disposable Emails", "Reject temporary/throwaway email domains"],
                          ["maintenance_mode", "Maintenance Mode", "Display maintenance notice across the platform"],
                          ["pesepay_enabled", "Pesepay Checkout Active", "Enable EcoCash, InnBucks & Card billing"],
                          ["github_oauth_enabled", "GitHub OAuth Login", "Show Continue with GitHub on login"],
                          ["google_oauth_enabled", "Google OAuth Login", "Show Continue with Google on login"],
                        ] as const
                      ).map(([key, label, hint]) => (
                        <label
                          key={key}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 10,
                            padding: 12,
                            borderRadius: 10,
                            border: "1px solid var(--border-subtle)",
                            background: "var(--bg-subtle)",
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(settings[key])}
                            onChange={(e) => setSettings((s) => (s ? { ...s, [key]: e.target.checked } : s))}
                            style={{ marginTop: 3 }}
                          />
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{label}</div>
                            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{hint}</div>
                          </div>
                        </label>
                      ))}
                    </div>

                    <div style={{ marginTop: 14 }}>
                      <Field label="Global Announcement / Maintenance Banner (optional)">
                        <input
                          className="rs-input"
                          placeholder="e.g. Scheduled maintenance Sunday 02:00 UTC — all API sends unaffected."
                          value={settings.maintenance_banner}
                          onChange={(e) => setSettings((s) => (s ? { ...s, maintenance_banner: e.target.value } : s))}
                        />
                      </Field>
                    </div>
                  </PanelCard>

                  <PanelCard>
                    <div style={{ marginBottom: 16 }}>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>Live Plan Pricing &amp; Quotas (Takes Effect Immediately)</div>
                      <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>
                        Changes here immediately update live Pesepay checkout prices and real-time sending/domain/inbox/contact limits across the platform.
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
                      {/* FREE TIER */}
                      <div style={{ padding: 14, borderRadius: 12, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", display: "flex", flexDirection: "column", gap: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong style={{ fontSize: 14 }}>Free Plan</strong>
                          <Badge tone="neutral">$0 / mo</Badge>
                        </div>
                        <Field label="Monthly Emails">
                          <input
                            type="number"
                            className="rs-input rs-mono"
                            value={settings.free_monthly_limit}
                            onChange={(e) => setSettings((s) => (s ? { ...s, free_monthly_limit: Number(e.target.value) } : s))}
                          />
                        </Field>
                        <Field label="Daily Email Cap">
                          <input
                            type="number"
                            className="rs-input rs-mono"
                            value={settings.free_daily_limit}
                            onChange={(e) => setSettings((s) => (s ? { ...s, free_daily_limit: Number(e.target.value) } : s))}
                          />
                        </Field>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                          <Field label="Domains">
                            <input
                              type="number"
                              className="rs-input rs-mono"
                              value={settings.free_domain_limit}
                              onChange={(e) => setSettings((s) => (s ? { ...s, free_domain_limit: Number(e.target.value) } : s))}
                            />
                          </Field>
                          <Field label="Inboxes">
                            <input
                              type="number"
                              className="rs-input rs-mono"
                              value={settings.free_inbox_limit}
                              onChange={(e) => setSettings((s) => (s ? { ...s, free_inbox_limit: Number(e.target.value) } : s))}
                            />
                          </Field>
                        </div>
                        <Field label="Audience Contacts">
                          <input
                            type="number"
                            className="rs-input rs-mono"
                            value={settings.free_contact_limit}
                            onChange={(e) => setSettings((s) => (s ? { ...s, free_contact_limit: Number(e.target.value) } : s))}
                          />
                        </Field>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setUserPlanFilter("free");
                            setTab("users");
                          }}
                          style={{ marginTop: "auto" }}
                        >
                          <Users size={12} /> Manage {planCounts.free} Free Users →
                        </Button>
                      </div>

                      {/* PRO TIER */}
                      <div style={{ padding: 14, borderRadius: 12, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", display: "flex", flexDirection: "column", gap: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong style={{ fontSize: 14 }}>Pro Plan</strong>
                          <Badge tone="info">Live Pesepay Price</Badge>
                        </div>
                        <Field label="Price (USD / month)">
                          <input
                            type="number"
                            step="0.01"
                            className="rs-input rs-mono"
                            value={settings.pro_price_usd}
                            onChange={(e) => setSettings((s) => (s ? { ...s, pro_price_usd: Number(e.target.value) } : s))}
                          />
                        </Field>
                        <Field label="Monthly Emails">
                          <input
                            type="number"
                            className="rs-input rs-mono"
                            value={settings.pro_monthly_limit}
                            onChange={(e) => setSettings((s) => (s ? { ...s, pro_monthly_limit: Number(e.target.value) } : s))}
                          />
                        </Field>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                          <Field label="Domains">
                            <input
                              type="number"
                              className="rs-input rs-mono"
                              value={settings.pro_domain_limit}
                              onChange={(e) => setSettings((s) => (s ? { ...s, pro_domain_limit: Number(e.target.value) } : s))}
                            />
                          </Field>
                          <Field label="Inboxes">
                            <input
                              type="number"
                              className="rs-input rs-mono"
                              value={settings.pro_inbox_limit}
                              onChange={(e) => setSettings((s) => (s ? { ...s, pro_inbox_limit: Number(e.target.value) } : s))}
                            />
                          </Field>
                        </div>
                        <Field label="Audience Contacts">
                          <input
                            type="number"
                            className="rs-input rs-mono"
                            value={settings.pro_contact_limit}
                            onChange={(e) => setSettings((s) => (s ? { ...s, pro_contact_limit: Number(e.target.value) } : s))}
                          />
                        </Field>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setUserPlanFilter("pro");
                            setTab("users");
                          }}
                          style={{ marginTop: "auto" }}
                        >
                          <Users size={12} /> Manage {planCounts.pro} Pro Users →
                        </Button>
                      </div>

                      {/* SCALE TIER */}
                      <div style={{ padding: 14, borderRadius: 12, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", display: "flex", flexDirection: "column", gap: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong style={{ fontSize: 14 }}>Scale Plan</strong>
                          <Badge tone="success">Live Pesepay Price</Badge>
                        </div>
                        <Field label="Price (USD / month)">
                          <input
                            type="number"
                            step="0.01"
                            className="rs-input rs-mono"
                            value={settings.scale_price_usd}
                            onChange={(e) => setSettings((s) => (s ? { ...s, scale_price_usd: Number(e.target.value) } : s))}
                          />
                        </Field>
                        <Field label="Monthly Emails">
                          <input
                            type="number"
                            className="rs-input rs-mono"
                            value={settings.scale_monthly_limit}
                            onChange={(e) => setSettings((s) => (s ? { ...s, scale_monthly_limit: Number(e.target.value) } : s))}
                          />
                        </Field>
                        <Field label="Audience Contacts">
                          <input
                            type="number"
                            className="rs-input rs-mono"
                            value={settings.scale_contact_limit}
                            onChange={(e) => setSettings((s) => (s ? { ...s, scale_contact_limit: Number(e.target.value) } : s))}
                          />
                        </Field>
                        <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                          Scale includes Unlimited domains &amp; inboxes and 180-day log retention.
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setUserPlanFilter("scale");
                            setTab("users");
                          }}
                          style={{ marginTop: "auto" }}
                        >
                          <Users size={12} /> Manage {planCounts.scale} Scale Users →
                        </Button>
                      </div>
                    </div>

                    {(() => {
                      const exSub = Number(settings.pro_price_usd) || 15;
                      const exActive = Boolean(settings.pass_fees_to_customer);
                      const exBankPct = exActive ? Math.max(0, Number(settings.bank_fee_percent) || 0) : 0;
                      const exBankFlat = exActive ? Math.max(0, Number(settings.bank_fee_flat_usd) || 0) : 0;
                      const exTaxPct = exActive ? Math.max(0, Number(settings.tax_rate_percent) || 0) : 0;
                      const exBankFee = Math.round(((exSub * exBankPct) / 100 + exBankFlat) * 100) / 100;
                      const exTax = Math.round(((exSub * exTaxPct) / 100) * 100) / 100;
                      const exTotal = Math.round((exSub + exBankFee + exTax) * 100) / 100;

                      return (
                        <div
                          className="rs-card"
                          style={{
                            marginTop: 18,
                            padding: 16,
                            display: "flex",
                            flexDirection: "column",
                            gap: 14,
                            background: "var(--bg-subtle)",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                            <div>
                              <strong style={{ fontSize: 14 }}>Customer Fees, Bank Charges &amp; Tax Pass-Through</strong>
                              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
                                Added automatically at checkout and itemized on customer receipts so you keep 100% of plan and domain revenue.
                              </p>
                            </div>
                            <Badge tone={settings.pass_fees_to_customer ? "success" : "neutral"}>
                              {settings.pass_fees_to_customer ? "Passing to Customer" : "Merchant Absorbs"}
                            </Badge>
                          </div>

                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
                            <label
                              style={{
                                display: "flex",
                                alignItems: "flex-start",
                                gap: 10,
                                padding: 12,
                                borderRadius: 8,
                                border: "1px solid var(--border-subtle)",
                                background: "var(--bg-card)",
                                cursor: "pointer",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(settings.pass_fees_to_customer)}
                                onChange={(e) =>
                                  setSettings((s) => (s ? { ...s, pass_fees_to_customer: e.target.checked } : s))
                                }
                                style={{ marginTop: 2 }}
                              />
                              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                <strong style={{ fontSize: 13 }}>Pass bank charges &amp; taxes to customers</strong>
                                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                  Applies your bank/settlement fee and tax rates to every plan upgrade and domain order.
                                </span>
                              </span>
                            </label>

                            <label
                              style={{
                                display: "flex",
                                alignItems: "flex-start",
                                gap: 10,
                                padding: 12,
                                borderRadius: 8,
                                border: "1px solid var(--border-subtle)",
                                background: "var(--bg-card)",
                                cursor: "pointer",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(settings.pesepay_customer_pays_fee)}
                                onChange={(e) =>
                                  setSettings((s) => (s ? { ...s, pesepay_customer_pays_fee: e.target.checked } : s))
                                }
                                style={{ marginTop: 2 }}
                              />
                              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                <strong style={{ fontSize: 13 }}>Pesepay adds gateway fee to customer (2%–3%)</strong>
                                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                  Keep enabled when Pesepay Dashboard → Application → Charge Type is set to Customer. If Pesepay bills you instead, uncheck and add ~3% to Bank Fee %.
                                </span>
                              </span>
                            </label>
                          </div>

                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                            <Field label="Bank / Settlement Fee (%)">
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                max="25"
                                className="rs-input rs-mono"
                                value={settings.bank_fee_percent}
                                onChange={(e) =>
                                  setSettings((s) => (s ? { ...s, bank_fee_percent: Number(e.target.value) } : s))
                                }
                              />
                            </Field>
                            <Field label="Flat Bank Fee (USD)">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                max="50"
                                className="rs-input rs-mono"
                                value={settings.bank_fee_flat_usd}
                                onChange={(e) =>
                                  setSettings((s) => (s ? { ...s, bank_fee_flat_usd: Number(e.target.value) } : s))
                                }
                              />
                            </Field>
                            <Field label="Bank Fee Label">
                              <input
                                type="text"
                                maxLength={60}
                                className="rs-input"
                                value={settings.bank_fee_label}
                                onChange={(e) =>
                                  setSettings((s) => (s ? { ...s, bank_fee_label: e.target.value } : s))
                                }
                              />
                            </Field>
                            <Field label="Tax / VAT Rate (%)" hint="Set to 15 when VAT-registered.">
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                max="40"
                                className="rs-input rs-mono"
                                value={settings.tax_rate_percent}
                                onChange={(e) =>
                                  setSettings((s) => (s ? { ...s, tax_rate_percent: Number(e.target.value) } : s))
                                }
                              />
                            </Field>
                            <Field label="Tax Label">
                              <input
                                type="text"
                                maxLength={40}
                                className="rs-input"
                                value={settings.tax_label}
                                onChange={(e) =>
                                  setSettings((s) => (s ? { ...s, tax_label: e.target.value } : s))
                                }
                              />
                            </Field>
                          </div>

                          <div
                            style={{
                              padding: "10px 14px",
                              borderRadius: 8,
                              border: "1px dashed var(--border-subtle)",
                              background: "var(--bg-card)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 12,
                              flexWrap: "wrap",
                              fontSize: 12.5,
                            }}
                          >
                            <span style={{ color: "var(--text-secondary)" }}>
                              Example Pro order (<strong className="rs-mono">${exSub.toFixed(2)}</strong>): Bank fee{" "}
                              <strong className="rs-mono">${exBankFee.toFixed(2)}</strong> · Tax{" "}
                              <strong className="rs-mono">${exTax.toFixed(2)}</strong>
                            </span>
                            <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                              Submitted to Pesepay: <span className="rs-mono">${exTotal.toFixed(2)}</span>
                              {settings.pesepay_customer_pays_fee ? (
                                <span style={{ fontWeight: 400, color: "var(--text-muted)" }}>
                                  {" "}+ Pesepay method fee (2%–3%)
                                </span>
                              ) : null}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
                      <Button type="submit" variant="primary" loading={savingSettings}>
                        <CheckCircle2 size={14} /> Save Live Prices, Limits &amp; Flags
                      </Button>
                    </div>
                  </PanelCard>
                </form>
              ) : null}

              {/* TAB 5: PAYMENTS */}
              {tab === "payments" && overview ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                      Showing {overview.recentPayments.length} recent Pesepay transactions
                    </span>
                    <ViewToggle mode={paymentsView} onChange={setPaymentsView} />
                  </div>

                  {overview.recentPayments.length === 0 ? (
                    <div className="rs-card" style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)", fontSize: 13.5 }}>
                      No Pesepay transactions recorded yet.
                    </div>
                  ) : paymentsView === "cards" ? (
                    <div className="rs-card-grid">
                      {overview.recentPayments.map((p) => (
                        <div key={p.id} className="rs-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {p.user_email || "Customer"}
                              </div>
                              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                                {p.purpose === "plan_upgrade" ? `Plan Upgrade (${p.target_plan})` : "Domain Order"}
                              </div>
                            </div>
                            <Badge tone={p.status === "SUCCESS" ? "success" : p.status === "INITIATED" ? "info" : "danger"}>
                              {p.status}
                            </Badge>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "baseline",
                              justifyContent: "space-between",
                              padding: "10px 12px",
                              borderRadius: 8,
                              background: "var(--bg-subtle)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            <span className="rs-mono" style={{ fontSize: 18, fontWeight: 700 }}>
                              ${Number(p.amount).toFixed(2)} {p.currency}
                            </span>
                            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{p.payment_mode || "pesepay"}</span>
                          </div>

                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: "var(--text-muted)" }}>
                            <code className="rs-mono">{p.reference_number.slice(0, 18)}</code>
                            <span>{new Date(p.created_at).toLocaleString()}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rs-card" style={{ overflow: "hidden" }}>
                      <div style={{ overflowX: "auto" }}>
                        <table className="rs-table" aria-label="Pesepay transactions">
                          <thead>
                            <tr>
                              <th>Reference</th>
                              <th>Customer</th>
                              <th>Purpose</th>
                              <th>Amount</th>
                              <th>Status</th>
                              <th>Date</th>
                            </tr>
                          </thead>
                          <tbody>
                            {overview.recentPayments.map((p) => (
                              <tr key={p.id}>
                                <td>
                                  <code className="rs-mono" style={{ fontSize: 12 }}>{p.reference_number}</code>
                                </td>
                                <td>{p.user_email || "—"}</td>
                                <td>{p.purpose === "plan_upgrade" ? `Plan Upgrade (${p.target_plan})` : "Domain Order"}</td>
                                <td className="rs-mono" style={{ fontWeight: 600 }}>
                                  ${Number(p.amount).toFixed(2)} {p.currency}
                                </td>
                                <td>
                                  <Badge tone={p.status === "SUCCESS" ? "success" : p.status === "INITIATED" ? "info" : "danger"}>
                                    {p.status}
                                  </Badge>
                                </td>
                                <td style={{ fontSize: 12, color: "var(--text-muted)" }}>
                                  {new Date(p.created_at).toLocaleString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}

              {/* TAB: TROUBLESHOOT & SUPPORT */}
              {tab === "troubleshoot" ? (
                <TroubleshootingTab
                  users={users}
                  onInspectUser={(uid) => setInspectUserId(uid)}
                />
              ) : null}

              {/* TAB 7: AUDIT LOG */}
              {tab === "audit" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                      Showing {auditLogs.length} immutable admin audit events
                    </span>
                    <ViewToggle mode={auditView} onChange={setAuditView} />
                  </div>

                  {auditLogs.length === 0 ? (
                    <div className="rs-card" style={{ padding: 32, textAlign: "center", color: "var(--text-secondary)", fontSize: 13.5 }}>
                      No admin actions logged yet.
                    </div>
                  ) : auditView === "cards" ? (
                    <div className="rs-card-grid">
                      {auditLogs.map((log) => (
                        <div key={log.id} className="rs-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                            <Badge tone={log.action.includes("impersonate") ? "warning" : log.action.includes("delete") ? "danger" : "info"}>
                              {log.action}
                            </Badge>
                            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                              {new Date(log.created_at).toLocaleString()}
                            </span>
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{log.actor_email}</div>
                          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                            Target: <code className="rs-mono">{log.target_type || "—"}:{(log.target_id || "").slice(0, 8)}</code>
                          </div>
                          <code
                            className="rs-mono"
                            style={{
                              fontSize: 11,
                              padding: "8px 10px",
                              borderRadius: 6,
                              background: "var(--bg-subtle)",
                              border: "1px solid var(--border-subtle)",
                              color: "var(--text-secondary)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                            title={JSON.stringify(log.metadata || {})}
                          >
                            {JSON.stringify(log.metadata || {})}
                          </code>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rs-card" style={{ overflow: "hidden" }}>
                      <div style={{ overflowX: "auto" }}>
                        <table className="rs-table" aria-label="Admin audit logs">
                          <thead>
                            <tr>
                              <th>Time</th>
                              <th>Actor</th>
                              <th>Action</th>
                              <th>Target</th>
                              <th>Details</th>
                            </tr>
                          </thead>
                          <tbody>
                            {auditLogs.map((log) => (
                              <tr key={log.id}>
                                <td style={{ fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                                  {new Date(log.created_at).toLocaleString()}
                                </td>
                                <td style={{ fontSize: 12.5, fontWeight: 500 }}>{log.actor_email}</td>
                                <td>
                                  <Badge tone={log.action.includes("impersonate") ? "warning" : log.action.includes("delete") ? "danger" : "info"}>
                                    {log.action}
                                  </Badge>
                                </td>
                                <td style={{ fontSize: 12 }}>
                                  <code className="rs-mono">{log.target_type || "—"}:{(log.target_id || "").slice(0, 8)}</code>
                                </td>
                                <td style={{ fontSize: 11.5, color: "var(--text-secondary)", maxWidth: 320 }}>
                                  <code className="rs-mono">{JSON.stringify(log.metadata || {})}</code>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
              </>
            )}
          </div>
        </main>
      </div>

      {/* Create / Edit Role Modal */}
      <Modal
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title={editingRole ? `Edit Role — ${editingRole.name}` : "Create Custom Role"}
        subtitle="Define granular permissions for support, billing, or operations team members."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRoleModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={savingRole} onClick={handleSaveRole}>
              {editingRole ? "Save Role" : "Create Role"}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveRole} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Field label="Role Name" required>
            <input
              className="rs-input"
              placeholder="e.g. Support Lead"
              value={roleForm.name}
              onChange={(e) => setRoleForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </Field>
          <Field label="Description">
            <input
              className="rs-input"
              placeholder="What can members of this role do?"
              value={roleForm.description}
              onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))}
            />
          </Field>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Permissions</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {permissions.map((perm) => {
                const checked = roleForm.permissions.includes(perm.key);
                return (
                  <label
                    key={perm.key}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      padding: "8px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--border-subtle)",
                      background: checked ? "var(--bg-subtle)" : "transparent",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setRoleForm((f) => ({
                          ...f,
                          permissions: e.target.checked
                            ? [...f.permissions, perm.key]
                            : f.permissions.filter((k) => k !== perm.key),
                        }));
                      }}
                      style={{ marginTop: 3 }}
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>
                        {perm.label} <code className="rs-mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>({perm.key})</code>
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>{perm.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </form>
      </Modal>

      {/* Assign Roles to User Modal */}
      <Modal
        open={Boolean(assignUser)}
        onClose={() => setAssignUser(null)}
        title={assignUser ? `Assign Roles — ${assignUser.email}` : "Assign Roles"}
        subtitle="Select which admin roles this account should hold."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAssignUser(null)}>
              Cancel
            </Button>
            <Button variant="primary" loading={savingUser} onClick={handleSaveUserRoles}>
              Save Role Assignments
            </Button>
          </>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {roles.map((r) => {
            const checked = assignRoleIds.includes(r.id);
            return (
              <label
                key={r.id}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: "1px solid var(--border-subtle)",
                  background: checked ? "var(--bg-subtle)" : "transparent",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => {
                    setAssignRoleIds((ids) =>
                      e.target.checked ? [...ids, r.id] : ids.filter((x) => x !== r.id)
                    );
                  }}
                  style={{ marginTop: 3 }}
                />
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{r.name}</div>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{r.description}</div>
                </div>
              </label>
            );
          })}
          {roles.length === 0 ? (
            <Alert intent="warning" title="No roles found">
              <ShieldAlert size={14} /> Create a role first in the Roles tab.
            </Alert>
          ) : null}
        </div>
      </Modal>

      {/* Per-User Diagnostics & Troubleshooting Drawer */}
      <UserDiagnosticsDrawer
        userId={inspectUserId}
        onClose={() => setInspectUserId(null)}
        onUpdated={() => void loadAll()}
        onImpersonate={(target) => {
          const full = users.find((u) => u.id === target.id);
          if (full) void handleImpersonate(full);
        }}
      />
    </div>
  );
}
