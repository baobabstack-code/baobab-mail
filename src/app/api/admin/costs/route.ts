import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { isSuperAdminUser } from "@/lib/superadmin";
import { getLiveOperatingCostsSnapshot } from "@/lib/operating-costs";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }

  const isSuperAdmin = await isSuperAdminUser(auth.userId);
  if (!isSuperAdmin) {
    return cors(NextResponse.json({ error: "Super Admin access required" }, { status: 403 }));
  }

  try {
    const snapshot = await getLiveOperatingCostsSnapshot();
    return cors(NextResponse.json({ success: true, data: snapshot }));
  } catch (error) {
    console.error("GET /api/admin/costs error:", error);
    return cors(NextResponse.json({ error: "Failed to load operating costs" }, { status: 500 }));
  }
}
