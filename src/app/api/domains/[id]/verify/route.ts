import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { getDomainById, checkDomainVerification, type DNSRecord } from "@/lib/domains";
import { checkLiveDnsRecords } from "@/lib/dns-providers";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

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

    const records = (domain.dns_records || []) as DNSRecord[];
    const [status, liveRecords] = await Promise.all([
      checkDomainVerification(id),
      checkLiveDnsRecords(domain.domain, records),
    ]);

    return cors(
      NextResponse.json({
        success: true,
        data: {
          status,
          verified: status === "verified",
          records: liveRecords,
        },
        message:
          status === "verified"
            ? "Domain verified successfully!"
            : "Domain verification is still pending. Please check DNS records.",
      })
    );
  } catch (error) {
    console.error("API Error:", error);
    const message = error instanceof Error ? error.message : "";
    if (message.includes("was set up with")) {
      return cors(NextResponse.json({ error: message }, { status: 409 }));
    }
    return cors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}
