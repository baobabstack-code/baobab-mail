import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import { checkDomainVerification, getDomainById, type DNSRecord } from "@/lib/domains";
import {
  checkLiveDnsRecords,
  detectDnsProvider,
  generateBindZoneFile,
} from "@/lib/dns-providers";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * GET /api/domains/:id/dns-status
 * Detects the domain's DNS provider (Hostinger, Namecheap, GoDaddy, Vercel, Cloudflare, etc.),
 * checks live propagation for every required record, and auto-updates verification status.
 */
export async function GET(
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

    const { id } = await params;
    const domain = await getDomainById(id);
    if (!domain || domain.user_id !== auth.userId) {
      return cors(NextResponse.json({ error: "Domain not found" }, { status: 404 }));
    }

    const records = (domain.dns_records || []) as DNSRecord[];
    const [dnsProvider, liveRecords, status] = await Promise.all([
      detectDnsProvider(domain.domain),
      checkLiveDnsRecords(domain.domain, records),
      domain.status === "verified"
        ? Promise.resolve(domain.status)
        : checkDomainVerification(id).catch(() => domain.status),
    ]);

    const matchedCount = liveRecords.filter((r) => r.matched).length;

    return cors(
      NextResponse.json({
        success: true,
        data: {
          domain: domain.domain,
          status,
          verified: status === "verified",
          dnsProvider,
          records: liveRecords,
          matchedCount,
          totalCount: liveRecords.length,
          bindZoneFile: generateBindZoneFile(domain.domain, records),
          entriConfigured: Boolean(
            process.env.ENTRI_APPLICATION_ID && process.env.ENTRI_SECRET
          ),
        },
      })
    );
  } catch (error) {
    console.error("GET /api/domains/[id]/dns-status error:", error);
    return cors(NextResponse.json({ error: "Failed to inspect DNS status" }, { status: 500 }));
  }
}
