import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { addSuppression } from "@/lib/suppressions";
import { parseCsvObjects } from "@/lib/bulk-csv";
import type { SuppressionReason } from "@/lib/database";

const VALID_REASONS = new Set<SuppressionReason>(["hard_bounce", "complaint", "unsubscribe", "manual"]);

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/suppressions/bulk
 * Bulk imports up to 500 suppressed email addresses from JSON array, CSV (`email,reason,note`), or plain email list.
 */
export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = await request.json();
    const defaultReason: SuppressionReason = VALID_REASONS.has(body.default_reason)
      ? body.default_reason
      : "manual";

    const entries: Array<{ email: string; reason: SuppressionReason; note?: string }> = [];

    if (Array.isArray(body.suppressions)) {
      for (const item of body.suppressions) {
        if (typeof item === "string") {
          entries.push({ email: item.trim().toLowerCase(), reason: defaultReason });
        } else if (item && typeof item === "object" && item.email) {
          const r = VALID_REASONS.has(item.reason) ? (item.reason as SuppressionReason) : defaultReason;
          entries.push({
            email: String(item.email).trim().toLowerCase(),
            reason: r,
            note: item.note ? String(item.note).trim() : undefined,
          });
        }
      }
    } else if (typeof body.csv === "string" || typeof body.text === "string") {
      const parsed = parseCsvObjects(String(body.csv || body.text || ""), ["email", "reason", "note"]);
      for (const row of parsed) {
        const email = (row.email || "").trim().toLowerCase();
        if (!email) continue;
        const r = VALID_REASONS.has(row.reason as SuppressionReason)
          ? (row.reason as SuppressionReason)
          : defaultReason;
        entries.push({ email, reason: r, note: row.note });
      }
    }

    const deduped = Array.from(new Map(entries.map((e) => [e.email, e])).values());
    if (deduped.length === 0) {
      return cors(NextResponse.json({ error: "Provide at least one email address to suppress." }, { status: 400 }));
    }
    if (deduped.length > 500) {
      return cors(NextResponse.json({ error: "Maximum 500 email addresses per bulk import." }, { status: 400 }));
    }

    let imported = 0;
    let invalid = 0;
    for (const item of deduped) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email)) {
        invalid++;
        continue;
      }
      const res = await addSuppression(auth.userId, item.email, item.reason, item.note);
      if (res) imported++;
      else invalid++;
    }

    return cors(
      NextResponse.json(
        {
          success: true,
          data: { total: deduped.length, imported, invalid },
        },
        { status: imported > 0 ? 201 : 200 }
      )
    );
  } catch (error) {
    console.error("POST /api/suppressions/bulk error:", error);
    return cors(NextResponse.json({ error: "Failed to bulk import suppressions" }, { status: 500 }));
  }
}
