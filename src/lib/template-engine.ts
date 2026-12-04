/**
 * Lightweight Mustache-style template engine for Resend-compatible email templates & broadcasts.
 * Supports {{variable}} and {{{raw_variable}}} placeholders with fallback defaults.
 */

import type { TemplateVariable } from "./database";

const VAR_REGEX = /\{\{\{?\s*([a-zA-Z0-9_.-]+)\s*\}?\}\}/g;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Extract unique variable keys referenced across one or more template strings. */
export function extractTemplateVariables(...sources: Array<string | null | undefined>): string[] {
  const keys = new Set<string>();
  for (const src of sources) {
    if (!src) continue;
    let match: RegExpExecArray | null;
    VAR_REGEX.lastIndex = 0;
    while ((match = VAR_REGEX.exec(src)) !== null) {
      if (match[1]) keys.add(match[1]);
    }
  }
  return Array.from(keys);
}

/** Render a template string with supplied values and optional fallback metadata. */
export function renderTemplateString(
  template: string,
  values: Record<string, string | number | boolean | null | undefined> = {},
  options: { escape?: boolean; fallbacks?: TemplateVariable[] } = {}
): string {
  const fallbackMap = new Map<string, string>();
  for (const v of options.fallbacks ?? []) {
    if (v.fallback !== undefined) {
      fallbackMap.set(v.key, v.fallback);
    }
  }

  return template.replace(/(\{\{\{|\{\{)\s*([a-zA-Z0-9_.-]+)\s*(\}\}\}|\}\})/g, (full, open, key) => {
    const rawVal = values[key];
    const resolved =
      rawVal !== undefined && rawVal !== null && String(rawVal) !== ""
        ? String(rawVal)
        : fallbackMap.get(key);

    if (resolved === undefined) {
      return full;
    }

    const isTriple = open === "{{{";
    if (options.escape && !isTriple) {
      return escapeHtml(resolved);
    }
    return resolved;
  });
}
