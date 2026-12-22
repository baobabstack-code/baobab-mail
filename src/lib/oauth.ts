import crypto from "crypto";
import { createUser, generateJWT } from "./auth";
import { query } from "./database";
import { isSuperAdminEmail } from "./superadmin";
import { isDisposableEmail } from "./reputation-guard";
import { sendWelcomeAccountEmail } from "./transactional-auth";
import { getPlatformSettings } from "./admin-portal";

export type OAuthProvider = "github" | "google";

export function isOAuthProvider(value: string): value is OAuthProvider {
  return value === "github" || value === "google";
}

export function getEnabledOAuthProviders(): { github: boolean; google: boolean } {
  return {
    github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  };
}

function getStateSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("NEXTAUTH_SECRET or JWT_SECRET must be configured in production");
  }
  return "baobab-oauth-dev-secret";
}

export function createSignedOAuthState(provider: OAuthProvider): string {
  const nonce = crypto.randomBytes(16).toString("hex");
  const payload = `${provider}.${nonce}.${Date.now()}`;
  const sig = crypto.createHmac("sha256", getStateSecret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifySignedOAuthState(state: string, expectedProvider: OAuthProvider): boolean {
  const parts = state.split(".");
  if (parts.length !== 4) return false;
  const [provider, nonce, tsStr, sig] = parts;
  if (provider !== expectedProvider || !nonce) return false;
  const ts = Number(tsStr);
  if (!Number.isFinite(ts) || Date.now() - ts > 15 * 60_000) return false;

  const expected = crypto
    .createHmac("sha256", getStateSecret())
    .update(`${provider}.${nonce}.${tsStr}`)
    .digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function buildOAuthAuthorizeUrl(
  provider: OAuthProvider,
  baseUrl: string,
  state: string
): string {
  const redirectUri = `${baseUrl.replace(/\/$/, "")}/api/auth/oauth/${provider}/callback`;
  if (provider === "github") {
    const params = new URLSearchParams({
      client_id: process.env.GITHUB_CLIENT_ID || "",
      redirect_uri: redirectUri,
      scope: "read:user user:email",
      state,
    });
    return `https://github.com/login/oauth/authorize?${params.toString()}`;
  }
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    prompt: "select_account",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeOAuthCodeForProfile(
  provider: OAuthProvider,
  code: string,
  baseUrl: string
): Promise<{ email: string; name: string }> {
  const redirectUri = `${baseUrl.replace(/\/$/, "")}/api/auth/oauth/${provider}/callback`;

  if (provider === "github") {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: redirectUri,
      }),
    });
    const tokenData = (await tokenRes.json()) as { access_token?: string; error?: string };
    if (!tokenData.access_token) {
      throw new Error(tokenData.error || "Failed to exchange GitHub OAuth code");
    }

    const [userRes, emailsRes] = await Promise.all([
      fetch("https://api.github.com/user", {
        headers: { Authorization: `Bearer ${tokenData.access_token}`, "User-Agent": "baobabmail" },
      }),
      fetch("https://api.github.com/user/emails", {
        headers: { Authorization: `Bearer ${tokenData.access_token}`, "User-Agent": "baobabmail" },
      }),
    ]);

    const ghUser = (await userRes.json()) as { email?: string | null; name?: string | null; login?: string };
    const ghEmails = (await emailsRes.json().catch(() => [])) as Array<{
      email: string;
      primary: boolean;
      verified: boolean;
    }>;

    const primaryVerified =
      ghEmails.find((e) => e.primary && e.verified)?.email ||
      ghEmails.find((e) => e.verified)?.email ||
      ghUser.email;

    if (!primaryVerified) {
      throw new Error("GitHub account does not have a verified email address");
    }
    return {
      email: primaryVerified.trim().toLowerCase(),
      name: (ghUser.name || ghUser.login || primaryVerified.split("@")[0]).trim(),
    };
  }

  // Google OAuth 2.0
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  const tokenData = (await tokenRes.json()) as { access_token?: string; error?: string };
  if (!tokenData.access_token) {
    throw new Error(tokenData.error || "Failed to exchange Google OAuth code");
  }

  const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const profile = (await profileRes.json()) as {
    email?: string;
    verified_email?: boolean;
    name?: string;
  };
  if (!profile.email || profile.verified_email === false) {
    throw new Error("Google account does not have a verified email address");
  }
  return {
    email: profile.email.trim().toLowerCase(),
    name: (profile.name || profile.email.split("@")[0]).trim(),
  };
}

export async function findOrCreateOAuthUser(
  email: string,
  name: string
): Promise<{ token: string; userId: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const settings = await getPlatformSettings().catch(() => null);
  const superAdmin = isSuperAdminEmail(cleanEmail);

  if (!superAdmin && (!settings || settings.block_disposable_signups !== false) && isDisposableEmail(cleanEmail)) {
    throw new Error("Disposable email addresses are not permitted");
  }

  const existing = await query(
    "SELECT id, email, name, COALESCE(is_suspended, FALSE) AS is_suspended FROM users WHERE LOWER(email) = $1 LIMIT 1",
    [cleanEmail]
  );

  if (existing.rows.length > 0) {
    const u = existing.rows[0] as { id: string; email: string; name?: string | null; is_suspended?: boolean };
    if (!superAdmin && u.is_suspended) {
      throw new Error(
        "Your account has been suspended by platform administration. Please contact support@baobabmail.dev."
      );
    }
    await query("UPDATE users SET email_verified = TRUE WHERE id = $1", [u.id]).catch(() => {});
    const token = generateJWT({ id: u.id, email: u.email, name: u.name || name });
    return { token, userId: u.id };
  }

  if (!superAdmin && settings && settings.signups_enabled === false) {
    throw new Error("New account signups are currently paused by platform administration.");
  }

  const randomPassword = crypto.randomBytes(32).toString("hex");
  const created = await createUser(cleanEmail, randomPassword, name);
  await query(
    superAdmin
      ? "UPDATE users SET plan = 'enterprise', is_admin = TRUE, email_verified = TRUE WHERE id = $1"
      : "UPDATE users SET email_verified = TRUE WHERE id = $1",
    [created.id]
  ).catch(() => {});

  await sendWelcomeAccountEmail({ toEmail: created.email, name: created.name });

  const token = generateJWT({ id: created.id, email: created.email, name: created.name });
  return { token, userId: created.id };
}
