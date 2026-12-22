/**
 * Safely repairs common UTF-8 mojibake in already-stored email headers and bodies
 * (e.g. when a UTF-8 quoted-printable email was previously decoded byte-by-byte
 * with String.fromCharCode or misread as Latin-1 / Windows-1252).
 *
 * Examples:
 * - "â\u0080\u0094" or "â€”" -> "—"
 * - "â\u0086\u0092" or "â†’" -> "→"
 * - "Â·" -> "·"
 * - "â€™" -> "’"
 *
 * Leaves clean ASCII and genuine UTF-8 characters completely unchanged.
 */

const CP1252_REVERSE_MAP = new Map<number, number>([
  [0x20ac, 0x80], // €
  [0x201a, 0x82], // ‚
  [0x0192, 0x83], // ƒ
  [0x201e, 0x84], // „
  [0x2026, 0x85], // …
  [0x2020, 0x86], // †
  [0x2021, 0x87], // ‡
  [0x02c6, 0x88], // ˆ
  [0x2030, 0x89], // ‰
  [0x0160, 0x8a], // Š
  [0x2039, 0x8b], // ‹
  [0x0152, 0x8c], // Œ
  [0x017d, 0x8e], // Ž
  [0x2018, 0x91], // ‘
  [0x2019, 0x92], // ’
  [0x201c, 0x93], // “
  [0x201d, 0x94], // ”
  [0x2022, 0x95], // •
  [0x2013, 0x96], // –
  [0x2014, 0x97], // —
  [0x02dc, 0x98], // ˜
  [0x2122, 0x99], // ™
  [0x0161, 0x9a], // š
  [0x203a, 0x9b], // ›
  [0x0153, 0x9c], // œ
  [0x017e, 0x9e], // ž
  [0x0178, 0x9f], // Ÿ
]);

const CONTINUATION_CHAR_CLASS =
  "[\u0080-\u00BF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]";

// Order longest-first (4-byte, 3-byte, 2-byte) so multi-byte sequences match atomically.
const MOJIBAKE_RE = new RegExp(
  `([\u00F0-\u00F4]${CONTINUATION_CHAR_CLASS}{3}|[\u00E0-\u00EF]${CONTINUATION_CHAR_CLASS}{2}|[\u00C2-\u00DF]${CONTINUATION_CHAR_CLASS})`,
  "g"
);

let cachedUtf8Decoder: TextDecoder | null | undefined;

function decodeUtf8Fatal(bytes: number[]): string {
  if (cachedUtf8Decoder === undefined) {
    cachedUtf8Decoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8", { fatal: true }) : null;
  }
  if (cachedUtf8Decoder) {
    return cachedUtf8Decoder.decode(Uint8Array.from(bytes));
  }
  return decodeURIComponent(bytes.map((b) => `%${b.toString(16).padStart(2, "0")}`).join(""));
}

function toSingleByte(codePoint: number): number | null {
  if (codePoint >= 0x80 && codePoint <= 0xff) {
    return codePoint;
  }
  return CP1252_REVERSE_MAP.get(codePoint) ?? null;
}

export function repairUtf8Mojibake(input: string): string {
  if (!input) return input;
  // Fast path: pure ASCII or no possible lead bytes
  if (!/[\u00C2-\u00F4]/.test(input)) return input;

  return input.replace(MOJIBAKE_RE, (match) => {
    const bytes: number[] = [];
    for (const ch of match) {
      const cp = ch.codePointAt(0);
      if (cp === undefined) return match;
      const b = toSingleByte(cp);
      if (b === null) return match;
      bytes.push(b);
    }
    try {
      return decodeUtf8Fatal(bytes);
    } catch {
      return match;
    }
  });
}
