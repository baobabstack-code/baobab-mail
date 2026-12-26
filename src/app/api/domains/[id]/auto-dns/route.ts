import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { checkDomainVerification, getDomainById, type DNSRecord } from "@/lib/domains";
import { autoConfigureDnsRecords, checkLiveDnsRecords, type DnsProviderId } from "@/lib/dns-providers";

const autoDnsSchema = z.object({
  provider: z.enum(["cloudflare", "vercel", "godaddy", "hostinger", "porkbun", "namecom"]),
  apiToken: z.string().optional(),
  apiKey: z.string().optional(),
  apiSecret: z.string().optional(),
  teamId: z.string().optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/domains/:id/auto-dns
 * Automatically creates SPF, DKIM, DMARC, MX, and verification records via the
 * user's DNS provider API (Cloudflare, Vercel, GoDaddy, Hostinger, Porkbun).
 * Provider credentials are used in memory for this single call and never stored.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(
        NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 })
      );
    }
    const sendingKeyDenied = denyIfSendingOnlyKey(auth);
    if (sendingKeyDenied) return sendingKeyDenied;

    const { id } = await params;
    const domain = await getDomainById(id);
    if (!domain || domain.user_id !== auth.userId) {
      return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
    }

    const body = autoDnsSchema.parse(await request.json());
    const records = (domain.dns_records || []) as DNSRecord[];
    if (records.length === 0) {
      return cors(
        NextResponse.json(
          { error: "No DNS records available yet. Click Refresh records first." },
          { status: 400 }
        )
      );
    }

    const syncResult = await autoConfigureDnsRecords({
      provider: body.provider as DnsProviderId,
      domain: domain.domain,
      records,
      apiToken: body.apiToken,
      apiKey: body.apiKey,
      apiSecret: body.apiSecret,
      teamId: body.teamId,
    });

    const [status, liveRecords] = await Promise.all([
      checkDomainVerification(id).catch(() => domain.status),
      checkLiveDnsRecords(domain.domain, records),
    ]);

    return cors(
      NextResponse.json({
        success: true,
        data: {
          ...syncResult,
          status,
          verified: status === "verified",
          records: liveRecords,
        },
        message:
          syncResult.failed.length === 0
            ? `Configured ${syncResult.created} DNS record(s)${syncResult.skipped ? ` (${syncResult.skipped} already existed)` : ""}. Auto-verification is now running.`
            : `Created ${syncResult.created}, skipped ${syncResult.skipped}, ${syncResult.failed.length} failed.`,
      })
    );
  } catch (error: unknown) {
    const err = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((err.issues || err.errors)) {
      return cors(
        NextResponse.json({ error: "Invalid DNS provider configuration", details: (err.issues || err.errors) }, { status: 400 })
      );
    }
    return cors(
      NextResponse.json(
        { error: err.message || "Failed to auto-configure DNS records" },
        { status: 400 }
      )
    );
  }
}
