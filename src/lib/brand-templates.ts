import { extractTemplateVariables } from "./template-engine";

export type BrandTheme = "light" | "dark" | "minimal" | "bold";

export type TemplateBlueprintKey =
  | "welcome"
  | "verification"
  | "password_reset"
  | "invoice_receipt"
  | "newsletter"
  | "reminder"
  | "support_reply";

export interface DomainBrandProfile {
  brand_name: string;
  tagline: string;
  product_description: string;
  website_url: string;
  logo_url: string;
  primary_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
  text_color: string;
  theme: BrandTheme;
  sender_name: string;
  sender_email: string;
  support_email: string;
  footer_text: string;
  scanned_at?: string;
}

export interface BlueprintMeta {
  key: TemplateBlueprintKey;
  label: string;
  description: string;
  defaultVars: string[];
}

export const TEMPLATE_BLUEPRINTS: BlueprintMeta[] = [
  {
    key: "welcome",
    label: "Welcome & Onboarding",
    description: "Warm branded welcome with product highlights, 3 quick-start steps, and primary CTA.",
    defaultVars: ["first_name", "action_url"],
  },
  {
    key: "verification",
    label: "Verify Email / OTP Code",
    description: "Clean security verification with large monospace OTP code and 1-click verify button.",
    defaultVars: ["first_name", "otp_code", "verify_url", "expires_in"],
  },
  {
    key: "password_reset",
    label: "Password Reset",
    description: "Trusted password recovery email with expiring action button and safety notice.",
    defaultVars: ["first_name", "reset_url", "expires_in"],
  },
  {
    key: "invoice_receipt",
    label: "Invoice & Payment Receipt",
    description: "Itemized billing summary with invoice number, plan, amount paid, and receipt download.",
    defaultVars: ["first_name", "invoice_number", "plan_name", "amount", "billing_date", "receipt_url"],
  },
  {
    key: "newsletter",
    label: "Product Update / Newsletter",
    description: "Editorial announcement layout with feature spotlight card, CTA, and unsubscribe link.",
    defaultVars: ["first_name", "headline", "intro_text", "feature_title", "feature_summary", "cta_label", "cta_url", "unsubscribe_url"],
  },
  {
    key: "reminder",
    label: "Activity Reminder / Re-engagement",
    description: "Friendly branded nudge highlighting what is waiting for the user back in your product.",
    defaultVars: ["first_name", "reminder_title", "reminder_body", "action_url"],
  },
  {
    key: "support_reply",
    label: "Support Ticket Confirmation",
    description: "Professional helpdesk acknowledgement with ticket ID, response SLA, and summary.",
    defaultVars: ["first_name", "ticket_id", "ticket_subject", "response_sla"],
  },
];

const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function normalizeHex(color: string | undefined, fallback: string): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (!HEX_RE.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

export function inferBrandNameFromDomain(domain: string): string {
  const clean = domain.trim().toLowerCase().replace(/^www\./, "");
  const label = clean.split(".")[0] || clean;
  // Split hyphens/underscores and Title-Case cleanly
  return label
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getRelativeLuminance(hex: string): number {
  const h = normalizeHex(hex, "#4f46e5").slice(1);
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastTextColor(bgHex: string): string {
  return getRelativeLuminance(bgHex) > 0.42 ? "#09090b" : "#ffffff";
}

function isNeutralGray(hex: string): boolean {
  const h = normalizeHex(hex, "#000000").slice(1);
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  // Filter out pure black/white/low-saturation grays when guessing a brand color
  return sat < 0.22 || max < 35 || min > 230;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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

export function normalizeBrandProfile(
  domain: string,
  partial?: Partial<DomainBrandProfile> | null
): DomainBrandProfile {
  const cleanDomain = domain.trim().toLowerCase();
  const brandName = partial?.brand_name?.trim() || inferBrandNameFromDomain(cleanDomain);
  const theme: BrandTheme =
    partial?.theme === "dark" ||
    partial?.theme === "minimal" ||
    partial?.theme === "bold" ||
    partial?.theme === "light"
      ? partial.theme
      : "light";

  const isDark = theme === "dark";
  const primary = normalizeHex(partial?.primary_color, "#4f46e5");
  const accent = normalizeHex(partial?.accent_color, "#10b981");
  const bg = normalizeHex(partial?.background_color, isDark ? "#09090b" : "#f4f4f5");
  const surface = normalizeHex(partial?.surface_color, isDark ? "#141418" : "#ffffff");
  const text = normalizeHex(partial?.text_color, isDark ? "#f4f4f5" : "#18181b");

  const year = new Date().getFullYear();
  return {
    brand_name: brandName,
    tagline: partial?.tagline?.trim() || `${brandName} — Modern digital experience`,
    product_description:
      partial?.product_description?.trim() ||
      `${brandName} helps users accomplish more with fast, reliable tools built on ${cleanDomain}.`,
    website_url: partial?.website_url?.trim() || `https://${cleanDomain}`,
    logo_url: partial?.logo_url?.trim() || "",
    primary_color: primary,
    accent_color: accent,
    background_color: bg,
    surface_color: surface,
    text_color: text,
    theme,
    sender_name: partial?.sender_name?.trim() || brandName,
    sender_email: partial?.sender_email?.trim() || `hello@${cleanDomain}`,
    support_email: partial?.support_email?.trim() || `support@${cleanDomain}`,
    footer_text: partial?.footer_text?.trim() || `© ${year} ${brandName} · ${cleanDomain}`,
    scanned_at: partial?.scanned_at,
  };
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
    const res = await fetch(targetUrl, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": "BaobabMailBrandScanner/1.0 (+https://baobabmail.dev)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      notes.push(`Website returned HTTP ${res.status}; using smart brand defaults.`);
      return { profile: normalizeBrandProfile(cleanDomain, existing), scanned: false, notes };
    }

    finalUrl = res.url || targetUrl;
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
      if (!parsedCssUrl.hostname.endsWith(cleanDomain) && !parsedCssUrl.hostname.includes("vercel")) {
        continue;
      }
      const cssRes = await fetch(cssUrl, { signal: AbortSignal.timeout(4000) });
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

interface GeneratedTemplate {
  name: string;
  alias: string;
  category: TemplateBlueprintKey;
  subject: string;
  from_email: string;
  html_content: string;
  text_content: string;
  variables: Array<{ key: string; fallback: string; type: "string" }>;
}

function buildEmailShell(
  profile: DomainBrandProfile,
  opts: {
    preheader: string;
    eyebrow?: string;
    heading: string;
    bodyHtml: string;
    ctaLabel?: string;
    ctaUrl?: string;
    secondaryNoteHtml?: string;
    includeUnsubscribe?: boolean;
  }
): string {
  const isDark = profile.theme === "dark";
  const isBold = profile.theme === "bold";
  const isMinimal = profile.theme === "minimal";

  const canvasBg = isDark ? "#09090b" : isMinimal ? "#ffffff" : "#f4f4f5";
  const cardBg = isDark ? "#141418" : "#ffffff";
  const borderCol = isDark ? "#27272a" : "#e4e4e7";
  const headingCol = isDark ? "#fafafa" : "#09090b";
  const bodyCol = isDark ? "#d4d4d8" : "#3f3f46";
  const mutedCol = isDark ? "#71717a" : "#71717a";
  const primary = profile.primary_color;
  const ctaText = contrastTextColor(primary);
  const brandEsc = escapeHtml(profile.brand_name);
  const footerEsc = escapeHtml(profile.footer_text);
  const siteEsc = escapeHtml(profile.website_url);
  const supportEsc = escapeHtml(profile.support_email);

  const logoBlock = profile.logo_url
    ? `<img src="${escapeHtml(profile.logo_url)}" alt="${brandEsc}" width="32" height="32" style="display:inline-block;vertical-align:middle;border-radius:8px;margin-right:10px;border:0;object-fit:contain;" />`
    : `<span style="display:inline-block;vertical-align:middle;width:28px;height:28px;line-height:28px;text-align:center;border-radius:8px;background:${isBold ? "rgba(255,255,255,0.22)" : primary};color:${isBold ? contrastTextColor(primary) : ctaText};font-weight:700;font-size:14px;margin-right:10px;">${escapeHtml(profile.brand_name.charAt(0).toUpperCase())}</span>`;

  const headerSection = isBold
    ? `<tr>
        <td style="background:${primary};padding:28px 32px;border-radius:14px 14px 0 0;">
          <a href="${siteEsc}" style="text-decoration:none;color:${ctaText};font-size:18px;font-weight:700;letter-spacing:-0.02em;">
            ${logoBlock}<span style="vertical-align:middle;">${brandEsc}</span>
          </a>
          ${opts.eyebrow ? `<div style="margin-top:14px;font-size:11.5px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${ctaText};opacity:0.85;">${escapeHtml(opts.eyebrow)}</div>` : ""}
          <h1 style="margin:6px 0 0;font-size:24px;line-height:1.28;font-weight:700;letter-spacing:-0.02em;color:${ctaText};">${opts.heading}</h1>
        </td>
      </tr>`
    : `<tr>
        <td style="${isMinimal ? "padding:28px 0 20px;border-bottom:1px solid " + borderCol : "padding:26px 32px 20px;border-top:4px solid " + primary + ";border-bottom:1px solid " + borderCol + ";border-radius:14px 14px 0 0;"}">
          <a href="${siteEsc}" style="text-decoration:none;color:${headingCol};font-size:17px;font-weight:700;letter-spacing:-0.02em;">
            ${logoBlock}<span style="vertical-align:middle;">${brandEsc}</span>
          </a>
        </td>
      </tr>`;

  const titleInBody = isBold
    ? ""
    : `${opts.eyebrow ? `<div style="font-size:11.5px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${primary};margin-bottom:8px;">${escapeHtml(opts.eyebrow)}</div>` : ""}
       <h1 style="margin:0 0 16px;font-size:23px;line-height:1.3;font-weight:700;letter-spacing:-0.02em;color:${headingCol};">${opts.heading}</h1>`;

  const ctaSection =
    opts.ctaLabel && opts.ctaUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 10px;">
           <tr>
             <td align="center" style="border-radius:9px;background:${primary};">
               <a href="${opts.ctaUrl}" target="_blank" style="display:inline-block;padding:13px 24px;font-size:14.5px;font-weight:600;color:${ctaText};text-decoration:none;border-radius:9px;">
                 ${opts.ctaLabel}
               </a>
             </td>
           </tr>
         </table>`
      : "";

  const unsubHtml = opts.includeUnsubscribe
    ? ` &nbsp;&middot;&nbsp; <a href="{{unsubscribe_url}}" style="color:${mutedCol};text-decoration:underline;">Unsubscribe</a>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${brandEsc}</title>
</head>
<body style="margin:0;padding:0;background:${canvasBg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;color:${bodyCol};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${canvasBg};padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:${cardBg};${isMinimal ? "" : "border:1px solid " + borderCol + ";border-radius:14px;"}">
          ${headerSection}
          <tr>
            <td style="${isMinimal ? "padding:26px 0 28px;" : "padding:28px 32px 32px;"}font-size:15px;line-height:1.65;color:${bodyCol};">
              ${titleInBody}
              ${opts.bodyHtml}
              ${ctaSection}
              ${opts.secondaryNoteHtml || ""}
            </td>
          </tr>
          <tr>
            <td style="${isMinimal ? "padding:20px 0 8px;" : "padding:20px 32px 26px;"}border-top:1px solid ${borderCol};font-size:12.5px;line-height:1.6;color:${mutedCol};">
              <div style="margin-bottom:4px;font-weight:500;color:${isDark ? "#a1a1aa" : "#52525b"};">${footerEsc.replace(/©/g, "&copy;").replace(/·/g, "&middot;").replace(/—/g, "&mdash;")}</div>
              <div>
                Questions? Reply or contact <a href="mailto:${supportEsc}" style="color:${primary};text-decoration:none;">${supportEsc}</a>
                &nbsp;&middot;&nbsp; <a href="${siteEsc}" style="color:${mutedCol};text-decoration:underline;">Visit website</a>${unsubHtml}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Builds a complete, production-ready branded email template for a specific domain & blueprint.
 */
export function buildBrandedTemplate(
  domain: string,
  rawProfile: Partial<DomainBrandProfile> | null | undefined,
  category: TemplateBlueprintKey
): GeneratedTemplate {
  const profile = normalizeBrandProfile(domain, rawProfile);
  const slug = domain.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const isDark = profile.theme === "dark";
  const boxBg = isDark ? "#1c1c22" : "#f8fafc";
  const boxBorder = isDark ? "#2e2e36" : "#e4e4e7";
  const strongCol = isDark ? "#fafafa" : "#09090b";
  const mutedCol = "#71717a";
  const primary = profile.primary_color;
  const accent = profile.accent_color;
  const brandEsc = escapeHtml(profile.brand_name);
  const descEsc = escapeHtml(profile.product_description);
  const fromEmail = `${profile.sender_name} <${profile.sender_email}>`;

  let name = "";
  let subject = "";
  let html = "";
  let text = "";
  let fallbacks: Record<string, string> = {};

  switch (category) {
    case "welcome": {
      name = `${profile.brand_name} — Welcome & Onboarding`;
      subject = `Welcome to ${profile.brand_name}, {{first_name}}!`;
      html = buildEmailShell(profile, {
        preheader: `Welcome to ${profile.brand_name}! Everything you need to get started.`,
        eyebrow: "Welcome aboard",
        heading: `Welcome to ${brandEsc}, {{first_name}}`,
        bodyHtml: `
          <p style="margin:0 0 16px;">We're thrilled to have you join <strong>${brandEsc}</strong>. ${descEsc}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${boxBg};border:1px solid ${boxBorder};border-radius:10px;margin:20px 0;">
            <tr>
              <td style="padding:18px 20px;">
                <div style="font-size:13px;font-weight:700;color:${strongCol};margin-bottom:10px;text-transform:uppercase;letter-spacing:0.05em;">Quick ways to get started</div>
                <div style="margin-bottom:8px;"><span style="color:${accent};font-weight:700;">1.</span> <strong style="color:${strongCol};">Complete your profile</strong> &mdash; tailor ${brandEsc} to your workflow.</div>
                <div style="margin-bottom:8px;"><span style="color:${accent};font-weight:700;">2.</span> <strong style="color:${strongCol};">Explore your workspace</strong> &mdash; launch your first project in minutes.</div>
                <div><span style="color:${accent};font-weight:700;">3.</span> <strong style="color:${strongCol};">Need a hand?</strong> &mdash; reply directly to this email anytime.</div>
              </td>
            </tr>
          </table>`,
        ctaLabel: `Open ${brandEsc} &rarr;`,
        ctaUrl: "{{action_url}}",
        secondaryNoteHtml: `<p style="margin:18px 0 0;font-size:13px;color:${mutedCol};">You're receiving this because you signed up at ${escapeHtml(profile.website_url)}.</p>`,
      });
      text = `Welcome to ${profile.brand_name}, {{first_name}}!\n\n${profile.product_description}\n\nGet started here: {{action_url}}\n\nNeed help? Contact ${profile.support_email}\n${profile.footer_text}`;
      fallbacks = { first_name: "there", action_url: profile.website_url };
      break;
    }

    case "verification": {
      name = `${profile.brand_name} — Verify Email & OTP`;
      subject = `Your ${profile.brand_name} verification code: {{otp_code}}`;
      html = buildEmailShell(profile, {
        preheader: `Use code {{otp_code}} to verify your ${profile.brand_name} email address.`,
        eyebrow: "Security verification",
        heading: "Confirm your email address",
        bodyHtml: `
          <p style="margin:0 0 16px;">Hi {{first_name}}, enter the verification code below to confirm your email address on <strong>${brandEsc}</strong>:</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
            <tr>
              <td align="center" style="background:${boxBg};border:1px dashed ${primary};border-radius:12px;padding:22px 16px;">
                <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:0.24em;color:${strongCol};">{{otp_code}}</div>
                <div style="margin-top:8px;font-size:12.5px;color:${mutedCol};">Expires in {{expires_in}}</div>
              </td>
            </tr>
          </table>
          <p style="margin:0;">Or verify instantly using the button below:</p>`,
        ctaLabel: "Verify Email Address",
        ctaUrl: "{{verify_url}}",
        secondaryNoteHtml: `<p style="margin:18px 0 0;font-size:13px;color:${mutedCol};">If you didn't request this verification, you can safely ignore this message.</p>`,
      });
      text = `Hi {{first_name}},\n\nYour ${profile.brand_name} verification code is: {{otp_code}} (expires in {{expires_in}}).\n\nOr verify here: {{verify_url}}\n\n${profile.footer_text}`;
      fallbacks = { first_name: "there", otp_code: "482910", verify_url: `${profile.website_url}/verify`, expires_in: "15 minutes" };
      break;
    }

    case "password_reset": {
      name = `${profile.brand_name} — Password Reset`;
      subject = `Reset your ${profile.brand_name} password`;
      html = buildEmailShell(profile, {
        preheader: `Reset your ${profile.brand_name} password securely.`,
        eyebrow: "Account security",
        heading: "Reset your password",
        bodyHtml: `
          <p style="margin:0 0 16px;">Hi {{first_name}}, we received a request to reset the password for your <strong>${brandEsc}</strong> account.</p>
          <p style="margin:0 0 8px;">Click the button below to choose a new password. This link remains active for <strong>{{expires_in}}</strong>.</p>`,
        ctaLabel: "Reset Password",
        ctaUrl: "{{reset_url}}",
        secondaryNoteHtml: `
          <div style="margin-top:22px;padding:14px 16px;background:${boxBg};border:1px solid ${boxBorder};border-radius:10px;font-size:12.5px;color:${mutedCol};">
            <strong style="color:${strongCol};">Didn't request this?</strong> Your password has not been changed. Ignore this email or contact ${escapeHtml(profile.support_email)} if you have concerns.<br /><br />
            Fallback link: <span style="word-break:break-all;color:${primary};">{{reset_url}}</span>
          </div>`,
      });
      text = `Hi {{first_name}},\n\nReset your ${profile.brand_name} password (link expires in {{expires_in}}):\n{{reset_url}}\n\nIf you did not request this, ignore this email.\n${profile.footer_text}`;
      fallbacks = { first_name: "there", reset_url: `${profile.website_url}/reset-password`, expires_in: "1 hour" };
      break;
    }

    case "invoice_receipt": {
      name = `${profile.brand_name} — Invoice & Receipt`;
      subject = `Receipt for your ${profile.brand_name} payment (#{{invoice_number}})`;
      html = buildEmailShell(profile, {
        preheader: `Payment receipt #{{invoice_number}} for {{amount}} on ${profile.brand_name}.`,
        eyebrow: "Billing receipt",
        heading: "Thanks for your payment",
        bodyHtml: `
          <p style="margin:0 0 18px;">Hi {{first_name}}, here is your receipt from <strong>${brandEsc}</strong>. Keep this email for your records.</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${boxBg};border:1px solid ${boxBorder};border-radius:12px;margin:18px 0;">
            <tr>
              <td style="padding:18px 20px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
                  <tr>
                    <td style="padding:6px 0;color:${mutedCol};">Invoice number</td>
                    <td align="right" style="padding:6px 0;font-weight:600;color:${strongCol};">#{{invoice_number}}</td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;color:${mutedCol};">Date</td>
                    <td align="right" style="padding:6px 0;color:${strongCol};">{{billing_date}}</td>
                  </tr>
                  <tr>
                    <td style="padding:6px 0;color:${mutedCol};">Plan / Item</td>
                    <td align="right" style="padding:6px 0;color:${strongCol};">{{plan_name}}</td>
                  </tr>
                  <tr>
                    <td style="padding:12px 0 4px;border-top:1px solid ${boxBorder};font-weight:700;color:${strongCol};">Total paid</td>
                    <td align="right" style="padding:12px 0 4px;border-top:1px solid ${boxBorder};font-size:18px;font-weight:700;color:${accent};">{{amount}}</td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>`,
        ctaLabel: "Download PDF Receipt",
        ctaUrl: "{{receipt_url}}",
      });
      text = `Hi {{first_name}},\n\nThank you for your payment to ${profile.brand_name}.\nInvoice: #{{invoice_number}}\nDate: {{billing_date}}\nItem: {{plan_name}}\nTotal Paid: {{amount}}\n\nDownload receipt: {{receipt_url}}\n${profile.footer_text}`;
      fallbacks = {
        first_name: "there",
        invoice_number: "INV-2026-001",
        plan_name: `${profile.brand_name} Pro`,
        amount: "$20.00 USD",
        billing_date: "Dec 4, 2026",
        receipt_url: `${profile.website_url}/billing`,
      };
      break;
    }

    case "newsletter": {
      name = `${profile.brand_name} — Product Update & Newsletter`;
      subject = `{{headline}} — ${profile.brand_name}`;
      html = buildEmailShell(profile, {
        preheader: `New updates and highlights from ${profile.brand_name}.`,
        eyebrow: `${profile.brand_name} dispatch`,
        heading: "{{headline}}",
        bodyHtml: `
          <p style="margin:0 0 16px;">Hi {{first_name}},</p>
          <p style="margin:0 0 18px;">{{intro_text}}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${boxBg};border-left:4px solid ${accent};border-top:1px solid ${boxBorder};border-right:1px solid ${boxBorder};border-bottom:1px solid ${boxBorder};border-radius:10px;margin:20px 0;">
            <tr>
              <td style="padding:18px 20px;">
                <div style="font-size:16px;font-weight:700;color:${strongCol};margin-bottom:6px;">{{feature_title}}</div>
                <div style="font-size:14.5px;line-height:1.6;">{{feature_summary}}</div>
              </td>
            </tr>
          </table>`,
        ctaLabel: "{{cta_label}}",
        ctaUrl: "{{cta_url}}",
        includeUnsubscribe: true,
      });
      text = `{{headline}}\n\nHi {{first_name}},\n\n{{intro_text}}\n\nSpotlight — {{feature_title}}:\n{{feature_summary}}\n\n{{cta_label}}: {{cta_url}}\n\nUnsubscribe: {{unsubscribe_url}}\n${profile.footer_text}`;
      fallbacks = {
        first_name: "there",
        headline: `What's new in ${profile.brand_name}`,
        intro_text: `We've been shipping improvements to make ${profile.brand_name} faster and easier to use.`,
        feature_title: "Latest release highlight",
        feature_summary: profile.product_description,
        cta_label: "Explore What's New →",
        cta_url: profile.website_url,
        unsubscribe_url: `${profile.website_url}/unsubscribe`,
      };
      break;
    }

    case "reminder": {
      name = `${profile.brand_name} — Friendly Reminder`;
      subject = `{{reminder_title}} · ${profile.brand_name}`;
      html = buildEmailShell(profile, {
        preheader: `Quick reminder from ${profile.brand_name}.`,
        eyebrow: "Quick reminder",
        heading: "{{reminder_title}}",
        bodyHtml: `
          <p style="margin:0 0 16px;">Hi {{first_name}},</p>
          <p style="margin:0 0 16px;">{{reminder_body}}</p>
          <p style="margin:0;font-size:14px;color:${mutedCol};">${descEsc}</p>`,
        ctaLabel: `Continue on ${brandEsc} &rarr;`,
        ctaUrl: "{{action_url}}",
      });
      text = `Hi {{first_name}},\n\n{{reminder_title}}\n\n{{reminder_body}}\n\nContinue here: {{action_url}}\n${profile.footer_text}`;
      fallbacks = {
        first_name: "there",
        reminder_title: `Pick up where you left off`,
        reminder_body: `Your progress on ${profile.brand_name} is saved and ready whenever you are.`,
        action_url: profile.website_url,
      };
      break;
    }

    case "support_reply": {
      name = `${profile.brand_name} — Support Confirmation`;
      subject = `[Ticket #{{ticket_id}}] We received your message — ${profile.brand_name}`;
      html = buildEmailShell(profile, {
        preheader: `We received support ticket #{{ticket_id}} and our team is on it.`,
        eyebrow: "Support desk",
        heading: "We've received your request",
        bodyHtml: `
          <p style="margin:0 0 16px;">Hi {{first_name}}, thanks for reaching out to the <strong>${brandEsc}</strong> team. We've logged your message and will reply within <strong>{{response_sla}}</strong>.</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${boxBg};border:1px solid ${boxBorder};border-radius:10px;margin:18px 0;">
            <tr>
              <td style="padding:16px 20px;font-size:14px;">
                <div style="margin-bottom:6px;"><span style="color:${mutedCol};">Ticket ID:</span> <strong style="color:${strongCol};">#{{ticket_id}}</strong></div>
                <div><span style="color:${mutedCol};">Subject:</span> <strong style="color:${strongCol};">{{ticket_subject}}</strong></div>
              </td>
            </tr>
          </table>
          <p style="margin:0;font-size:14px;">You can reply directly to this email to add more details or screenshots.</p>`,
      });
      text = `Hi {{first_name}},\n\nWe received your ${profile.brand_name} support request (#{{ticket_id}}: {{ticket_subject}}).\nExpected response time: {{response_sla}}.\n\nReply directly to this email to add more context.\n${profile.footer_text}`;
      fallbacks = {
        first_name: "there",
        ticket_id: "1042",
        ticket_subject: "Account assistance",
        response_sla: "2 business hours",
      };
      break;
    }
  }

  const detected = extractTemplateVariables(subject, html, text);
  const variables = detected.map((key) => ({
    key,
    fallback: fallbacks[key] || "",
    type: "string" as const,
  }));

  return {
    name,
    alias: `${slug}-${category}`.slice(0, 120),
    category,
    subject,
    from_email: fromEmail,
    html_content: html,
    text_content: text,
    variables,
  };
}
