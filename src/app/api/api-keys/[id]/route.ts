import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { cors, requireDashboardSession, resolveRequestAuth } from "@/lib/middleware";
import { deleteApiKey, updateApiKeyPermissions } from "@/lib/api-keys";

const updateApiKeySchema = z.object({
  permissions: z
    .array(z.string())
    .min(1, "At least one permission is required"),
});

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    const denied = requireDashboardSession(auth);
    if (denied || !auth) return denied!;

    // Parse and validate request
    const { id } = await params;
    const body = await request.json();
    const validatedData = updateApiKeySchema.parse(body);
    const { permissions } = validatedData;

    await updateApiKeyPermissions(id, auth.userId, permissions);

    return cors(NextResponse.json({
      success: true,
      message: "API key permissions updated successfully",
    }));
  } catch (error: unknown) {
    const errorObj = error as { issues?: unknown; errors?: unknown; message?: string };
    if ((errorObj.issues || errorObj.errors) || errorObj.message?.includes('validation') || errorObj.message?.includes('parse')) {
      return cors(NextResponse.json(
        {
          error: "Invalid request data",
          details: (errorObj.issues || errorObj.errors) || errorObj.message,
        },
        { status: 400 }
      ));
    }

    console.error("API Error:", error);
    return cors(NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    ));
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveRequestAuth(request);
    const denied = requireDashboardSession(auth);
    if (denied || !auth) return denied!;

    const { id } = await params;
    await deleteApiKey(id, auth.userId);

    return cors(NextResponse.json({
      success: true,
      message: "API key deleted successfully",
    }));
  } catch (error) {
    console.error("API Error:", error);
    return cors(NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    ));
  }
}
