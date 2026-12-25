import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { removeSuppression } from "@/lib/suppressions";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Missing or invalid authorization header" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  const { id } = await params;
  try {
    const deleted = await removeSuppression(auth.userId, id);
    if (!deleted) {
      return cors(NextResponse.json({ error: "Suppression entry not found" }, { status: 404 }));
    }
    return cors(NextResponse.json({ object: "suppression", id, deleted: true }));
  } catch (error) {
    console.error("DELETE /api/suppressions/[id] error:", error);
    return cors(NextResponse.json({ error: "Failed to delete suppression" }, { status: 500 }));
  }
}
