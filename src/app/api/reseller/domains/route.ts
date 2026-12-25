import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { getRegistrarProvider } from "@/lib/registrar";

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
      `SELECT rd.*,
              rc.first_name AS registrant_first_name,
              rc.last_name AS registrant_last_name,
              rc.email AS registrant_email
         FROM registered_domains rd
         LEFT JOIN registrant_contacts rc ON rd.registrant_contact_id = rc.id
        WHERE rd.user_id = $1
        ORDER BY rd.expires_at ASC`,
      [auth.userId]
    );

    const provider = getRegistrarProvider();
    return cors(
      NextResponse.json({
        success: true,
        data: {
          provider: provider.name,
          mode: provider.mode,
          domains: res.rows,
        },
      })
    );
  } catch (error) {
    console.error("GET /api/reseller/domains error:", error);
    return cors(NextResponse.json({ error: "Failed to load registered domains" }, { status: 500 }));
  }
}
