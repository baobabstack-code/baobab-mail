import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { addSuppression, listSuppressions } from "@/lib/suppressions";

const createSuppressionSchema = z.object({
  email: z.string().email("Valid email address is required"),
  reason: z.enum(["hard_bounce", "complaint", "unsubscribe", "manual"]).default("manual"),
  note: z.string().max(500).optional(),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }

  try {
    const { searchParams } = new URL(request.url);
    const items = await listSuppressions(auth.userId, {
      q: searchParams.get("q") || undefined,
      reason: searchParams.get("reason") || undefined,
    });
    return cors(NextResponse.json({ object: "list", data: items }));
  } catch (error) {
    console.error("GET /api/suppressions error:", error);
    return cors(NextResponse.json({ error: "Failed to load suppression list" }, { status: 500 }));
  }
}

export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = createSuppressionSchema.parse(await request.json());
    const item = await addSuppression(auth.userId, body.email, body.reason, body.note);
    if (!item) {
      return cors(NextResponse.json({ error: "Unable to add suppression" }, { status: 400 }));
    }
    return cors(NextResponse.json({ object: "suppression", data: item }, { status: 201 }));
  } catch (error: unknown) {
    const err = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((err.issues || err.errors)) {
      return cors(NextResponse.json({ error: "Invalid suppression data", details: (err.issues || err.errors) }, { status: 400 }));
    }
    console.error("POST /api/suppressions error:", error);
    return cors(NextResponse.json({ error: "Failed to add suppression" }, { status: 500 }));
  }
}
