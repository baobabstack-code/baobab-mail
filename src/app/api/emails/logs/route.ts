import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { query } from "@/lib/database";

// Helper function to safely parse email arrays (handles both string and array)
function safeParseEmailArray(emailData: unknown): string[] {
  if (!emailData) return [];
  if (typeof emailData === "string") {
    try {
      return JSON.parse(emailData);
    } catch {
      return [];
    }
  }
  if (Array.isArray(emailData)) {
    return emailData;
  }
  return [];
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

// Support both user authentication (dashboard) and API key authentication
export async function GET(request: NextRequest) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(
        NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 })
      );
    }

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") || "50", 10) || 50), 100);
    const domainId = searchParams.get("domain_id");
    const status = searchParams.get("status");
    const sandboxParam = searchParams.get("sandbox");
    const searchQuery = searchParams.get("q")?.trim();

    const offset = (page - 1) * limit;
    let domainIds: string[] = [];

    if (auth.apiKey?.domain_id) {
      domainIds = [auth.apiKey.domain_id];
    } else {
      const result = await query("SELECT id FROM domains WHERE user_id = $1", [auth.userId]);
      domainIds = result.rows.map((d) => d.id);
    }

    // If user has no domains, return empty result
    if (domainIds.length === 0) {
      return cors(NextResponse.json({
        success: true,
        data: {
          emails: [],
          pagination: {
            page,
            limit,
            total: 0,
            totalPages: 0,
          },
        },
      }));
    }

    // Build WHERE conditions
    const whereConditions = [`el.domain_id = ANY($1)`];
    const queryParams: (string | string[])[] = [domainIds];

    if (domainId) {
      whereConditions.push(`el.domain_id = $${queryParams.length + 1}`);
      queryParams.push(domainId);
    }

    if (status) {
      whereConditions.push(`el.status = $${queryParams.length + 1}`);
      queryParams.push(status);
    }

    if (sandboxParam === "true" || sandboxParam === "1") {
      whereConditions.push(`COALESCE(el.is_sandbox, FALSE) = TRUE`);
    } else if (sandboxParam === "false" || sandboxParam === "0") {
      whereConditions.push(`COALESCE(el.is_sandbox, FALSE) = FALSE`);
    }

    if (searchQuery) {
      const idx = queryParams.length + 1;
      whereConditions.push(
        `(el.subject ILIKE $${idx} OR el.from_email ILIKE $${idx} OR el.to_emails::text ILIKE $${idx})`
      );
      queryParams.push(`%${searchQuery}%`);
    }

    const whereClause = whereConditions.join(" AND ");

    // Get total count for pagination
    const countResult = await query(
      `SELECT COUNT(*) as count FROM email_logs el WHERE ${whereClause}`,
      queryParams
    );
    const totalCount = parseInt(countResult.rows[0].count);

    // Get email logs with JOINs
    const emailLogsResult = await query(
      `SELECT 
        el.*,
        d.domain as domain_name,
        ak.key_name as api_key_name
      FROM email_logs el
      LEFT JOIN domains d ON el.domain_id = d.id
      LEFT JOIN api_keys ak ON el.api_key_id = ak.id
      WHERE ${whereClause}
      ORDER BY el.created_at DESC
      LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2}`,
      [...queryParams, limit, offset]
    );

    // Parse JSON fields and format data
    const emailLogs = emailLogsResult.rows.map((row) => ({
      ...row,
      to_emails: safeParseEmailArray(row.to_emails),
      cc_emails: safeParseEmailArray(row.cc_emails),
      bcc_emails: safeParseEmailArray(row.bcc_emails),
      attachments: safeParseEmailArray(row.attachments),
      domains: row.domain_name ? { domain: row.domain_name } : null,
      api_keys: row.api_key_name ? { key_name: row.api_key_name } : null,
    }));

    return cors(NextResponse.json({
      success: true,
      data: {
        emails: emailLogs,
        pagination: {
          page,
          limit,
          total: totalCount,
          totalPages: Math.ceil(totalCount / limit),
        },
      },
    }));
  } catch (error) {
    console.error("API Error:", error);
    return cors(NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    ));
  }
}
