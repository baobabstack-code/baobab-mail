import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query } from "@/lib/database";
import { enrollContactInAutomation, processDueAutomationEnrollments } from "@/lib/automations";

const triggerSchema = z.object({
  email: z.string().email("Enter a valid test recipient email"),
  properties: z.record(z.string(), z.unknown()).optional().default({}),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/automations/[id]/trigger — Manually enroll and run an automation
 * for a specific email (works for both draft testing and active automations).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;
  const { id } = await params;

  try {
    const body = triggerSchema.parse(await request.json());
    const autoRes = await query(
      "SELECT id, trigger_event, allow_reentry FROM automations WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (autoRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Automation not found" }, { status: 404 }));
    }
    const auto = autoRes.rows[0] as { id: string; trigger_event: string; allow_reentry: boolean };

    const enrollmentId = await enrollContactInAutomation({
      userId: auth.userId,
      automation: auto,
      email: body.email,
      contextData: {
        ...body.properties,
        event_name: auto.trigger_event,
        email: body.email.trim().toLowerCase(),
      },
      ignoreReentryGuard: true,
    });

    const runResult = enrollmentId
      ? await processDueAutomationEnrollments(auth.userId, [enrollmentId])
      : { processed: 0, emails_sent: 0, delayed: 0, completed: 0, exited: 0, failed: 0 };

    return cors(
      NextResponse.json({
        success: true,
        data: {
          enrollment_id: enrollmentId,
          ...runResult,
        },
      })
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json({ error: error.issues[0]?.message || "Invalid payload" }, { status: 400 })
      );
    }
    console.error("POST /api/automations/[id]/trigger error:", error);
    return cors(NextResponse.json({ error: "Failed to trigger automation" }, { status: 500 }));
  }
}
