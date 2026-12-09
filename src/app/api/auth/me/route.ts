import { NextRequest, NextResponse } from "next/server";
import { verifyJWT } from "@/lib/auth";
import { query } from "@/lib/database";
import { isSuperAdminEmail } from "@/lib/superadmin";

function cors(response: NextResponse) {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  return response;
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  try {
    // Check authorization
    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return cors(NextResponse.json(
        { error: "Missing or invalid authorization header" },
        { status: 401 }
      ));
    }

    const token = authHeader.substring(7);
    const user = verifyJWT(token);
    if (!user) {
      return cors(NextResponse.json(
        { error: "Invalid or expired token" },
        { status: 401 }
      ));
    }

    const superAdmin = isSuperAdminEmail(user.email);
    let enriched: Record<string, unknown> = {
      ...user,
      is_super_admin: superAdmin,
      is_admin: superAdmin,
      ...(superAdmin ? { email_verified: true, plan: "enterprise" } : {}),
    };
    try {
      const res = await query(
        "SELECT name, email_verified, plan, is_admin FROM users WHERE id = $1 LIMIT 1",
        [user.id]
      );
      if (res.rows[0]) {
        const row = res.rows[0] as {
          name?: string;
          email_verified?: boolean;
          plan?: string;
          is_admin?: boolean;
        };
        const effectiveSuperAdmin = superAdmin || Boolean(row.is_admin);
        enriched = {
          ...user,
          name: row.name ?? user.name,
          email_verified: effectiveSuperAdmin ? true : Boolean(row.email_verified),
          plan: effectiveSuperAdmin ? "enterprise" : row.plan || "free",
          is_admin: effectiveSuperAdmin,
          is_super_admin: effectiveSuperAdmin,
        };
      }
    } catch {
      // Fall back gracefully to JWT payload if extra columns aren't present yet
    }

    return cors(NextResponse.json({
      success: true,
      data: {
        user: enriched,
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
