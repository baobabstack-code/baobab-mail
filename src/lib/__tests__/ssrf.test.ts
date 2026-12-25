import { assertSafePublicUrl, isPrivateOrReservedIp } from "../ssrf";
import { sanitizeEmailHtml } from "../html-sanitize";

describe("isPrivateOrReservedIp", () => {
  it("blocks IPv4 loopback, private, link-local, metadata, CGNAT, and reserved addresses", () => {
    const blocked = [
      "0.0.0.0",
      "10.0.0.1",
      "10.255.255.255",
      "100.64.0.1",
      "127.0.0.1",
      "127.0.0.2",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.0.0.1",
      "192.0.2.1",
      "192.168.1.10",
      "198.18.0.1",
      "198.51.100.1",
      "203.0.113.1",
      "224.0.0.1",
      "240.0.0.1",
    ];
    for (const ip of blocked) {
      expect(isPrivateOrReservedIp(ip)).toBe(true);
    }
  });

  it("blocks IPv6 loopback, unspecified, ULA, link-local, multicast, doc, and IPv4-mapped private addresses", () => {
    const blocked = [
      "::",
      "::1",
      "[::1]",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "ff02::1",
      "2001:db8::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "::ffff:7f00:0001",
      "::ffff:a9fe:a9fe",
    ];
    for (const ip of blocked) {
      expect(isPrivateOrReservedIp(ip)).toBe(true);
    }
  });

  it("allows public IPv4 and IPv6 addresses", () => {
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
    expect(isPrivateOrReservedIp("::ffff:93.184.216.34")).toBe(false);
  });

  it("treats malformed IP strings as blocked", () => {
    expect(isPrivateOrReservedIp("not-an-ip")).toBe(true);
    expect(isPrivateOrReservedIp("")).toBe(true);
  });
});

describe("assertSafePublicUrl", () => {
  it("blocks localhost, cloud metadata, internal suffixes, credentials, and non-https schemes", async () => {
    await expect(assertSafePublicUrl("http://example.com/hook", { skipDnsLookup: true })).rejects.toThrow();
    await expect(assertSafePublicUrl("file:///etc/passwd", { allowHttp: true, skipDnsLookup: true })).rejects.toThrow();
    await expect(assertSafePublicUrl("https://user:pass@example.com/hook", { skipDnsLookup: true })).rejects.toThrow();
    await expect(assertSafePublicUrl("https://localhost/hook", { skipDnsLookup: true })).rejects.toThrow();
    await expect(assertSafePublicUrl("https://api.internal/secret", { skipDnsLookup: true })).rejects.toThrow();
    await expect(assertSafePublicUrl("https://service.local/api", { skipDnsLookup: true })).rejects.toThrow();
    await expect(assertSafePublicUrl("https://metadata.google.internal/computeMetadata/v1", { skipDnsLookup: true })).rejects.toThrow();
    await expect(assertSafePublicUrl("http://169.254.169.254/latest/meta-data/", { allowHttp: true, skipDnsLookup: true })).rejects.toThrow();
    await expect(assertSafePublicUrl("https://127.0.0.1:8080/hook", { skipDnsLookup: true })).rejects.toThrow();
    await expect(assertSafePublicUrl("https://[::1]/hook", { skipDnsLookup: true })).rejects.toThrow();
  });

  it("allows valid public HTTPS URLs (and HTTP when explicitly enabled)", async () => {
    const httpsUrl = await assertSafePublicUrl("https://example.com/webhook", { skipDnsLookup: true });
    expect(httpsUrl.hostname).toBe("example.com");

    const httpUrl = await assertSafePublicUrl("http://example.com/webhook", {
      allowHttp: true,
      skipDnsLookup: true,
    });
    expect(httpUrl.protocol).toBe("http:");
  });
});

describe("sanitizeEmailHtml", () => {
  it("removes scripts, iframes, objects, embeds, base, meta refresh, event handlers, and dangerous URLs", () => {
    const dirty = [
      '<p onclick="alert(1)">Hello</p>',
      '<script>alert("xss")</script>',
      '<iframe src="https://evil.test"></iframe>',
      '<object data="evil.swf"></object>',
      '<embed src="evil.swf">',
      '<base href="https://evil.test/">',
      '<meta http-equiv="refresh" content="0;url=https://evil.test">',
      '<img src="x" onerror=alert(2)>',
      '<a href="javascript:alert(3)">Click</a>',
      '<a href="vbscript:msgbox(1)">Bad</a>',
      '<a href="data:text/html,<script>alert(4)</script>">Data</a>',
      '<a href="https://baobabmail.dev">Safe link</a>',
    ].join("");

    const clean = sanitizeEmailHtml(dirty);
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/<iframe/i);
    expect(clean).not.toMatch(/<object/i);
    expect(clean).not.toMatch(/<embed/i);
    expect(clean).not.toMatch(/<base/i);
    expect(clean).not.toMatch(/http-equiv\s*=\s*["']?refresh/i);
    expect(clean).not.toMatch(/\bonclick=/i);
    expect(clean).not.toMatch(/\bonerror=/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).not.toMatch(/vbscript:/i);
    expect(clean).not.toMatch(/data:text\/html/i);
    expect(clean).toContain('href="https://baobabmail.dev"');
    expect(clean).toContain("Safe link");
  });
});
