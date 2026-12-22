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

/**
 * Ultra-overpriced niche TLDs hidden from the storefront by default so customers
 * see clean, affordable developer and business domain options.
 */
export const OVERPRICED_NICHE_TLDS = new Set<string>([
  ".auto",
  ".audio",
  ".blackfriday",
  ".airforce",
]);

export const MAX_SYNC_WHOLESALE_USD = 120;

const COMPETITIVE_PRICING_FLAG_KEY = "competitive_tld_pricing_v1";
let competitivePricingApplied = false;

/**
 * Computes a competitive retail price from wholesale cost:
 * +10% margin, floored at +$1.50 (covers payment fees + base profit)
 * and capped at +$5.00 (keeps mid/high TLDs like .io and .ai affordable).
 */
export function computeCompetitiveRetailPrice(
  wholesale: number,
  opts?: { percent?: number; minMarginUsd?: number; maxMarginUsd?: number }
): number {
  const pct = opts?.percent ?? 0.1;
  const minM = opts?.minMarginUsd ?? 1.5;
  const maxM = opts?.maxMarginUsd ?? 5.0;
  const margin = Math.min(maxM, Math.max(minM, wholesale * pct));
  return Math.round((wholesale + margin) * 100) / 100;
}

/**
 * Strictly one-time, idempotent repricing of existing active TLDs from the old
 * flat 25% markup to the competitive capped margin (+10%, $1.50–$5.00), and
 * deactivation of ultra-overpriced niche TLDs. Guarded by a `platform_settings`
 * marker so future manual edits in `/admin` are never overwritten.
 */
export async function ensureCompetitiveTldPricingApplied(): Promise<void> {
  if (competitivePricingApplied) return;

  try {
    const flagRes = await query("SELECT value FROM platform_settings WHERE key = $1 LIMIT 1", [
      COMPETITIVE_PRICING_FLAG_KEY,
    ]);
    if (flagRes.rows.length > 0) {
      competitivePricingApplied = true;
      return;
    }

    await query(
      `UPDATE tld_pricing
          SET is_active = FALSE, updated_at = NOW()
        WHERE is_active = TRUE
          AND LOWER(tld) = ANY($1::text[])`,
      [Array.from(OVERPRICED_NICHE_TLDS)]
    );

    const rowsRes = await query(
      `SELECT id, wholesale_cost, retail_register_price, retail_renew_price, retail_transfer_price
         FROM tld_pricing
        WHERE is_active = TRUE
          AND wholesale_cost > 0`
    );

    for (const row of rowsRes.rows as Array<{
      id: string;
      wholesale_cost: string | number;
      retail_register_price: string | number;
      retail_renew_price: string | number;
      retail_transfer_price: string | number;
    }>) {
      const wholesale = Number(row.wholesale_cost);
      const curReg = Number(row.retail_register_price);
      const curRenew = Number(row.retail_renew_price);
      const curTransfer = Number(row.retail_transfer_price);
      if (!Number.isFinite(wholesale) || wholesale <= 0) continue;

      const nextReg = computeCompetitiveRetailPrice(wholesale);

      // Estimate renewal/transfer wholesale safely when higher than 1st-year promo cost
      const estRenewWholesale = curRenew > wholesale * 1.2 ? curRenew / 1.25 : wholesale;
      const rawNextRenew = computeCompetitiveRetailPrice(estRenewWholesale);
      const nextRenew = Math.min(
        curRenew,
        Math.max(Math.round((estRenewWholesale + 1.5) * 100) / 100, rawNextRenew)
      );

      const estTransferWholesale = curTransfer > wholesale * 1.2 ? curTransfer / 1.25 : wholesale;
      const rawNextTransfer = computeCompetitiveRetailPrice(estTransferWholesale);
      const nextTransfer = Math.min(
        curTransfer,
        Math.max(Math.round((estTransferWholesale + 1.5) * 100) / 100, rawNextTransfer)
      );

      if (nextReg !== curReg || nextRenew !== curRenew || nextTransfer !== curTransfer) {
        await query(
          `UPDATE tld_pricing
              SET retail_register_price = $2,
                  retail_renew_price = $3,
                  retail_transfer_price = $4,
                  updated_at = NOW()
            WHERE id = $1`,
          [row.id, nextReg, nextRenew, nextTransfer]
        );
      }
    }

    await query(
      `INSERT INTO platform_settings (key, value, updated_by)
       VALUES ($1, 'true'::jsonb, 'system')
       ON CONFLICT (key) DO NOTHING`,
      [COMPETITIVE_PRICING_FLAG_KEY]
    );

    competitivePricingApplied = true;
  } catch {
    // Non-fatal in unmigrated or test environments without platform_settings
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
