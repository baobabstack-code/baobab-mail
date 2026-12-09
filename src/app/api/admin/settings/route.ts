import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors } from "@/lib/middleware";
import {
  getPlatformSettings,
  recordAdminAudit,
  requireAdminActor,
  updatePlatformSettings,
} from "@/lib/admin-portal";

const patchSettingsSchema = z.object({
  signups_enabled: z.boolean().optional(),
  block_disposable_signups: z.boolean().optional(),
  maintenance_mode: z.boolean().optional(),
  maintenance_banner: z.string().max(400).optional(),
  pesepay_enabled: z.boolean().optional(),
  github_oauth_enabled: z.boolean().optional(),
  google_oauth_enabled: z.boolean().optional(),
  free_monthly_limit: z.number().int().min(100).max(1_000_000).optional(),
  free_domain_limit: z.number().int().min(1).max(100).optional(),
  free_inbox_limit: z.number().int().min(1).max(100).optional(),
  pro_price_usd: z.number().min(1).max(999).optional(),
  scale_price_usd: z.number().min(1).max(9999).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const actor = await requireAdminActor(request);
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  try {
    const settings = await getPlatformSettings();
    return cors(NextResponse.json({ success: true, data: settings }));
  } catch (error) {
    console.error("GET /api/admin/settings error:", error);
    return cors(NextResponse.json({ error: "Failed to load platform settings" }, { status: 500 }));
  }
}

export async function PATCH(request: NextRequest) {
  const actor = await requireAdminActor(request, "settings:manage");
  if (!actor) {
    return cors(NextResponse.json({ error: "Forbidden" }, { status: 403 }));
  }

  try {
    const updates = patchSettingsSchema.parse(await request.json());
    const saved = await updatePlatformSettings(updates, actor.email);

    await recordAdminAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "settings.updated",
      targetType: "platform_settings",
      targetId: "global",
      metadata: updates,
    });

    return cors(NextResponse.json({ success: true, data: saved }));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(NextResponse.json({ error: error.issues[0]?.message || "Invalid settings" }, { status: 400 }));
    }
    console.error("PATCH /api/admin/settings error:", error);
    return cors(NextResponse.json({ error: "Failed to save platform settings" }, { status: 500 }));
  }
}
