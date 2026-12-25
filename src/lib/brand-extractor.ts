import {
  HEX_RE,
  getRelativeLuminance,
  inferBrandNameFromDomain,
  isNeutralGray,
  normalizeBrandProfile,
  normalizeHex,
  type BrandTheme,
  type DomainBrandProfile,
} from "./brand-templates";
import { safeFetch } from "./ssrf";

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveUrl(raw: string | undefined, baseUrl: string): string {
  if (!raw) return "";
  try {
    const u = new URL(raw.trim(), baseUrl);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
  } catch {
    // ignore malformed URLs
  }
  return "";
}

function extractMeta(html: string, attrName: string, attrValue: string): string {
  const re1 = new RegExp(
    `<meta[^>]*${attrName}=["']${attrValue}["'][^>]*content=["']([^"']+)["'][^>]*>`,
    "i"
  );
  const re2 = new RegExp(
    `<meta[^>]*content=["']([^"']+)["'][^>]*${attrName}=["']${attrValue}["'][^>]*>`,
    "i"
  );
  const m = html.match(re1) || html.match(re2);
  return m ? decodeHtmlEntities(m[1]) : "";
}

/**
 * Safely scans a domain's live public website (`https://<domain>`) to extract
 * brand name, product description, logo URL, brand colors, and light/dark theme.
 * Server-only: uses `safeFetch` with SSRF protection (`node:dns`, `node:net`).
 */
export async function extractBrandFromWebsite(
  domain: string,
  existing?: Partial<DomainBrandProfile> | null
): Promise<{ profile: DomainBrandProfile; scanned: boolean; notes: string[] }> {
  const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const notes: string[] = [];

  // Strict hostname safety guard (prevent SSRF to IP literals / localhost / internal hosts)
  if (
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(cleanDomain) ||
    /^\d+(?:\.\d+)+$/.test(cleanDomain) ||
    !/\.(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(cleanDomain) ||
    cleanDomain.endsWith(".local") ||
    cleanDomain.endsWith(".internal") ||
    cleanDomain.endsWith(".localhost")
  ) {
    return {
      profile: normalizeBrandProfile(cleanDomain, existing),
      scanned: false,
      notes: ["Invalid public domain hostname; using smart defaults."],
    };
  }

  const targetUrl = `https://${cleanDomain}`;
  let html = "";
  let finalUrl = targetUrl;

  try {
    const { response: res, finalUrl: resolvedFinalUrl } = await safeFetch(
      targetUrl,
      {
        method: "GET",
        headers: {
          "User-Agent": "BaobabMailBrandScanner/1.0 (+https://baobabmail.dev)",
          Accept: "text/html,application/xhtml+xml",
        },
      },
      { allowHttp: false, maxRedirects: 3, timeoutMs: 8000 }
    );

    if (!res.ok) {
      notes.push(`Website returned HTTP ${res.status}; using smart brand defaults.`);
      return { profile: normalizeBrandProfile(cleanDomain, existing), scanned: false, notes };
    }

    finalUrl = resolvedFinalUrl || targetUrl;
    const raw = await res.text();
    html = raw.slice(0, 260_000);
  } catch (err) {
    notes.push(`Could not reach ${targetUrl} (${err instanceof Error ? err.message : "timeout"}); using smart defaults.`);
    return { profile: normalizeBrandProfile(cleanDomain, existing), scanned: false, notes };
  }

  // 1. Brand Name & Description
  const ogSiteName = extractMeta(html, "property", "og:site_name");
  const appName = extractMeta(html, "name", "application-name");
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]) : "";
  const shortTitle = rawTitle.split(/\s+[|\-–—·:]\s+/)[0]?.trim() || "";

  const brandName = ogSiteName || appName || (shortTitle.length >= 2 && shortTitle.length <= 42 ? shortTitle : "") || inferBrandNameFromDomain(cleanDomain);
  const ogDesc = extractMeta(html, "property", "og:description");
  const metaDesc = extractMeta(html, "name", "description");
  const description = metaDesc || ogDesc || rawTitle || "";

  // 2. Logo / Icon URL
  const appleIconMatch = html.match(/<link[^>]*rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/i)
    || html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*>/i);
  const iconMatch = html.match(/<link[^>]*rel=["'][^"']*icon[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/i)
    || html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["'][^"']*icon[^"']*["'][^>]*>/i);
  const logoImgMatch = html.match(/<img[^>]*(?:alt|class|id)=["'][^"']*logo[^"']*["'][^>]*src=["']([^"']+)["'][^>]*>/i)
    || html.match(/<img[^>]*src=["']([^"']+)["'][^>]*(?:alt|class|id)=["'][^"']*logo[^"']*["'][^>]*>/i);

  const logoUrl =
    resolveUrl(logoImgMatch?.[1], finalUrl) ||
    resolveUrl(appleIconMatch?.[1], finalUrl) ||
    resolveUrl(iconMatch?.[1], finalUrl) ||
    existing?.logo_url ||
    "";

  // 3. Collect CSS (inline <style> + up to 2 same-origin stylesheets)
  let cssCorpus = "";
  const styleMatches = html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi);
  for (const m of styleMatches) {
    cssCorpus += "\n" + m[1];
  }

  const sheetMatches = Array.from(
    html.matchAll(/<link[^>]*rel=["'][^"']*stylesheet[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/gi)
  ).slice(0, 2);

  for (const sm of sheetMatches) {
    const cssUrl = resolveUrl(sm[1], finalUrl);
    if (!cssUrl) continue;
    try {
      const parsedCssUrl = new URL(cssUrl);
      const cssHost = parsedCssUrl.hostname.toLowerCase();
      if (
        cssHost !== cleanDomain &&
        !cssHost.endsWith(`.${cleanDomain}`) &&
        !cssHost.endsWith(".vercel.app")
      ) {
        continue;
      }
      const { response: cssRes } = await safeFetch(
        cssUrl,
        {},
        { allowHttp: false, maxRedirects: 2, timeoutMs: 4000 }
      );
      if (cssRes.ok) {
        cssCorpus += "\n" + (await cssRes.text()).slice(0, 120_000);
      }
    } catch {
      // Ignore stylesheet fetch failure
    }
  }

  // 4. Extract Brand Colors
  const themeColorMeta = extractMeta(html, "name", "theme-color");
  const candidateHexes: string[] = [];

  if (themeColorMeta && HEX_RE.test(themeColorMeta) && !isNeutralGray(themeColorMeta)) {
    candidateHexes.push(normalizeHex(themeColorMeta, "#4f46e5"));
    notes.push(`Detected theme-color ${themeColorMeta}`);
  }

  // Look for explicit CSS brand/primary/accent variables
  const varMatches = cssCorpus.matchAll(
    /--(?:[a-z0-9-]*?(?:primary|brand|accent|theme|cta)[a-z0-9-]*)\s*:\s*(#[0-9a-fA-F]{3,6})\b/gi
  );
  for (const vm of varMatches) {
    const hex = normalizeHex(vm[1], "");
    if (hex && !isNeutralGray(hex)) candidateHexes.push(hex);
  }

  // Count prominent vibrant hex colors across HTML + CSS
  const freq = new Map<string, number>();
  const allHex = (html + "\n" + cssCorpus).matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g);
  for (const hm of allHex) {
    const hex = normalizeHex(`#${hm[1]}`, "");
    if (!hex || isNeutralGray(hex)) continue;
    freq.set(hex, (freq.get(hex) || 0) + 1);
  }
  const rankedColors = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([hex]) => hex);

  const uniqueColors = Array.from(new Set([...candidateHexes, ...rankedColors]));
  const primaryColor = uniqueColors[0] || existing?.primary_color || "#4f46e5";
  const accentColor = uniqueColors.find((c) => c !== primaryColor) || existing?.accent_color || "#10b981";

  // 5. Detect dark vs. light website theme
  const htmlTag = html.match(/<html[^>]*>/i)?.[0] || "";
  const bodyTag = html.match(/<body[^>]*>/i)?.[0] || "";
  const darkSignals =
    /class=["'][^"']*\bdark\b/i.test(htmlTag + bodyTag) ||
    /data-theme=["']dark["']/i.test(htmlTag + bodyTag) ||
    /color-scheme\s*:\s*dark/i.test(cssCorpus) ||
    (HEX_RE.test(themeColorMeta) && getRelativeLuminance(themeColorMeta) < 0.12);

  const detectedTheme: BrandTheme = darkSignals ? "dark" : "light";

  notes.push(`Extracted brand "${brandName}" (${detectedTheme} theme, primary ${primaryColor}, accent ${accentColor}).`);

  const profile = normalizeBrandProfile(cleanDomain, {
    ...existing,
    brand_name: brandName,
    tagline: shortTitle && shortTitle !== brandName ? shortTitle : existing?.tagline || description.slice(0, 120),
    product_description: description || existing?.product_description,
    website_url: `https://${cleanDomain}`,
    logo_url: logoUrl,
    primary_color: primaryColor,
    accent_color: accentColor,
    theme: detectedTheme,
    background_color: detectedTheme === "dark" ? "#09090b" : "#f4f4f5",
    surface_color: detectedTheme === "dark" ? "#141418" : "#ffffff",
    text_color: detectedTheme === "dark" ? "#f4f4f5" : "#18181b",
    scanned_at: new Date().toISOString(),
  });

  return { profile, scanned: true, notes };
}
