"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Users } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { site } from "@/config/site";
import type { TeamMember } from "@/lib/database";
import type { ProviderInfo } from "../DomainsTab";
import { PageHeader, PanelCard } from "../ui/Layout";
import { Alert, Badge, Button, Field, Spinner } from "../ui/primitives";
import StatusBadge from "../ui/StatusBadge";
import CopyField from "../ui/CopyField";
import { errorMessage, useNotify } from "../ui/toast";

type SettingsSection = "general" | "provider" | "team" | "security";

export default function SettingsTab({ provider }: { provider?: ProviderInfo | null }) {
  const { user, refreshUser } = useAuth();
  const notify = useNotify();
  const [section, setSection] = useState<SettingsSection>("general");

  // Profile
  const [name, setName] = useState(user?.name || "");
  const [savingProfile, setSavingProfile] = useState(false);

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
  }, [section, loadTeam]);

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

  const apiBase =
    typeof window !== "undefined" ? `${window.location.origin}/api` : `${site.url}/api`;

  return (
    <>
      <PageHeader
        title="Settings"
        description="Manage your workspace profile, sending provider integration, team members, and password."
      />

      <div className="rs-tabs" role="tablist" style={{ marginBottom: 20 }}>
        {(
          [
            ["general", "General"],
            ["provider", "Provider & SDK"],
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

      {section === "general" ? (
        <PanelCard style={{ maxWidth: 620 }}>
          <form onSubmit={handleSaveProfile} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <h2 className="rs-h3">Account Profile</h2>
            <Field label="Display name">
              <input className="rs-input" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Email address">
              <input className="rs-input" value={user?.email || ""} disabled />
            </Field>
            <CopyField label="Workspace User ID" value={user?.id || ""} />
            <div>
              <Button type="submit" variant="primary" loading={savingProfile}>
                Save changes
              </Button>
            </div>
          </form>
        </PanelCard>
      ) : null}

      {section === "provider" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 720 }}>
          <PanelCard>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <h2 className="rs-h3">Active Email Provider</h2>
              <Badge tone="success" dot>
                {provider?.label || "Configured"}
              </Badge>
            </div>
            <p style={{ margin: "0 0 16px", color: "var(--text-secondary)", fontSize: 13.5 }}>
              {site.name} routes transactional emails and broadcasts through your configured upstream provider (
              {provider?.label || "Brevo / Amazon SES"}). Switch providers anytime with the{" "}
              <code className="rs-mono">EMAIL_PROVIDER</code> environment variable.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <CopyField label="RESEND_BASE_URL (for official Resend SDKs)" value={apiBase} />
              <CopyField
                label="Inbound Provider Webhook Endpoint"
                value={`${apiBase}/webhooks/${provider?.name || "brevo"}`}
              />
            </div>
          </PanelCard>

          <Alert intent="info" title="SMTP Relay">
            Generate per-domain or shared SMTP credentials directly from any domain&apos;s mail icon on the Domains tab.
          </Alert>
        </div>
      ) : null}

      {section === "team" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 760 }}>
          <PanelCard>
            <form
              onSubmit={handleInvite}
              style={{ display: "grid", gridTemplateColumns: "1fr 160px auto", gap: 10, alignItems: "end" }}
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
                <div>Only you ({user?.email}) are in this workspace. Invite teammates above.</div>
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
        <PanelCard style={{ maxWidth: 520 }}>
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
      ) : null}
    </>
  );
}
