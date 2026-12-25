import { promises as dns } from "node:dns";
import net from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "169.254.169.254",
]);

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isPrivateIpv4(octets: number[]): boolean {
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8 ("this network")
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

function expandIpv6(raw: string): number[] | null {
  let addr = raw.toLowerCase();
  const zoneIdx = addr.indexOf("%");
  if (zoneIdx !== -1) addr = addr.slice(0, zoneIdx);

  // Convert trailing dotted-quad IPv4 into two 16-bit hex groups
  const lastColon = addr.lastIndexOf(":");
  if (lastColon !== -1 && addr.slice(lastColon + 1).includes(".")) {
    const v4 = parseIpv4(addr.slice(lastColon + 1));
    if (!v4) return null;
    const g1 = ((v4[0] << 8) | v4[1]).toString(16);
    const g2 = ((v4[2] << 8) | v4[3]).toString(16);
    addr = `${addr.slice(0, lastColon + 1)}${g1}:${g2}`;
  }

  const halves = addr.split("::");
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":").filter(Boolean) : [];

  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (missing < 0) return null;

  const full = [...left, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...right];
  if (full.length !== 8) return null;

  const groups: number[] = [];
  for (const g of full) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    groups.push(parseInt(g, 16));
  }
  return groups;
}

/**
 * Returns true if the supplied IPv4 or IPv6 literal belongs to a loopback,
 * private, link-local, metadata, multicast, or otherwise reserved range.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.trim().replace(/^\[|\]$/g, "");
  const version = net.isIP(cleaned);
  if (version === 4) {
    const octets = parseIpv4(cleaned);
    return !octets || isPrivateIpv4(octets);
  }
  if (version === 6) {
    const g = expandIpv6(cleaned);
    if (!g) return true;

    const allZeroPrefix = g.slice(0, 7).every((x) => x === 0);
    if (allZeroPrefix && (g[7] === 0 || g[7] === 1)) return true; // :: and ::1

    // IPv4-mapped IPv6 (::ffff:0:0/96) and IPv4-compatible IPv6 (::/96)
    const isV4Mapped = g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff;
    const isV4Compat = g.slice(0, 6).every((x) => x === 0);
    if (isV4Mapped || isV4Compat) {
      const octets = [(g[6] >> 8) & 0xff, g[6] & 0xff, (g[7] >> 8) & 0xff, g[7] & 0xff];
      return isPrivateIpv4(octets);
    }

    if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
    if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
    if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
    if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // 2001:db8::/32 (documentation)
    if (g[0] === 0x0064 && g[1] === 0xff9b) return true; // 64:ff9b::/96 (NAT64)
    return false;
  }

  return true;
}

export interface AssertSafePublicUrlOptions {
  /** Allow plain http:// in addition to https:// (default false). */
  allowHttp?: boolean;
  /** Skip DNS resolution (useful for pure syntax/IP-literal unit tests). */
  skipDnsLookup?: boolean;
}

/**
 * Validates that a user-controlled URL points strictly to a public host and
 * does not resolve to loopback, RFC1918 private networks, or cloud metadata IPs.
 */
export async function assertSafePublicUrl(
  rawUrl: string,
  options: AssertSafePublicUrlOptions = {}
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid URL");
  }

  const allowedProtocols = options.allowHttp ? new Set(["https:", "http:"]) : new Set(["https:"]);
  if (!allowedProtocols.has(parsed.protocol)) {
    throw new Error(
      options.allowHttp ? "Only http and https URLs are allowed" : "Only https URLs are allowed"
    );
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs containing embedded credentials are not allowed");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new Error("URL hostname is required");
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("Requests to internal or reserved hostnames are blocked");
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error("Requests to private or reserved IP addresses are blocked");
    }
    return parsed;
  }

  if (options.skipDnsLookup) {
    return parsed;
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve hostname: ${hostname}`);
  }

  if (!resolved || resolved.length === 0) {
    throw new Error(`Hostname did not resolve to any IP address: ${hostname}`);
  }

  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error("Hostname resolves to a private or reserved IP address");
    }
  }

  return parsed;
}

export interface SafeFetchOptions extends AssertSafePublicUrlOptions {
  maxRedirects?: number;
  timeoutMs?: number;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Performs an outbound HTTP request with SSRF validation on the initial URL
 * and on every redirect hop (`redirect: "manual"`).
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  options: SafeFetchOptions = {}
): Promise<{ response: Response; finalUrl: string }> {
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? 8000;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validated = await assertSafePublicUrl(currentUrl, {
      allowHttp: options.allowHttp,
      skipDnsLookup: options.skipDnsLookup,
    });

    const response = await fetch(validated.toString(), {
      ...init,
      redirect: "manual",
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
    });

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get("location");
      if (!location) {
        return { response, finalUrl: validated.toString() };
      }
      if (hop === maxRedirects) {
        throw new Error(`Too many redirects (max ${maxRedirects})`);
      }
      currentUrl = new URL(location, validated).toString();
      continue;
    }

    return { response, finalUrl: validated.toString() };
  }

  throw new Error(`Too many redirects (max ${maxRedirects})`);
}
