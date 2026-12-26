export type EmailBlockType =
  | "header"
  | "heading"
  | "paragraph"
  | "button"
  | "image"
  | "divider"
  | "spacer"
  | "two_column"
  | "footer";

export interface EmailBlock {
  id: string;
  type: EmailBlockType;
  props: {
    text?: string;
    subtext?: string;
    align?: "left" | "center" | "right";
    url?: string;
    label?: string;
    src?: string;
    alt?: string;
    height?: number;
    leftTitle?: string;
    leftBody?: string;
    rightTitle?: string;
    rightBody?: string;
    logoUrl?: string;
    brandName?: string;
    address?: string;
    unsubscribeLabel?: string;
  };
}

export interface EmailBuilderTheme {
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  fontFamily: string;
  borderRadius: number;
}

export const DEFAULT_BUILDER_THEME: EmailBuilderTheme = {
  accentColor: "#09090b",
  backgroundColor: "#f4f4f5",
  surfaceColor: "#ffffff",
  textColor: "#111113",
  mutedColor: "#71717a",
  borderColor: "#e4e4e7",
  fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  borderRadius: 10,
};

export const DEFAULT_BUILDER_BLOCKS: EmailBlock[] = [
  {
    id: "blk-header",
    type: "header",
    props: { brandName: "Baobab Mail", align: "left", logoUrl: "" },
  },
  {
    id: "blk-heading",
    type: "heading",
    props: { text: "Hi {{first_name}}, here is what is new", align: "left" },
  },
  {
    id: "blk-paragraph",
    type: "paragraph",
    props: {
      text: "Share product announcements, onboarding tips, or newsletters with clean, responsive blocks that render accurately across Gmail, Outlook, and Apple Mail.",
      align: "left",
    },
  },
  {
    id: "blk-button",
    type: "button",
    props: { label: "Get started", url: "https://baobabmail.dev", align: "left" },
  },
  {
    id: "blk-divider",
    type: "divider",
    props: {},
  },
  {
    id: "blk-footer",
    type: "footer",
    props: {
      address: "Sent with Baobab Mail",
      unsubscribeLabel: "Unsubscribe",
      url: "{{unsubscribe_url}}",
      align: "left",
    },
  },
];

export function createBlock(type: EmailBlockType, id?: string): EmailBlock {
  const uid = id || `blk-${type}-${Math.random().toString(36).slice(2, 8)}`;
  switch (type) {
    case "header":
      return { id: uid, type, props: { brandName: "Your Brand", logoUrl: "", align: "left" } };
    case "heading":
      return { id: uid, type, props: { text: "Section heading", align: "left" } };
    case "paragraph":
      return {
        id: uid,
        type,
        props: {
          text: "Write your message here. Use {{first_name}} or {{email}} to personalize for every recipient.",
          align: "left",
        },
      };
    case "button":
      return { id: uid, type, props: { label: "Read more", url: "https://baobabmail.dev", align: "left" } };
    case "image":
      return {
        id: uid,
        type,
        props: { src: "https://baobabmail.dev/opengraph-image", alt: "Featured image", url: "", align: "center" },
      };
    case "divider":
      return { id: uid, type, props: {} };
    case "spacer":
      return { id: uid, type, props: { height: 24 } };
    case "two_column":
      return {
        id: uid,
        type,
        props: {
          leftTitle: "Feature One",
          leftBody: "Highlight a key update or benefit clearly in one sentence.",
          rightTitle: "Feature Two",
          rightBody: "Keep copy crisp and scannable on desktop and mobile screens.",
        },
      };
    case "footer":
      return {
        id: uid,
        type,
        props: {
          address: "You are receiving this email because you subscribed.",
          unsubscribeLabel: "Unsubscribe",
          url: "{{unsubscribe_url}}",
          align: "left",
        },
      };
  }
}

export function applyBrandProfileToTheme(
  brandProfile: Record<string, unknown> | null | undefined,
  current: EmailBuilderTheme = DEFAULT_BUILDER_THEME
): { theme: EmailBuilderTheme; brandName?: string; logoUrl?: string } {
  if (!brandProfile || typeof brandProfile !== "object") {
    return { theme: current };
  }
  const primary =
    typeof brandProfile.primaryColor === "string" && /^#[0-9a-f]{3,8}$/i.test(brandProfile.primaryColor)
      ? brandProfile.primaryColor
      : typeof brandProfile.primary_color === "string" && /^#[0-9a-f]{3,8}$/i.test(brandProfile.primary_color)
        ? brandProfile.primary_color
        : current.accentColor;

  const isDark = brandProfile.theme === "dark";
  const bg = isDark ? "#09090b" : current.backgroundColor;
  const surface = isDark ? "#18181b" : current.surfaceColor;
  const text = isDark ? "#f4f4f5" : current.textColor;
  const muted = isDark ? "#a1a1aa" : current.mutedColor;
  const border = isDark ? "#27272a" : current.borderColor;

  const brandName =
    typeof brandProfile.brandName === "string" && brandProfile.brandName.trim()
      ? brandProfile.brandName.trim()
      : typeof brandProfile.brand_name === "string" && brandProfile.brand_name.trim()
        ? brandProfile.brand_name.trim()
        : undefined;

  const logoUrl =
    typeof brandProfile.logoUrl === "string" && /^https?:\/\//i.test(brandProfile.logoUrl)
      ? brandProfile.logoUrl.trim()
      : typeof brandProfile.logo_url === "string" && /^https?:\/\//i.test(brandProfile.logo_url)
        ? brandProfile.logo_url.trim()
        : undefined;

  return {
    theme: {
      ...current,
      accentColor: primary,
      backgroundColor: bg,
      surfaceColor: surface,
      textColor: text,
      mutedColor: muted,
      borderColor: border,
    },
    brandName,
    logoUrl,
  };
}

/**
 * Escapes HTML special chars while preserving `{{merge_tag}}` placeholders intact.
 */
function escapeHtmlPreserveTags(raw: string): string {
  const placeholders: string[] = [];
  const tokenized = String(raw || "").replace(/\{\{[^}]+\}\}/g, (match) => {
    const idx = placeholders.length;
    placeholders.push(match);
    return `__BM_TAG_${idx}__`;
  });
  const escaped = tokenized
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\r?\n/g, "<br/>");
  return escaped.replace(/__BM_TAG_(\d+)__/g, (_, i) => placeholders[Number(i)] || "");
}

function sanitizeHref(raw: string | undefined): string {
  const s = String(raw || "").trim();
  if (!s) return "#";
  if (/^\{\{[^}]+\}\}$/.test(s)) return s;
  if (/^https?:\/\//i.test(s) || /^mailto:/i.test(s) || s.startsWith("#")) return s.replace(/"/g, "&quot;");
  return "#";
}

function safeAlign(align?: string): "left" | "center" | "right" {
  return align === "center" || align === "right" ? align : "left";
}

/**
 * Compiles visual email builder blocks into responsive, email-client-safe 600px table HTML.
 */
export function compileBlocksToEmailHtml(
  blocks: EmailBlock[],
  theme: EmailBuilderTheme = DEFAULT_BUILDER_THEME
): string {
  const rows = blocks.map((block) => {
    const p = block.props || {};
    const align = safeAlign(p.align);

    switch (block.type) {
      case "header": {
        const logoHtml = p.logoUrl && /^https?:\/\//i.test(p.logoUrl)
          ? `<img src="${sanitizeHref(p.logoUrl)}" alt="${escapeHtmlPreserveTags(p.brandName || "Logo")}" width="28" height="28" style="display:inline-block;vertical-align:middle;border-radius:6px;margin-right:10px;border:0;" />`
          : "";
        return `<tr>
  <td align="${align}" style="padding:24px 28px 16px;border-bottom:1px solid ${theme.borderColor};">
    ${logoHtml}<span style="font-size:15px;font-weight:700;color:${theme.textColor};vertical-align:middle;letter-spacing:-0.01em;">${escapeHtmlPreserveTags(p.brandName || "Brand")}</span>
  </td>
</tr>`;
      }

      case "heading":
        return `<tr>
  <td align="${align}" style="padding:20px 28px 6px;">
    <h1 style="margin:0;font-size:24px;line-height:1.3;font-weight:700;color:${theme.textColor};letter-spacing:-0.02em;">${escapeHtmlPreserveTags(p.text || "")}</h1>
  </td>
</tr>`;

      case "paragraph":
        return `<tr>
  <td align="${align}" style="padding:8px 28px 12px;">
    <p style="margin:0;font-size:15px;line-height:1.65;color:${theme.textColor};">${escapeHtmlPreserveTags(p.text || "")}</p>
  </td>
</tr>`;

      case "button": {
        const href = sanitizeHref(p.url);
        return `<tr>
  <td align="${align}" style="padding:12px 28px 18px;">
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="display:inline-table;">
      <tr>
        <td bgcolor="${theme.accentColor}" style="border-radius:8px;background-color:${theme.accentColor};">
          <a href="${href}" style="display:inline-block;padding:11px 22px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtmlPreserveTags(p.label || "Learn more")}</a>
        </td>
      </tr>
    </table>
  </td>
</tr>`;
      }

      case "image": {
        const src = sanitizeHref(p.src);
        if (src === "#") return "";
        const imgTag = `<img src="${src}" alt="${escapeHtmlPreserveTags(p.alt || "")}" style="display:block;max-width:100%;width:100%;height:auto;border:0;border-radius:8px;" />`;
        const wrapped = p.url ? `<a href="${sanitizeHref(p.url)}" style="text-decoration:none;">${imgTag}</a>` : imgTag;
        return `<tr>
  <td align="${align}" style="padding:10px 28px 14px;">
    ${wrapped}
  </td>
</tr>`;
      }

      case "divider":
        return `<tr>
  <td style="padding:10px 28px;">
    <hr style="border:0;border-top:1px solid ${theme.borderColor};margin:0;" />
  </td>
</tr>`;

      case "spacer": {
        const h = Math.max(8, Math.min(80, Number(p.height) || 24));
        return `<tr><td style="height:${h}px;line-height:${h}px;font-size:1px;">&nbsp;</td></tr>`;
      }

      case "two_column":
        return `<tr>
  <td style="padding:10px 28px 16px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
      <tr>
        <td width="48%" valign="top" style="padding:14px;border:1px solid ${theme.borderColor};border-radius:8px;">
          <div style="font-size:14px;font-weight:600;color:${theme.textColor};margin-bottom:4px;">${escapeHtmlPreserveTags(p.leftTitle || "")}</div>
          <div style="font-size:13px;line-height:1.5;color:${theme.mutedColor};">${escapeHtmlPreserveTags(p.leftBody || "")}</div>
        </td>
        <td width="4%" style="font-size:1px;">&nbsp;</td>
        <td width="48%" valign="top" style="padding:14px;border:1px solid ${theme.borderColor};border-radius:8px;">
          <div style="font-size:14px;font-weight:600;color:${theme.textColor};margin-bottom:4px;">${escapeHtmlPreserveTags(p.rightTitle || "")}</div>
          <div style="font-size:13px;line-height:1.5;color:${theme.mutedColor};">${escapeHtmlPreserveTags(p.rightBody || "")}</div>
        </td>
      </tr>
    </table>
  </td>
</tr>`;

      case "footer": {
        const unsubHref = sanitizeHref(p.url || "{{unsubscribe_url}}");
        const unsubText = escapeHtmlPreserveTags(p.unsubscribeLabel || "Unsubscribe");
        return `<tr>
  <td align="${align}" style="padding:18px 28px 24px;border-top:1px solid ${theme.borderColor};">
    <p style="margin:0;font-size:12px;line-height:1.6;color:${theme.mutedColor};">
      ${escapeHtmlPreserveTags(p.address || "")}
      <br />
      <a href="${unsubHref}" style="color:${theme.mutedColor};text-decoration:underline;">${unsubText}</a>
    </p>
  </td>
</tr>`;
      }

      default:
        return "";
    }
  });

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  </head>
  <body style="margin:0;padding:0;background-color:${theme.backgroundColor};font-family:${theme.fontFamily};color:${theme.textColor};">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:${theme.backgroundColor};padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:${theme.surfaceColor};border:1px solid ${theme.borderColor};border-radius:${theme.borderRadius}px;overflow:hidden;">
            ${rows.filter(Boolean).join("\n            ")}
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
