import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query, transaction } from "@/lib/database";

const stepSchema = z.object({
  step_type: z.enum(["send_email", "delay", "condition", "call_webhook", "ab_split"]),
  config: z.record(z.string(), z.unknown()).default({}),
});

const createAutomationSchema = z.object({
  name: z.string().trim().min(1, "Automation name is required").max(255),
  description: z.string().max(500).optional().nullable(),
  status: z.enum(["draft", "active", "paused"]).optional().default("draft"),
  trigger_type: z.enum(["event", "contact_created"]).optional().default("event"),
  trigger_event: z.string().trim().min(1, "Trigger event name is required").max(120),
  exit_event: z.string().trim().max(120).optional().nullable(),
  audience_id: z.string().uuid().optional().nullable(),
  from_email: z.string().max(255).optional().default(""),
  reply_to: z.string().max(255).optional().nullable(),
  allow_reentry: z.boolean().optional().default(false),
  steps: z.array(stepSchema).max(25).optional().default([]),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const autosRes = await query(
      `SELECT a.*, aud.name AS audience_name
         FROM automations a
         LEFT JOIN audiences aud ON aud.id = a.audience_id
        WHERE a.user_id = $1
        ORDER BY a.created_at DESC`,
      [auth.userId]
    );

    const ids = autosRes.rows.map((r) => r.id);
    const stepsByAuto = new Map<string, Array<Record<string, unknown>>>();

    if (ids.length > 0) {
      const stepsRes = await query(
        `SELECT * FROM automation_steps
          WHERE automation_id = ANY($1::uuid[])
          ORDER BY step_order ASC`,
        [ids]
      );
      for (const s of stepsRes.rows as Array<Record<string, unknown>>) {
        const key = String(s.automation_id);
        const list = stepsByAuto.get(key) || [];
        list.push(s);
        stepsByAuto.set(key, list);
      }
    }

    const data = autosRes.rows.map((a) => ({
      ...a,
      steps: stepsByAuto.get(String(a.id)) || [],
    }));

    return cors(NextResponse.json({ object: "list", data }));
  } catch (error) {
    console.error("GET /api/automations error:", error);
    return cors(NextResponse.json({ error: "Failed to load automations" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = createAutomationSchema.parse(await request.json());

    if (body.audience_id) {
      const owned = await query(
        "SELECT id FROM audiences WHERE id = $1 AND user_id = $2 LIMIT 1",
        [body.audience_id, auth.userId]
      );
      if (owned.rows.length === 0) {
        return cors(NextResponse.json({ error: "Audience not found" }, { status: 404 }));
      }
    }

    const created = await transaction(async (client) => {
      const ins = await client.query(
        `INSERT INTO automations (
           user_id, name, description, status, trigger_type, trigger_event, exit_event,
           audience_id, from_email, reply_to, allow_reentry
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING *`,
        [
          auth.userId,
          body.name,
          body.description?.trim() || null,
          body.status,
          body.trigger_type,
          body.trigger_event,
          body.exit_event?.trim() || null,
          body.audience_id || null,
          body.from_email.trim(),
          body.reply_to?.trim() || null,
          body.allow_reentry,
        ]
      );
      const automation = ins.rows[0];
      const insertedSteps: Array<Record<string, unknown>> = [];

      for (let i = 0; i < body.steps.length; i++) {
        const s = body.steps[i];
        const sRes = await client.query(
          `INSERT INTO automation_steps (automation_id, step_order, step_type, config)
           VALUES ($1, $2, $3, $4::jsonb)
           RETURNING *`,
          [automation.id, i, s.step_type, JSON.stringify(s.config || {})]
        );
        insertedSteps.push(sRes.rows[0]);
      }

      return { ...automation, steps: insertedSteps };
    });

    return cors(
      NextResponse.json({ object: "automation", id: created.id, data: created }, { status: 201 })
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json(
          { error: error.issues[0]?.message || "Invalid automation payload", details: error.issues },
          { status: 400 }
        )
      );
    }
    console.error("POST /api/automations error:", error);
    return cors(NextResponse.json({ error: "Failed to create automation" }, { status: 500 }));
  }
}
