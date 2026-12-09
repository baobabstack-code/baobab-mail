import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { cors } from "@/lib/middleware";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isPesepayConfigured, reconcilePesepayTransaction } from "@/lib/pesepay";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

/**
 * POST /api/webhooks/pesepay
 * Receives Pesepay resultUrl callbacks, verifies the authorization header
 * against PESEPAY_INTEGRATION_KEY, then confirms status server-to-server
 * via Check Payment Status before fulfilling.
 */
export async function POST(request: NextRequest) {
  const limited = enforceRateLimit(request, { bucket: "webhooks:pesepay", limit: 120, windowMs: 60_000 });
  if (limited) return cors(limited);

  if (!isPesepayConfigured()) {
    return cors(NextResponse.json({ error: "Pesepay not configured" }, { status: 503 }));
  }

  const expectedKey = (process.env.PESEPAY_INTEGRATION_KEY || "").trim();
  const authHeader = (request.headers.get("authorization") || "").trim();
  if (!authHeader || !timingSafeEquals(authHeader, expectedKey)) {
    return cors(NextResponse.json({ error: "Unauthorized callback" }, { status: 401 }));
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { referenceNumber?: string };
    const referenceNumber = String(body.referenceNumber || "").trim();
    if (!referenceNumber) {
      return cors(NextResponse.json({ received: true, ignored: true }));
    }

    const result = await reconcilePesepayTransaction(referenceNumber);
    return cors(NextResponse.json({ received: true, ...result }));
  } catch (error) {
    console.error("POST /api/webhooks/pesepay error:", error);
    return cors(NextResponse.json({ error: "Failed to process Pesepay callback" }, { status: 500 }));
  }
}
