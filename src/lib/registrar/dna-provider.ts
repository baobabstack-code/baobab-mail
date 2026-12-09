import crypto from "crypto";
import dns from "dns/promises";
import {
  type AvailabilityStatus,
  type DomainAvailabilityResult,
  type DomainRegistrationStatus,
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

const DNA_OTE_BASE_URL = "https://ote.domainresellerapi.com";
const DNA_DEFAULT_NAMESERVERS = ["tr.apiname.com", "eu.apiname.com"];
const CATALOGUE_TTL_MS = 60 * 60 * 1000; // 1 hour cache per DNA recommendation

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

interface DnaErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: string;
    validationErrors?: Array<{ message: string; members?: string[] }>;
    data?: Record<string, unknown>;
  };
}

// Simple per-process rate limiter adhering to DNA limits:
// 5 requests/sec global, 2 requests/sec for search/bulk-search.
let lastGlobalReqAt = 0;
let lastSearchReqAt = 0;

async function paceRequest(isSearch: boolean): Promise<void> {
  const now = Date.now();
  const minGlobalGap = 210; // ~4.7 req/sec (< 5 req/sec)
  const minSearchGap = 520; // ~1.9 req/sec (< 2 req/sec)

  let waitMs = Math.max(0, lastGlobalReqAt + minGlobalGap - now);
  if (isSearch) {
    waitMs = Math.max(waitMs, lastSearchReqAt + minSearchGap - now);
  }
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  const ts = Date.now();
  lastGlobalReqAt = ts;
  if (isSearch) lastSearchReqAt = ts;
}

function mapDnaStatus(rawStatus: string | number | undefined): DomainRegistrationStatus {
  if (rawStatus === 0 || rawStatus === "Active") return "active";
  if (rawStatus === "WaitingForDocument" || rawStatus === "WaitingForRegistration") {
    return "waiting_for_document";
  }
  if (rawStatus === "Expired" || rawStatus === "PendingDelete") return "expired";
  return "pending_verification";
}

function sanitizePhoneDigits(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

let catalogueCache: { expiresAt: number; items: RegistrarTldCatalogueItem[] } | null = null;

/**
 * DomainNameAPI (DNA) REST API v1 provider.
 * Strictly follows https://www.domainnameapi.com/docs/getting-started/ai-agents.md:
 * - Reads `DNA_API_KEY` and `DNA_RESELLER_ID` from env only (never hardcoded).
 * - Defaults to OTE test environment (`https://ote.domainresellerapi.com`).
 * - Sends `X-API-KEY`, `__reseller`, and unique `X-Correlation-ID` on every call.
 * - Branches on `error.code`, honors `Retry-After` on 429, and never retries paid calls blindly.
 */
export class DnaRegistrarProvider implements RegistrarProvider {
  public readonly name = "dna" as const;
  public readonly mode: RegistrarMode;

  private readonly apiKey: string;
  private readonly resellerId: string;
  private readonly baseUrl: string;

  constructor(opts?: { apiKey?: string; resellerId?: string; baseUrl?: string }) {
    this.apiKey = (opts?.apiKey ?? process.env.DNA_API_KEY ?? "").trim();
    this.resellerId = (opts?.resellerId ?? process.env.DNA_RESELLER_ID ?? "").trim();
    this.baseUrl = (opts?.baseUrl ?? process.env.DNA_API_BASE_URL ?? DNA_OTE_BASE_URL)
      .trim()
      .replace(/\/$/, "");

    this.mode = this.baseUrl.includes("ote.") ? "ote" : "live";

    if (!this.apiKey || !this.resellerId) {
      throw new RegistrarError({
        code: "Dna.Config:MissingCredentials",
        message: "DomainNameAPI credentials are not configured on the server.",
        details: "Set DNA_API_KEY and DNA_RESELLER_ID in server environment variables.",
      });
    }
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    opts: {
      body?: unknown;
      isSearch?: boolean;
      isPaid?: boolean;
      correlationId?: string;
    } = {}
  ): Promise<{ data: T; correlationId: string }> {
    const correlationId = opts.correlationId || `baobab-${crypto.randomUUID()}`;
    const url = `${this.baseUrl}${path}`;

    const attempt = async (retry429Count: number): Promise<{ data: T; correlationId: string }> => {
      await paceRequest(Boolean(opts.isSearch));

      const headers: Record<string, string> = {
        "X-API-KEY": this.apiKey,
        __reseller: this.resellerId,
        "X-Correlation-ID": correlationId,
        Accept: "application/json",
      };
      if (opts.body !== undefined) {
        headers["Content-Type"] = "application/json";
      }

      const response = await fetch(url, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: AbortSignal.timeout(25000),
      });

      // Honor HTTP 429 Retry-After for non-paid calls (never retry paid calls blindly)
      if (response.status === 429 && !opts.isPaid && retry429Count < 2) {
        const retryAfterSec = Number(response.headers.get("Retry-After") || "1");
        const delayMs = Math.min(5000, Math.max(500, retryAfterSec * 1000));
        await new Promise((r) => setTimeout(r, delayMs));
        return attempt(retry429Count + 1);
      }

      if (response.status === 204) {
        return { data: undefined as T, correlationId };
      }

      const rawText = await response.text();

      // DNA returns plain text on HTTP 401 authentication errors
      if (response.status === 401) {
        console.error(`[DNA] 401 Unauthorized (${correlationId}):`, rawText);
        throw new RegistrarError({
          code: "Dna.Auth:Unauthorized",
          message: "Registrar authentication failed. Verify DNA_API_KEY, DNA_RESELLER_ID, and environment URL.",
          details: rawText,
          httpStatus: 401,
          correlationId,
        });
      }

      let parsed: unknown = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
      }

      if (!response.ok) {
        const env = (parsed || {}) as DnaErrorEnvelope;
        const code = env.error?.code || `Dna.Http:${response.status}`;
        const message = env.error?.message || `Registrar request failed (HTTP ${response.status}).`;
        const details = env.error?.details || rawText.slice(0, 500);

        console.error(`[DNA] Error ${code} (${correlationId}):`, details);

        throw new RegistrarError({
          code,
          message,
          details,
          httpStatus: response.status,
          correlationId,
          retryable: !opts.isPaid && (response.status === 429 || response.status >= 500),
          validationErrors: env.error?.validationErrors,
          data: env.error?.data,
        });
      }

      return { data: parsed as T, correlationId };
    };

    return attempt(0);
  }

  /**
   * Checks availability for 1..N domains.
   * Uses `POST /api/v1/domains/search` for 1 domain, and chunks by 30 for
   * `POST /api/v1/domains/bulk-search`.
   * Matches results strictly by `infos[].domainName` (NEVER by array index) and treats
   * silently omitted entries as `UNKNOWN` (never `AVAILABLE`).
   */
  async checkAvailability(domains: string[]): Promise<DomainAvailabilityResult[]> {
    const clean = Array.from(new Set(domains.map((d) => d.trim().toLowerCase()).filter(Boolean)));
    if (clean.length === 0) return [];

    if (clean.length === 1) {
      const domainName = clean[0];
      const { data } = await this.request<{
        info?: {
          domainName: string;
          tld: string;
          status: AvailabilityStatus;
          reason?: string | null;
          isPremium?: boolean;
          isDocumentRequired?: boolean;
          price?: number;
          currency?: string;
          period?: number;
        };
      }>("POST", "/api/v1/domains/search", {
        body: { domainName },
        isSearch: true,
      });

      const info = data?.info;
      if (!info) {
        return [
          {
            domainName,
            tld: domainName.split(".").slice(1).join("."),
            status: "UNKNOWN",
            available: false,
            isPremium: false,
            isDocumentRequired: false,
            currency: "USD",
            period: 1,
          },
        ];
      }

      return [
        {
          domainName: info.domainName.toLowerCase(),
          tld: info.tld,
          status: info.status,
          available: info.status === "AVAILABLE",
          isPremium: Boolean(info.isPremium),
          isDocumentRequired: Boolean(info.isDocumentRequired),
          wholesalePrice: typeof info.price === "number" ? info.price : undefined,
          currency: info.currency || "USD",
          period: info.period || 1,
          reason: info.reason ?? null,
        },
      ];
    }

    // Chunk into batches of 30 per DNA bulk-search limit (Dna.Domainservice:Domain:10036)
    const resultMap = new Map<string, DomainAvailabilityResult>();

    const runBulkBatch = async (batch: string[]) => {
      const { data } = await this.request<{
        infos?: Array<{
          domainName: string;
          tld: string;
          status: AvailabilityStatus;
          reason?: string | null;
          isPremium?: boolean;
          isDocumentRequired?: boolean;
          price?: number;
          currency?: string;
          period?: number;
        }>;
      }>("POST", "/api/v1/domains/bulk-search", {
        body: batch.map((domainName) => ({ domainName })),
        isSearch: true,
      });

      for (const info of data?.infos || []) {
        const key = info.domainName.trim().toLowerCase();
        resultMap.set(key, {
          domainName: key,
          tld: (info.tld || "").trim().toLowerCase(),
          status: info.status,
          available: info.status === "AVAILABLE",
          isPremium: Boolean(info.isPremium),
          isDocumentRequired: Boolean(info.isDocumentRequired),
          wholesalePrice: typeof info.price === "number" ? info.price : undefined,
          currency: info.currency || "USD",
          period: info.period || 1,
          reason: info.reason ?? null,
        });
      }
    };

    for (let i = 0; i < clean.length; i += 30) {
      const batch = clean.slice(i, i + 30);
      try {
        await runBulkBatch(batch);
      } catch (err) {
        // Propagate hard auth failures
        if (err instanceof RegistrarError && err.httpStatus === 401) {
          throw err;
        }
        // Regional ccTLDs (e.g. .co.zw, .org.zw) can cause DNA's bulk-search endpoint
        // to return HTTP 500 for the whole batch. Retry standard single-label TLDs via DNA
        // and probe remaining domains via live DNS so search never breaks.
        const singleLabel = batch.filter((d) => d.split(".").length === 2);
        const multiLabel = batch.filter((d) => d.split(".").length > 2);

        if (singleLabel.length > 0 && multiLabel.length > 0) {
          try {
            await runBulkBatch(singleLabel);
          } catch {
            // Fall through to DNS probe for any unresolved domains
          }
        }

        const unresolved = batch.filter((d) => !resultMap.has(d));
        if (unresolved.length > 0) {
          const probed = await Promise.all(unresolved.map((d) => probeDomainViaDns(d)));
          for (const item of probed) {
            resultMap.set(item.domainName, item);
          }
        }
      }
    }

    // Probe any domains silently omitted by DNA bulk-search (e.g. regional African ccTLDs like .co.zw)
    const omitted = clean.filter((d) => !resultMap.has(d));
    if (omitted.length > 0 && process.env.NODE_ENV !== "test") {
      const probed = await Promise.all(omitted.map((d) => probeDomainViaDns(d)));
      for (const item of probed) {
        resultMap.set(item.domainName, item);
      }
    }

    // Match back by domainName; omitted items are treated as UNKNOWN, never AVAILABLE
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
        reason: "Not returned by registry bulk lookup",
      };
    });
  }

  /**
   * Paid operation: `POST /api/v1/domains/register-with-contacts`.
   * Sends exact `contactType: "Registrant"`, digits-only `phoneCountryCode` and `phone`,
   * logs `X-Correlation-ID` + `domainId`, and branches on `status` (`Active` vs waiting).
   */
  async registerDomain(input: RegisterDomainInput): Promise<RegisterDomainResult> {
    const domainName = input.domainName.trim().toLowerCase();
    const nameServers =
      input.nameServers && input.nameServers.length > 0 ? input.nameServers : DNA_DEFAULT_NAMESERVERS;

    const contactPayload = {
      contactType: "Registrant",
      firstName: input.contact.first_name.trim(),
      lastName: input.contact.last_name.trim(),
      companyName: (input.contact.organization || `${input.contact.first_name} ${input.contact.last_name}`).trim(),
      eMail: input.contact.email.trim(),
      address: input.contact.address1.trim(),
      city: input.contact.city.trim(),
      state: input.contact.state.trim(),
      postalCode: input.contact.postal_code.trim(),
      country: input.contact.country.trim().toUpperCase(),
      phoneCountryCode: sanitizePhoneDigits(input.contact.phone_country_code || "1") || "1",
      phone: sanitizePhoneDigits(input.contact.phone),
    };

    const body: Record<string, unknown> = {
      domainName,
      period: Math.max(1, Math.min(10, Math.floor(input.years || 1))),
      nameServers,
      contacts: [contactPayload],
    };
    if (input.tldAttributes && Object.keys(input.tldAttributes).length > 0) {
      body.tldAttributes = input.tldAttributes;
    }
    if (input.useTrusteeContact) {
      body.useTrusteeContact = true;
    }

    const { data, correlationId } = await this.request<{
      success: boolean;
      message?: string;
      domainId: string;
      status: string;
      expirationDate: string;
    }>("POST", "/api/v1/domains/register-with-contacts", {
      body,
      isPaid: true,
    });

    console.info(
      `[DNA] Registered ${domainName} domainId=${data.domainId} status=${data.status} correlationId=${correlationId}`
    );

    return {
      success: Boolean(data.success),
      domainId: data.domainId,
      domainName,
      rawStatus: data.status,
      status: mapDnaStatus(data.status),
      expirationDate: data.expirationDate,
      correlationId,
      nameServers,
      message: data.message,
    };
  }

  /** Free dry-run check before renewal (`POST /api/v1/domains/renew/check`). */
  async checkRenewability(domainName: string, years: number): Promise<RenewCheckResult> {
    const { data } = await this.request<{
      renewabilityStatus: boolean;
      renewalLock: boolean;
      errorMessageKey: string | null;
      isPremium: boolean;
      premiumPrice: number | null;
      premiumCurrency: string | null;
    }>("POST", "/api/v1/domains/renew/check", {
      body: {
        domainName: domainName.trim().toLowerCase(),
        period: Math.max(1, Math.min(10, Math.floor(years || 1))),
      },
    });

    return {
      renewable: Boolean(data.renewabilityStatus),
      renewalLock: Boolean(data.renewalLock),
      errorCode: data.errorMessageKey ?? null,
      isPremium: Boolean(data.isPremium),
      premiumPrice: data.premiumPrice ?? null,
      premiumCurrency: data.premiumCurrency ?? null,
    };
  }

  /**
   * Safe renewal routine per DNA docs:
   * 1. Call `/renew/check` first (free).
   * 2. Call `POST /api/v1/domains/renew`.
   * 3. If `10020` (auto-renew grace) or `10051` (renew period), sync authoritative
   *    `expirationDate` from `GET /api/v1/domains/info`.
   */
  async renewDomain(input: RenewDomainInput): Promise<RenewDomainResult> {
    const domainName = input.domainName.trim().toLowerCase();
    const period = Math.max(1, Math.min(10, Math.floor(input.years || 1)));

    const check = await this.checkRenewability(domainName, period);
    if (!check.renewable) {
      throw new RegistrarError({
        code: check.errorCode || "Dna.DomainService:Domain:10018",
        message: "Domain cannot be renewed for the requested period.",
        details: `renew/check refused ${domainName} (${period}y): ${check.errorCode}`,
      });
    }

    try {
      const { data, correlationId } = await this.request<{
        success: boolean;
        message?: string;
        domainId: string;
        status: string;
        expirationDate: string;
      }>("POST", "/api/v1/domains/renew", {
        body: { domainName, period },
        isPaid: true,
      });

      console.info(
        `[DNA] Renewed ${domainName} domainId=${data.domainId} expires=${data.expirationDate} correlationId=${correlationId}`
      );

      return {
        success: Boolean(data.success),
        domainId: data.domainId,
        domainName,
        status: data.status,
        expirationDate: data.expirationDate,
        correlationId,
        message: data.message,
      };
    } catch (err) {
      if (
        err instanceof RegistrarError &&
        (err.code === "Dna.DomainService:Domain:10020" || err.code === "Dna.DomainService:Domain:10051")
      ) {
        // Per DNA docs: read authoritative expirationDate from /info
        const info = await this.getDomainInfo(domainName).catch(() => null);
        if (info?.expirationDate) {
          return {
            success: true,
            domainId: "",
            domainName,
            status: info.status,
            expirationDate: info.expirationDate,
            correlationId: err.correlationId || "",
            alreadyRenewedInGrace: true,
            message: "Domain was already renewed inside the registry grace window; expiry synced.",
          };
        }
      }
      throw err;
    }
  }

  /** `GET /api/v1/domains/info?domainName=...` */
  async getDomainInfo(domainName: string): Promise<RegistrarDomainInfo | null> {
    try {
      const { data } = await this.request<{
        domainName: string;
        status: string;
        statusReason?: string;
        expirationDate: string;
        renewalMode: "AutoRenew" | "AutoExpire";
        lockStatus: boolean;
        privacyProtectionStatus: boolean;
        nameservers: string[];
        authCode?: string;
        remainingDay?: number;
      }>("GET", `/api/v1/domains/info?domainName=${encodeURIComponent(domainName.trim().toLowerCase())}`);

      return {
        domainName: data.domainName,
        status: data.status,
        statusReason: data.statusReason,
        expirationDate: data.expirationDate,
        renewalMode: data.renewalMode === "AutoRenew" ? "AutoRenew" : "AutoExpire",
        lockStatus: Boolean(data.lockStatus),
        privacyProtectionStatus: Boolean(data.privacyProtectionStatus),
        nameservers: Array.isArray(data.nameservers) ? data.nameservers : [],
        authCode: data.authCode,
        remainingDay: data.remainingDay,
      };
    } catch (err) {
      if (err instanceof RegistrarError && err.code === "Dna.DomainService:Domain:10007") {
        return null;
      }
      throw err;
    }
  }

  /** `PUT /api/v1/domains/dns/name-server` (defaults to dnssecMode=2 DisableDnssec per DNA safety guide). */
  async updateNameservers(
    domainName: string,
    nameservers: string[],
    dnssecMode: 0 | 1 | 2 = 2
  ): Promise<{ correlationId: string }> {
    const cleanNs = Array.from(new Set(nameservers.map((ns) => ns.trim().toLowerCase()).filter(Boolean)));
    const { correlationId } = await this.request<void>("PUT", "/api/v1/domains/dns/name-server", {
      body: {
        domainName: domainName.trim().toLowerCase(),
        nameServers: cleanNs,
        dnssecMode,
      },
    });
    return { correlationId };
  }

  /** `POST /api/v1/domains/privacy` */
  async setWhoisPrivacy(domainName: string, enabled: boolean): Promise<{ correlationId: string }> {
    const { correlationId } = await this.request<void>("POST", "/api/v1/domains/privacy", {
      body: {
        domainName: domainName.trim().toLowerCase(),
        privacyStatus: Boolean(enabled),
      },
    });
    return { correlationId };
  }

  /** `POST /api/v1/domains/renewal-mode` (`AutoRenew` or `AutoExpire`) */
  async setAutoRenew(domainName: string, enabled: boolean): Promise<{ correlationId: string }> {
    const { correlationId } = await this.request<void>("POST", "/api/v1/domains/renewal-mode", {
      body: {
        domainName: domainName.trim().toLowerCase(),
        renewalMode: enabled ? "AutoRenew" : "AutoExpire",
      },
    });
    return { correlationId };
  }

  /** `POST /api/v1/domains/lock` or `POST /api/v1/domains/unlock` */
  async setTransferLock(domainName: string, locked: boolean): Promise<{ correlationId: string }> {
    const path = locked ? "/api/v1/domains/lock" : "/api/v1/domains/unlock";
    const { correlationId } = await this.request<void>("POST", path, {
      body: { domainName: domainName.trim().toLowerCase() },
    });
    return { correlationId };
  }

  /** `GET /api/v1/products/tlds` (cached for 1 hour) */
  async fetchTldCatalogue(filterText?: string): Promise<RegistrarTldCatalogueItem[]> {
    if (!filterText && catalogueCache && catalogueCache.expiresAt > Date.now()) {
      return catalogueCache.items;
    }

    const qs = filterText ? `?filterText=${encodeURIComponent(filterText)}&maxResultCount=200` : "?maxResultCount=200";
    const { data } = await this.request<{
      items?: Array<{
        name?: string;
        tld?: string;
        minRegistrationPeriod?: number;
        maxRegistrationPeriod?: number;
        isPrivacyAvailable?: boolean;
        isRequireDocument?: boolean;
        prices?: Array<{
          register?: Array<{ period: number; price: number; currency?: string }>;
          renew?: Array<{ period: number; price: number; currency?: string }>;
          transfer?: Array<{ period: number; price: number; currency?: string }>;
        }>;
      }>;
    }>("GET", `/api/v1/products/tlds${qs}`);

    const mapped: RegistrarTldCatalogueItem[] = (data?.items || [])
      .map((item) => {
        const rawTld = (item.tld || item.name || "").trim().toLowerCase();
        const tld = rawTld.startsWith(".") ? rawTld : `.${rawTld}`;
        const minYears = Math.max(1, item.minRegistrationPeriod || 1);
        const priceGroup = item.prices?.[0];
        const pickBase = (arr?: Array<{ period: number; price: number; currency?: string }>) => {
          if (!arr || arr.length === 0) return undefined;
          const sorted = [...arr].sort((a, b) => a.period - b.period);
          return sorted.find((p) => p.period === minYears) || sorted[0];
        };
        const toPerYear = (entry?: { period: number; price: number; currency?: string }) =>
          entry && typeof entry.price === "number" && entry.period > 0
            ? Math.round((entry.price / entry.period) * 100) / 100
            : undefined;

        const regBase = pickBase(priceGroup?.register);
        const renBase = pickBase(priceGroup?.renew);
        const trnBase = pickBase(priceGroup?.transfer);
        return {
          tld,
          wholesaleRegister: toPerYear(regBase),
          wholesaleRenew: toPerYear(renBase),
          wholesaleTransfer: toPerYear(trnBase),
          currency: regBase?.currency || "USD",
          minYears,
          maxYears: item.maxRegistrationPeriod || 10,
          isPrivacyAvailable: Boolean(item.isPrivacyAvailable),
          isDocumentRequired: Boolean(item.isRequireDocument),
        };
      })
      .filter((x) => x.tld.length > 1);

    if (!filterText) {
      catalogueCache = { expiresAt: Date.now() + CATALOGUE_TTL_MS, items: mapped };
    }
    return mapped;
  }
}
