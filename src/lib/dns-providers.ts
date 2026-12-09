import dns from "dns/promises";
import type { DNSRecord } from "./domains";

export type DnsProviderId =
  | "cloudflare"
  | "vercel"
  | "godaddy"
  | "namecheap"
  | "hostinger"
  | "route53"
  | "porkbun"
  | "squarespace"
  | "namecom"
  | "ionos"
  | "netlify"
  | "custom";

export interface DnsProviderInfo {
  id: DnsProviderId;
  name: string;
  nameservers: string[];
  apexDomain: string;
  dashboardUrl: string;
  supportsAutoSync: boolean;
  usesRelativeHost: boolean;
  credentialFields: Array<{
    key: "apiToken" | "apiKey" | "apiSecret" | "teamId";
    label: string;
    placeholder: string;
    required: boolean;
    hint?: string;
  }>;
  tokenHelpUrl?: string;
  guideSteps: string[];
}

export interface LiveDnsRecordCheck {
  type: string;
  name: string;
  relativeName: string;
  value: string;
  priority?: number;
  hostValue?: string;
  ttl?: number;
  description?: string;
  matched: boolean;
  observed: string[];
}

export interface AutoDnsResult {
  provider: DnsProviderId;
  created: number;
  skipped: number;
  failed: Array<{ name: string; type: string; error: string }>;
}

/** Extract the registrable/apex domain heuristic (handles multi-part TLDs like .co.zw, .co.uk). */
export function extractApexDomain(domain: string): string {
  const parts = domain.toLowerCase().replace(/\.$/, "").split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const lastTwo = parts.slice(-2).join(".");
  const multiPartTlds = new Set([
    "co.zw",
    "co.uk",
    "co.za",
    "org.uk",
    "com.au",
    "com.br",
    "co.ke",
    "co.nz",
    "co.in",
    "com.ng",
    "ac.zw",
    "org.zw",
  ]);
  if (multiPartTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return parts.slice(-2).join(".");
}

/** Convert an FQDN record name into the relative host name expected by Hostinger, Namecheap, GoDaddy, Vercel, Cloudflare. */
export function formatRelativeHost(recordName: string, apexDomain: string): string {
  const cleanName = recordName.toLowerCase().replace(/\.$/, "");
  const cleanApex = apexDomain.toLowerCase().replace(/\.$/, "");
  if (cleanName === cleanApex || cleanName === "@") return "@";
  if (cleanName.endsWith(`.${cleanApex}`)) {
    return cleanName.slice(0, -(cleanApex.length + 1)) || "@";
  }
  return cleanName;
}

/** Split an MX record value like "10 inbound-smtp.us-east-1.amazonaws.com." into priority + host. */
export function parseMxValue(value: string): { priority: number; host: string } {
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d+)\s+(.+)$/);
  if (match) {
    return {
      priority: Number(match[1]),
      host: match[2].trim().replace(/\.$/, ""),
    };
  }
  return { priority: 10, host: trimmed.replace(/\.$/, "") };
}

/** Match nameserver hostnames to a known DNS provider. */
export function identifyProviderFromNameservers(
  nameservers: string[],
  domain: string
): DnsProviderInfo {
  const apex = extractApexDomain(domain);
  const joined = nameservers.map((n) => n.toLowerCase()).join(" ");

  const build = (
    id: DnsProviderId,
    name: string,
    dashboardUrl: string,
    opts: {
      supportsAutoSync?: boolean;
      usesRelativeHost?: boolean;
      credentialFields?: DnsProviderInfo["credentialFields"];
      tokenHelpUrl?: string;
      guideSteps: string[];
    }
  ): DnsProviderInfo => ({
    id,
    name,
    nameservers,
    apexDomain: apex,
    dashboardUrl,
    supportsAutoSync: opts.supportsAutoSync ?? false,
    usesRelativeHost: opts.usesRelativeHost ?? true,
    credentialFields: opts.credentialFields ?? [],
    tokenHelpUrl: opts.tokenHelpUrl,
    guideSteps: opts.guideSteps,
  });

  if (joined.includes("cloudflare.com")) {
    return build("cloudflare", "Cloudflare", "https://dash.cloudflare.com/?to=/:account/:zone/dns/records", {
      supportsAutoSync: true,
      tokenHelpUrl: "https://dash.cloudflare.com/profile/api-tokens",
      credentialFields: [
        {
          key: "apiToken",
          label: "Cloudflare API Token",
          placeholder: "Token with Zone:DNS:Edit permission",
          required: true,
          hint: "Create a scoped token using the 'Edit zone DNS' template in Cloudflare.",
        },
      ],
      guideSteps: [
        "Use Auto-Configure below with a Cloudflare 'Edit zone DNS' API token, or open Cloudflare DNS.",
        "Keep Proxy status set to DNS only (grey cloud) for all CNAME/TXT/MX email records.",
        "Verification usually completes in under 2 minutes on Cloudflare.",
      ],
    });
  }

  if (joined.includes("vercel-dns.com")) {
    return build("vercel", "Vercel DNS", `https://vercel.com/dashboard/domains/${encodeURIComponent(apex)}`, {
      supportsAutoSync: true,
      tokenHelpUrl: "https://vercel.com/account/tokens",
      credentialFields: [
        {
          key: "apiToken",
          label: "Vercel Access Token",
          placeholder: "vcp_... or personal access token",
          required: true,
        },
        {
          key: "teamId",
          label: "Vercel Team ID (optional)",
          placeholder: "team_... (only if domain belongs to a team)",
          required: false,
        },
      ],
      guideSteps: [
        "Use Auto-Configure below with a Vercel Access Token to push all records in one click.",
        "Or open Vercel Dashboard → Domains → DNS Records and paste the Relative Host names.",
        "Auto-verify will mark the domain Verified automatically once propagated.",
      ],
    });
  }

  if (joined.includes("domaincontrol.com") || joined.includes("godaddy.com")) {
    return build("godaddy", "GoDaddy", `https://dcc.godaddy.com/manage/${encodeURIComponent(apex)}/dns`, {
      supportsAutoSync: true,
      tokenHelpUrl: "https://developer.godaddy.com/keys",
      credentialFields: [
        {
          key: "apiKey",
          label: "GoDaddy Production API Key",
          placeholder: "Your GoDaddy API Key",
          required: true,
        },
        {
          key: "apiSecret",
          label: "GoDaddy API Secret",
          placeholder: "Your GoDaddy API Secret",
          required: true,
        },
      ],
      guideSteps: [
        "Use Auto-Configure below with your GoDaddy Production API Key & Secret, or open GoDaddy DNS.",
        "When adding manually in GoDaddy, paste the Short / Relative Host (e.g. _amazonses, not _amazonses." + apex + ").",
        "Keep this modal open — auto-verification checks GoDaddy propagation every 15 seconds.",
      ],
    });
  }

  if (joined.includes("dns-parking.com") || joined.includes("hostinger.com")) {
    return build("hostinger", "Hostinger", "https://hpanel.hostinger.com/domains", {
      supportsAutoSync: true,
      tokenHelpUrl: "https://hpanel.hostinger.com/profile/api",
      credentialFields: [
        {
          key: "apiToken",
          label: "Hostinger API Token",
          placeholder: "Your hPanel API token",
          required: true,
          hint: "Generate an API token in hPanel → Account → API.",
        },
      ],
      guideSteps: [
        "Use Auto-Configure below with your Hostinger API token, or open hPanel → Domains → DNS / Nameservers.",
        "Paste the Short / Relative Host names (e.g. _amazonses and @) — Hostinger appends ." + apex + " automatically.",
        "Auto-verification checks your records every 15 seconds and verifies automatically.",
      ],
    });
  }

  if (joined.includes("registrar-servers.com") || joined.includes("namecheaphosting.com") || joined.includes("namecheap.com")) {
    return build(
      "namecheap",
      "Namecheap",
      `https://ap.www.namecheap.com/domains/domaincontrolpanel/${encodeURIComponent(apex)}/advancedns`,
      {
        supportsAutoSync: false,
        guideSteps: [
          "Click 'Open Namecheap DNS' above to jump straight to Advanced DNS for " + apex + ".",
          "Copy each Short / Relative Host (e.g. _amazonses, @, _dmarc) — Namecheap automatically appends ." + apex + ".",
          "For MX, switch Mail Settings to 'Custom MX' and enter Host @, Priority 10, and the Mail Server value.",
        ],
      }
    );
  }

  if (joined.includes("porkbun.com")) {
    return build("porkbun", "Porkbun", `https://porkbun.com/account/domainsSpeedy`, {
      supportsAutoSync: true,
      tokenHelpUrl: "https://porkbun.com/account/api",
      credentialFields: [
        {
          key: "apiKey",
          label: "Porkbun API Key",
          placeholder: "pk1_...",
          required: true,
        },
        {
          key: "apiSecret",
          label: "Porkbun Secret API Key",
          placeholder: "sk1_...",
          required: true,
        },
      ],
      guideSteps: [
        "Enable 'API Access' for " + apex + " in Porkbun, then run Auto-Configure below.",
        "Or paste the Short / Relative Host records in Porkbun's DNS Records editor.",
      ],
    });
  }

  if (joined.includes("awsdns-")) {
    return build("route53", "Amazon Route 53", "https://us-east-1.console.aws.amazon.com/route53/v2/hostedzones", {
      supportsAutoSync: false,
      guideSteps: [
        "Open Route 53 → Hosted Zones → " + apex + " → Create record.",
        "Paste the Short / Relative Host names (Route 53 appends ." + apex + " automatically) or import the BIND zone file.",
      ],
    });
  }

  if (joined.includes("googledomains.com") || joined.includes("squarespacedns.com")) {
    return build("squarespace", "Squarespace / Google Domains", "https://account.squarespace.com/domains", {
      supportsAutoSync: false,
      guideSteps: [
        "Open Squarespace Domains → " + apex + " → DNS → Custom records.",
        "Paste each Short / Relative Host name and value, then wait for auto-verification.",
      ],
    });
  }

  if (joined.includes("name.com")) {
    return build("namecom", "Name.com", `https://www.name.com/account/domain/details/${encodeURIComponent(apex)}#dns`, {
      supportsAutoSync: true,
      tokenHelpUrl: "https://www.name.com/account/settings/api",
      credentialFields: [
        {
          key: "apiKey",
          label: "Name.com Username",
          placeholder: "your-namecom-username",
          required: true,
          hint: "Your Name.com account username (append -test for sandbox).",
        },
        {
          key: "apiToken",
          label: "Name.com API Token",
          placeholder: "Paste your Name.com API token",
          required: true,
          hint: "Generate in Account Settings → Security → API Tokens.",
        },
      ],
      guideSteps: [
        "Open Name.com → Account Settings → Security → API Tokens to copy your Username & API Token for 1-click Auto-DNS.",
        "Or open My Domains → " + apex + " → Manage DNS Records and paste each Short / Relative Host name manually.",
      ],
    });
  }

  if (joined.includes("ui-dns.") || joined.includes("ionos.")) {
    return build("ionos", "IONOS", "https://my.ionos.com/domains", {
      supportsAutoSync: false,
      guideSteps: [
        "Open IONOS → Domains & SSL → " + apex + " → DNS.",
        "Add each TXT, CNAME, and MX record using the Short / Relative Host names.",
      ],
    });
  }

  if (joined.includes("nsone.net") || joined.includes("netlify.com")) {
    return build("netlify", "Netlify DNS", "https://app.netlify.com/teams/overview", {
      supportsAutoSync: false,
      guideSteps: [
        "Open Netlify → Domains → " + apex + " → DNS records.",
        "Add each TXT, CNAME, and MX record using the Short / Relative Host names.",
      ],
    });
  }

  return build("custom", "Custom DNS Provider", "", {
    supportsAutoSync: false,
    guideSteps: [
      "Open your domain registrar or DNS host's DNS management panel.",
      "Add each record below (most panels expect the Short / Relative Host name like _amazonses or @).",
      "Keep this window open — Baobab Mail automatically checks verification every 15 seconds.",
    ],
  });
}

/** Resolve live NS records for a domain (falling back to apex domain) and detect the DNS host. */
export async function detectDnsProvider(domain: string): Promise<DnsProviderInfo> {
  const clean = domain.toLowerCase().replace(/\.$/, "");
  const apex = extractApexDomain(clean);
  const candidates = clean === apex ? [clean] : [clean, apex];

  for (const host of candidates) {
    try {
      const ns = await dns.resolveNs(host);
      if (ns && ns.length > 0) {
        return identifyProviderFromNameservers(ns, clean);
      }
    } catch {
      // Try parent domain
    }
  }

  return identifyProviderFromNameservers([], clean);
}

/** Live-check each required DNS record against public DNS resolvers. */
export async function checkLiveDnsRecords(
  domain: string,
  records: DNSRecord[]
): Promise<LiveDnsRecordCheck[]> {
  const apex = extractApexDomain(domain);

  return Promise.all(
    records.map(async (rec) => {
      const fqdn = rec.name.replace(/\.$/, "");
      const relativeName = formatRelativeHost(fqdn, apex);
      const type = rec.type.toUpperCase();
      const expectedClean = rec.value.trim().replace(/^"|"$/g, "").replace(/\.$/, "").toLowerCase();

      let observed: string[] = [];
      let matched = false;
      let priority: number | undefined;
      let hostValue: string | undefined;

      try {
        if (type === "TXT") {
          const rows = await dns.resolveTxt(fqdn);
          observed = rows.map((parts) => parts.join(""));
          matched = observed.some((val) => {
            const norm = val.trim().replace(/^"|"$/g, "").toLowerCase();
            if (norm === expectedClean) return true;
            // SPF record can include amazonses.com alongside other includes
            if (expectedClean.includes("include:amazonses.com") && norm.includes("include:amazonses.com")) {
              return true;
            }
            if (expectedClean.startsWith("v=dmarc1") && norm.startsWith("v=dmarc1")) {
              return true;
            }
            return false;
          });
        } else if (type === "CNAME") {
          const rows = await dns.resolveCname(fqdn);
          observed = rows.map((r) => r.replace(/\.$/, ""));
          matched = observed.some((r) => r.toLowerCase() === expectedClean);
        } else if (type === "MX") {
          const parsed = parseMxValue(rec.value);
          priority = parsed.priority;
          hostValue = parsed.host;
          const rows = await dns.resolveMx(fqdn);
          observed = rows.map((r) => `${r.priority} ${r.exchange.replace(/\.$/, "")}`);
          matched = rows.some(
            (r) => r.exchange.replace(/\.$/, "").toLowerCase() === parsed.host.toLowerCase()
          );
        }
      } catch {
        // Record not propagated yet
      }

      if (type === "MX" && !hostValue) {
        const parsed = parseMxValue(rec.value);
        priority = parsed.priority;
        hostValue = parsed.host;
      }

      return {
        type,
        name: fqdn,
        relativeName,
        value: rec.value,
        priority,
        hostValue,
        ttl: rec.ttl,
        description: rec.description,
        matched,
        observed,
      };
    })
  );
}

/** Generate a standard RFC 1035 BIND zone file for one-click import in DNS panels. */
export function generateBindZoneFile(domain: string, records: DNSRecord[]): string {
  const apex = extractApexDomain(domain);
  const lines = [
    `; Baobab Mail DNS Records for ${domain}`,
    `; Import into Cloudflare, Hostinger, GoDaddy, Route 53, or any BIND-compatible DNS panel`,
    `$ORIGIN ${apex}.`,
    `$TTL 300`,
    "",
  ];

  for (const rec of records) {
    const rel = formatRelativeHost(rec.name, apex);
    const type = rec.type.toUpperCase();
    const ttl = rec.ttl ?? 300;
    if (type === "TXT") {
      const escaped = rec.value.replace(/"/g, '\\"');
      lines.push(`${rel}\t${ttl}\tIN\tTXT\t"${escaped}"`);
    } else if (type === "MX") {
      const { priority, host } = parseMxValue(rec.value);
      lines.push(`${rel}\t${ttl}\tIN\tMX\t${priority} ${host}.`);
    } else if (type === "CNAME") {
      const target = rec.value.replace(/\.$/, "");
      lines.push(`${rel}\t${ttl}\tIN\tCNAME\t${target}.`);
    } else {
      lines.push(`${rel}\t${ttl}\tIN\t${type}\t${rec.value}`);
    }
  }

  return lines.join("\n") + "\n";
}

/**
 * Push DNS records automatically via the selected DNS provider's official API.
 * Credentials are used strictly in memory for this single call and never stored.
 */
export async function autoConfigureDnsRecords(opts: {
  provider: DnsProviderId;
  domain: string;
  records: DNSRecord[];
  apiToken?: string;
  apiKey?: string;
  apiSecret?: string;
  teamId?: string;
}): Promise<AutoDnsResult> {
  const apex = extractApexDomain(opts.domain);
  const result: AutoDnsResult = {
    provider: opts.provider,
    created: 0,
    skipped: 0,
    failed: [],
  };

  if (opts.provider === "cloudflare") {
    const token = opts.apiToken?.trim();
    if (!token) throw new Error("Cloudflare API token is required.");
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    const zoneRes = await fetch(
      `https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(apex)}`,
      { headers, signal: AbortSignal.timeout(12000) }
    );
    const zoneJson = (await zoneRes.json()) as {
      success?: boolean;
      result?: Array<{ id: string }>;
      errors?: Array<{ message: string }>;
    };
    const zoneId = zoneJson.result?.[0]?.id;
    if (!zoneId) {
      throw new Error(
        zoneJson.errors?.[0]?.message || `Zone "${apex}" was not found in your Cloudflare account.`
      );
    }

    for (const rec of opts.records) {
      const type = rec.type.toUpperCase();
      const name = rec.name.replace(/\.$/, "");
      const body: Record<string, unknown> = {
        type,
        name,
        ttl: rec.ttl ?? 300,
        proxied: false,
      };
      if (type === "MX") {
        const mx = parseMxValue(rec.value);
        body.priority = mx.priority;
        body.content = mx.host;
      } else if (type === "CNAME") {
        body.content = rec.value.replace(/\.$/, "");
      } else {
        body.content = rec.value;
      }

      const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        errors?: Array<{ code?: number; message?: string }>;
      };
      if (res.ok && json.success) {
        result.created++;
      } else if (json.errors?.some((e) => e.code === 81057 || e.code === 81058 || /already exists/i.test(e.message || ""))) {
        result.skipped++;
      } else {
        result.failed.push({
          name,
          type,
          error: json.errors?.[0]?.message || `HTTP ${res.status}`,
        });
      }
    }
    return result;
  }

  if (opts.provider === "vercel") {
    const token = opts.apiToken?.trim();
    if (!token) throw new Error("Vercel access token is required.");
    const qs = opts.teamId?.trim() ? `?teamId=${encodeURIComponent(opts.teamId.trim())}` : "";
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    for (const rec of opts.records) {
      const type = rec.type.toUpperCase();
      const rel = formatRelativeHost(rec.name, apex);
      const name = rel === "@" ? "" : rel;
      const body: Record<string, unknown> = {
        name,
        type,
        ttl: Math.max(60, rec.ttl ?? 300),
      };
      if (type === "MX") {
        const mx = parseMxValue(rec.value);
        body.mxPriority = mx.priority;
        body.value = mx.host;
      } else if (type === "CNAME") {
        body.value = rec.value.replace(/\.$/, "");
      } else {
        body.value = rec.value;
      }

      const res = await fetch(
        `https://api.vercel.com/v2/domains/${encodeURIComponent(apex)}/records${qs}`,
        {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10000),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
      if (res.ok) {
        result.created++;
      } else if (res.status === 409 || /already exists/i.test(json.error?.message || "")) {
        result.skipped++;
      } else {
        result.failed.push({
          name: rel,
          type,
          error: json.error?.message || `HTTP ${res.status}`,
        });
      }
    }
    return result;
  }

  if (opts.provider === "godaddy") {
    const key = opts.apiKey?.trim();
    const secret = opts.apiSecret?.trim();
    if (!key || !secret) throw new Error("GoDaddy API Key and Secret are required.");

    const payload = opts.records.map((rec) => {
      const type = rec.type.toUpperCase();
      const name = formatRelativeHost(rec.name, apex);
      const ttl = Math.max(600, rec.ttl ?? 600);
      if (type === "MX") {
        const mx = parseMxValue(rec.value);
        return { type, name, data: mx.host, priority: mx.priority, ttl };
      }
      if (type === "CNAME") {
        return { type, name, data: rec.value.replace(/\.$/, ""), ttl };
      }
      return { type, name, data: rec.value, ttl };
    });

    const res = await fetch(`https://api.godaddy.com/v1/domains/${encodeURIComponent(apex)}/records`, {
      method: "PATCH",
      headers: {
        Authorization: `sso-key ${key}:${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(errJson.message || `GoDaddy API returned HTTP ${res.status}`);
    }
    result.created = payload.length;
    return result;
  }

  if (opts.provider === "hostinger") {
    const token = opts.apiToken?.trim();
    if (!token) throw new Error("Hostinger API token is required.");

    const zone = opts.records.map((rec) => {
      const type = rec.type.toUpperCase();
      const name = formatRelativeHost(rec.name, apex);
      const ttl = Math.max(300, rec.ttl ?? 300);
      if (type === "MX") {
        const mx = parseMxValue(rec.value);
        return {
          name,
          type,
          ttl,
          records: [{ content: `${mx.priority} ${mx.host}` }],
        };
      }
      if (type === "CNAME") {
        return {
          name,
          type,
          ttl,
          records: [{ content: rec.value.replace(/\.$/, "") }],
        };
      }
      return {
        name,
        type,
        ttl,
        records: [{ content: rec.value }],
      };
    });

    const res = await fetch(
      `https://developers.hostinger.com/api/dns/v1/zones/${encodeURIComponent(apex)}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ overwrite: false, zone }),
        signal: AbortSignal.timeout(12000),
      }
    );

    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(errJson.message || `Hostinger API returned HTTP ${res.status}`);
    }
    result.created = zone.length;
    return result;
  }

  if (opts.provider === "porkbun") {
    const apiKey = opts.apiKey?.trim();
    const apiSecret = opts.apiSecret?.trim();
    if (!apiKey || !apiSecret) throw new Error("Porkbun API Key and Secret API Key are required.");

    for (const rec of opts.records) {
      const type = rec.type.toUpperCase();
      const rel = formatRelativeHost(rec.name, apex);
      const body: Record<string, string> = {
        apikey: apiKey,
        secretapikey: apiSecret,
        name: rel === "@" ? "" : rel,
        type,
        ttl: String(Math.max(600, rec.ttl ?? 600)),
      };
      if (type === "MX") {
        const mx = parseMxValue(rec.value);
        body.prio = String(mx.priority);
        body.content = mx.host;
      } else if (type === "CNAME") {
        body.content = rec.value.replace(/\.$/, "");
      } else {
        body.content = rec.value;
      }

      const res = await fetch(
        `https://api.porkbun.com/api/json/v3/dns/create/${encodeURIComponent(apex)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10000),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { status?: string; message?: string };
      if (res.ok && json.status === "SUCCESS") {
        result.created++;
      } else if (/already exists|duplicate/i.test(json.message || "")) {
        result.skipped++;
      } else {
        result.failed.push({
          name: rel,
          type,
          error: json.message || `HTTP ${res.status}`,
        });
      }
    }
    return result;
  }

  if (opts.provider === "namecom") {
    const username = (opts.apiKey || process.env.NAMECOM_USERNAME || "").trim();
    const token = (opts.apiToken || process.env.NAMECOM_API_TOKEN || "").trim();
    if (!username || !token) {
      throw new Error("Name.com Username and API Token are required.");
    }
    const baseUrl = (
      username.endsWith("-test")
        ? "https://api.dev.name.com"
        : process.env.NAMECOM_API_BASE_URL || "https://api.name.com"
    ).replace(/\/+$/, "");

    const headers = {
      Authorization: `Basic ${Buffer.from(`${username}:${token}`).toString("base64")}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    // Fetch existing records so we skip exact duplicates idempotently
    const existingRes = await fetch(
      `${baseUrl}/core/v1/domains/${encodeURIComponent(apex)}/records`,
      { headers, signal: AbortSignal.timeout(12000) }
    );
    const existingJson = (await existingRes.json().catch(() => ({}))) as {
      records?: Array<{ host?: string; type?: string; answer?: string }>;
      message?: string;
    };
    if (!existingRes.ok) {
      throw new Error(
        existingJson.message || `Failed to read Name.com DNS zone for ${apex} (HTTP ${existingRes.status}).`
      );
    }

    const existingSet = new Set(
      (existingJson.records || []).map((r) =>
        `${(r.type || "").toUpperCase()}|${(r.host || "").toLowerCase()}|${(r.answer || "").replace(/\.$/, "").toLowerCase()}`
      )
    );

    for (const rec of opts.records) {
      const type = rec.type.toUpperCase();
      const rel = formatRelativeHost(rec.name, apex);
      const host = rel === "@" ? "" : rel;
      const body: Record<string, unknown> = {
        host,
        type,
        ttl: Math.max(300, rec.ttl ?? 300),
      };

      let answer = rec.value;
      if (type === "MX") {
        const mx = parseMxValue(rec.value);
        answer = mx.host;
        body.priority = mx.priority;
      } else if (type === "CNAME") {
        answer = rec.value.replace(/\.$/, "");
      }
      body.answer = answer;

      const sig = `${type}|${host.toLowerCase()}|${answer.replace(/\.$/, "").toLowerCase()}`;
      if (existingSet.has(sig)) {
        result.skipped++;
        continue;
      }

      const res = await fetch(`${baseUrl}/core/v1/domains/${encodeURIComponent(apex)}/records`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      const json = (await res.json().catch(() => ({}))) as { message?: string };
      if (res.ok) {
        result.created++;
        existingSet.add(sig);
      } else if (/already exists|duplicate/i.test(json.message || "")) {
        result.skipped++;
      } else {
        result.failed.push({
          name: rel,
          type,
          error: json.message || `HTTP ${res.status}`,
        });
      }
    }
    return result;
  }

  throw new Error(
    `Automatic API sync is not available for ${opts.provider}. Copy the formatted records or download the BIND zone file instead.`
  );
}
