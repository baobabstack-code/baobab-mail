/** @jest-environment node */

import {
  extractApexDomain,
  formatRelativeHost,
  generateBindZoneFile,
  identifyProviderFromNameservers,
  parseMxValue,
} from "../dns-providers";

describe("DNS provider detection and record formatting", () => {
  it("extracts apex domain including multi-part TLDs like .co.zw", () => {
    expect(extractApexDomain("mail.pianolingo.online")).toBe("pianolingo.online");
    expect(extractApexDomain("pianolingo.online")).toBe("pianolingo.online");
    expect(extractApexDomain("mail.baobabstack.co.zw")).toBe("baobabstack.co.zw");
  });

  it("formats relative host names properly for Hostinger/Namecheap/GoDaddy/Vercel", () => {
    expect(formatRelativeHost("_amazonses.pianolingo.online", "pianolingo.online")).toBe("_amazonses");
    expect(formatRelativeHost("pianolingo.online", "pianolingo.online")).toBe("@");
    expect(formatRelativeHost("tok._domainkey.pianolingo.online", "pianolingo.online")).toBe("tok._domainkey");
    expect(formatRelativeHost("_dmarc.mail.baobabstack.co.zw", "baobabstack.co.zw")).toBe("_dmarc.mail");
  });

  it("parses MX priority and mail server host", () => {
    expect(parseMxValue("10 inbound-smtp.us-east-1.amazonaws.com.")).toEqual({
      priority: 10,
      host: "inbound-smtp.us-east-1.amazonaws.com",
    });
  });

  it("identifies Hostinger, Namecheap, GoDaddy, Vercel, and Cloudflare from nameservers", () => {
    expect(
      identifyProviderFromNameservers(["ns1.dns-parking.com", "ns2.dns-parking.com"], "example.com")
    ).toMatchObject({ id: "hostinger", name: "Hostinger", supportsAutoSync: true });

    expect(
      identifyProviderFromNameservers(["dns1.registrar-servers.com"], "example.com")
    ).toMatchObject({ id: "namecheap", name: "Namecheap", supportsAutoSync: false });

    expect(
      identifyProviderFromNameservers(["ns01.domaincontrol.com"], "example.com")
    ).toMatchObject({ id: "godaddy", name: "GoDaddy", supportsAutoSync: true });

    expect(
      identifyProviderFromNameservers(["ns1.vercel-dns.com"], "example.com")
    ).toMatchObject({ id: "vercel", name: "Vercel DNS", supportsAutoSync: true });

    expect(
      identifyProviderFromNameservers(["ada.ns.cloudflare.com"], "example.com")
    ).toMatchObject({ id: "cloudflare", name: "Cloudflare", supportsAutoSync: true });
  });

  it("generates a valid RFC 1035 BIND zone file", () => {
    const zone = generateBindZoneFile("pianolingo.online", [
      { type: "TXT", name: "_amazonses.pianolingo.online", value: "token123", ttl: 300 },
      { type: "MX", name: "pianolingo.online", value: "10 inbound-smtp.us-east-1.amazonaws.com.", ttl: 300 },
      { type: "CNAME", name: "abc._domainkey.pianolingo.online", value: "abc.dkim.amazonses.com.", ttl: 300 },
    ]);
    expect(zone).toContain("$ORIGIN pianolingo.online.");
    expect(zone).toContain('_amazonses\t300\tIN\tTXT\t"token123"');
    expect(zone).toContain("@\t300\tIN\tMX\t10 inbound-smtp.us-east-1.amazonaws.com.");
    expect(zone).toContain("abc._domainkey\t300\tIN\tCNAME\tabc.dkim.amazonses.com.");
  });
});
