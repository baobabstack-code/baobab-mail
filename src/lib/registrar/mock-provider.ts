import crypto from "crypto";
import { query } from "@/lib/database";
import {
  type DomainAvailabilityResult,
  type RegisterDomainInput,
  type RegisterDomainResult,
  type RegistrarDomainInfo,
  type RegistrarProvider,
  type RenewCheckResult,
  type RenewDomainInput,
  type RenewDomainResult,
  RegistrarError,
} from "./types";

const RESERVED_TAKEN = new Set([
  "google.com",
  "example.com",
  "example.net",
  "example.org",
  "baobabstack.com",
  "resend.com",
  "stripe.com",
  "github.com",
  "vercel.com",
]);

const DEFAULT_NAMESERVERS = ["ns1.baobabstack.com", "ns2.baobabstack.com"];

function parseDomainParts(domainName: string): { sld: string; tld: string } {
  const clean = domainName.trim().toLowerCase();
  const idx = clean.indexOf(".");
  if (idx <= 0 || idx === clean.length - 1) {
    return { sld: clean, tld: "" };
  }
  return { sld: clean.slice(0, idx), tld: clean.slice(idx + 1) };
}

function isValidDomainSyntax(domainName: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z]{2,})+$/i.test(domainName);
}

/**
 * Local / Beta sandbox implementation of `RegistrarProvider`.
 * Simulates real registry behavior without charging any reseller balance:
 *  - `taken-*` or well-known domains -> NOTAVAILABLE
 *  - `premium-*` or <=3-char `.com`/`.io` -> AVAILABLE + isPremium: true (1-year max)
 *  - `doc-*` -> registration succeeds with status `waiting_for_document`
 *  - `fail-register-*` -> fails during registration to test order refund flagging
 *  - Existing records in `registered_domains` -> NOTAVAILABLE
 */
export class MockRegistrarProvider implements RegistrarProvider {
  public readonly name = "mock" as const;
  public readonly mode = "mock" as const;

  async checkAvailability(domains: string[]): Promise<DomainAvailabilityResult[]> {
    const normalized = domains.map((d) => d.trim().toLowerCase()).filter(Boolean);
    if (normalized.length === 0) return [];

    // Check which domains are already registered locally in our DB
    let existingSet = new Set<string>();
    try {
      const res = await query(
        "SELECT LOWER(domain_name) AS domain_name FROM registered_domains WHERE LOWER(domain_name) = ANY($1::text[])",
        [normalized]
      );
      existingSet = new Set(res.rows.map((r: { domain_name: string }) => r.domain_name));
    } catch {
      // Allow unit tests without live DB
    }

    return normalized.map((domainName) => {
      const { sld, tld } = parseDomainParts(domainName);
      if (!isValidDomainSyntax(domainName)) {
        return {
          domainName,
          tld,
          status: "INVALIDDOMAINNAME",
          available: false,
          isPremium: false,
          isDocumentRequired: false,
          currency: "USD",
          period: 1,
          reason: "Invalid domain syntax",
        };
      }

      const isTaken =
        RESERVED_TAKEN.has(domainName) ||
        existingSet.has(domainName) ||
        sld.startsWith("taken-") ||
        sld === "taken";

      const isPremium =
        !isTaken &&
        (sld.startsWith("premium-") || (sld.length <= 3 && (tld === "com" || tld === "io")));

      const isDocumentRequired = sld.startsWith("doc-") || tld.endsWith(".tr");

      return {
        domainName,
        tld,
        status: isTaken ? "NOTAVAILABLE" : "AVAILABLE",
        available: !isTaken,
        isPremium,
        isDocumentRequired,
        wholesalePrice: isPremium ? 249.0 : undefined,
        currency: "USD",
        period: 1,
        reason: isTaken ? "Domain exists" : null,
      };
    });
  }

  async registerDomain(input: RegisterDomainInput): Promise<RegisterDomainResult> {
    const correlationId = `mock-${crypto.randomUUID()}`;
    const domainName = input.domainName.trim().toLowerCase();
    const { sld } = parseDomainParts(domainName);

    if (!isValidDomainSyntax(domainName)) {
      throw new RegistrarError({
        code: "Dna.DomainService:Domain:10044",
        message: "Invalid domain name.",
        details: `${domainName} failed syntax validation`,
        correlationId,
      });
    }

    if (sld.startsWith("fail-register")) {
      throw new RegistrarError({
        code: "Dna.DomainService:Domain:1026",
        message: "Domain was taken at the registry during checkout.",
        details: `Simulated race failure for ${domainName}`,
        correlationId,
      });
    }

    if (RESERVED_TAKEN.has(domainName) || sld.startsWith("taken-")) {
      throw new RegistrarError({
        code: "Dna.DomainService:Domain:1026",
        message: "This domain is already registered.",
        details: `${domainName} is unavailable`,
        correlationId,
      });
    }

    const years = Math.max(1, Math.min(10, Math.floor(input.years || 1)));
    const expires = new Date();
    expires.setUTCFullYear(expires.getUTCFullYear() + years);

    const requiresDoc = sld.startsWith("doc-");
    const nameServers =
      input.nameServers && input.nameServers.length >= 2 ? input.nameServers : DEFAULT_NAMESERVERS;

    return {
      success: true,
      domainId: `mock-dom-${crypto.randomUUID()}`,
      domainName,
      rawStatus: requiresDoc ? "WaitingForDocument" : "Active",
      status: requiresDoc ? "waiting_for_document" : "active",
      expirationDate: expires.toISOString(),
      correlationId,
      nameServers,
      message: requiresDoc
        ? "Registration submitted — awaiting registry documents."
        : "Domain registration successful (Beta sandbox).",
    };
  }

  async checkRenewability(domainName: string, years: number): Promise<RenewCheckResult> {
    const clean = domainName.trim().toLowerCase();
    const { sld, tld } = parseDomainParts(clean);
    const isPremium = sld.startsWith("premium-") || (sld.length <= 3 && (tld === "com" || tld === "io"));

    if (years < 1 || years > 10) {
      return {
        renewable: false,
        renewalLock: false,
        errorCode: "Dna.DomainService:Domain:10022",
        isPremium,
        premiumPrice: isPremium ? 249.0 : null,
        premiumCurrency: isPremium ? "USD" : null,
      };
    }

    if (isPremium && years > 1) {
      return {
        renewable: false,
        renewalLock: false,
        errorCode: "Dna.DomainService:Domain:10071",
        isPremium: true,
        premiumPrice: 249.0,
        premiumCurrency: "USD",
      };
    }

    return {
      renewable: true,
      renewalLock: false,
      errorCode: null,
      isPremium,
      premiumPrice: isPremium ? 249.0 : null,
      premiumCurrency: isPremium ? "USD" : null,
    };
  }

  async renewDomain(input: RenewDomainInput): Promise<RenewDomainResult> {
    const correlationId = `mock-${crypto.randomUUID()}`;
    const domainName = input.domainName.trim().toLowerCase();
    const years = Math.max(1, Math.min(10, Math.floor(input.years || 1)));

    let baseExpiry = new Date();
    let domainId = `mock-dom-${crypto.randomUUID()}`;
    try {
      const res = await query(
        "SELECT registrar_domain_id, expires_at FROM registered_domains WHERE LOWER(domain_name) = $1 LIMIT 1",
        [domainName]
      );
      if (res.rows[0]) {
        domainId = res.rows[0].registrar_domain_id || domainId;
        const current = new Date(res.rows[0].expires_at);
        if (!Number.isNaN(current.getTime()) && current > baseExpiry) {
          baseExpiry = current;
        }
      }
    } catch {
      // ignore in unit tests
    }

    baseExpiry.setUTCFullYear(baseExpiry.getUTCFullYear() + years);

    return {
      success: true,
      domainId,
      domainName,
      status: "Active",
      expirationDate: baseExpiry.toISOString(),
      correlationId,
      message: `Domain renewed for ${years} year${years === 1 ? "" : "s"} (Beta sandbox).`,
    };
  }

  async getDomainInfo(domainName: string): Promise<RegistrarDomainInfo | null> {
    const clean = domainName.trim().toLowerCase();
    try {
      const res = await query(
        "SELECT * FROM registered_domains WHERE LOWER(domain_name) = $1 LIMIT 1",
        [clean]
      );
      if (!res.rows[0]) return null;
      const row = res.rows[0];
      const expiresAt = new Date(row.expires_at);
      const remainingDay = Math.ceil((expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
      return {
        domainName: row.domain_name,
        status: row.status === "active" ? "Active" : row.status,
        expirationDate: expiresAt.toISOString(),
        renewalMode: row.auto_renew ? "AutoRenew" : "AutoExpire",
        lockStatus: Boolean(row.transfer_lock),
        privacyProtectionStatus: Boolean(row.whois_privacy),
        nameservers: Array.isArray(row.nameservers) ? row.nameservers : DEFAULT_NAMESERVERS,
        remainingDay,
      };
    } catch {
      return null;
    }
  }

  async updateNameservers(
    domainName: string,
    nameservers: string[]
  ): Promise<{ correlationId: string }> {
    const correlationId = `mock-${crypto.randomUUID()}`;
    const unique = Array.from(new Set(nameservers.map((ns) => ns.trim().toLowerCase()).filter(Boolean)));
    if (unique.length < 2 || unique.length > 13) {
      throw new RegistrarError({
        code: "Dna.DomainService:Dns:10022",
        message: "Provide between 2 and 13 unique name servers.",
        details: `${domainName} received ${unique.length} nameservers`,
        correlationId,
      });
    }
    return { correlationId };
  }

  async setWhoisPrivacy(_domainName: string, _enabled: boolean): Promise<{ correlationId: string }> {
    void _domainName;
    void _enabled;
    return { correlationId: `mock-${crypto.randomUUID()}` };
  }

  async setAutoRenew(_domainName: string, _enabled: boolean): Promise<{ correlationId: string }> {
    void _domainName;
    void _enabled;
    return { correlationId: `mock-${crypto.randomUUID()}` };
  }

  async setTransferLock(_domainName: string, _locked: boolean): Promise<{ correlationId: string }> {
    void _domainName;
    void _locked;
    return { correlationId: `mock-${crypto.randomUUID()}` };
  }
}
