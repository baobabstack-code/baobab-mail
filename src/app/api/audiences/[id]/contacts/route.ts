import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { dispatchOutboundWebhooks } from "@/lib/outbound-webhooks";
import { triggerContactCreatedAutomations } from "@/lib/automations";

const createContactSchema = z.object({
  email: z.string().email("Invalid email address"),
  first_name: z.string().max(255).optional().nullable(),
  last_name: z.string().max(255).optional().nullable(),
  unsubscribed: z.boolean().optional().default(false),
  attributes: z.record(z.string(), z.unknown()).optional(),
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
  const { id } = await params;

  try {
    const owned = await query("SELECT id FROM audiences WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    if (owned.rows.length === 0) {
      return cors(NextResponse.json({ error: "Audience not found" }, { status: 404 }));
    }

    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const unsubscribed = searchParams.get("unsubscribed");

    const where = ["audience_id = $1"];
    const values: unknown[] = [id];

    if (q) {
      values.push(`%${q}%`);
      const idx = values.length;
      where.push(`(email ILIKE $${idx} OR first_name ILIKE $${idx} OR last_name ILIKE $${idx})`);
    }
    if (unsubscribed === "true" || unsubscribed === "false") {
      values.push(unsubscribed === "true");
      where.push(`unsubscribed = $${values.length}`);
    }

    const result = await query(
      `SELECT * FROM contacts WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT 500`,
      values
    );

    return cors(NextResponse.json({ object: "list", data: result.rows }));
  } catch (error) {
    console.error("GET /api/audiences/[id]/contacts error:", error);
    return cors(NextResponse.json({ error: "Failed to load contacts" }, { status: 500 }));
  }
}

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
    const owned = await query("SELECT id FROM audiences WHERE id = $1 AND user_id = $2", [id, auth.userId]);
    if (owned.rows.length === 0) {
      return cors(NextResponse.json({ error: "Audience not found" }, { status: 404 }));
    }

    const body = createContactSchema.parse(await request.json());
    const email = body.email.trim().toLowerCase();
    const attrs = body.attributes && typeof body.attributes === "object" ? body.attributes : {};

    const result = await query(
      `INSERT INTO contacts (audience_id, email, first_name, last_name, unsubscribed, attributes)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (audience_id, email)
       DO UPDATE SET
         first_name = COALESCE(EXCLUDED.first_name, contacts.first_name),
         last_name = COALESCE(EXCLUDED.last_name, contacts.last_name),
         unsubscribed = EXCLUDED.unsubscribed,
         attributes = COALESCE(contacts.attributes, '{}'::jsonb) || EXCLUDED.attributes
       RETURNING *`,
      [
        id,
        email,
        body.first_name?.trim() || null,
        body.last_name?.trim() || null,
        body.unsubscribed,
        JSON.stringify(attrs),
      ]
    );

    const contact = result.rows[0];
    dispatchOutboundWebhooks(auth.userId, "contact.created", {
      id: contact.id,
      audience_id: id,
      email: contact.email,
      first_name: contact.first_name,
      last_name: contact.last_name,
      unsubscribed: contact.unsubscribed,
      attributes: contact.attributes || {},
    }).catch(() => {});

    triggerContactCreatedAutomations(auth.userId, {
      id: contact.id,
      audience_id: id,
      email: contact.email,
      first_name: contact.first_name,
      last_name: contact.last_name,
      attributes: contact.attributes || {},
    }).catch(() => {});

    return cors(NextResponse.json({ object: "contact", id: contact.id, data: contact }, { status: 201 }));
  } catch (error: unknown) {
    const errObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errObj.issues || errObj.errors)) {
      return cors(NextResponse.json({ error: "Invalid contact data", details: (errObj.issues || errObj.errors) }, { status: 400 }));
    }
    console.error("POST /api/audiences/[id]/contacts error:", error);
    return cors(NextResponse.json({ error: "Failed to add contact" }, { status: 500 }));
  }
}
