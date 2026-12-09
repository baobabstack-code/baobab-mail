import { query } from "./database";

const BUILTIN_SUPER_ADMINS = ["nyasha@baobabstack.co.zw"];

function getSuperAdminEmailSet(): Set<string> {
  const extras = [
    ...(process.env.SUPER_ADMIN_EMAILS || "").split(","),
    ...(process.env.ADMIN_EMAIL || "").split(","),
  ]
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...BUILTIN_SUPER_ADMINS, ...extras]);
}

/** Returns all configured Super Admin emails (lowercased). */
export function getConfiguredSuperAdminEmails(): string[] {
  return Array.from(getSuperAdminEmailSet());
}

/**
 * Returns true if the given email belongs to a platform Super Admin.
 * Super Admins have unrestricted access to every feature and are exempt from ALL limits and quotas.
 */
export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return getSuperAdminEmailSet().has(email.trim().toLowerCase());
}

/** Looks up a user by ID and checks whether they are a Super Admin (by email or users.is_admin flag). */
export async function isSuperAdminUser(userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const res = await query("SELECT email, is_admin FROM users WHERE id = $1 LIMIT 1", [userId]);
    const row = res.rows[0] as { email?: string; is_admin?: boolean } | undefined;
    if (!row) return false;
    return isSuperAdminEmail(row.email) || Boolean(row.is_admin);
  } catch {
    return false;
  }
}
