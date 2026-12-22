import { NextResponse } from "next/server";
import { cors } from "@/lib/middleware";
import { getEffectivePlans } from "@/lib/plans";
import { getPlatformSettings } from "@/lib/admin-portal";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * GET /api/plans
 * Public endpoint returning live platform plan pricing, email quotas, domain/inbox limits,
 * retention windows, and active maintenance banner directly from PostgreSQL (platform_settings).
 */
export async function GET() {
  try {
    const [plans, settings] = await Promise.all([
      getEffectivePlans(),
      getPlatformSettings().catch(() => null),
    ]);
    return cors(
      NextResponse.json({
        success: true,
        data: {
          plans,
          maintenance: {
            enabled: Boolean(settings?.maintenance_mode),
            banner: settings?.maintenance_banner || "",
          },
        },
      })
    );
  } catch (error) {
    console.error("Failed to load live plans:", error);
    return cors(NextResponse.json({ error: "Failed to load plans" }, { status: 500 }));
  }
}
