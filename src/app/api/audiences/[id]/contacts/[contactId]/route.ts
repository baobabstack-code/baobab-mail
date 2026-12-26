import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { dispatchOutboundWebhooks } from "@/lib/outbound-webhooks";

const updateContactSchema = z.object({
  first_name: z.string().max(255).optional().nullable(),
  last_name: z.string().max(255).optional().nullable(),
  unsubscribed: z.boolean().optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; contactId: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;
  const { id, contactId } = await params;

  try {
    const body = updateContactSchema.parse(await request.json());
    const updates: string[] = [];
    const values: unknown[] = [];

    if (body.first_name !== undefined) {
      values.push(body.first_name);
      updates.push(`first_name = $${values.length}`);
    }
    if (body.last_name !== undefined) {
      values.push(body.last_name);
      updates.push(`last_name = $${values.length}`);
    }
    if (body.unsubscribed !== undefined) {
      values.push(body.unsubscribed);
      updates.push(`unsubscribed = $${values.length}`);
    }
    if (body.attributes !== undefined) {
      values.push(JSON.stringify(body.attributes || {}));
      updates.push(`attributes = $${values.length}::jsonb`);
    }
    if (updates.length === 0) {
      return cors(NextResponse.json({ error: "No fields to update" }, { status: 400 }));
    }

    values.push(contactId, id, auth.userId);
    const result = await query(
      `UPDATE contacts c
          SET ${updates.join(", ")}
         FROM audiences a
        WHERE c.audience_id = a.id
          AND c.id = $${values.length - 2}
          AND c.audience_id = $${values.length - 1}
          AND a.user_id = $${values.length}
        RETURNING c.*`,
      values
    );

    if (result.rows.length === 0) {
      return cors(NextResponse.json({ error: "Contact not found" }, { status: 404 }));
    }

    const contact = result.rows[0];
    dispatchOutboundWebhooks(auth.userId, "contact.updated", contact).catch(() => {});
    return cors(NextResponse.json({ object: "contact", id: contact.id, data: contact }));
  } catch (error) {
    console.error("PATCH contact error:", error);
    return cors(NextResponse.json({ error: "Failed to update contact" }, { status: 400 }));
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; contactId: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;
  const { id, contactId } = await params;

  try {
    const result = await query(
      `DELETE FROM contacts c
        USING audiences a
        WHERE c.audience_id = a.id
          AND c.id = $1
          AND c.audience_id = $2
          AND a.user_id = $3
        RETURNING c.id, c.email`,
      [contactId, id, auth.userId]
    );
    if (result.rows.length === 0) {
      return cors(NextResponse.json({ error: "Contact not found" }, { status: 404 }));
    }
    dispatchOutboundWebhooks(auth.userId, "contact.deleted", {
      id: contactId,
      audience_id: id,
      email: result.rows[0].email,
    }).catch(() => {});
    return cors(NextResponse.json({ object: "contact", id: contactId, deleted: true }));
  } catch (error) {
    console.error("DELETE contact error:", error);
    return cors(NextResponse.json({ error: "Failed to delete contact" }, { status: 500 }));
  }
}
