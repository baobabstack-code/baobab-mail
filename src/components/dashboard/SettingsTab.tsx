"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CreditCard, ExternalLink, MailCheck, Plus, Sparkles, Trash2, Users } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { site } from "@/config/site";
import type { TeamMember } from "@/lib/database";
import type { PlanSpec, WorkspaceUsage } from "@/lib/plans";
import type { ProviderInfo } from "../DomainsTab";
import PesepayCheckoutModal from "../payments/PesepayCheckoutModal";
import { PageHeader, PanelCard } from "../ui/Layout";
import { Alert, Badge, Button, Field, Spinner, Tooltip } from "../ui/primitives";
import StatusBadge from "../ui/StatusBadge";
import CopyField from "../ui/CopyField";
import { errorMessage, useNotify } from "../ui/toast";
import QuickstartTab from "./QuickstartTab";

export type SettingsSection = "general" | "quickstart" | "billing" | "provider" | "team" | "security";

interface BillingPayload {
  usage: WorkspaceUsage;
  plans: PlanSpec[];
  stripeConfigured: boolean;
}

function MeterBar({ label, used, limit, percent }: { label: string; used: number; limit: number | null; percent: number }) {
  const tone = percent >= 90 ? "var(--accent-rose)" : percent >= 75 ? "var(--accent-amber)" : "var(--accent)";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
        <span style={{ color: "var(--text-secondary)" }}>{label}</span>
        <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
          {used.toLocaleString()} / {limit === null ? "Unlimited" : limit.toLocaleString()}
        </span>
      </div>
      <div
        style={{
          height: 8,
          borderRadius: 999,
          background: "var(--bg-subtle)",
          border: "1px solid var(--border-subtle)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${limit === null ? 0 : Math.min(100, percent)}%`,
            background: tone,
            borderRadius: 999,
            transition: "width 0.3s ease",
          }}
        />
      </div>
    </div>
  );
}

export default function SettingsTab({
  provider: _provider,
  initialSection = "general",
  onNavigate,
  onStartTour,
}: {
  provider?: ProviderInfo | null;
  initialSection?: SettingsSection;
  onNavigate?: (tab: string) => void;
  onStartTour?: () => void;
}) {
  void _provider;
  const { user, refreshUser } = useAuth();
  const notify = useNotify();
  const [section, setSection] = useState<SettingsSection>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // Profile
  const [name, setName] = useState(user?.name || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);

  // Billing
  const [billing, setBilling] = useState<BillingPayload | null>(null);
  const [loadingBilling, setLoadingBilling] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState<string | null>(null);
  const [pesepayPlan, setPesepayPlan] = useState<{ id: "pro" | "scale"; name: string; price: number } | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);

  // Password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPass, setSavingPass] = useState(false);

  // Team
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "developer" | "member">("developer");
  const [inviting, setInviting] = useState(false);

  const loadBilling = useCallback(async () => {
    setLoadingBilling(true);
    try {
      const res = await api.getBilling();
      setBilling(res.data || null);
    } catch {
      setBilling(null);
    } finally {
      setLoadingBilling(false);
    }
  }, []);

  const loadTeam = useCallback(async () => {
    setLoadingTeam(true);
    try {
      const res = await api.getTeamMembers();
      setMembers(res.data?.members || []);
    } catch {
      setMembers([]);
    } finally {
      setLoadingTeam(false);
    }
  }, []);

  useEffect(() => {
    if (section === "team") loadTeam();
    if (section === "billing") loadBilling();
  }, [section, loadTeam, loadBilling]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await api.updateProfile({ name });
      await refreshUser();
      notify.success("Profile updated");
    } catch (error) {
      notify.error("Couldn't update profile", errorMessage(error));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResendVerification = async () => {
    setSendingVerification(true);
    try {
      const res = await api.resendVerificationEmail();
      if (res?.alreadyVerified) {
        await refreshUser();
        notify.success("Your email is already verified");
      } else {
        notify.success("Verification email sent", "Check your inbox for the verification link.");
      }
    } catch (error) {
      notify.error("Couldn't send verification email", errorMessage(error));
    } finally {
      setSendingVerification(false);
    }
  };

  const handleUpgrade = async (plan: "pro" | "scale") => {
    setCheckoutPlan(plan);
    try {
      const res = await api.createCheckoutSession(plan);
      if (res?.data?.url) {
        window.location.href = res.data.url;
        return;
      }
      notify.error("Checkout unavailable", "No checkout URL returned.");
    } catch (error) {
      notify.error("Couldn't start checkout", errorMessage(error));
    } finally {
      setCheckoutPlan(null);
    }
  };

  const handleManagePortal = async () => {
    setOpeningPortal(true);
    try {
      const res = await api.createBillingPortal();
      if (res?.data?.url) {
        window.location.href = res.data.url;
        return;
      }
      notify.error("Billing portal unavailable");
    } catch (error) {
      notify.error("Couldn't open billing portal", errorMessage(error));
    } finally {
      setOpeningPortal(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    try {
      await api.updateProfile({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      notify.success("Password updated");
    } catch (error) {
      notify.error("Couldn't change password", errorMessage(error));
    } finally {
      setSavingPass(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      await api.inviteTeamMember(inviteEmail.trim(), inviteRole);
      setInviteEmail("");
      notify.success("Team member invited");
      loadTeam();
    } catch (error) {
      notify.error("Couldn't invite member", errorMessage(error));
    } finally {
      setInviting(false);
    }
  };

  const handleRemoveMember = async (id: string) => {
    try {
      await api.removeTeamMember(id);
      setMembers((list) => list.filter((m) => m.id !== id));
      notify.success("Member removed");
    } catch (error) {
      notify.error("Couldn't remove member", errorMessage(error));
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : site.url;
  const apiBase = `${origin}/api`;
  const sesWebhookUrl = `${origin}/api/webhooks/ses`;

  return (
    <>
      <PageHeader
        title="Settings"
        description="Manage your workspace profile, plan & quotas, API & SDK configuration, team members, and password."
      />

      <div className="rs-tabs" role="tablist" style={{ marginBottom: 20 }}>
        {(
          [
            ["general", "General"],
            ["quickstart", "Getting Started"],
            ["billing", "Billing & Usage"],
            ["provider", "API & SDK"],
            ["team", "Team"],
            ["security", "Security"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            className="rs-tab"
            aria-selected={section === key}
            onClick={() => setSection(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "quickstart" ? (
        <QuickstartTab
          onNavigate={onNavigate || (() => {})}
          onStartTour={onStartTour || (() => {})}
        />
      ) : null}

      {section === "general" ? (
        <div className="rs-settings-grid">
          <PanelCard>
            <form onSubmit={handleSaveProfile} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <h2 className="rs-h3">Account Profile</h2>
              <Field label="Display name">
                <input className="rs-input" value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Email address">
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input className="rs-input" style={{ flex: 1, minWidth: 220 }} value={user?.email || ""} disabled />
                  {user?.email_verified ? (
                    <Badge tone="success" dot>
                      Verified
                    </Badge>
                  ) : (
                    <Tooltip content="Send a confirmation link to verify your account email">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={sendingVerification}
                        onClick={handleResendVerification}
                      >
                        <MailCheck size={14} /> Verify email
                      </Button>
                    </Tooltip>
                  )}
                </div>
              </Field>
              <CopyField label="Workspace User ID" value={user?.id || ""} />
              <div>
                <Button type="submit" variant="primary" loading={savingProfile}>
                  Save changes
                </Button>
              </div>
            </form>
          </PanelCard>

          <PanelCard style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 className="rs-h3">Workspace Overview</h2>
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.55 }}>
              Your Baobab Mail workspace manages sending domains, branded templates, inbound mailboxes, audiences, and
              API keys under one account.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, paddingBottom: 8, borderBottom: "1px solid var(--border-subtle)" }}>
                <span style={{ color: "var(--text-muted)" }}>Account status</span>
                <Badge tone={user?.email_verified ? "success" : "warning"} dot>
                  {user?.email_verified ? "Verified" : "Verification pending"}
                </Badge>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, paddingBottom: 8, borderBottom: "1px solid var(--border-subtle)" }}>
                <span style={{ color: "var(--text-muted)" }}>API endpoint</span>
                <span className="rs-mono" style={{ fontSize: 12 }}>{apiBase}</span>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
              <Button variant="secondary" size="sm" onClick={() => setSection("quickstart")}>
                Getting Started Guide
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setSection("security")}>
                Change Password
              </Button>
            </div>
          </PanelCard>
        </div>
      ) : null}

      {section === "billing" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {loadingBilling ? (
            <Spinner label="Loading plan and usage…" />
          ) : billing ? (
            <>
              <PanelCard>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                    marginBottom: 16,
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <h2 className="rs-h3" style={{ margin: 0 }}>
                        {billing.usage.plan.name} Plan
                      </h2>
                      <Badge tone={billing.usage.plan.id === "free" ? "neutral" : "info"}>
                        {billing.usage.plan.priceMonthly === null
                          ? "Custom"
                          : billing.usage.plan.priceMonthly === 0
                          ? "$0 / month"
                          : `$${billing.usage.plan.priceMonthly} / month`}
                      </Badge>
                      <Badge tone="success" dot>
                        {billing.usage.subscriptionStatus}
                      </Badge>
                    </div>
                    <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
                      Log retention: {billing.usage.plan.logRetentionDays} day
                      {billing.usage.plan.logRetentionDays === 1 ? "" : "s"}
                      {billing.usage.currentPeriodEnd
                        ? ` · Renews ${new Date(billing.usage.currentPeriodEnd).toLocaleDateString()}`
                        : ""}
                    </p>
                  </div>
                  {billing.usage.hasStripeCustomer ? (
                    <Button variant="secondary" loading={openingPortal} onClick={handleManagePortal}>
                      <CreditCard size={14} /> Manage subscription
                    </Button>
                  ) : null}
                </div>

                <div style={{ display: "grid", gap: 14 }}>
                  <MeterBar
                    label="Monthly emails sent"
                    used={billing.usage.emailsThisMonth}
                    limit={billing.usage.plan.monthlyEmailLimit}
                    percent={billing.usage.monthlyPercent}
                  />
                  {billing.usage.plan.dailyEmailLimit !== null ? (
                    <MeterBar
                      label="Daily sending quota (Free tier)"
                      used={billing.usage.emailsToday}
                      limit={billing.usage.plan.dailyEmailLimit}
                      percent={billing.usage.dailyPercent}
                    />
                  ) : null}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                    gap: 12,
                    marginTop: 18,
                    paddingTop: 16,
                    borderTop: "1px solid var(--border-subtle)",
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Sending Domains</div>
                    <div style={{ fontSize: 18, fontWeight: 600 }}>
                      {billing.usage.domainsCount} /{" "}
                      {billing.usage.plan.domainLimit === null ? "∞" : billing.usage.plan.domainLimit}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Audience Contacts</div>
                    <div style={{ fontSize: 18, fontWeight: 600 }}>
                      {billing.usage.contactsCount.toLocaleString()} /{" "}
                      {billing.usage.plan.contactLimit === null
                        ? "∞"
                        : billing.usage.plan.contactLimit.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Sent Today (UTC)</div>
                    <div style={{ fontSize: 18, fontWeight: 600 }}>
                      {billing.usage.emailsToday.toLocaleString()}
                    </div>
                  </div>
                </div>
              </PanelCard>

              {billing.usage.isSuperAdmin ? (
                <Alert intent="success" title="Super Admin · Unrestricted Platform Access">
                  All email sending limits, daily caps, domain limits, contact limits, and feature gates are permanently
                  disabled for this account.
                </Alert>
              ) : (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                      gap: 14,
                    }}
                  >
                    {billing.plans
                      .filter((p) => p.id !== "free")
                      .map((plan) => {
                        const isCurrent = billing.usage.plan.id === plan.id;
                        const isSelfServe = plan.id === "pro" || plan.id === "scale";
                        return (
                          <PanelCard
                            key={plan.id}
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                              gap: 14,
                              borderColor: isCurrent ? "var(--accent)" : undefined,
                            }}
                          >
                            <div>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <h3 className="rs-h3" style={{ margin: 0 }}>
                                  {plan.name}
                                </h3>
                                {isCurrent ? (
                                  <Badge tone="success">
                                    <CheckCircle2 size={11} /> Current
                                  </Badge>
                                ) : null}
                              </div>
                              <div style={{ fontSize: 24, fontWeight: 700, margin: "8px 0" }}>
                                {plan.priceMonthly === null ? "Custom" : `$${plan.priceMonthly}`}
                                {plan.priceMonthly !== null ? (
                                  <span style={{ fontSize: 13, fontWeight: 400, color: "var(--text-muted)" }}> /mo</span>
                                ) : null}
                              </div>
                              <ul
                                style={{
                                  margin: 0,
                                  paddingLeft: 18,
                                  fontSize: 13,
                                  color: "var(--text-secondary)",
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 4,
                                }}
                              >
                                <li>
                                  {plan.monthlyEmailLimit === null
                                    ? "Unlimited monthly emails"
                                    : `${plan.monthlyEmailLimit.toLocaleString()} emails / month`}
                                </li>
                                <li>No daily sending cap</li>
                                <li>
                                  {plan.domainLimit === null
                                    ? "Unlimited custom domains"
                                    : `Up to ${plan.domainLimit.toLocaleString()} domains`}
                                </li>
                                <li>{plan.logRetentionDays}-day log retention</li>
                              </ul>
                            </div>

                            {isCurrent ? (
                              <Button variant="secondary" disabled>
                                Active plan
                              </Button>
                            ) : isSelfServe ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                <Button
                                  variant="primary"
                                  onClick={() =>
                                    setPesepayPlan({
                                      id: plan.id as "pro" | "scale",
                                      name: plan.name,
                                      price: plan.priceMonthly ?? (plan.id === "scale" ? 49 : 15),
                                    })
                                  }
                                >
                                  <Sparkles size={14} /> Upgrade via EcoCash / Card
                                </Button>
                                {billing.stripeConfigured ? (
                                  <Button
                                    variant="secondary"
                                    loading={checkoutPlan === plan.id}
                                    onClick={() => handleUpgrade(plan.id as "pro" | "scale")}
                                  >
                                    Pay with Stripe
                                  </Button>
                                ) : null}
                              </div>
                            ) : (
                              <a
                                href={`mailto:${site.salesEmail}`}
                                className="rs-btn rs-btn-secondary"
                                style={{ textDecoration: "none", justifyContent: "center" }}
                              >
                                Contact sales <ExternalLink size={13} />
                              </a>
                            )}
                          </PanelCard>
                        );
                      })}
                  </div>

                  <PesepayCheckoutModal
                    open={Boolean(pesepayPlan)}
                    onClose={() => setPesepayPlan(null)}
                    title={pesepayPlan ? `Upgrade to Baobab Mail ${pesepayPlan.name}` : "Upgrade Plan"}
                    amountUsd={pesepayPlan?.price ?? 15}
                    purpose="plan_upgrade"
                    plan={pesepayPlan?.id}
                    onSuccess={() => {
                      setPesepayPlan(null);
                      loadBilling();
                    }}
                  />
                </>
              )}
            </>
          ) : (
            <Alert intent="warning">Unable to load billing information right now.</Alert>
          )}
        </div>
      ) : null}

      {section === "provider" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="rs-settings-grid">
            <PanelCard>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <h2 className="rs-h3">API &amp; Endpoint Configuration</h2>
                <Badge tone="success" dot>
                  Operational
                </Badge>
              </div>
              <p style={{ margin: "0 0 16px", color: "var(--text-secondary)", fontSize: 13.5 }}>
                Point any HTTP client or backend service at your {site.name} REST API endpoint using a Bearer API key
                from the API Keys tab.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <CopyField label="API Base URL (BAOBAB_MAIL_API_URL)" value={apiBase} />
              </div>
            </PanelCard>

            <PanelCard>
              <h2 className="rs-h3" style={{ marginBottom: 8 }}>
                Real-time Delivery, Bounce, Open &amp; Click Tracking (AWS SNS)
              </h2>
              <p style={{ margin: "0 0 14px", color: "var(--text-secondary)", fontSize: 13.5 }}>
                To receive instant delivery statuses, automatic hard-bounce suppressions, and open/click metrics from
                Amazon SES, subscribe an Amazon SNS topic (attached to your SES Configuration Set) to this HTTPS endpoint.
                {site.name} automatically confirms SNS subscription requests.
              </p>
              <CopyField label="AWS SNS HTTPS Webhook Endpoint" value={sesWebhookUrl} />
            </PanelCard>
          </div>

          <Alert intent="info" title="SMTP Relay">
            Generate domain-scoped SMTP credentials directly from any verified domain on the Domains tab.
          </Alert>
        </div>
      ) : null}

      {section === "team" ? (
        <div className="rs-settings-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))" }}>
          <PanelCard>
            <h2 className="rs-h3" style={{ marginBottom: 12 }}>Invite Teammate</h2>
            <form
              onSubmit={handleInvite}
              style={{ display: "grid", gridTemplateColumns: "1fr 140px auto", gap: 10, alignItems: "end" }}
            >
              <Field label="Invite by email" required>
                <input
                  type="email"
                  className="rs-input"
                  placeholder="teammate@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  required
                />
              </Field>
              <Field label="Role">
                <select
                  className="rs-select"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as "admin" | "developer" | "member")}
                >
                  <option value="admin">Admin</option>
                  <option value="developer">Developer</option>
                  <option value="member">Member</option>
                </select>
              </Field>
              <Button type="submit" variant="primary" loading={inviting}>
                <Plus size={14} /> Invite
              </Button>
            </form>
          </PanelCard>

          <div className="rs-card" style={{ overflow: "hidden" }}>
            {loadingTeam ? (
              <Spinner />
            ) : members.length === 0 ? (
              <div style={{ padding: 32, textAlign: "center", color: "var(--text-muted)", fontSize: 13.5 }}>
                <Users size={20} style={{ marginBottom: 8 }} />
                <div>Only you ({user?.email}) are in this workspace. Invite teammates on the left.</div>
              </div>
            ) : (
              <div className="rs-table-wrap">
                <table className="rs-table" aria-label="Team members">
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th style={{ textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={m.id}>
                        <td style={{ fontWeight: 500 }}>{m.email}</td>
                        <td>
                          <Badge tone="neutral">{m.role}</Badge>
                        </td>
                        <td>
                          <StatusBadge status={m.status} />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <Button
                            variant="ghost"
                            size="sm"
                            iconOnly
                            aria-label={`Remove ${m.email}`}
                            onClick={() => handleRemoveMember(m.id)}
                          >
                            <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {section === "security" ? (
        <div className="rs-settings-grid">
          <PanelCard>
            <form onSubmit={handleChangePassword} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <h2 className="rs-h3">Change Password</h2>
              <Field label="Current password" required>
                <input
                  type="password"
                  className="rs-input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </Field>
              <Field label="New password" required hint="Minimum 8 characters">
                <input
                  type="password"
                  className="rs-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={8}
                  required
                />
              </Field>
              <div>
                <Button
                  type="submit"
                  variant="primary"
                  loading={savingPass}
                  disabled={!currentPassword || newPassword.length < 8}
                >
                  Update password
                </Button>
              </div>
            </form>
          </PanelCard>

          <PanelCard style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h2 className="rs-h3">Security &amp; Authentication</h2>
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.55 }}>
              Keep your workspace protected with scoped sending API keys, verified domains, and signed webhooks.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: 6 }}>
              <li>Passwords hashed with bcrypt and signed JWT sessions</li>
              <li>Domain-scoped <code>bm_...</code> API keys restrict services to single domains</li>
              <li>Outbound webhooks signed with HMAC-SHA256 (<code>whsec_...</code>)</li>
            </ul>
          </PanelCard>
        </div>
      ) : null}
    </>
  );
}
