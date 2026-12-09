import crypto from "crypto";
import { site } from "@/config/site";

interface UnsubscribePayload {
  u: string; // user_id
  e: string; // recipient email
  a?: string; // optional audience_id
  c?: string; // optional contact_id
}

function getSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("NEXTAUTH_SECRET or JWT_SECRET must be configured in production");
  }
  return "baobab-mail-unsub-dev-secret";
}

function sign(encoded: string): string {
  return crypto.createHmac("sha256", getSecret()).update(encoded).digest("base64url");
}

export function createUnsubscribeToken(payload: UnsubscribePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function verifyUnsubscribeToken(token: string): UnsubscribePayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = sign(encoded);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as UnsubscribePayload;
    if (!parsed.u || !parsed.e) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildUnsubscribeUrl(payload: UnsubscribePayload): string {
  const base = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
  const token = createUnsubscribeToken(payload);
  return `${base}/unsubscribe/${encodeURIComponent(token)}`;
}

/** RFC 8058 One-Click List-Unsubscribe headers required by Gmail & Yahoo for bulk senders. */
export function buildListUnsubscribeHeaders(payload: UnsubscribePayload): Record<string, string> {
  const url = buildUnsubscribeUrl(payload);
  return {
    "List-Unsubscribe": `<${url}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
