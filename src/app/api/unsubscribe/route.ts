import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/database";
import { verifyUnsubscribeToken } from "@/lib/unsubscribe";
import { addSuppression } from "@/lib/suppressions";
import { cors } from "@/lib/middleware";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

async function applyUnsubscribe(token: string) {
  const payload = verifyUnsubscribeToken(token);
  if (!payload) return null;

  const emailLower = payload.e.trim().toLowerCase();

  if (payload.c) {
    await query("UPDATE contacts SET unsubscribed = TRUE WHERE id = $1", [payload.c]).catch(() => {});
  } else if (payload.a) {
    await query(
      "UPDATE contacts SET unsubscribed = TRUE WHERE audience_id = $1 AND LOWER(email) = $2",
      [payload.a, emailLower]
    ).catch(() => {});
  } else {
    await query(
      `UPDATE contacts c
          SET unsubscribed = TRUE
         FROM audiences a
        WHERE c.audience_id = a.id
          AND a.user_id = $1
          AND LOWER(c.email) = $2`,
      [payload.u, emailLower]
    ).catch(() => {});
  }

  await addSuppression(payload.u, emailLower, "unsubscribe", "One-click unsubscribe link");
  return { email: emailLower };
}

/** Supports RFC 8058 One-Click List-Unsubscribe POST as well as JSON body from /unsubscribe/[token]. */
export async function POST(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    let token = searchParams.get("token") || "";

    if (!token) {
      const contentType = request.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const body = (await request.json().catch(() => ({}))) as { token?: string };
        token = body.token || "";
      } else {
        const text = await request.text();
        const form = new URLSearchParams(text);
        token = form.get("token") || "";
      }
    }

    if (!token) {
      return cors(NextResponse.json({ error: "Missing unsubscribe token" }, { status: 400 }));
    }

    const result = await applyUnsubscribe(token);
    if (!result) {
      return cors(NextResponse.json({ error: "Invalid or expired unsubscribe link" }, { status: 400 }));
    }

    return cors(
      NextResponse.json({
        success: true,
        email: result.email,
        message: `${result.email} has been unsubscribed.`,
      })
    );
  } catch (error) {
    console.error("POST /api/unsubscribe error:", error);
    return cors(NextResponse.json({ error: "Failed to process unsubscribe request" }, { status: 500 }));
  }
}
