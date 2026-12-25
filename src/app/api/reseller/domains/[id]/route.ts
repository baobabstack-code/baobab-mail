import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { getRegistrarProvider, RegistrarError } from "@/lib/registrar";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { id } = await context.params;
    const res = await query(
      "SELECT * FROM registered_domains WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (res.rows.length === 0) {
      return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
    }

    const row = res.rows[0];
    const provider = getRegistrarProvider();
    const live = await provider.getDomainInfo(row.domain_name).catch(() => null);

    if (live) {
      const upd = await query(
        `UPDATE registered_domains
            SET expires_at = COALESCE($2, expires_at),
                auto_renew = $3,
                whois_privacy = $4,
                transfer_lock = $5,
                nameservers = $6::jsonb,
                updated_at = NOW()
          WHERE id = $1
        RETURNING *`,
        [
          id,
          live.expirationDate || null,
          live.renewalMode === "AutoRenew",
          live.privacyProtectionStatus,
          live.lockStatus,
          JSON.stringify(live.nameservers.length ? live.nameservers : row.nameservers),
        ]
      );
      return cors(
        NextResponse.json({
          success: true,
          data: { domain: upd.rows[0], live },
        })
      );
    }

    return cors(NextResponse.json({ success: true, data: { domain: row, live: null } }));
  } catch (error) {
    console.error("GET /api/reseller/domains/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to load domain details" }, { status: 500 }));
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const { id } = await context.params;
    const existingRes = await query(
      "SELECT * FROM registered_domains WHERE id = $1 AND user_id = $2 LIMIT 1",
      [id, auth.userId]
    );
    if (existingRes.rows.length === 0) {
      return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
    }

    const domain = existingRes.rows[0];
    const body = await request.json();
    const provider = getRegistrarProvider();

    let nextNameservers: string[] = Array.isArray(domain.nameservers) ? domain.nameservers : [];
    let nextPrivacy = Boolean(domain.whois_privacy);
    let nextAutoRenew = Boolean(domain.auto_renew);
    let nextLock = Boolean(domain.transfer_lock);
    const correlations: string[] = [];

    // 1. Nameservers update
    if (Array.isArray(body.nameservers)) {
      const cleaned = Array.from(
        new Set(
          body.nameservers
            .map((ns: unknown) => String(ns || "").trim().toLowerCase().replace(/\.$/, ""))
            .filter(Boolean)
        )
      ) as string[];

      if (cleaned.length < 2 || cleaned.length > 13) {
        return cors(
          NextResponse.json({ error: "Provide between 2 and 13 valid unique name servers." }, { status: 400 })
        );
      }

      const invalid = cleaned.find((ns) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)+$/i.test(ns));
      if (invalid) {
        return cors(NextResponse.json({ error: `Invalid nameserver hostname: ${invalid}` }, { status: 400 }));
      }

      const dnssecMode = body.dnssecMode === 0 || body.dnssecMode === 1 || body.dnssecMode === 2 ? body.dnssecMode : 2;
      const r = await provider.updateNameservers(domain.domain_name, cleaned, dnssecMode);
      correlations.push(r.correlationId);
      nextNameservers = cleaned;
    }

    // 2. WHOIS Privacy toggle
    if (typeof body.whois_privacy === "boolean" && body.whois_privacy !== nextPrivacy) {
      const r = await provider.setWhoisPrivacy(domain.domain_name, body.whois_privacy);
      correlations.push(r.correlationId);
      nextPrivacy = body.whois_privacy;
    }

    // 3. Auto-Renew toggle (DNA: only Active domains can change renewalMode)
    if (typeof body.auto_renew === "boolean" && body.auto_renew !== nextAutoRenew) {
      if (domain.status !== "active") {
        return cors(
          NextResponse.json(
            { error: "Auto-renew can only be changed on active domains." },
            { status: 400 }
          )
        );
      }
      const r = await provider.setAutoRenew(domain.domain_name, body.auto_renew);
      correlations.push(r.correlationId);
      nextAutoRenew = body.auto_renew;
    }

    // 4. Transfer lock toggle
    if (typeof body.transfer_lock === "boolean" && body.transfer_lock !== nextLock) {
      const r = await provider.setTransferLock(domain.domain_name, body.transfer_lock);
      correlations.push(r.correlationId);
      nextLock = body.transfer_lock;
    }

    const upd = await query(
      `UPDATE registered_domains
          SET nameservers = $2::jsonb,
              whois_privacy = $3,
              auto_renew = $4,
              transfer_lock = $5,
              updated_at = NOW()
        WHERE id = $1
      RETURNING *`,
      [id, JSON.stringify(nextNameservers), nextPrivacy, nextAutoRenew, nextLock]
    );

    return cors(
      NextResponse.json({
        success: true,
        data: {
          domain: upd.rows[0],
          correlationIds: correlations,
        },
      })
    );
  } catch (error) {
    if (error instanceof RegistrarError) {
      return cors(
        NextResponse.json(
          { error: error.message, code: error.code, correlationId: error.correlationId },
          { status: error.httpStatus && error.httpStatus >= 400 && error.httpStatus < 500 ? error.httpStatus : 400 }
        )
      );
    }
    console.error("PATCH /api/reseller/domains/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to update domain settings" }, { status: 500 }));
  }
}
