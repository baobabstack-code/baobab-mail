import { query, type ApiKey } from "./database";

export type WorkspaceRole = "owner" | "admin" | "developer" | "member";

export type WorkspacePermission =
  | "*"
  | "emails:send"
  | "emails:read"
  | "domains:read"
  | "domains:write"
  | "api_keys:read"
  | "api_keys:write"
  | "webhooks:read"
  | "webhooks:write"
  | "templates:read"
  | "templates:write"
  | "audiences:read"
  | "audiences:write"
  | "broadcasts:read"
  | "broadcasts:write"
  | "inboxes:read"
  | "inboxes:write"
  | "suppressions:read"
  | "suppressions:write"
  | "team:read"
  | "team:manage"
  | "billing:read"
  | "billing:write"
  | "reseller:manage"
  | "metrics:read";

export const WORKSPACE_ROLE_PERMISSIONS: Record<WorkspaceRole, readonly WorkspacePermission[]> = {
  owner: ["*"],
  admin: [
    "emails:send",
    "emails:read",
    "domains:read",
    "domains:write",
    "api_keys:read",
    "api_keys:write",
    "webhooks:read",
    "webhooks:write",
    "templates:read",
    "templates:write",
    "audiences:read",
    "audiences:write",
    "broadcasts:read",
    "broadcasts:write",
    "inboxes:read",
    "inboxes:write",
    "suppressions:read",
    "suppressions:write",
    "team:read",
    "team:manage",
    "billing:read",
    "billing:write",
    "reseller:manage",
    "metrics:read",
  ],
  developer: [
    "emails:send",
    "emails:read",
    "domains:read",
    "domains:write",
    "api_keys:read",
    "api_keys:write",
    "webhooks:read",
    "webhooks:write",
    "templates:read",
    "templates:write",
    "audiences:read",
    "audiences:write",
    "broadcasts:read",
    "broadcasts:write",
    "inboxes:read",
    "inboxes:write",
    "suppressions:read",
    "suppressions:write",
    "team:read",
    "metrics:read",
  ],
  member: [
    "emails:send",
    "emails:read",
    "domains:read",
    "templates:read",
    "audiences:read",
    "broadcasts:read",
    "inboxes:read",
    "inboxes:write",
    "suppressions:read",
    "team:read",
    "metrics:read",
  ],
};

export function hasWorkspacePermission(
  role: WorkspaceRole,
  permission: WorkspacePermission
): boolean {
  const perms = WORKSPACE_ROLE_PERMISSIONS[role];
  if (!perms) return false;
  if (perms.includes("*")) return true;
  return perms.includes(permission);
}

/**
 * Returns true when the authenticated credential is a scoped `sending_access`
 * API key (without `full_access`).
 */
export function isSendingOnlyApiKey(apiKey?: ApiKey | null): boolean {
  if (!apiKey) return false;
  return (
    apiKey.permission_level === "sending_access" &&
    !(Array.isArray(apiKey.permissions) && apiKey.permissions.includes("full_access"))
  );
}

const SENDING_ONLY_ALLOWED_PERMISSIONS = new Set<WorkspacePermission>([
  "emails:send",
  "emails:read",
]);

/**
 * Checks whether an optional API key is permitted to perform the given action.
 * Dashboard JWT sessions (`apiKey` absent) return true and are governed by
 * workspace/admin RBAC instead.
 */
export function canApiKeyPerform(
  apiKey: ApiKey | undefined | null,
  permission: WorkspacePermission
): boolean {
  if (!apiKey) return true;
  if (!isSendingOnlyApiKey(apiKey)) return true;
  return SENDING_ONLY_ALLOWED_PERMISSIONS.has(permission);
}

export interface SharedWorkspaceMembership {
  owner_user_id: string;
  owner_email?: string;
  owner_name?: string;
  role: WorkspaceRole;
  permissions: readonly WorkspacePermission[];
}

export interface UserWorkspaceContext {
  workspaceRole: WorkspaceRole;
  workspacePermissions: readonly WorkspacePermission[];
  sharedWorkspaces: SharedWorkspaceMembership[];
}

/**
 * Resolves the user's own workspace role (always `owner`) and any active
 * shared workspace memberships in `team_members`.
 */
export async function resolveUserWorkspaceContext(
  userId: string,
  userEmail?: string
): Promise<UserWorkspaceContext> {
  const sharedWorkspaces: SharedWorkspaceMembership[] = [];
  if (userEmail) {
    try {
      const res = await query(
        `SELECT tm.owner_user_id, tm.role, u.email AS owner_email, u.name AS owner_name
           FROM team_members tm
           LEFT JOIN users u ON u.id = tm.owner_user_id
          WHERE LOWER(tm.email) = LOWER($1)
            AND tm.status = 'active'
            AND tm.owner_user_id <> $2
          ORDER BY tm.created_at DESC`,
        [userEmail, userId]
      );
      for (const row of res.rows as Array<{
        owner_user_id: string;
        role?: string;
        owner_email?: string;
        owner_name?: string;
      }>) {
        const role: WorkspaceRole =
          row.role === "admin" || row.role === "developer" || row.role === "member"
            ? row.role
            : "member";
        sharedWorkspaces.push({
          owner_user_id: row.owner_user_id,
          owner_email: row.owner_email,
          owner_name: row.owner_name,
          role,
          permissions: WORKSPACE_ROLE_PERMISSIONS[role],
        });
      }
    } catch {
      // Ignore if team_members table has not been migrated yet
    }
  }

  return {
    workspaceRole: "owner",
    workspacePermissions: WORKSPACE_ROLE_PERMISSIONS.owner,
    sharedWorkspaces,
  };
}
