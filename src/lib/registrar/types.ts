export type RegistrarMode = "mock" | "ote" | "live";

export interface RegistrantContactData {
  id?: string;
  first_name: string;
  last_name: string;
  organization?: string;
  email: string;
  phone_country_code: string;
  phone: string;
  address1: string;
  city: string;
  state: string;
  postal_code: string;
  country: string; // ISO 3166-1 alpha-2 (e.g. "US", "ZW")
  dna_contact_handle?: string | null;
}

export type AvailabilityStatus =
  | "AVAILABLE"
  | "NOTAVAILABLE"
  | "UNSUPPORTEDTLD"
  | "INVALIDDOMAINNAME"
  | "ERROR"
  | "UNKNOWN";

export interface DomainAvailabilityResult {
  domainName: string;
  tld: string;
  status: AvailabilityStatus;
  available: boolean;
  isPremium: boolean;
  isDocumentRequired: boolean;
  wholesalePrice?: number;
  currency: string;
  period: number;
  reason?: string | null;
}

export interface RegisterDomainInput {
  domainName: string;
  years: number;
  contact: RegistrantContactData;
  nameServers?: string[];
  tldAttributes?: Record<string, string>;
  useTrusteeContact?: boolean;
}

export type DomainRegistrationStatus =
  | "active"
  | "pending_verification"
  | "waiting_for_document"
  | "expired";

export interface RegisterDomainResult {
  success: boolean;
  domainId: string;
  domainName: string;
  rawStatus: string;
  status: DomainRegistrationStatus;
  expirationDate: string;
  correlationId: string;
  nameServers: string[];
  message?: string;
}

export interface RenewCheckResult {
  renewable: boolean;
  renewalLock: boolean;
  errorCode: string | null;
  isPremium: boolean;
  premiumPrice: number | null;
  premiumCurrency: string | null;
}

export interface RenewDomainInput {
  domainName: string;
  years: number;
}

export interface RenewDomainResult {
  success: boolean;
  domainId: string;
  domainName: string;
  status: string;
  expirationDate: string;
  correlationId: string;
  alreadyRenewedInGrace?: boolean;
  message?: string;
}

export interface RegistrarDomainInfo {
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
}

export interface RegistrarTldCatalogueItem {
  tld: string;
  wholesaleRegister?: number;
  wholesaleRenew?: number;
  wholesaleTransfer?: number;
  currency: string;
  minYears: number;
  maxYears: number;
  isPrivacyAvailable: boolean;
  isDocumentRequired: boolean;
}

export interface RegistrarProvider {
  readonly name: "mock" | "dna" | "namecom";
  readonly mode: RegistrarMode;

  checkAvailability(domains: string[]): Promise<DomainAvailabilityResult[]>;
  registerDomain(input: RegisterDomainInput): Promise<RegisterDomainResult>;
  checkRenewability(domainName: string, years: number): Promise<RenewCheckResult>;
  renewDomain(input: RenewDomainInput): Promise<RenewDomainResult>;
  getDomainInfo(domainName: string): Promise<RegistrarDomainInfo | null>;
  updateNameservers(
    domainName: string,
    nameservers: string[],
    dnssecMode?: 0 | 1 | 2
  ): Promise<{ correlationId: string }>;
  setWhoisPrivacy(domainName: string, enabled: boolean): Promise<{ correlationId: string }>;
  setAutoRenew(domainName: string, enabled: boolean): Promise<{ correlationId: string }>;
  setTransferLock(domainName: string, locked: boolean): Promise<{ correlationId: string }>;
  fetchTldCatalogue?(filterText?: string): Promise<RegistrarTldCatalogueItem[]>;
}

/**
 * DNA Rest API "Never retry these five" error codes.
 * Retrying these creates duplicate registrations or double charges because
 * the registry already executed the paid operation.
 */
export const DNA_NEVER_RETRY_CODES = new Set([
  "Dna.DomainService:Domain:10059",
  "Dna.DomainService:Domain:10060",
  "Ssl:10053",
  "Ssl:10054",
]);

/**
 * `Dna.DomainService:Domain:10058` carries two meanings per DNA docs:
 * - "mixes multiple scripts / alphabets" -> safe input rejection (never created)
 * - "created at the registry but could not be recorded" -> NEVER RETRY
 */
export function isNeverRetryErrorCode(code: string, message = ""): boolean {
  if (DNA_NEVER_RETRY_CODES.has(code)) return true;
  if (code === "Dna.DomainService:Domain:10058") {
    const lower = message.toLowerCase();
    const isScriptMix =
      lower.includes("alphabet") || lower.includes("script") || lower.includes("mix");
    return !isScriptMix;
  }
  return false;
}

export interface RegistrarValidationError {
  message: string;
  members?: string[];
}

export class RegistrarError extends Error {
  public readonly code: string;
  public readonly details?: string;
  public readonly httpStatus?: number;
  public readonly correlationId?: string;
  public readonly neverRetry: boolean;
  public readonly retryable: boolean;
  public readonly validationErrors?: RegistrarValidationError[];
  public readonly data?: Record<string, unknown>;

  constructor(opts: {
    code: string;
    message: string;
    details?: string;
    httpStatus?: number;
    correlationId?: string;
    retryable?: boolean;
    validationErrors?: RegistrarValidationError[];
    data?: Record<string, unknown>;
  }) {
    super(opts.message);
    this.name = "RegistrarError";
    this.code = opts.code;
    this.details = opts.details;
    this.httpStatus = opts.httpStatus;
    this.correlationId = opts.correlationId;
    this.neverRetry = isNeverRetryErrorCode(opts.code, opts.message);
    this.retryable = this.neverRetry ? false : Boolean(opts.retryable);
    this.validationErrors = opts.validationErrors;
    this.data = opts.data;
  }
}
