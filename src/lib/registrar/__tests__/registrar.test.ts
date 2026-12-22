/** @jest-environment node */
jest.mock("@/lib/database", () => ({
  query: jest.fn().mockResolvedValue({ rows: [] }),
  pool: { connect: jest.fn() },
}));

import {
  BLOCKED_ADULT_TLDS,
  DnaRegistrarProvider,
  MockRegistrarProvider,
  OVERPRICED_NICHE_TLDS,
  RegistrarError,
  computeCompetitiveRetailPrice,
  isBlockedAdultTld,
  isNeverRetryErrorCode,
} from "../index";

const SAMPLE_CONTACT = {
  first_name: "Alex",
  last_name: "Moyo",
  organization: "Baobab Stack",
  email: "alex@baobabstack.co.zw",
  phone_country_code: "+263",
  phone: "77-123-4567",
  address1: "123 Samora Machel Ave",
  city: "Harare",
  state: "Harare",
  postal_code: "00263",
  country: "zw",
};

describe("DNA never-retry error classification", () => {
  it("flags all five DNA never-retry error codes accurately", () => {
    expect(isNeverRetryErrorCode("Dna.DomainService:Domain:10059")).toBe(true);
    expect(isNeverRetryErrorCode("Dna.DomainService:Domain:10060")).toBe(true);
    expect(isNeverRetryErrorCode("Ssl:10053")).toBe(true);
    expect(isNeverRetryErrorCode("Ssl:10054")).toBe(true);
    // 10058 dual meaning: created-not-recorded => never retry; mixed-script => safe rejection
    expect(
      isNeverRetryErrorCode(
        "Dna.DomainService:Domain:10058",
        "The domain was created at the registry but could not be recorded"
      )
    ).toBe(true);
    expect(
      isNeverRetryErrorCode(
        "Dna.DomainService:Domain:10058",
        "Domain name mixes multiple scripts"
      )
    ).toBe(false);
  });
});

describe("MockRegistrarProvider (Beta Sandbox)", () => {
  const mock = new MockRegistrarProvider();

  it("handles available, taken, premium, and invalid domains", async () => {
    const res = await mock.checkAvailability([
      "freshbrand.com",
      "taken-brand.com",
      "premium-ai.io",
      "not a valid domain",
    ]);

    expect(res.find((r) => r.domainName === "freshbrand.com")?.available).toBe(true);
    expect(res.find((r) => r.domainName === "taken-brand.com")?.available).toBe(false);
    const prem = res.find((r) => r.domainName === "premium-ai.io");
    expect(prem?.available).toBe(true);
    expect(prem?.isPremium).toBe(true);
    expect(res.find((r) => r.domainName === "not a valid domain")?.status).toBe("INVALIDDOMAINNAME");
  });

  it("registers active and waiting_for_document domains, and simulates checkout race failures", async () => {
    const ok = await mock.registerDomain({
      domainName: "baobab-demo.com",
      years: 2,
      contact: SAMPLE_CONTACT,
    });
    expect(ok.success).toBe(true);
    expect(ok.status).toBe("active");

    const doc = await mock.registerDomain({
      domainName: "doc-needed.com",
      years: 1,
      contact: SAMPLE_CONTACT,
    });
    expect(doc.status).toBe("waiting_for_document");

    await expect(
      mock.registerDomain({
        domainName: "fail-register-race.com",
        years: 1,
        contact: SAMPLE_CONTACT,
      })
    ).rejects.toThrow(RegistrarError);
  });

  it("enforces nameserver count limits", async () => {
    await expect(mock.updateNameservers("example.com", ["ns1.example.com"])).rejects.toThrow(
      RegistrarError
    );
    const res = await mock.updateNameservers("example.com", ["ns1.example.com", "ns2.example.com"]);
    expect(res.correlationId).toContain("mock-");
  });
});

describe("DnaRegistrarProvider (DNA REST API v1 compliance)", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("defaults to OTE test environment and sends X-API-KEY, __reseller, and X-Correlation-ID", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () =>
        JSON.stringify({
          success: true,
          infos: [
            {
              domainName: "brand.net",
              tld: "net",
              status: "AVAILABLE",
              isPremium: false,
              isDocumentRequired: false,
              price: 12.5,
              currency: "USD",
              period: 1,
            },
          ],
        }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const dna = new DnaRegistrarProvider({
      apiKey: "test-key",
      resellerId: "7f3c1a28-9e4b-4c51-b1d2-0a6e5f8c3d94",
    });

    expect(dna.mode).toBe("ote");

    // Bulk search requests 2 domains, DNA omits brand.com -> must match by domainName & mark omitted as UNKNOWN (not AVAILABLE!)
    const res = await dna.checkAvailability(["brand.com", "brand.net"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://ote.domainresellerapi.com/api/v1/domains/bulk-search");
    expect(init.headers["X-API-KEY"]).toBe("test-key");
    expect(init.headers["__reseller"]).toBe("7f3c1a28-9e4b-4c51-b1d2-0a6e5f8c3d94");
    expect(init.headers["X-Correlation-ID"]).toMatch(/^baobab-/);

    const com = res.find((r) => r.domainName === "brand.com");
    const net = res.find((r) => r.domainName === "brand.net");
    expect(com?.status).toBe("UNKNOWN");
    expect(com?.available).toBe(false);
    expect(net?.status).toBe("AVAILABLE");
    expect(net?.available).toBe(true);
  });

  it("branches on register status (WaitingForDocument) and strips non-digits from phone", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () =>
        JSON.stringify({
          success: true,
          domainId: "3c9a7e14-82b5-4d60-9f31-c7e8a05b6d42",
          status: "WaitingForDocument",
          expirationDate: "2027-10-30T12:04:17",
        }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const dna = new DnaRegistrarProvider({
      apiKey: "test-key",
      resellerId: "reseller-guid",
    });

    const out = await dna.registerDomain({
      domainName: "example.com.tr",
      years: 1,
      contact: SAMPLE_CONTACT,
    });

    expect(out.status).toBe("waiting_for_document");
    const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sentBody.contacts[0].contactType).toBe("Registrant");
    expect(sentBody.contacts[0].phoneCountryCode).toBe("263");
    expect(sentBody.contacts[0].phone).toBe("771234567");
    expect(sentBody.contacts[0].country).toBe("ZW");
  });

  it("handles plain-text 401 and branches on error.code without retrying never-retry errors", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers(),
      text: async () => "Unauthorized! Invalid API Key.",
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const dna = new DnaRegistrarProvider({ apiKey: "bad", resellerId: "reseller-guid" });
    await expect(dna.checkAvailability(["test.com"])).rejects.toMatchObject({
      code: "Dna.Auth:Unauthorized",
      httpStatus: 401,
    });
  });

  it("calls /renew/check before /renew and syncs expiry on 10020 auto-renew grace period", async () => {
    const fetchMock = jest
      .fn()
      // 1. /renew/check
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        text: async () =>
          JSON.stringify({
            renewabilityStatus: true,
            renewalLock: false,
            errorMessageKey: null,
            isPremium: false,
            premiumPrice: null,
            premiumCurrency: null,
          }),
      })
      // 2. /renew returns 10020 (auto-renew period)
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        headers: new Headers(),
        text: async () =>
          JSON.stringify({
            error: {
              code: "Dna.DomainService:Domain:10020",
              message: "Domain is in its auto-renew period",
              details: "Already renewed at registry",
            },
          }),
      })
      // 3. /info returns authoritative expirationDate
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        text: async () =>
          JSON.stringify({
            domainName: "example.com",
            status: "Active",
            expirationDate: "2028-10-30T12:04:17",
            renewalMode: "AutoRenew",
            lockStatus: true,
            privacyProtectionStatus: true,
            nameservers: ["tr.apiname.com", "eu.apiname.com"],
          }),
      });

    global.fetch = fetchMock as unknown as typeof fetch;

    const dna = new DnaRegistrarProvider({ apiKey: "test-key", resellerId: "reseller-guid" });
    const ren = await dna.renewDomain({ domainName: "example.com", years: 1 });
    expect(ren.success).toBe(true);
    expect(ren.alreadyRenewedInGrace).toBe(true);
    expect(ren.expirationDate).toBe("2028-10-30T12:04:17");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("computes per-year wholesale cost from minRegistrationPeriod on unsorted catalogue prices", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      text: async () =>
        JSON.stringify({
          items: [
            {
              name: "ai",
              minRegistrationPeriod: 2,
              maxRegistrationPeriod: 10,
              isPrivacyAvailable: true,
              isRequireDocument: false,
              prices: [
                {
                  priceGroup: "Reseller",
                  register: [
                    { period: 4, price: 399.6, currency: "USD" },
                    { period: 2, price: 199.8, currency: "USD" },
                  ],
                  renew: [{ period: 2, price: 199.8, currency: "USD" }],
                  transfer: [{ period: 2, price: 199.8, currency: "USD" }],
                },
              ],
            },
          ],
        }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const dna = new DnaRegistrarProvider({ apiKey: "test-key", resellerId: "reseller-guid" });
    const items = await dna.fetchTldCatalogue("ai");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      tld: ".ai",
      minYears: 2,
      maxYears: 10,
      wholesaleRegister: 99.9,
      wholesaleRenew: 99.9,
      wholesaleTransfer: 99.9,
    });
  });
});

describe("Permanent adult-content TLD blocklist", () => {
  it("blocks all prohibited adult TLDs and domains case-insensitively", () => {
    expect(BLOCKED_ADULT_TLDS.size).toBe(10);
    for (const blocked of [".adult", ".porn", ".sex", ".sexy", ".xxx", ".cams", ".webcam", ".erotica", ".escort", ".strip"]) {
      expect(isBlockedAdultTld(blocked)).toBe(true);
    }
    expect(isBlockedAdultTld("example.adult")).toBe(true);
    expect(isBlockedAdultTld("site.PORN")).toBe(true);
    expect(isBlockedAdultTld("test.sex")).toBe(true);
    expect(isBlockedAdultTld("test.sex.")).toBe(true);
  });

  it("does not falsely block legitimate domains containing similar substrings", () => {
    expect(isBlockedAdultTld(".com")).toBe(false);
    expect(isBlockedAdultTld(".co.za")).toBe(false);
    expect(isBlockedAdultTld(".dev")).toBe(false);
    expect(isBlockedAdultTld(".io")).toBe(false);
    expect(isBlockedAdultTld("essex.com")).toBe(false);
    expect(isBlockedAdultTld("middlesex.co.za")).toBe(false);
    expect(isBlockedAdultTld("mysex.com")).toBe(false);
  });
});

describe("Competitive capped TLD pricing formula", () => {
  it("applies +10% margin floored at +$1.50 and capped at +$5.00", () => {
    expect(computeCompetitiveRetailPrice(8.0)).toBe(9.5); // hits +$1.50 floor
    expect(computeCompetitiveRetailPrice(20.0)).toBe(22.0); // +10%
    expect(computeCompetitiveRetailPrice(45.0)).toBe(49.5); // .io +10%
    expect(computeCompetitiveRetailPrice(92.0)).toBe(97.0); // .ai hits +$5.00 cap
  });

  it("includes the 4 ultra-overpriced niche TLDs in OVERPRICED_NICHE_TLDS", () => {
    expect(OVERPRICED_NICHE_TLDS.has(".auto")).toBe(true);
    expect(OVERPRICED_NICHE_TLDS.has(".audio")).toBe(true);
    expect(OVERPRICED_NICHE_TLDS.has(".blackfriday")).toBe(true);
    expect(OVERPRICED_NICHE_TLDS.has(".airforce")).toBe(true);
    expect(OVERPRICED_NICHE_TLDS.has(".com")).toBe(false);
  });
});
