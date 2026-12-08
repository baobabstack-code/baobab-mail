import { NextResponse } from "next/server";
import { cors } from "@/lib/middleware";
import { getEnabledOAuthProviders } from "@/lib/oauth";

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

export async function GET() {
  return cors(NextResponse.json({ success: true, data: getEnabledOAuthProviders() }));
}
