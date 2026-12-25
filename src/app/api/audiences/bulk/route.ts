import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { parseSimpleList } from "@/lib/bulk-csv";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/audiences/bulk
 * Bulk creates up to 100 subscriber audiences from a JSON array, CSV, or newline-separated list.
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
    let names: string[] = [];

    if (Array.isArray(body.audiences)) {
      names = body.audiences
        .map((a: unknown) =>
          typeof a === "string"
            ? a.trim()
            : a && typeof a === "object" && "name" in a
            ? String((a as { name?: unknown }).name || "").trim()
            : ""
        )
        .filter(Boolean);
    } else if (typeof body.csv === "string" || typeof body.text === "string") {
      const raw = String(body.csv || body.text || "");
      names = parseSimpleList(raw).filter((n, idx) => !(idx === 0 && n.toLowerCase() === "name"));
    }

    const uniqueNames = Array.from(new Set(names.map((n) => n.slice(0, 255)).filter(Boolean)));
    if (uniqueNames.length === 0) {
      return cors(NextResponse.json({ error: "Provide at least one audience name." }, { status: 400 }));
    }
    if (uniqueNames.length > 100) {
      return cors(NextResponse.json({ error: "Maximum 100 audiences per bulk import." }, { status: 400 }));
    }

    const existingRes = await query("SELECT LOWER(name) AS lname FROM audiences WHERE user_id = $1", [auth.userId]);
    const existingSet = new Set((existingRes.rows as Array<{ lname: string }>).map((r) => r.lname));

    let created = 0;
    let skipped = 0;
    const createdRows: unknown[] = [];

    for (const name of uniqueNames) {
      if (existingSet.has(name.toLowerCase())) {
        skipped++;
        continue;
      }
      const ins = await query(
        "INSERT INTO audiences (user_id, name) VALUES ($1, $2) RETURNING *",
        [auth.userId, name]
      );
      existingSet.add(name.toLowerCase());
      created++;
      createdRows.push(ins.rows[0]);
    }

    return cors(
      NextResponse.json(
        {
          success: true,
          data: { total: uniqueNames.length, created, skipped, audiences: createdRows },
        },
        { status: created > 0 ? 201 : 200 }
      )
    );
  } catch (error) {
    console.error("POST /api/audiences/bulk error:", error);
    return cors(NextResponse.json({ error: "Failed to bulk create audiences" }, { status: 500 }));
  }
}
