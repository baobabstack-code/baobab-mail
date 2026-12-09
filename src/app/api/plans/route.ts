import { NextResponse } from "next/server";
import { cors } from "@/lib/middleware";
import { getEffectivePlans } from "@/lib/plans";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * GET /api/plans
 * Public endpoint returning live platform plan pricing, email quotas, domain/inbox limits,
 * and retention windows directly from PostgreSQL (platform_settings).
 */
export async function GET() {
  try {
    const plans = await getEffectivePlans();
    return cors(
      NextResponse.json({
        success: true,
        data: { plans },
      })
    );
  } catch (error) {
    console.error("Failed to load live plans:", error);
    return cors(NextResponse.json({ error: "Failed to load plans" }, { status: 500 }));
  }
}
