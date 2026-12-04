import { query } from "./database";

const BUILTIN_SUPER_ADMINS = ["nyasha@baobabstack.co.zw"];

function getSuperAdminEmailSet(): Set<string> {
  const extras = (process.env.SUPER_ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...BUILTIN_SUPER_ADMINS, ...extras]);
}

/**
 * Returns true if the given email belongs to a platform Super Admin.
 * Super Admins have unrestricted access to every feature and are exempt from ALL limits and quotas.
 */
export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return getSuperAdminEmailSet().has(email.trim().toLowerCase());
}

/** Looks up a user by ID and checks whether they are a Super Admin. */
export async function isSuperAdminUser(userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const res = await query("SELECT email FROM users WHERE id = $1 LIMIT 1", [userId]);
    const email = (res.rows[0] as { email?: string } | undefined)?.email;
    return isSuperAdminEmail(email);
  } catch {
    return false;
  }
}
