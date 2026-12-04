import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { query } from "@/lib/database";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  try {
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50", 10)));
    const status = searchParams.get("status"); // "2xx" | "4xx" | "5xx" | exact code
    const method = searchParams.get("method");
    const q = searchParams.get("q")?.trim();
    const offset = (page - 1) * limit;

    const where = ["l.user_id = $1"];
    const values: unknown[] = [auth.userId];

    if (status === "2xx") {
      where.push("l.status_code >= 200 AND l.status_code < 300");
    } else if (status === "4xx") {
      where.push("l.status_code >= 400 AND l.status_code < 500");
    } else if (status === "5xx") {
      where.push("l.status_code >= 500");
    } else if (status && /^\d{3}$/.test(status)) {
      values.push(parseInt(status, 10));
      where.push(`l.status_code = $${values.length}`);
    }

    if (method) {
      values.push(method.toUpperCase());
      where.push(`l.method = $${values.length}`);
    }

    if (q) {
      values.push(`%${q}%`);
      where.push(`l.endpoint ILIKE $${values.length}`);
    }

    const whereSql = where.join(" AND ");

    const [countRes, rowsRes] = await Promise.all([
      query(`SELECT COUNT(*)::int AS total FROM api_request_logs l WHERE ${whereSql}`, values),
      query(
        `SELECT l.*, ak.key_name AS api_key_name
           FROM api_request_logs l
           LEFT JOIN api_keys ak ON l.api_key_id = ak.id
          WHERE ${whereSql}
          ORDER BY l.created_at DESC
          LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset]
      ),
    ]);

    const total = countRes.rows[0]?.total ?? 0;

    return cors(
      NextResponse.json({
        success: true,
        data: {
          logs: rowsRes.rows,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
        },
      })
    );
  } catch (error) {
    console.error("GET /api/logs error:", error);
    return cors(
      NextResponse.json({
        success: true,
        data: { logs: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 0 } },
      })
    );
  }
}
