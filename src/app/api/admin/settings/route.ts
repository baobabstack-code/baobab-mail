import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors } from "@/lib/middleware";
import {
  getPlatformSettings,
  recordAdminAudit,
  requireAdminActor,
  updatePlatformSettings,
} from "@/lib/admin-portal";

import { invalidateEffectivePlansCache } from "@/lib/plans";

const patchSettingsSchema = z.object({
  signups_enabled: z.boolean().optional(),
  block_disposable_signups: z.boolean().optional(),
  maintenance_mode: z.boolean().optional(),
  maintenance_banner: z.string().max(400).optional(),
  pesepay_enabled: z.boolean().optional(),
  github_oauth_enabled: z.boolean().optional(),
  google_oauth_enabled: z.boolean().optional(),
  free_monthly_limit: z.number().int().min(50).max(1_000_000).optional(),
  free_daily_limit: z.number().int().min(10).max(100_000).optional(),
  free_domain_limit: z.number().int().min(1).max(500).optional(),
  free_inbox_limit: z.number().int().min(1).max(500).optional(),
  free_contact_limit: z.number().int().min(50).max(1_000_000).optional(),
  pro_price_usd: z.number().min(1).max(999).optional(),
  pro_monthly_limit: z.number().int().min(1000).max(5_000_000).optional(),
  pro_domain_limit: z.number().int().min(1).max(1000).optional(),
  pro_inbox_limit: z.number().int().min(1).max(1000).optional(),
  pro_contact_limit: z.number().int().min(100).max(5_000_000).optional(),
  scale_price_usd: z.number().min(1).max(9999).optional(),
  scale_monthly_limit: z.number().int().min(5000).max(20_000_000).optional(),
  scale_contact_limit: z.number().int().min(1000).max(20_000_000).optional(),
  pass_fees_to_customer: z.boolean().optional(),
  pesepay_customer_pays_fee: z.boolean().optional(),
  bank_fee_percent: z.number().min(0).max(25).optional(),
  bank_fee_flat_usd: z.number().min(0).max(50).optional(),
  bank_fee_label: z.string().trim().min(1).max(60).optional(),
  tax_rate_percent: z.number().min(0).max(40).optional(),
  tax_label: z.string().trim().min(1).max(40).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const actor = await requireAdminActor(request, "settings:manage");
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
    invalidateEffectivePlansCache();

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
