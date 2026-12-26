import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";

const contactRowSchema = z.object({
  email: z.string().email(),
  first_name: z.string().optional().nullable(),
  last_name: z.string().optional().nullable(),
  unsubscribed: z.boolean().optional().default(false),
  attributes: z.record(z.string(), z.unknown()).optional(),
});

const importSchema = z.object({
  contacts: z.array(contactRowSchema).min(1).max(2000),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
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

    const { contacts } = importSchema.parse(await request.json());
    let imported = 0;

    for (const c of contacts) {
      await query(
        `INSERT INTO contacts (audience_id, email, first_name, last_name, unsubscribed, attributes)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (audience_id, email)
         DO UPDATE SET
           first_name = COALESCE(EXCLUDED.first_name, contacts.first_name),
           last_name = COALESCE(EXCLUDED.last_name, contacts.last_name),
           attributes = COALESCE(contacts.attributes, '{}'::jsonb) || EXCLUDED.attributes`,
        [
          id,
          c.email.trim().toLowerCase(),
          c.first_name?.trim() || null,
          c.last_name?.trim() || null,
          !!c.unsubscribed,
          JSON.stringify(c.attributes && typeof c.attributes === "object" ? c.attributes : {}),
        ]
      );
      imported++;
    }

    return cors(NextResponse.json({ success: true, imported }));
  } catch (error: unknown) {
    const errObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errObj.issues || errObj.errors)) {
      return cors(NextResponse.json({ error: "Invalid CSV/contact rows", details: (errObj.issues || errObj.errors) }, { status: 400 }));
    }
    console.error("POST contacts import error:", error);
    return cors(NextResponse.json({ error: "Failed to import contacts" }, { status: 500 }));
  }
}
