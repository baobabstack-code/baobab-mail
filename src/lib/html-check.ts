/**
 * Pure HTML Email-Client Compatibility & Gmail 102 KB Clip Checker.
 * Works identically in browser (Visual Email Builder live badge) and server
 * (POST /api/tools/email-html-checker public SEO tool).
 */

export type HtmlCheckSeverity = "pass" | "warn" | "fail";

export interface HtmlCheckRuleResult {
  id: string;
  category: "size" | "layout" | "css" | "security" | "images" | "hygiene";
  title: string;
  severity: HtmlCheckSeverity;
  summary: string;
  details: string;
  clients?: string[];
  matches?: string[];
}

export interface HtmlCheckReport {
  score: number;
  byteSize: number;
  kbSize: number;
  gmailClipLimitBytes: number;
  gmailClipped: boolean;
  overallStatus: HtmlCheckSeverity;
  summary: string;
  counts: {
    pass: number;
    warn: number;
    fail: number;
  };
  checks: HtmlCheckRuleResult[];
}

export const GMAIL_CLIP_LIMIT_BYTES = 102_400; // 100 KiB (~102 KB)
export const GMAIL_CLIP_WARN_BYTES = 85_000;
const BASE64_IMAGE_WARN_BYTES = 20_000;

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return Buffer.byteLength(text, "utf8");
}

function collectMatches(html: string, re: RegExp, max = 5): string[] {
  const out: string[] = [];
  const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
  const rx = new RegExp(re.source, flags);
  let m: RegExpExecArray | null;
  while ((m = rx.exec(html)) !== null) {
    out.push(m[0].slice(0, 80));
    if (out.length >= max) break;
  }
  return out;
}

export function analyzeEmailHtml(rawHtml: string): HtmlCheckReport {
  const html = String(rawHtml || "");
  const byteSize = utf8ByteLength(html);
  const kbSize = Math.round((byteSize / 1024) * 10) / 10;
  const checks: HtmlCheckRuleResult[] = [];

  // 1. Gmail 102 KB clip limit
  const gmailClipped = byteSize > GMAIL_CLIP_LIMIT_BYTES;
  if (gmailClipped) {
    checks.push({
      id: "gmail-clip-limit",
      category: "size",
      title: "Gmail 102 KB Clip Limit",
      severity: "fail",
      summary: `Message is ${kbSize} KB — Gmail will clip it.`,
      details:
        "Gmail truncates HTML messages over 102 KB and hides the rest (including your unsubscribe link and open-tracking pixel) behind '[Message clipped] View entire message'.",
      clients: ["Gmail"],
    });
  } else if (byteSize >= GMAIL_CLIP_WARN_BYTES) {
    checks.push({
      id: "gmail-clip-limit",
      category: "size",
      title: "Gmail 102 KB Clip Limit",
      severity: "warn",
      summary: `Message is ${kbSize} KB — close to Gmail's 102 KB clip threshold.`,
      details: "Trim redundant inline styles, whitespace, or embedded SVGs before sending.",
      clients: ["Gmail"],
    });
  } else {
    checks.push({
      id: "gmail-clip-limit",
      category: "size",
      title: "Gmail 102 KB Clip Limit",
      severity: "pass",
      summary: `${kbSize} KB / 100 KB limit — safe from Gmail clipping.`,
      details: "Messages under 85 KB render in full across Gmail desktop and mobile.",
      clients: ["Gmail"],
    });
  }

  // 2. Unsupported layout CSS (Flexbox / Grid / Position / Float)
  const layoutMatches = collectMatches(
    html,
    /\b(?:display\s*:\s*(?:inline-)?(?:flex|grid)|position\s*:\s*(?:fixed|absolute|sticky)|float\s*:\s*(?:left|right))\b/gi
  );
  if (layoutMatches.length > 0) {
    checks.push({
      id: "unsupported-layout-css",
      category: "layout",
      title: "Table-Safe Layout CSS",
      severity: "fail",
      summary: `Found ${layoutMatches.length} layout rule(s) ignored by Outlook/email clients.`,
      details:
        "Use nested <table> layout with align/width attributes instead of flexbox, CSS grid, fixed/absolute positioning, or floats.",
      clients: ["Outlook Desktop", "Gmail App", "Yahoo Mail"],
      matches: layoutMatches,
    });
  } else {
    checks.push({
      id: "unsupported-layout-css",
      category: "layout",
      title: "Table-Safe Layout CSS",
      severity: "pass",
      summary: "No flex, grid, float, or positioned layouts detected.",
      details: "Layout CSS is safe for Outlook desktop and webmail engines.",
      clients: ["Outlook Desktop", "Gmail", "Apple Mail"],
    });
  }

  // 3. Modern CSS / Dark-mode risks
  const modernMatches = collectMatches(
    html,
    /(?:var\s*\(\s*--[a-z0-9-_]+|@supports\b|backdrop-filter\s*:|filter\s*:\s*blur)/gi
  );
  if (modernMatches.length > 0) {
    checks.push({
      id: "modern-css-variables",
      category: "css",
      title: "CSS Variables & Modern Filters",
      severity: "warn",
      summary: `Detected ${modernMatches.length} modern CSS feature(s) stripped by webmail.`,
      details:
        "Gmail and Outlook strip CSS custom properties (var(--...)), @supports rules, and backdrop-filter. Inline concrete hex colors directly.",
      clients: ["Gmail", "Outlook Desktop", "Yahoo Mail"],
      matches: modernMatches,
    });
  } else {
    checks.push({
      id: "modern-css-variables",
      category: "css",
      title: "CSS Variables & Modern Filters",
      severity: "pass",
      summary: "Uses concrete inline color and style values.",
      details: "No CSS custom properties or unsupported filter rules found.",
    });
  }

  // 4. Blocked tags (<script>, <iframe>, <form>, external <link rel="stylesheet">)
  const blockedTags = collectMatches(
    html,
    /<(?:script|iframe|form|object|embed)\b|<link[^>]+rel=["']?stylesheet["']?[^>]*>/gi
  );
  if (blockedTags.length > 0) {
    checks.push({
      id: "blocked-tags",
      category: "security",
      title: "Blocked Tags & External Stylesheets",
      severity: "fail",
      summary: `Found ${blockedTags.length} tag(s) stripped or flagged by mail clients.`,
      details:
        "Email clients strip <script>, <iframe>, <form>, <object>, <embed>, and external stylesheets — and they can hurt spam reputation.",
      clients: ["Gmail", "Outlook", "Apple Mail"],
      matches: blockedTags,
    });
  } else {
    checks.push({
      id: "blocked-tags",
      category: "security",
      title: "Blocked Tags & External Stylesheets",
      severity: "pass",
      summary: "No scripts, forms, iframes, or external stylesheets.",
      details: "HTML contains only safe email-compatible elements.",
    });
  }

  // 5. Inline <img alt> accessibility & image hygiene
  const imgTags = html.match(/<img\b[^>]*>/gi) || [];
  const missingAlt = imgTags.filter((tag) => !/\balt\s*=/i.test(tag));
  if (missingAlt.length > 0) {
    checks.push({
      id: "image-alt-text",
      category: "images",
      title: "Image Alt Text",
      severity: "warn",
      summary: `${missingAlt.length} of ${imgTags.length} image(s) missing alt attribute.`,
      details:
        "Outlook blocks images by default; alt text ensures recipients still understand your message and improves spam scores.",
      clients: ["Outlook Desktop", "Gmail"],
    });
  } else {
    checks.push({
      id: "image-alt-text",
      category: "images",
      title: "Image Alt Text",
      severity: "pass",
      summary:
        imgTags.length === 0
          ? "No images detected (text-first emails pass easily)."
          : `All ${imgTags.length} image(s) include alt attributes.`,
      details: "Accessible when images are blocked or read by screen readers.",
    });
  }

  // 6. Oversized embedded Base64 data URIs
  const dataUris = html.match(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi) || [];
  const largeDataUri = dataUris.find((u) => utf8ByteLength(u) > BASE64_IMAGE_WARN_BYTES);
  if (largeDataUri || dataUris.length > 0) {
    checks.push({
      id: "base64-images",
      category: "images",
      title: "Hosted Images vs Base64",
      severity: largeDataUri ? "fail" : "warn",
      summary: largeDataUri
        ? "Found large embedded Base64 image (> 20 KB)."
        : `Found ${dataUris.length} inline Base64 image(s).`,
      details:
        "Gmail blocks most data: image URIs and bloats message size toward the 102 KB clip limit. Host images on HTTPS instead.",
      clients: ["Gmail", "Outlook.com"],
    });
  }

  // 7. Unclosed or malformed merge tags
  const openTokens = (html.match(/\{\{/g) || []).length;
  const closeTokens = (html.match(/\}\}/g) || []).length;
  if (openTokens !== closeTokens) {
    checks.push({
      id: "merge-tags",
      category: "hygiene",
      title: "Merge Tag Syntax",
      severity: "warn",
      summary: `Mismatched braces: ${openTokens} '{{' vs ${closeTokens} '}}'.`,
      details: "Unclosed {{variables}} render literally to recipients when sent.",
    });
  } else if (openTokens > 0) {
    checks.push({
      id: "merge-tags",
      category: "hygiene",
      title: "Merge Tag Syntax",
      severity: "pass",
      summary: `Balanced ${openTokens} merge tag(s).`,
      details: "All {{variable}} braces are properly closed.",
    });
  }

  // 8. Oversized fixed widths (> 680px causes mobile horizontal scroll)
  const wideTables = collectMatches(
    html,
    /\bwidth\s*[:=]\s*["']?(?:69[0-9]|[7-9][0-9]{2}|[1-9][0-9]{3,})(?:px)?["']?/gi
  );
  if (wideTables.length > 0) {
    checks.push({
      id: "container-width",
      category: "layout",
      title: "Mobile Container Width",
      severity: "warn",
      summary: `Found fixed width wider than 680px (${wideTables.length} occurrence(s)).`,
      details:
        "Standard email width is 600px max. Wider fixed widths trigger horizontal scrolling on mobile clients.",
      clients: ["iOS Mail", "Gmail Mobile"],
      matches: wideTables,
    });
  } else {
    checks.push({
      id: "container-width",
      category: "layout",
      title: "Mobile Container Width",
      severity: "pass",
      summary: "Widths fit within the 600–680px email safe zone.",
      details: "Renders comfortably on desktop preview panes and mobile devices.",
    });
  }

  // 9. Unsubscribe presence hint (useful for broadcasts/newsletters)
  const hasUnsubscribe = /unsubscribe|opt[- ]?out|\{\{\s*unsubscribe_url\s*\}\}/i.test(html);
  checks.push({
    id: "unsubscribe-link",
    category: "hygiene",
    title: "Unsubscribe Link",
    severity: hasUnsubscribe ? "pass" : "warn",
    summary: hasUnsubscribe
      ? "Unsubscribe link or merge tag detected."
      : "No unsubscribe link found (required for marketing/broadcast emails).",
    details: hasUnsubscribe
      ? "Helps satisfy Gmail/Yahoo bulk-sender compliance alongside List-Unsubscribe headers."
      : "Transactional emails can omit this, but marketing campaigns should include {{unsubscribe_url}}.",
  });

  // 10. Preheader / viewport meta sanity on full documents
  const isFullDoc = /<html\b/i.test(html);
  if (isFullDoc && !/name=["']?viewport["']?/i.test(html)) {
    checks.push({
      id: "viewport-meta",
      category: "hygiene",
      title: "Responsive Viewport Meta",
      severity: "warn",
      summary: "Missing <meta name=\"viewport\"> in full HTML document.",
      details: "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\"> for crisp mobile scaling.",
      clients: ["iOS Mail", "Android Gmail"],
    });
  }

  const counts = {
    pass: checks.filter((c) => c.severity === "pass").length,
    warn: checks.filter((c) => c.severity === "warn").length,
    fail: checks.filter((c) => c.severity === "fail").length,
  };

  const rawScore = 100 - counts.fail * 22 - counts.warn * 7;
  const score = Math.max(0, Math.min(100, rawScore));

  const overallStatus: HtmlCheckSeverity =
    counts.fail > 0 ? "fail" : counts.warn > 0 ? "warn" : "pass";

  const summary =
    counts.fail > 0
      ? `${counts.fail} critical issue(s) found — fix before sending.`
      : counts.warn > 0
        ? `Compatible with minor warnings (${counts.warn}).`
        : "Email HTML looks ready for Gmail, Outlook, and Apple Mail.";

  return {
    score,
    byteSize,
    kbSize,
    gmailClipLimitBytes: GMAIL_CLIP_LIMIT_BYTES,
    gmailClipped,
    overallStatus,
    summary,
    counts,
    checks,
  };
}
