import { NextRequest, NextResponse } from "next/server";
import {
  buildOAuthAuthorizeUrl,
  createSignedOAuthState,
  getEnabledOAuthProviders,
  isOAuthProvider,
} from "@/lib/oauth";
import { site } from "@/config/site";
import { getPlatformSettings } from "@/lib/admin-portal";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  if (!isOAuthProvider(provider)) {
    return NextResponse.json({ error: "Unsupported OAuth provider" }, { status: 400 });
  }

  const enabled = getEnabledOAuthProviders();
  const settings = await getPlatformSettings().catch(() => null);
  const toggleEnabled =
    provider === "github"
      ? settings?.github_oauth_enabled !== false
      : settings?.google_oauth_enabled !== false;

  if (!enabled[provider] || !toggleEnabled) {
    const base = (process.env.NEXTAUTH_URL || request.nextUrl.origin || site.url).replace(/\/$/, "");
    const label = provider === "github" ? "GitHub" : "Google";
    const msg = !enabled[provider]
      ? `${label} sign-in is not configured yet.`
      : `${label} sign-in is currently paused by platform administration.`;
    return NextResponse.redirect(
      `${base}/login?oauth_error=${encodeURIComponent(msg)}`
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
