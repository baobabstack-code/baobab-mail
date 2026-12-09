import crypto from "crypto";
import dns from "dns/promises";
import {
  type DomainAvailabilityResult,
  type RegisterDomainInput,
  type RegisterDomainResult,
  type RegistrarDomainInfo,
  type RegistrarMode,
  type RegistrarProvider,
  type RegistrarTldCatalogueItem,
  type RenewCheckResult,
  type RenewDomainInput,
  type RenewDomainResult,
  RegistrarError,
} from "./types";

const NAMECOM_SANDBOX_BASE_URL = "https://api.dev.name.com";
const NAMECOM_LIVE_BASE_URL = "https://api.name.com";
const CATALOGUE_TTL_MS = 60 * 60 * 1000;

async function probeDomainViaDns(domainName: string): Promise<DomainAvailabilityResult> {
  const tld = domainName.split(".").slice(1).join(".");
  const withTimeout = <T,>(p: Promise<T>, ms = 2500): Promise<T> =>
    Promise.race([
      p,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("DNS_TIMEOUT")), ms)),
    ]);

  try {
    const ns = await withTimeout(dns.resolveNs(domainName));
    if (Array.isArray(ns) && ns.length > 0) {
      return {
        domainName,
        tld,
        status: "NOTAVAILABLE",
        available: false,
        isPremium: false,
        isDocumentRequired: false,
        currency: "USD",
        period: 1,
        reason: "Active nameservers found",
      };
    }
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "ENOTFOUND" || code === "NXDOMAIN") {
      return {
        domainName,
        tld,
        status: "AVAILABLE",
        available: true,
        isPremium: false,
        isDocumentRequired: false,
        currency: "USD",
        period: 1,
        reason: "Live DNS registry check",
      };
    }
    if (code === "ENODATA") {
      try {
        const soa = await withTimeout(dns.resolveSoa(domainName));
        if (soa) {
          return {
            domainName,
            tld,
            status: "NOTAVAILABLE",
            available: false,
            isPremium: false,
            isDocumentRequired: false,
            currency: "USD",
            period: 1,
            reason: "Active zone SOA found",
          };
        }
      } catch (soaErr: unknown) {
        const soaCode = (soaErr as { code?: string })?.code;
        if (soaCode === "ENOTFOUND" || soaCode === "NXDOMAIN" || soaCode === "ENODATA") {
          return {
            domainName,
            tld,
            status: "AVAILABLE",
            available: true,
            isPremium: false,
            isDocumentRequired: false,
            currency: "USD",
            period: 1,
            reason: "Live DNS registry check",
          };
        }
      }
    }
  }

  return {
    domainName,
    tld,
    status: "UNKNOWN",
    available: false,
    isPremium: false,
    isDocumentRequired: false,
    currency: "USD",
    period: 1,
    reason: "Registry lookup unavailable",
  };
}

interface NameComErrorBody {
  message?: string;
  details?: string;
}

interface NameComDomain {
  domainName: string;
  nameservers?: string[];
  locked?: boolean;
  autorenewEnabled?: boolean;
  privacyEnabled?: boolean;
  expireDate?: string;
  createDate?: string;
  renewalPrice?: number;
}

/**
 * name.com Core API v1 RegistrarProvider implementation.
 * - Defaults safely to Sandbox (`https://api.dev.name.com`) unless `NAMECOM_API_BASE_URL`
 *   points to `https://api.name.com`.
 * - Authenticates via HTTP Basic Auth (`NAMECOM_USERNAME` + `NAMECOM_API_TOKEN`).
 * - Sends `X-Idempotency-Key` on domain registrations to prevent double-purchases.
 */
export class NameComRegistrarProvider implements RegistrarProvider {
  public readonly name = "namecom" as const;
  public readonly mode: RegistrarMode;

  private readonly baseUrl: string;
  private readonly username: string;
  private readonly apiToken: string;
  private catalogueCache: { fetchedAt: number; items: RegistrarTldCatalogueItem[] } | null = null;

  constructor(config?: { baseUrl?: string; username?: string; apiToken?: string }) {
    const rawBase = (config?.baseUrl || process.env.NAMECOM_API_BASE_URL || NAMECOM_SANDBOX_BASE_URL).trim();
    this.baseUrl = rawBase.replace(/\/+$/, "");
    this.username = (config?.username || process.env.NAMECOM_USERNAME || "").trim();
    this.apiToken = (config?.apiToken || process.env.NAMECOM_API_TOKEN || "").trim();
    this.mode = this.baseUrl === NAMECOM_LIVE_BASE_URL ? "live" : "ote";
  }

  private get authHeader(): string {
    return `Basic ${Buffer.from(`${this.username}:${this.apiToken}`).toString("base64")}`;
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    opts?: {
      body?: unknown;
      idempotencyKey?: string;
      timeoutMs?: number;
    }
  ): Promise<{ data: T; correlationId: string }> {
    if (!this.username || !this.apiToken) {
      throw new RegistrarError({
        code: "NameCom.Auth:MissingCredentials",
        message: "name.com credentials (NAMECOM_USERNAME and NAMECOM_API_TOKEN) are not configured.",
        httpStatus: 500,
      });
    }

    const correlationId = `baobab-${crypto.randomUUID()}`;
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Authorization: this.authHeader,
      Accept: "application/json",
      "X-Correlation-ID": correlationId,
    };
    if (opts?.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (opts?.idempotencyKey) {
      headers["X-Idempotency-Key"] = opts.idempotencyKey;
    }

    const response = await fetch(url, {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(opts?.timeoutMs ?? 20000),
    });

    const rawText = await response.text();
    let parsed: unknown = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const errBody = (parsed || {}) as NameComErrorBody;
      const message = errBody.message || `name.com request failed (HTTP ${response.status})`;
      const details = errBody.details || rawText.slice(0, 400);
      throw new RegistrarError({
        code: `NameCom.Http:${response.status}`,
        message,
        details,
        httpStatus: response.status,
        correlationId,
        retryable: response.status === 429 || response.status >= 500,
      });
    }

    return { data: parsed as T, correlationId };
  }

  /**
   * Checks availability for up to 50 domains per request via `POST /core/v1/domains:checkAvailability`.
   * Important: never URL-encode the `:` in `:checkAvailability`.
   */
  async checkAvailability(domains: string[]): Promise<DomainAvailabilityResult[]> {
    const clean = Array.from(new Set(domains.map((d) => d.trim().toLowerCase()).filter(Boolean)));
    if (clean.length === 0) return [];

    const resultMap = new Map<string, DomainAvailabilityResult>();

    for (let i = 0; i < clean.length; i += 50) {
      const batch = clean.slice(i, i + 50);
      try {
        const { data } = await this.request<{
          results?: Array<{
            domainName: string;
            sld?: string;
            tld?: string;
            purchasable?: boolean;
            premium?: boolean;
            purchasePrice?: number;
            purchaseType?: string;
            renewalPrice?: number;
          }>;
        }>("POST", "/core/v1/domains:checkAvailability", {
          body: { domainNames: batch, purchaseType: "registration" },
        });

        for (const r of data?.results || []) {
          const key = r.domainName.trim().toLowerCase();
          const available = Boolean(r.purchasable);
          resultMap.set(key, {
            domainName: key,
            tld: (r.tld || key.split(".").slice(1).join(".")).trim().toLowerCase(),
            status: available ? "AVAILABLE" : "NOTAVAILABLE",
            available,
            isPremium: Boolean(r.premium),
            isDocumentRequired: false,
            wholesalePrice: typeof r.purchasePrice === "number" ? r.purchasePrice : undefined,
            currency: "USD",
            period: 1,
            reason: available ? null : "Registered or unavailable at name.com",
          });
        }
      } catch (err) {
        if (err instanceof RegistrarError && err.httpStatus === 401) {
          throw err;
        }
      }
    }

    // Probe any regional ccTLDs omitted by name.com via live DNS
    const omitted = clean.filter((d) => !resultMap.has(d));
    if (omitted.length > 0 && process.env.NODE_ENV !== "test") {
      const probed = await Promise.all(omitted.map((d) => probeDomainViaDns(d)));
      for (const item of probed) {
        resultMap.set(item.domainName, item);
      }
    }

    return clean.map((domainName) => {
      const hit = resultMap.get(domainName);
      if (hit) return hit;
      return {
        domainName,
        tld: domainName.split(".").slice(1).join("."),
        status: "UNKNOWN",
        available: false,
        isPremium: false,
        isDocumentRequired: false,
        currency: "USD",
        period: 1,
        reason: "Not returned by name.com availability lookup",
      };
    });
  }

  async registerDomain(input: RegisterDomainInput): Promise<RegisterDomainResult> {
    const domainName = input.domainName.trim().toLowerCase();
    const c = input.contact;
    const phoneDigits = `${c.phone_country_code || "1"}${c.phone || ""}`.replace(/[^\d]/g, "");
    const contactPayload = {
      firstName: c.first_name,
      lastName: c.last_name,
      companyName: c.organization || "",
      email: c.email,
      phone: phoneDigits ? `+${phoneDigits}` : "+10000000000",
      address1: c.address1,
      city: c.city,
      state: c.state,
      zip: c.postal_code,
      country: c.country.toUpperCase(),
    };

    const idempotencyKey = `baobab-reg-${domainName}-${input.years}-${crypto.randomUUID().slice(0, 8)}`;

    const { data, correlationId } = await this.request<{
      domain?: NameComDomain;
      order?: number;
      totalPaid?: number;
    }>("POST", "/core/v1/domains", {
      idempotencyKey,
      body: {
        domain: {
          domainName,
          nameservers: input.nameServers && input.nameServers.length >= 2 ? input.nameServers : undefined,
          contacts: {
            registrant: contactPayload,
            admin: contactPayload,
            tech: contactPayload,
            billing: contactPayload,
          },
          privacyEnabled: true,
          autorenewEnabled: false,
          locked: true,
        },
        years: input.years,
        purchaseType: "registration",
      },
    });

    const d = data?.domain;
    const fallbackExpiry = new Date(Date.now() + input.years * 365 * 86400 * 1000).toISOString();

    return {
      success: true,
      domainId: data?.order ? String(data.order) : domainName,
      domainName: d?.domainName || domainName,
      rawStatus: "Active",
      status: "active",
      expirationDate: d?.expireDate || fallbackExpiry,
      nameServers: d?.nameservers || input.nameServers || [],
      correlationId,
    };
  }

  async checkRenewability(domainName: string, years: number): Promise<RenewCheckResult> {
    const clean = domainName.trim().toLowerCase();
    const { data } = await this.request<{
      premium?: boolean;
      renewalPrice?: number | null;
    }>("GET", `/core/v1/domains/${encodeURIComponent(clean)}:getPricing?years=${encodeURIComponent(String(years))}`);

    const renewable = data?.renewalPrice !== null && data?.renewalPrice !== undefined;
    const isPremium = Boolean(data?.premium);
    return {
      renewable,
      renewalLock: false,
      errorCode: null,
      isPremium,
      premiumPrice: isPremium && typeof data?.renewalPrice === "number" ? data.renewalPrice : null,
      premiumCurrency: isPremium ? "USD" : null,
    };
  }

  async renewDomain(input: RenewDomainInput): Promise<RenewDomainResult> {
    const clean = input.domainName.trim().toLowerCase();
    const pricing = await this.checkRenewability(clean, input.years);
    const body: Record<string, unknown> = { years: input.years };
    if (pricing.isPremium && typeof pricing.premiumPrice === "number") {
      body.purchasePrice = pricing.premiumPrice;
    }

    const { data, correlationId } = await this.request<{
      domain?: NameComDomain;
      order?: number;
    }>("POST", `/core/v1/domains/${encodeURIComponent(clean)}:renew`, { body });

    const fallbackExpiry = new Date(Date.now() + input.years * 365 * 86400 * 1000).toISOString();
    return {
      success: true,
      domainId: data?.order ? String(data.order) : clean,
      domainName: data?.domain?.domainName || clean,
      status: "Active",
      expirationDate: data?.domain?.expireDate || fallbackExpiry,
      correlationId,
    };
  }

  async getDomainInfo(domainName: string): Promise<RegistrarDomainInfo | null> {
    const clean = domainName.trim().toLowerCase();
    try {
      const { data } = await this.request<NameComDomain>("GET", `/core/v1/domains/${encodeURIComponent(clean)}`);
      if (!data?.domainName) return null;
      const expMs = data.expireDate ? Date.parse(data.expireDate) : Date.now();
      const remainingDay = Math.max(0, Math.round((expMs - Date.now()) / 86400_000));
      return {
        domainName: data.domainName,
        status: "Active",
        expirationDate: data.expireDate || new Date().toISOString(),
        renewalMode: data.autorenewEnabled ? "AutoRenew" : "AutoExpire",
        lockStatus: Boolean(data.locked),
        privacyProtectionStatus: Boolean(data.privacyEnabled),
        nameservers: data.nameservers || [],
        remainingDay,
      };
    } catch (err) {
      if (err instanceof RegistrarError && err.httpStatus === 404) return null;
      throw err;
    }
  }

  async updateNameservers(domainName: string, nameservers: string[]): Promise<{ correlationId: string }> {
    const clean = domainName.trim().toLowerCase();
    const { correlationId } = await this.request<NameComDomain>(
      "POST",
      `/core/v1/domains/${encodeURIComponent(clean)}:setNameservers`,
      { body: { nameservers } }
    );
    return { correlationId };
  }

  async setWhoisPrivacy(domainName: string, enabled: boolean): Promise<{ correlationId: string }> {
    const clean = domainName.trim().toLowerCase();
    const { correlationId } = await this.request<NameComDomain>(
      "PATCH",
      `/core/v1/domains/${encodeURIComponent(clean)}`,
      { body: { privacyEnabled: enabled } }
    );
    return { correlationId };
  }

  async setAutoRenew(domainName: string, enabled: boolean): Promise<{ correlationId: string }> {
    const clean = domainName.trim().toLowerCase();
    const { correlationId } = await this.request<NameComDomain>(
      "PATCH",
      `/core/v1/domains/${encodeURIComponent(clean)}`,
      { body: { autorenewEnabled: enabled } }
    );
    return { correlationId };
  }

  async setTransferLock(domainName: string, locked: boolean): Promise<{ correlationId: string }> {
    const clean = domainName.trim().toLowerCase();
    const { correlationId } = await this.request<NameComDomain>(
      "PATCH",
      `/core/v1/domains/${encodeURIComponent(clean)}`,
      { body: { locked } }
    );
    return { correlationId };
  }

  /**
   * Fetches TLD wholesale/account-level pricing from `GET /core/v1/tldpricing` (cached 1h).
   */
  async fetchTldCatalogue(filterText?: string): Promise<RegistrarTldCatalogueItem[]> {
    if (this.catalogueCache && Date.now() - this.catalogueCache.fetchedAt < CATALOGUE_TTL_MS) {
      return filterText
        ? this.catalogueCache.items.filter((i) => i.tld.includes(filterText.toLowerCase()))
        : this.catalogueCache.items;
    }

    const items: RegistrarTldCatalogueItem[] = [];
    let page = 1;
    const maxPages = 5;

    while (page <= maxPages) {
      const { data } = await this.request<{
        nextPage?: number | null;
        pricing?: Array<{
          tld?: string;
          registrationprice?: number;
          renewalprice?: number;
          transferinprice?: number;
          registrationPrice?: number;
          renewalPrice?: number;
          transferInPrice?: number;
          minDuration?: number;
          maxDuration?: number;
        }>;
      }>("GET", `/core/v1/tldpricing?perPage=1000&page=${page}&duration=1`);

      for (const row of data?.pricing || []) {
        if (!row.tld) continue;
        const tld = row.tld.startsWith(".") ? row.tld.toLowerCase() : `.${row.tld.toLowerCase()}`;
        const reg = row.registrationprice ?? row.registrationPrice;
        const ren = row.renewalprice ?? row.renewalPrice;
        const trn = row.transferinprice ?? row.transferInPrice;
        items.push({
          tld,
          wholesaleRegister: typeof reg === "number" ? reg : undefined,
          wholesaleRenew: typeof ren === "number" ? ren : undefined,
          wholesaleTransfer: typeof trn === "number" ? trn : undefined,
          currency: "USD",
          minYears: row.minDuration || 1,
          maxYears: row.maxDuration || 10,
          isPrivacyAvailable: true,
          isDocumentRequired: false,
        });
      }

      if (!data?.nextPage) break;
      page = data.nextPage;
    }

    this.catalogueCache = { fetchedAt: Date.now(), items };
    return filterText
      ? items.filter((i) => i.tld.includes(filterText.toLowerCase()))
      : items;
  }
}
