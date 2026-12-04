import { NextRequest, NextResponse } from "next/server";
import { refreshAllDomainStatuses } from "@/lib/domains";

export const dynamic = "force-dynamic";

/**
 * GET /api/cron/verify-domains
 * Automatically checks and updates all pending sending domains in the background.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    await refreshAllDomainStatuses();
    return NextResponse.json({
      success: true,
      checked_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Cron verify-domains error:", error);
    return NextResponse.json({ error: "Failed to verify domains" }, { status: 500 });
  }
}
