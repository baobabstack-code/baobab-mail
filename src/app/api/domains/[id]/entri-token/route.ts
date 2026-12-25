import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { getDomainById, type DNSRecord } from "@/lib/domains";
import { formatRelativeHost } from "@/lib/dns-providers";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

function toEntriRecords(apex: string, records: DNSRecord[]) {
  return records.map((rec) => {
    const type = rec.type.toUpperCase();
    const host = formatRelativeHost(rec.name, apex);
    const ttl = Math.max(300, rec.ttl ?? 300);

    if (type === "MX") {
      const m = rec.value.trim().match(/^(\d+)\s+(.+)$/);
      const priority = m ? Number(m[1]) : 10;
      const value = (m ? m[2] : rec.value).trim().replace(/\.$/, "");
      return { type: "MX", host, value, priority, ttl };
    }

    if (type === "CNAME") {
      return {
        type: "CNAME",
        host,
        value: rec.value.trim().replace(/\.$/, ""),
        ttl,
      };
    }

    return {
      type,
      host,
      value: rec.value.trim(),
      ttl,
    };
  });
}

/**
 * POST /api/domains/:id/entri-token
 * Generates a short-lived server-side Entri Connect JWT so users can sign in
 * directly to their DNS provider (GoDaddy, Cloudflare, Hostinger, Namecheap, etc.)
 * with one click and ZERO API tokens.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
    }
    const sendingKeyDenied = denyIfSendingOnlyKey(auth);
    if (sendingKeyDenied) return sendingKeyDenied;

    const applicationId = (process.env.ENTRI_APPLICATION_ID || "").trim();
    const secret = (process.env.ENTRI_SECRET || "").trim();
    if (!applicationId || !secret) {
      return cors(
        NextResponse.json(
          {
            error:
              "Entri Connect is not configured yet. Add ENTRI_APPLICATION_ID and ENTRI_SECRET in server environment variables.",
          },
          { status: 503 }
        )
      );
    }

    const { id } = await params;
    const domain = await getDomainById(id);
    if (!domain || domain.user_id !== auth.userId) {
      return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
    }

    const tokenRes = await fetch("https://api.goentri.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        applicationId,
        secret,
        product: "connect",
        userId: auth.userId,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      auth_token?: string;
      token?: string;
      message?: string;
      error?: string;
    };

    const jwt = tokenJson.auth_token || tokenJson.token;
    if (!tokenRes.ok || !jwt) {
      console.error("[Entri] Token error:", tokenRes.status, tokenJson);
      return cors(
        NextResponse.json(
          { error: tokenJson.message || tokenJson.error || "Failed to initialize DNS login session" },
          { status: 502 }
        )
      );
    }

    const dnsRecords = toEntriRecords(domain.domain, (domain.dns_records || []) as DNSRecord[]);

    return cors(
      NextResponse.json({
        success: true,
        data: {
          applicationId,
          token: jwt,
          prefilledDomain: domain.domain,
          userId: auth.userId,
          dnsRecords,
        },
      })
    );
  } catch (error) {
    console.error("POST /api/domains/[id]/entri-token error:", error);
    return cors(NextResponse.json({ error: "Failed to create Entri Connect session" }, { status: 500 }));
  }
}
