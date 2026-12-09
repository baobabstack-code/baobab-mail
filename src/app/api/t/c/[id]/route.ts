import { NextRequest, NextResponse } from "next/server";
import { recordTrackedEvent, verifyTrackingToken } from "@/lib/email-tracking";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const targetUrl = request.nextUrl.searchParams.get("u") || "";
  const token = request.nextUrl.searchParams.get("t") || "";

  if (!/^https?:\/\//i.test(targetUrl) || !verifyTrackingToken("click", id, token, targetUrl)) {
    return NextResponse.json({ error: "Invalid tracking link" }, { status: 400 });
  }

  await recordTrackedEvent(id, "clicked", {
    url: targetUrl,
    userAgent: request.headers.get("user-agent") || undefined,
  });

  return NextResponse.redirect(targetUrl, { status: 302 });
}
