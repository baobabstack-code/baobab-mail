"use client";

import { useMemo } from "react";
import { FileCode2, Sparkles, X } from "lucide-react";
import { extractTemplateVariables, renderTemplateString } from "@/lib/template-engine";
import { Badge, Button } from "./primitives";

export interface TemplateOption {
  id: string;
  name: string;
  alias?: string | null;
  subject: string;
  html_content: string;
  text_content?: string | null;
  domain_id?: string | null;
  domain_name?: string | null;
  brand_primary_color?: string | null;
  category?: string | null;
  status?: string;
  variables?: Array<{ key: string; fallback?: string }>;
}

/**
 * Extract all {{variable}} keys from a template and seed initial values from
 * fallback defaults plus optional contextual seeds (e.g. recipient first_name).
 */
export function buildTemplateVarDefaults(
  template: Pick<TemplateOption, "subject" | "html_content" | "text_content" | "variables">,
  seed: Record<string, string> = {}
): Record<string, string> {
  const keys = new Set<string>(
    extractTemplateVariables(template.subject, template.html_content, template.text_content)
  );
  const fallbacks = new Map<string, string>();
  for (const v of template.variables || []) {
    if (v?.key) {
      keys.add(v.key);
      if (v.fallback !== undefined && v.fallback !== "") {
        fallbacks.set(v.key, String(v.fallback));
      }
    }
  }
  const result: Record<string, string> = {};
  for (const key of keys) {
    if (seed[key] !== undefined && seed[key] !== "") {
      result[key] = seed[key];
    } else if (fallbacks.has(key)) {
      result[key] = fallbacks.get(key) || "";
    } else {
      result[key] = "";
    }
  }
  return result;
}

/**
 * Render subject/html/text using current variable values & template fallback defaults.
 */
export function renderComposedTemplate(
  parts: { subject?: string; html?: string; text?: string },
  variables: Record<string, string>,
  fallbacks?: Array<{ key: string; fallback?: string }>
): { subject: string; html: string; text: string } {
  return {
    subject: parts.subject
      ? renderTemplateString(parts.subject, variables, { fallbacks })
      : "",
    html: parts.html
      ? renderTemplateString(parts.html, variables, { escape: true, fallbacks })
      : "",
    text: parts.text
      ? renderTemplateString(parts.text, variables, { fallbacks })
      : "",
  };
}

/** Strip HTML tags into a clean plain-text fallback for replies or sends. */
export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

interface TemplatePickerSelectProps {
  templates: TemplateOption[];
  value: string;
  onChange: (templateId: string, template: TemplateOption | null) => void;
  /** Optional active domain ID or domain name — matching templates are shown first! */
  preferredDomainId?: string | null;
  preferredDomainName?: string | null;
  emptyLabel?: string;
  compact?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}

export function TemplatePickerSelect({
  templates,
  value,
  onChange,
  preferredDomainId,
  preferredDomainName,
  emptyLabel = "Custom email (no template)",
  compact = false,
  disabled = false,
  ariaLabel = "Select email template",
}: TemplatePickerSelectProps) {
  const { matching, others } = useMemo(() => {
    const normDomain = (preferredDomainName || "").trim().toLowerCase();
    const matchList: TemplateOption[] = [];
    const otherList: TemplateOption[] = [];
    for (const t of templates) {
      const isMatch =
        (preferredDomainId && t.domain_id === preferredDomainId) ||
        (normDomain && (t.domain_name || "").toLowerCase() === normDomain);
      if (isMatch) matchList.push(t);
      else otherList.push(t);
    }
    return { matching: matchList, others: otherList };
  }, [templates, preferredDomainId, preferredDomainName]);

  const domainLabel = preferredDomainName || matching[0]?.domain_name || "Selected domain";

  return (
    <select
      className="rs-select"
      aria-label={ariaLabel}
      value={value}
      disabled={disabled}
      style={compact ? { height: 32, fontSize: 12.5, paddingTop: 0, paddingBottom: 0 } : undefined}
      onChange={(e) => {
        const id = e.target.value;
        const tpl = templates.find((t) => t.id === id) || null;
        onChange(id, tpl);
      }}
    >
      <option value="">{emptyLabel}</option>
      {matching.length > 0 ? (
        <optgroup label={`${domainLabel} templates (${matching.length})`}>
          {matching.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.category ? ` · ${t.category}` : ""}
            </option>
          ))}
        </optgroup>
      ) : null}
      {others.length > 0 ? (
        <optgroup label={matching.length > 0 ? `Other templates (${others.length})` : `Templates (${others.length})`}>
          {others.map((t) => (
            <option key={t.id} value={t.id}>
              {t.domain_name ? `[${t.domain_name}] ` : ""}
              {t.name}
            </option>
          ))}
        </optgroup>
      ) : null}
    </select>
  );
}

interface TemplateVariableInputsProps {
  variables: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  templateName?: string;
  onClear?: () => void;
  compact?: boolean;
}

export function TemplateVariableInputs({
  variables,
  onChange,
  templateName,
  onClear,
  compact = false,
}: TemplateVariableInputsProps) {
  const keys = Object.keys(variables);
  if (keys.length === 0 && !templateName) return null;

  return (
    <div
      style={{
        padding: compact ? "10px 12px" : "12px 14px",
        borderRadius: 10,
        background: "var(--bg-subtle)",
        border: "1px solid var(--border-subtle)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
          <Sparkles size={13} style={{ color: "var(--accent)" }} />
          <span>{templateName ? `Template: ${templateName}` : "Template Variables"}</span>
          {keys.length > 0 ? (
            <Badge tone="neutral">{keys.length} {keys.length === 1 ? "variable" : "variables"}</Badge>
          ) : (
            <Badge tone="neutral">Ready to send</Badge>
          )}
        </div>
        {onClear ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            <X size={12} /> Clear template
          </Button>
        ) : null}
      </div>

      {keys.length > 0 ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: 8,
          }}
        >
          {keys.map((key) => (
            <label key={key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span className="rs-mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                {`{{${key}}}`}
              </span>
              <input
                type="text"
                className="rs-input"
                style={{ height: 32, fontSize: 12.5 }}
                placeholder={`Value for ${key}`}
                value={variables[key] ?? ""}
                onChange={(e) => onChange({ ...variables, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 6 }}>
          <FileCode2 size={13} /> This template has no variables — preview or send directly.
        </div>
      )}
    </div>
  );
}
