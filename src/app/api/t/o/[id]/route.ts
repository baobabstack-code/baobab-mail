import { NextRequest, NextResponse } from "next/server";
import {
  recordTrackedEvent,
  TRANSPARENT_GIF_BUFFER,
  verifyTrackingToken,
} from "@/lib/email-tracking";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const token = request.nextUrl.searchParams.get("t") || "";

  if (verifyTrackingToken("open", id, token)) {
    await recordTrackedEvent(id, "opened", {
      userAgent: request.headers.get("user-agent") || undefined,
    });
  }

  return new NextResponse(TRANSPARENT_GIF_BUFFER, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}
