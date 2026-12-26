import { query, type Segment, type SegmentOperator, type SegmentRule } from "./database";

export const SEGMENT_OPERATORS: readonly SegmentOperator[] = [
  "equals",
  "not_equals",
  "contains",
  "not_contains",
  "gt",
  "gte",
  "lt",
  "lte",
  "exists",
  "not_exists",
  "in",
];

export type EvaluatableContact = {
  email?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  unsubscribed?: boolean | null;
  created_at?: string | null;
  attributes?: Record<string, unknown> | string | null;
  [key: string]: unknown;
};

const TOP_LEVEL_FIELDS = new Set([
  "email",
  "first_name",
  "last_name",
  "unsubscribed",
  "created_at",
  "engagement_score",
  "engagement_tier",
  "opens_count",
  "clicks_count",
  "emails_sent_count",
]);

function parseAttributes(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".").filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/**
 * Reads a field from a contact row or its custom `attributes` JSONB object.
 * Supports top-level fields (`email`, `first_name`, `last_name`, `unsubscribed`,
 * `created_at`), bare attribute keys (`plan`), and dotted paths (`attributes.company.size`).
 */
export function getContactFieldValue(contact: EvaluatableContact, field: string): unknown {
  const cleanField = (field || "").trim();
  if (!cleanField) return undefined;

  if (TOP_LEVEL_FIELDS.has(cleanField)) {
    return contact[cleanField];
  }

  const attrs = parseAttributes(contact.attributes);
  if (cleanField.startsWith("attributes.")) {
    return getNestedValue(attrs, cleanField.slice("attributes.".length));
  }

  const fromAttrs = getNestedValue(attrs, cleanField);
  if (fromAttrs !== undefined) return fromAttrs;

  // Fallback for flat context_data objects (used in automation condition steps)
  return getNestedValue(contact as Record<string, unknown>, cleanField);
}

function toNumeric(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
    const ts = Date.parse(val);
    if (!Number.isNaN(ts)) return ts;
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.getTime();
  }
  return null;
}

function normalizeComparableString(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "boolean") return val ? "true" : "false";
  return String(val).trim().toLowerCase();
}

export function evaluateRule(contact: EvaluatableContact, rule: SegmentRule): boolean {
  const actual = getContactFieldValue(contact, rule.field);
  const expected = rule.value;

  switch (rule.operator) {
    case "exists":
      return actual !== undefined && actual !== null && String(actual).trim() !== "";

    case "not_exists":
      return actual === undefined || actual === null || String(actual).trim() === "";

    case "equals": {
      if (actual === undefined || actual === null) return false;
      if (typeof actual === "boolean") {
        return normalizeComparableString(actual) === normalizeComparableString(expected);
      }
      if (typeof actual === "number" && expected !== undefined && expected !== null && String(expected).trim() !== "") {
        const expNum = Number(expected);
        if (Number.isFinite(expNum)) return actual === expNum;
      }
      return normalizeComparableString(actual) === normalizeComparableString(expected);
    }

    case "not_equals": {
      if (actual === undefined || actual === null) return true;
      return normalizeComparableString(actual) !== normalizeComparableString(expected);
    }

    case "contains": {
      if (actual === undefined || actual === null) return false;
      if (Array.isArray(actual)) {
        const needle = normalizeComparableString(expected);
        return actual.some((item) => normalizeComparableString(item).includes(needle));
      }
      return normalizeComparableString(actual).includes(normalizeComparableString(expected));
    }

    case "not_contains": {
      if (actual === undefined || actual === null) return true;
      if (Array.isArray(actual)) {
        const needle = normalizeComparableString(expected);
        return !actual.some((item) => normalizeComparableString(item).includes(needle));
      }
      return !normalizeComparableString(actual).includes(normalizeComparableString(expected));
    }

    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const aNum = toNumeric(actual);
      const bNum = toNumeric(expected);
      if (aNum === null || bNum === null) return false;
      if (rule.operator === "gt") return aNum > bNum;
      if (rule.operator === "gte") return aNum >= bNum;
      if (rule.operator === "lt") return aNum < bNum;
      return aNum <= bNum;
    }

    case "in": {
      if (actual === undefined || actual === null) return false;
      const list = Array.isArray(expected)
        ? expected.map((v) => normalizeComparableString(v))
        : String(expected ?? "")
            .split(",")
            .map((v) => v.trim().toLowerCase())
            .filter(Boolean);
      if (list.length === 0) return false;
      return list.includes(normalizeComparableString(actual));
    }

    default:
      return false;
  }
}

export function evaluateContactAgainstSegment(
  contact: EvaluatableContact,
  rules: SegmentRule[],
  matchType: "all" | "any" = "all"
): boolean {
  if (!Array.isArray(rules) || rules.length === 0) return true;
  if (matchType === "any") {
    return rules.some((rule) => evaluateRule(contact, rule));
  }
  return rules.every((rule) => evaluateRule(contact, rule));
}

export function filterContactsBySegment<T extends EvaluatableContact>(
  contacts: T[],
  rules: SegmentRule[],
  matchType: "all" | "any" = "all"
): T[] {
  if (!Array.isArray(rules) || rules.length === 0) return contacts;
  return contacts.filter((c) => evaluateContactAgainstSegment(c, rules, matchType));
}

export function parseSegmentRules(raw: unknown): SegmentRule[] {
  if (Array.isArray(raw)) return raw as SegmentRule[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SegmentRule[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function loadSegmentForUser(
  segmentId: string,
  userId: string
): Promise<Segment | null> {
  const res = await query(
    "SELECT * FROM segments WHERE id = $1 AND user_id = $2 LIMIT 1",
    [segmentId, userId]
  );
  if (res.rows.length === 0) return null;
  const row = res.rows[0] as Segment & { rules: unknown };
  return {
    ...row,
    match_type: row.match_type === "any" ? "any" : "all",
    rules: parseSegmentRules(row.rules),
  };
}
