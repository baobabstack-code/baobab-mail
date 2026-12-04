/**
 * RFC 4180 CSV & bulk-text parsing utilities shared across Bulk Import APIs and UIs.
 */

export function parseCsvMatrix(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  const input = raw.replace(/^\uFEFF/, ""); // Strip UTF-8 BOM
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) {
    rows.push(row);
  }
  return rows;
}

/**
 * Parses CSV with a header row into keyed objects, normalizing header keys to lowercase snake_case.
 */
export function parseCsvObjects(raw: string, knownHeaders: string[]): Array<Record<string, string>> {
  const matrix = parseCsvMatrix(raw);
  if (matrix.length === 0) return [];

  const firstRowNormalized = matrix[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""));
  const hasHeader = firstRowNormalized.some((h) => knownHeaders.includes(h));

  const headers = hasHeader ? firstRowNormalized : knownHeaders;
  const startIdx = hasHeader ? 1 : 0;

  const out: Array<Record<string, string>> = [];
  for (let i = startIdx; i < matrix.length; i++) {
    const cells = matrix[i];
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h && cells[idx] !== undefined && cells[idx] !== "") {
        record[h] = cells[idx];
      }
    });
    if (Object.keys(record).length > 0) {
      out.push(record);
    }
  }
  return out;
}

/**
 * Parses a plain newline, comma, or semicolon-separated list of tokens (e.g. domains or emails).
 */
export function parseSimpleList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .replace(/^\uFEFF/, "")
        .split(/[\r\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}
