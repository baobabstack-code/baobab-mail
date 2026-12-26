import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { logApiRequest } from "@/lib/api-logs";

const createAudienceSchema = z.object({
  name: z.string().min(1, "Audience name is required").max(255),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  try {
    const result = await query(
      `SELECT a.*,
              COUNT(c.id)::int AS contact_count,
              COUNT(c.id) FILTER (WHERE c.unsubscribed = TRUE)::int AS unsubscribed_count,
              COUNT(c.id) FILTER (WHERE c.engagement_tier = 'engaged')::int AS engaged_count,
              COUNT(c.id) FILTER (WHERE c.engagement_tier = 'cooling')::int AS cooling_count,
              COUNT(c.id) FILTER (WHERE c.engagement_tier = 'inactive')::int AS inactive_count
         FROM audiences a
         LEFT JOIN contacts c ON c.audience_id = a.id
        WHERE a.user_id = $1
        GROUP BY a.id
        ORDER BY a.created_at DESC`,
      [auth.userId]
    );

    const payload = { object: "list", data: result.rows };
    await logApiRequest({
      req: request,
      userId: auth.userId,
      apiKeyId: auth.apiKey?.id,
      endpoint: "/api/audiences",
      statusCode: 200,
      responseBody: { count: result.rows.length },
      startedAt,
    });
    return cors(NextResponse.json(payload));
  } catch (error) {
    console.error("GET /api/audiences error:", error);
    return cors(NextResponse.json({ error: "Failed to load audiences" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
    const { name } = createAudienceSchema.parse(rawBody);

    const result = await query(
      `INSERT INTO audiences (user_id, name) VALUES ($1, $2) RETURNING *`,
      [auth.userId, name.trim()]
    );

    const audience = { ...result.rows[0], contact_count: 0, unsubscribed_count: 0 };
    const payload = { object: "audience", id: audience.id, name: audience.name, data: audience };
    await logApiRequest({
      req: request,
      userId: auth.userId,
      apiKeyId: auth.apiKey?.id,
      endpoint: "/api/audiences",
      statusCode: 201,
      requestBody: rawBody,
      responseBody: payload,
      startedAt,
    });

    return cors(NextResponse.json(payload, { status: 201 }));
  } catch (error: unknown) {
    const errObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errObj.issues || errObj.errors)) {
      return cors(NextResponse.json({ error: "Invalid request data", details: (errObj.issues || errObj.errors) }, { status: 400 }));
    }
    console.error("POST /api/audiences error:", error);
    return cors(NextResponse.json({ error: "Failed to create audience" }, { status: 500 }));
  }
}
