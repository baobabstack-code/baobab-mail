import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query } from "@/lib/database";
import { recordContactEventAndTrigger } from "@/lib/automations";

const trackEventSchema = z.object({
  email: z.string().email("A valid email address is required"),
  event_name: z.string().trim().min(1, "event_name is required").max(120),
  properties: z.record(z.string(), z.unknown()).optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
  audience_id: z.string().uuid().optional().nullable(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/** GET /api/events — List recent behavioral events for the workspace. */
export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { searchParams } = new URL(request.url);
    const eventName = searchParams.get("event_name")?.trim();
    const email = searchParams.get("email")?.trim().toLowerCase();

    const where = ["user_id = $1"];
    const values: unknown[] = [auth.userId];
    if (eventName) {
      values.push(eventName);
      where.push(`LOWER(event_name) = LOWER($${values.length})`);
    }
    if (email) {
      values.push(email);
      where.push(`LOWER(email) = $${values.length}`);
    }

    const res = await query(
      `SELECT id, email, event_name, properties, created_at
         FROM contact_events
        WHERE ${where.join(" AND ")}
        ORDER BY created_at DESC
        LIMIT 100`,
      values
    );

    return cors(NextResponse.json({ object: "list", data: res.rows }));
  } catch (error) {
    console.error("GET /api/events error:", error);
    return cors(NextResponse.json({ error: "Failed to load events" }, { status: 500 }));
  }
}

/**
 * POST /api/events — Ingest a user event (e.g., `user.signed_up`, `invoice.paid`).
 * Accepts JWT, `full_access`, or `sending_access` API keys so apps can call it from runtime code.
 */
export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  try {
    const body = trackEventSchema.parse(await request.json());
    const result = await recordContactEventAndTrigger(auth.userId, body);
    return cors(
      NextResponse.json(
        {
          object: "event",
          id: result.event_id,
          data: result,
        },
        { status: 201 }
      )
    );
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json(
          { error: error.issues[0]?.message || "Invalid event payload", details: error.issues },
          { status: 400 }
        )
      );
    }
    console.error("POST /api/events error:", error);
    return cors(NextResponse.json({ error: "Failed to record event" }, { status: 500 }));
  }
}
