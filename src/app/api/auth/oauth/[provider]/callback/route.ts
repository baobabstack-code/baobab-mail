import { NextRequest, NextResponse } from "next/server";
import {
  exchangeOAuthCodeForProfile,
  findOrCreateOAuthUser,
  isOAuthProvider,
  verifySignedOAuthState,
} from "@/lib/oauth";
import { site } from "@/config/site";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  const baseUrl = (process.env.NEXTAUTH_URL || request.nextUrl.origin || site.url).replace(/\/$/, "");

  if (!isOAuthProvider(provider)) {
    return NextResponse.redirect(`${baseUrl}/login?oauth_error=Unsupported+provider`);
  }

  const sp = request.nextUrl.searchParams;
  const code = sp.get("code") || "";
  const state = sp.get("state") || "";
  const cookieState = request.cookies.get(`baobab_oauth_state_${provider}`)?.value || "";

  if (!code || !state || state !== cookieState || !verifySignedOAuthState(state, provider)) {
    return NextResponse.redirect(`${baseUrl}/login?oauth_error=Invalid+or+expired+sign-in+session`);
  }

  try {
    const profile = await exchangeOAuthCodeForProfile(provider, code, baseUrl);
    const { token } = await findOrCreateOAuthUser(profile.email, profile.name);
    const response = NextResponse.redirect(`${baseUrl}/login?oauth_token=${encodeURIComponent(token)}`);
    response.cookies.delete(`baobab_oauth_state_${provider}`);
    return response;
  } catch (err: unknown) {
    const msg = (err as { message?: string })?.message || "Social sign-in failed";
    return NextResponse.redirect(`${baseUrl}/login?oauth_error=${encodeURIComponent(msg)}`);
  }
}
