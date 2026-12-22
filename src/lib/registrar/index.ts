import { query } from "@/lib/database";
import { isSuperAdminEmail } from "@/lib/superadmin";
import { DnaRegistrarProvider } from "./dna-provider";
import { MockRegistrarProvider } from "./mock-provider";
import { NAMECOM_UNSUPPORTED_TLDS, NameComRegistrarProvider } from "./namecom-provider";
import type { RegistrarProvider } from "./types";

export * from "./types";
export { MockRegistrarProvider } from "./mock-provider";
export { DnaRegistrarProvider } from "./dna-provider";
export { NAMECOM_UNSUPPORTED_TLDS, NameComRegistrarProvider } from "./namecom-provider";

const NAMECOM_PRUNE_FLAG_KEY = "namecom_unsupported_tlds_pruned_v1";
let nameComTldsPruned = false;

/**
 * Returns the active RegistrarProvider.
 * Supports `REGISTRAR_PROVIDER=namecom` (name.com Core API v1),
 * `REGISTRAR_PROVIDER=dna` (DomainNameAPI REST API v1),
 * and safely falls back to `MockRegistrarProvider` when no live credentials are configured.
 */
export function getRegistrarProvider(): RegistrarProvider {
  const configured = (process.env.REGISTRAR_PROVIDER || "").trim().toLowerCase();
  const hasDnaCreds = Boolean(process.env.DNA_API_KEY && process.env.DNA_RESELLER_ID);
  const hasNameComCreds = Boolean(process.env.NAMECOM_USERNAME && process.env.NAMECOM_API_TOKEN);

  if (configured === "namecom" && hasNameComCreds) {
    return new NameComRegistrarProvider();
  }
  if (configured === "dna" || (configured === "" && hasDnaCreds)) {
    if (hasDnaCreds) {
      return new DnaRegistrarProvider();
    }
  }
  if (configured === "" && hasNameComCreds) {
    return new NameComRegistrarProvider();
  }
  return new MockRegistrarProvider();
}

/**
 * Strictly one-time, idempotent deactivation of the 26 TLDs not auto-registrable
 * via Name.com Core API v1. Guarded by a `platform_settings` marker so any future
 * manual re-enable in `/admin` is never overwritten.
 */
export async function ensureNameComTldCataloguePruned(): Promise<void> {
  if (nameComTldsPruned) return;
  if (getRegistrarProvider().name !== "namecom") return;

  try {
    const flagRes = await query("SELECT value FROM platform_settings WHERE key = $1 LIMIT 1", [
      NAMECOM_PRUNE_FLAG_KEY,
    ]);
    if (flagRes.rows.length > 0) {
      nameComTldsPruned = true;
      return;
    }

    await query(
      `UPDATE tld_pricing
          SET is_active = FALSE, updated_at = NOW()
        WHERE is_active = TRUE
          AND tld = ANY($1::text[])`,
      [Array.from(NAMECOM_UNSUPPORTED_TLDS)]
    );

    await query(
      `INSERT INTO platform_settings (key, value, updated_by)
       VALUES ($1, 'true'::jsonb, 'system')
       ON CONFLICT (key) DO NOTHING`,
      [NAMECOM_PRUNE_FLAG_KEY]
    );

    nameComTldsPruned = true;
  } catch {
    // Non-fatal in unmigrated or test environments without platform_settings
  }
}

/**
 * Permanently prohibited adult-content TLDs across the entire Baobab Mail platform
 * (storefront, search, checkout, admin sync/manual upsert, and sending domains).
 */
export const BLOCKED_ADULT_TLDS = new Set<string>([
  ".adult",
  ".porn",
  ".sex",
  ".sexy",
  ".xxx",
  ".cams",
  ".webcam",
  ".erotica",
  ".escort",
  ".strip",
]);

let adultTldsPurged = false;

export function isBlockedAdultTld(tldOrDomain: string): boolean {
  const normalized = (tldOrDomain || "").trim().toLowerCase().replace(/\.+$/, "");
  if (!normalized) return false;
  const withLeadingDot = normalized.startsWith(".") ? normalized : `.${normalized}`;
  if (BLOCKED_ADULT_TLDS.has(withLeadingDot)) return true;
  for (const blocked of BLOCKED_ADULT_TLDS) {
    if (normalized.endsWith(blocked)) return true;
  }
  return false;
}

/**
 * Deletes any adult-content TLDs from `tld_pricing` once per cold start so they
 * can never appear on the storefront or in the admin panel.
 */
export async function ensureBlockedAdultTldsPurged(): Promise<void> {
  if (adultTldsPurged) return;
  try {
    await query("DELETE FROM tld_pricing WHERE LOWER(tld) = ANY($1::text[])", [
      Array.from(BLOCKED_ADULT_TLDS),
    ]);
    adultTldsPurged = true;
  } catch {
    // Non-fatal in unmigrated or test environments
  }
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
