import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const res = await query(
      `SELECT * FROM registrant_contacts
        WHERE user_id = $1
        ORDER BY is_default DESC, updated_at DESC`,
      [auth.userId]
    );
    return cors(NextResponse.json({ success: true, data: { contacts: res.rows } }));
  } catch (error) {
    console.error("GET /api/reseller/contacts error:", error);
    return cors(NextResponse.json({ error: "Failed to load registrant contacts" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = await request.json();
    const first_name = String(body.first_name || "").trim();
    const last_name = String(body.last_name || "").trim();
    const organization = String(body.organization || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const phone_country_code = String(body.phone_country_code || "1").replace(/[^0-9]/g, "") || "1";
    const phone = String(body.phone || "").replace(/[^0-9]/g, "");
    const address1 = String(body.address1 || "").trim();
    const city = String(body.city || "").trim();
    const state = String(body.state || "").trim();
    const postal_code = String(body.postal_code || "").trim();
    const country = String(body.country || "US").trim().toUpperCase().slice(0, 2);

    if (!first_name || !last_name || !email || !phone || !address1 || !city || !state || !postal_code || country.length !== 2) {
      return cors(
        NextResponse.json(
          { error: "All mandatory ICANN registrant fields (name, email, phone, address, city, state, postal code, 2-letter country) are required." },
          { status: 400 }
        )
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return cors(NextResponse.json({ error: "Enter a valid registrant email address." }, { status: 400 }));
    }

    // Update existing contact if id provided and owned by user, else create & set default
    if (body.id) {
      const upd = await query(
        `UPDATE registrant_contacts
            SET first_name = $3, last_name = $4, organization = $5, email = $6,
                phone_country_code = $7, phone = $8, address1 = $9, city = $10,
                state = $11, postal_code = $12, country = $13, updated_at = NOW()
          WHERE id = $1 AND user_id = $2
        RETURNING *`,
        [
          body.id,
          auth.userId,
          first_name,
          last_name,
          organization,
          email,
          phone_country_code,
          phone,
          address1,
          city,
          state,
          postal_code,
          country,
        ]
      );
      if (upd.rows.length > 0) {
        return cors(NextResponse.json({ success: true, data: { contact: upd.rows[0] } }));
      }
    }

    await query("UPDATE registrant_contacts SET is_default = FALSE WHERE user_id = $1", [auth.userId]);
    const ins = await query(
      `INSERT INTO registrant_contacts
         (user_id, first_name, last_name, organization, email, phone_country_code, phone, address1, city, state, postal_code, country, is_default)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE)
       RETURNING *`,
      [
        auth.userId,
        first_name,
        last_name,
        organization,
        email,
        phone_country_code,
        phone,
        address1,
        city,
        state,
        postal_code,
        country,
      ]
    );

    return cors(NextResponse.json({ success: true, data: { contact: ins.rows[0] } }, { status: 201 }));
  } catch (error) {
    console.error("POST /api/reseller/contacts error:", error);
    return cors(NextResponse.json({ error: "Failed to save registrant contact" }, { status: 500 }));
  }
}
