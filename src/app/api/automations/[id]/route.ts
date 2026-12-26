import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, denyIfSendingOnlyKey, resolveRequestAuth } from "@/lib/middleware";
import { query, transaction } from "@/lib/database";

const stepSchema = z.object({
  step_type: z.enum(["send_email", "delay", "condition", "call_webhook", "ab_split"]),
  config: z.record(z.string(), z.unknown()).default({}),
});

const updateAutomationSchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  description: z.string().max(500).optional().nullable(),
  status: z.enum(["draft", "active", "paused"]).optional(),
  trigger_type: z.enum(["event", "contact_created"]).optional(),
  trigger_event: z.string().trim().min(1).max(120).optional(),
  exit_event: z.string().trim().max(120).optional().nullable(),
  audience_id: z.string().uuid().optional().nullable(),
  from_email: z.string().max(255).optional(),
  reply_to: z.string().max(255).optional().nullable(),
  allow_reentry: z.boolean().optional(),
  steps: z.array(stepSchema).max(25).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(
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
    const autoRes = await query(
      "SELECT * FROM automations WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (autoRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Automation not found" }, { status: 404 }));
    }

    const [stepsRes, enrollRes] = await Promise.all([
      query("SELECT * FROM automation_steps WHERE automation_id = $1 ORDER BY step_order ASC", [id]),
      query(
        `SELECT * FROM automation_enrollments
          WHERE automation_id = $1 AND user_id = $2
          ORDER BY created_at DESC
          LIMIT 50`,
        [id, auth.userId]
      ),
    ]);

    return cors(
      NextResponse.json({
        object: "automation",
        id,
        data: {
          ...autoRes.rows[0],
          steps: stepsRes.rows,
          enrollments: enrollRes.rows,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/automations/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to load automation" }, { status: 500 }));
  }
}

export async function PATCH(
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
    const body = updateAutomationSchema.parse(await request.json());

    const existingRes = await query(
      "SELECT * FROM automations WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (existingRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Automation not found" }, { status: 404 }));
    }
    const cur = existingRes.rows[0];

    if (body.audience_id) {
      const owned = await query(
        "SELECT id FROM audiences WHERE id = $1 AND user_id = $2 LIMIT 1",
        [body.audience_id, auth.userId]
      );
      if (owned.rows.length === 0) {
        return cors(NextResponse.json({ error: "Audience not found" }, { status: 404 }));
      }
    }

    const updated = await transaction(async (client) => {
      const upd = await client.query(
        `UPDATE automations
            SET name = $1,
                description = $2,
                status = $3,
                trigger_type = $4,
                trigger_event = $5,
                exit_event = $6,
                audience_id = $7,
                from_email = $8,
                reply_to = $9,
                allow_reentry = $10,
                updated_at = NOW()
          WHERE id = $11 AND user_id = $12
          RETURNING *`,
        [
          body.name ?? cur.name,
          body.description !== undefined ? body.description : cur.description,
          body.status ?? cur.status,
          body.trigger_type ?? cur.trigger_type,
          body.trigger_event ?? cur.trigger_event,
          body.exit_event !== undefined ? body.exit_event?.trim() || null : cur.exit_event,
          body.audience_id !== undefined ? body.audience_id : cur.audience_id,
          body.from_email !== undefined ? body.from_email.trim() : cur.from_email,
          body.reply_to !== undefined ? body.reply_to : cur.reply_to,
          body.allow_reentry !== undefined ? body.allow_reentry : cur.allow_reentry,
          id,
          auth.userId,
        ]
      );

      let nextSteps: Array<Record<string, unknown>>;
      if (body.steps !== undefined) {
        await client.query("DELETE FROM automation_steps WHERE automation_id = $1", [id]);
        nextSteps = [];
        for (let i = 0; i < body.steps.length; i++) {
          const s = body.steps[i];
          const sRes = await client.query(
            `INSERT INTO automation_steps (automation_id, step_order, step_type, config)
             VALUES ($1, $2, $3, $4::jsonb)
             RETURNING *`,
            [id, i, s.step_type, JSON.stringify(s.config || {})]
          );
          nextSteps.push(sRes.rows[0]);
        }
      } else {
        const sRes = await client.query(
          "SELECT * FROM automation_steps WHERE automation_id = $1 ORDER BY step_order ASC",
          [id]
        );
        nextSteps = sRes.rows;
      }

      return { ...upd.rows[0], steps: nextSteps };
    });

    return cors(NextResponse.json({ object: "automation", id, data: updated }));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return cors(
        NextResponse.json(
          { error: error.issues[0]?.message || "Invalid update payload", details: error.issues },
          { status: 400 }
        )
      );
    }
    console.error("PATCH /api/automations/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update automation" }, { status: 500 }));
  }
}

export async function DELETE(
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
    const res = await query(
      "DELETE FROM automations WHERE id = $1 AND user_id = $2 RETURNING id",
      [id, auth.userId]
    );
    if (res.rows.length === 0) {
      return cors(NextResponse.json({ error: "Automation not found" }, { status: 404 }));
    }
    return cors(NextResponse.json({ object: "automation", id, deleted: true }));
  } catch (error) {
    console.error("DELETE /api/automations/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to delete automation" }, { status: 500 }));
  }
}
