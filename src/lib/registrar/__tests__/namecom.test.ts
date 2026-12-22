import { NameComRegistrarProvider } from "../namecom-provider";
import { autoConfigureDnsRecords } from "@/lib/dns-providers";

const SAMPLE_CONTACT = {
  first_name: "Nyasha",
  last_name: "Chigumbura",
  organization: "Baobab Stack",
  email: "nyasha@baobabstack.co.zw",
  phone_country_code: "263",
  phone: "771234567",
  address1: "123 Samora Machel Ave",
  city: "Harare",
  state: "Harare",
  postal_code: "00263",
  country: "ZW",
};

describe("NameComRegistrarProvider (name.com Core API v1)", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("defaults safely to sandbox (ote) and sends HTTP Basic Auth header", async () => {
    const provider = new NameComRegistrarProvider({
      username: "baobab-test",
      apiToken: "secret-token",
    });
    expect(provider.name).toBe("namecom");
    expect(provider.mode).toBe("ote");

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          results: [
            {
              domainName: "baobabmail.com",
              tld: "com",
              purchasable: true,
              premium: false,
              purchasePrice: 10.99,
            },
          ],
        }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const results = await provider.checkAvailability(["baobabmail.com"]);
    expect(results).toHaveLength(1);
    expect(results[0].available).toBe(true);
    expect(results[0].wholesalePrice).toBe(10.99);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.dev.name.com/core/v1/domains:checkAvailability");
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from("baobab-test:secret-token").toString("base64")}`
    );
  });

  it("switches to live mode only when NAMECOM_API_BASE_URL is https://api.name.com", () => {
    const live = new NameComRegistrarProvider({
      baseUrl: "https://api.name.com",
      username: "baobab",
      apiToken: "live-token",
    });
    expect(live.mode).toBe("live");
  });

  it("sends X-Idempotency-Key on domain registration", async () => {
    const provider = new NameComRegistrarProvider({
      username: "baobab-test",
      apiToken: "secret-token",
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          order: 98765,
          domain: {
            domainName: "example.dev",
            expireDate: "2027-12-09T00:00:00Z",
            nameservers: ["ns1.name.com", "ns2.name.com"],
          },
        }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await provider.registerDomain({
      domainName: "example.dev",
      years: 1,
      contact: SAMPLE_CONTACT,
    });

    expect(res.domainId).toBe("98765");
    expect(res.status).toBe("active");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.dev.name.com/core/v1/domains");
    expect(init.headers["X-Idempotency-Key"]).toMatch(/^baobab-reg-example\.dev-1-/);
  });

  it("fetches TLD wholesale pricing from /core/v1/tldpricing", async () => {
    const provider = new NameComRegistrarProvider({
      username: "baobab-test",
      apiToken: "secret-token",
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          nextPage: null,
          pricing: [
            { tld: "com", registrationprice: 10.99, renewalprice: 12.99, transferinprice: 10.99 },
            { tld: "africa", registrationprice: 14.5, renewalprice: 14.5, transferinprice: 14.5 },
          ],
        }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const items = await provider.fetchTldCatalogue();
    expect(items).toHaveLength(2);
    expect(items[0].tld).toBe(".com");
    expect(items[0].wholesaleRegister).toBe(10.99);
    expect(items[1].tld).toBe(".africa");
  });

  it("auto-configures DNS records via Name.com Core API v1 and skips existing duplicates", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          records: [{ host: "", type: "TXT", answer: "v=spf1 include:amazonses.com ~all" }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 101 }),
      });

    global.fetch = fetchMock as unknown as typeof fetch;

    const sync = await autoConfigureDnsRecords({
      provider: "namecom",
      domain: "example.com",
      apiKey: "baobab-test",
      apiToken: "tok",
      records: [
        { type: "TXT", name: "example.com", value: "v=spf1 include:amazonses.com ~all" },
        { type: "MX", name: "example.com", value: "10 inbound-smtp.us-east-1.amazonaws.com" },
      ],
    });

    expect(sync.skipped).toBe(1);
    expect(sync.created).toBe(1);
    expect(sync.failed).toHaveLength(0);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.dev.name.com/core/v1/domains/example.com/records");
  });

  it("lists the exact 26 unsupported TLDs and never marks omitted domains as available", async () => {
    const { NAMECOM_UNSUPPORTED_TLDS } = await import("../namecom-provider");
    expect(NAMECOM_UNSUPPORTED_TLDS.size).toBe(26);
    expect(NAMECOM_UNSUPPORTED_TLDS.has(".co.zw")).toBe(true);
    expect(NAMECOM_UNSUPPORTED_TLDS.has(".africa")).toBe(true);
    expect(NAMECOM_UNSUPPORTED_TLDS.has(".aero")).toBe(true);
    expect(NAMECOM_UNSUPPORTED_TLDS.has(".net.co")).toBe(true);
    expect(NAMECOM_UNSUPPORTED_TLDS.has(".ru")).toBe(true);
    expect(NAMECOM_UNSUPPORTED_TLDS.has(".co.za")).toBe(false);
    expect(NAMECOM_UNSUPPORTED_TLDS.has(".com")).toBe(false);

    const provider = new NameComRegistrarProvider({
      username: "baobab-test",
      apiToken: "secret-token",
    });

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          results: [
            { domainName: "example.com", tld: "com", purchasable: true, premium: false, purchasePrice: 10.99 },
          ],
        }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const results = await provider.checkAvailability(["example.com", "example.co.zw"]);
    expect(results).toHaveLength(2);
    expect(results[0].available).toBe(true);
    expect(results[1].available).toBe(false);
    expect(results[1].status).toBe("UNKNOWN");
    expect(results[1].reason).toMatch(/Not returned by name\.com/i);
  });
});
