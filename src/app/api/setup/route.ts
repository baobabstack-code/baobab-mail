import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { initializeDefaultUser } from "@/lib/auth";
import { resolveRequestAuth } from "@/lib/middleware";
import { isResellerAdmin } from "@/lib/registrar";

function hasValidCronSecret(request: NextRequest): boolean {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return false;
  const auth = request.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const provided = auth.slice(7).trim();
  if (provided.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  try {
    let authorized = hasValidCronSecret(request);
    if (!authorized) {
      const auth = await resolveRequestAuth(request);
      if (auth?.user && (await isResellerAdmin(auth.userId))) {
        authorized = true;
      }
    }

    if (!authorized) {
      return NextResponse.json(
        { success: false, error: "Forbidden: admin or setup secret required." },
        { status: 403 }
      );
    }

    await initializeDefaultUser();

    return NextResponse.json({
      success: true,
      message: "Default user initialized successfully",
    });
  } catch (error: unknown) {
    const errorObj = error as { message?: string };
    return NextResponse.json(
      {
        success: false,
        error: errorObj.message,
      },
      { status: 500 }
    );
  }
}
