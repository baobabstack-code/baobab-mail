/**
 * Defense-in-depth sanitizer for untrusted email HTML rendered inside sandboxed
 * preview iframes (`srcDoc`). Strips executable tags, inline event handlers,
 * and dangerous URI schemes (`javascript:`, `vbscript:`, `data:text/html`).
 */
export function sanitizeEmailHtml(html: string): string {
  if (!html) return "";

  let cleaned = html;

  // Remove dangerous paired tags including their contents
  const pairedTagPatterns = [
    /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,
    /<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi,
    /<object\b[^>]*>[\s\S]*?<\/object\s*>/gi,
    /<applet\b[^>]*>[\s\S]*?<\/applet\s*>/gi,
  ];
  for (const re of pairedTagPatterns) {
    cleaned = cleaned.replace(re, "");
  }

  // Remove dangerous self-closing or unclosed tags
  const voidTagPatterns = [
    /<script\b[^>]*\/?>/gi,
    /<iframe\b[^>]*\/?>/gi,
    /<object\b[^>]*\/?>/gi,
    /<embed\b[^>]*\/?>/gi,
    /<applet\b[^>]*\/?>/gi,
    /<base\b[^>]*\/?>/gi,
    /<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*\/?>/gi,
  ];
  for (const re of voidTagPatterns) {
    cleaned = cleaned.replace(re, "");
  }

  // Strip inline event handler attributes (e.g. onclick="...", onerror=...)
  cleaned = cleaned.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // Neutralize dangerous URI schemes in href, src, action, and formaction attributes
  cleaned = cleaned.replace(
    /\b(href|src|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*'|(?:\s*)(?:javascript|vbscript|data\s*:\s*text\/html)[^\s>]+)/gi,
    '$1="#"'
  );

  return cleaned;
}
