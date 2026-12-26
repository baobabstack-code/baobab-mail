import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query } from "@/lib/database";
import { filterContactsBySegment, parseSegmentRules } from "@/lib/segments";

const ruleSchema = z.object({
  field: z.string().trim().min(1, "Rule field is required").max(120),
  operator: z.enum([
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
  ]),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
});

const createSegmentSchema = z.object({
  audience_id: z.string().uuid("Valid audience_id is required"),
  name: z.string().trim().min(1, "Segment name is required").max(255),
  description: z.string().max(500).optional().nullable(),
  match_type: z.enum(["all", "any"]).optional().default("all"),
  rules: z.array(ruleSchema).max(30).default([]),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { searchParams } = new URL(request.url);
    const audienceId = searchParams.get("audience_id")?.trim();

    const params: unknown[] = [auth.userId];
    let audienceClause = "";
    if (audienceId) {
      params.push(audienceId);
      audienceClause = `AND s.audience_id = $${params.length}`;
    }

    const segRes = await query(
      `SELECT s.*, a.name AS audience_name
         FROM segments s
         JOIN audiences a ON a.id = s.audience_id
        WHERE s.user_id = $1 ${audienceClause}
        ORDER BY s.created_at DESC`,
      params
    );

    const audIds = Array.from(new Set(segRes.rows.map((r) => String(r.audience_id))));
    const contactsByAud = new Map<string, Array<Record<string, unknown>>>();

    if (audIds.length > 0) {
      const cRes = await query(
        "SELECT * FROM contacts WHERE audience_id = ANY($1::uuid[]) AND unsubscribed = FALSE",
        [audIds]
      );
      for (const c of cRes.rows as Array<Record<string, unknown>>) {
        const key = String(c.audience_id);
        const arr = contactsByAud.get(key) || [];
        arr.push(c);
        contactsByAud.set(key, arr);
      }
    }

    const data = segRes.rows.map((row) => {
      const rules = parseSegmentRules(row.rules);
      const matchType = row.match_type === "any" ? "any" : "all";
      const pool = contactsByAud.get(String(row.audience_id)) || [];
      const matched = filterContactsBySegment(pool, rules, matchType);
      return {
        ...row,
        match_type: matchType,
        rules,
        matched_count: matched.length,
      };
    });

    return cors(NextResponse.json({ object: "list", data }));
  } catch (error) {
    console.error("GET /api/segments error:", error);
    return cors(NextResponse.json({ error: "Failed to load segments" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = createSegmentSchema.parse(await request.json());

    const owned = await query(
      "SELECT id FROM audiences WHERE id = $1 AND user_id = $2 LIMIT 1",
      [body.audience_id, auth.userId]
    );
    if (owned.rows.length === 0) {
      return cors(NextResponse.json({ error: "Audience not found" }, { status: 404 }));
    }

    const ins = await query(
      `INSERT INTO segments (user_id, audience_id, name, description, match_type, rules)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING *`,
      [
        auth.userId,
        body.audience_id,
        body.name,
        body.description?.trim() || null,
        body.match_type,
        JSON.stringify(body.rules),
      ]
    );

    const contactsRes = await query(
      "SELECT * FROM contacts WHERE audience_id = $1 AND unsubscribed = FALSE",
      [body.audience_id]
    );
    const matched = filterContactsBySegment(
      contactsRes.rows as Array<Record<string, unknown>>,
      body.rules,
      body.match_type
    );

    const segment = {
      ...ins.rows[0],
      rules: body.rules,
      matched_count: matched.length,
    };

    return cors(
      NextResponse.json({ object: "segment", id: segment.id, data: segment }, { status: 201 })
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json(
          { error: error.issues[0]?.message || "Invalid segment payload", details: error.issues },
          { status: 400 }
        )
      );
    }
    console.error("POST /api/segments error:", error);
    return cors(NextResponse.json({ error: "Failed to create segment" }, { status: 500 }));
  }
}
