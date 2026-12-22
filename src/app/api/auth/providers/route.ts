import { NextResponse } from "next/server";
import { cors } from "@/lib/middleware";
import { getEnabledOAuthProviders } from "@/lib/oauth";
import { getPlatformSettings } from "@/lib/admin-portal";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET() {
  const env = getEnabledOAuthProviders();
  const settings = await getPlatformSettings().catch(() => null);
  return cors(
    NextResponse.json({
      success: true,
      data: {
        github: env.github && settings?.github_oauth_enabled !== false,
        google: env.google && settings?.google_oauth_enabled !== false,
      },
    })
  );
}
