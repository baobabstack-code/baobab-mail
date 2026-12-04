import { query } from "@/lib/database";
import { isSuperAdminEmail } from "@/lib/superadmin";
import { DnaRegistrarProvider } from "./dna-provider";
import { MockRegistrarProvider } from "./mock-provider";
import type { RegistrarProvider } from "./types";

export * from "./types";
export { MockRegistrarProvider } from "./mock-provider";
export { DnaRegistrarProvider } from "./dna-provider";

/**
 * Returns the active RegistrarProvider.
 * Uses `DnaRegistrarProvider` (defaulting to OTE test environment) when
 * `REGISTRAR_PROVIDER=dna` and both `DNA_API_KEY` + `DNA_RESELLER_ID` are set;
 * otherwise safely falls back to `MockRegistrarProvider` so Beta testing never spends real money.
 */
export function getRegistrarProvider(): RegistrarProvider {
  const configured = (process.env.REGISTRAR_PROVIDER || "").trim().toLowerCase();
  const hasDnaCreds = Boolean(process.env.DNA_API_KEY && process.env.DNA_RESELLER_ID);

  if (configured === "dna" || (configured === "" && hasDnaCreds)) {
    if (hasDnaCreds) {
      return new DnaRegistrarProvider();
    }
  }
  return new MockRegistrarProvider();
}

export function normalizeTld(tld: string): string {
  const clean = tld.trim().toLowerCase();
  return clean.startsWith(".") ? clean : `.${clean}`;
}

export function extractTld(domainName: string): string {
  const clean = domainName.trim().toLowerCase();
  const idx = clean.indexOf(".");
  if (idx === -1) return "";
  return clean.slice(idx);
}

/**
 * Checks whether the authenticated user has admin access for the Beta TLD Pricing Panel.
 * Grants access if:
 *  - User is a platform Super Admin (`nyasha@baobabstack.co.zw`), OR
 *  - `users.is_admin = true`, OR
 *  - `user.email` matches `ADMIN_EMAIL` env var, OR
 *  - No admin exists yet and this user is the earliest created workspace owner.
 */
export async function isResellerAdmin(userId: string, userEmail?: string): Promise<boolean> {
  if (isSuperAdminEmail(userEmail)) return true;

  const envAdmin = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (envAdmin && userEmail && userEmail.trim().toLowerCase() === envAdmin) {
    return true;
  }

  try {
    const res = await query("SELECT is_admin, email FROM users WHERE id = $1 LIMIT 1", [userId]);
    const row = res.rows[0] as { is_admin?: boolean; email?: string } | undefined;
    if (isSuperAdminEmail(row?.email)) return true;
    if (row?.is_admin) return true;
    if (envAdmin && row?.email && row.email.trim().toLowerCase() === envAdmin) return true;

    // Fallback for single-owner beta deployment: check if any explicit admin exists
    const anyAdmin = await query("SELECT 1 FROM users WHERE is_admin = TRUE LIMIT 1");
    if (anyAdmin.rows.length === 0) {
      const firstUser = await query("SELECT id FROM users ORDER BY created_at ASC LIMIT 1");
      if (firstUser.rows[0]?.id === userId) return true;
    }
  } catch {
    return false;
  }

  return false;
}
