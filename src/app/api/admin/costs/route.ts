import { NextRequest, NextResponse } from "next/server";
import { cors } from "@/lib/middleware";
import { requireAdminActor } from "@/lib/admin-portal";
import { getLiveOperatingCostsSnapshot } from "@/lib/operating-costs";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const actor = await requireAdminActor(request, "costs:read");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden: requires costs:read permission" }, { status: 403 }));
  }

  try {
    const snapshot = await getLiveOperatingCostsSnapshot();
    return cors(NextResponse.json({ success: true, data: snapshot }));
  } catch (error) {
    console.error("GET /api/admin/costs error:", error);
    return cors(NextResponse.json({ error: "Failed to load operating costs" }, { status: 500 }));
  }
}
