import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors } from "@/lib/middleware";
import {
  getDomainById,
  refreshDomainDnsRecords,
  syncDnsToDigitalOcean,
} from "@/lib/domains";
import { verifyDomainOwnership } from "@/lib/digitalocean";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * Refresh a domain's required DNS records (SPF, DKIM, DMARC, verification)
 * and optionally auto-sync them if the domain is managed via DigitalOcean.
 * POST /api/domains/:id/retry-dns
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    if (!auth) {
      return cors(
        NextResponse.json(
          { error: "Missing or invalid authorization header" },
          { status: 401 }
        )
      );
    }

    const { id } = await params;
    const domain = await getDomainById(id);
    if (!domain || domain.user_id !== auth.userId) {
      return cors(
        NextResponse.json({ error: "Domain not found" }, { status: 404 })
      );
    }

    const domainName = domain.domain;

    try {
      const dnsRecords = await refreshDomainDnsRecords(domain);

      let createdRecords: unknown[] = [];
      let setupInstructions =
        "Publish the DNS records below at your DNS provider (Cloudflare, Namecheap, GoDaddy, Route 53, etc.), then click Verify.";
      let message = `DNS records refreshed for ${domainName}.`;

      if (process.env.DO_API_TOKEN && (await verifyDomainOwnership(domainName))) {
        const dns = await syncDnsToDigitalOcean(domainName, dnsRecords);
        createdRecords = dns.records;
        setupInstructions = dns.instructions;
        if (dns.records.length > 0) {
          message = `DNS records refreshed and synced (${dns.records.length} records).`;
        }
      }

      return cors(
        NextResponse.json({
          success: true,
          data: {
            domain: domainName,
            dnsRecords,
            createdRecords,
            setupInstructions,
          },
          message,
        })
      );
    } catch (error: unknown) {
      console.error(`DNS refresh failed for ${domainName}:`, error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      return cors(
        NextResponse.json(
          {
            success: false,
            error: `Failed to refresh DNS records: ${errorMessage}`,
          },
          { status: errorMessage.includes("was set up with") ? 409 : 500 }
        )
      );
    }
  } catch (error) {
    console.error("API Error:", error);
    return cors(
      NextResponse.json({ error: "Internal server error" }, { status: 500 })
    );
  }
}
