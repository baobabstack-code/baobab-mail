import { NextRequest, NextResponse } from "next/server";
import {
  buildOAuthAuthorizeUrl,
  createSignedOAuthState,
  getEnabledOAuthProviders,
  isOAuthProvider,
} from "@/lib/oauth";
import { site } from "@/config/site";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  if (!isOAuthProvider(provider)) {
    return NextResponse.json({ error: "Unsupported OAuth provider" }, { status: 400 });
  }

  const enabled = getEnabledOAuthProviders();
  if (!enabled[provider]) {
    const base = (process.env.NEXTAUTH_URL || request.nextUrl.origin || site.url).replace(/\/$/, "");
    return NextResponse.redirect(
      `${base}/login?oauth_error=${encodeURIComponent(`${provider} sign-in is not configured yet.`)}`
    );
  }

  const baseUrl = (process.env.NEXTAUTH_URL || request.nextUrl.origin || site.url).replace(/\/$/, "");
  const state = createSignedOAuthState(provider);
  const authorizeUrl = buildOAuthAuthorizeUrl(provider, baseUrl, state);

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(`baobab_oauth_state_${provider}`, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: baseUrl.startsWith("https://"),
    maxAge: 900,
    path: "/",
  });
  return response;
}
