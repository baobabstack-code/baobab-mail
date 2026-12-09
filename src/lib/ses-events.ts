import crypto from "crypto";
import type { EmailEventStatus } from "./email-events";

export interface SESMessage {
  eventType?: string;
  notificationType?: string;
  mail: {
    messageId: string;
    timestamp: string;
    source: string;
    destination: string[];
  };
  delivery?: {
    timestamp: string;
    processingTimeMillis: number;
    recipients: string[];
    smtpResponse: string;
  };
  bounce?: {
    bounceType: string;
    bounceSubType: string;
    bouncedRecipients: Array<{
      emailAddress: string;
      action?: string;
      status?: string;
      diagnosticCode?: string;
    }>;
    timestamp: string;
    feedbackId: string;
  };
  complaint?: {
    complainedRecipients: Array<{
      emailAddress: string;
    }>;
    timestamp: string;
    feedbackId: string;
    complaintFeedbackType?: string;
  };
}

export function isValidSnsSubscribeUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === "https:" &&
      /^sns\.[a-z0-9-]+\.amazonaws\.com$/i.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function isValidSnsSigningCertUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === "https:" &&
      /^sns\.[a-z0-9-]+\.amazonaws\.com$/i.test(parsed.hostname) &&
      parsed.pathname.endsWith(".pem")
    );
  } catch {
    return false;
  }
}

export function buildSnsCanonicalString(payload: Record<string, unknown>): string | null {
  const type = payload.Type;
  if (typeof type !== "string") return null;

  const keys =
    type === "Notification"
      ? ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"]
      : type === "SubscriptionConfirmation" || type === "UnsubscribeConfirmation"
      ? ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"]
      : null;

  if (!keys) return null;

  const lines: string[] = [];
  for (const key of keys) {
    const val = payload[key];
    if (key === "Subject" && (val === undefined || val === null)) {
      continue;
    }
    if (typeof val !== "string") return null;
    lines.push(`${key}\n${val}\n`);
  }
  return lines.join("");
}

const snsCertCache = new Map<string, string>();

async function fetchSnsCertPem(certUrl: string): Promise<string | null> {
  const cached = snsCertCache.get(certUrl);
  if (cached) return cached;

  const res = await fetch(certUrl, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const pem = await res.text();
  if (!pem.includes("BEGIN CERTIFICATE")) return null;

  if (snsCertCache.size >= 20) {
    const firstKey = snsCertCache.keys().next().value;
    if (firstKey) snsCertCache.delete(firstKey);
  }
  snsCertCache.set(certUrl, pem);
  return pem;
}

export async function verifySnsMessageSignature(
  payload: Record<string, unknown>,
  allowedTopicArns?: string[]
): Promise<{ valid: boolean; reason?: string }> {
  const certUrl = payload.SigningCertURL;
  if (!isValidSnsSigningCertUrl(certUrl)) {
    return { valid: false, reason: "Invalid SNS SigningCertURL" };
  }

  if (allowedTopicArns && allowedTopicArns.length > 0) {
    const topicArn = typeof payload.TopicArn === "string" ? payload.TopicArn : "";
    if (!allowedTopicArns.includes(topicArn)) {
      return { valid: false, reason: "Unexpected SNS TopicArn" };
    }
  }

  const signature = payload.Signature;
  const sigVersion = String(payload.SignatureVersion || "");
  if (typeof signature !== "string" || !signature) {
    return { valid: false, reason: "Missing SNS Signature" };
  }

  const algo = sigVersion === "2" ? "RSA-SHA256" : sigVersion === "1" ? "RSA-SHA1" : null;
  if (!algo) {
    return { valid: false, reason: "Unsupported SNS SignatureVersion" };
  }

  const canonical = buildSnsCanonicalString(payload);
  if (!canonical) {
    return { valid: false, reason: "Malformed SNS payload fields" };
  }

  try {
    const pem = await fetchSnsCertPem(certUrl);
    if (!pem) {
      return { valid: false, reason: "Failed to fetch SNS signing certificate" };
    }
    const verifier = crypto.createVerify(algo);
    verifier.update(canonical, "utf8");
    const ok = verifier.verify(pem, signature, "base64");
    return ok ? { valid: true } : { valid: false, reason: "Invalid SNS cryptographic signature" };
  } catch {
    return { valid: false, reason: "SNS signature verification error" };
  }
}

export function timingSafeSecretMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function mapSESEvent(message: SESMessage): {
  eventType: string;
  status: EmailEventStatus | null;
  errorMessage: string | null;
  suppress?: { emails: string[]; reason: "hard_bounce" | "complaint"; note?: string };
} {
  const rawType = (message.eventType || message.notificationType || "unknown").toLowerCase();

  switch (rawType) {
    case "delivery":
      return { eventType: "delivery", status: "delivered", errorMessage: null };
    case "bounce": {
      const recipients = message.bounce?.bouncedRecipients ?? [];
      const isHardBounce = (message.bounce?.bounceType || "").toLowerCase() === "permanent";
      const detail =
        recipients
          .map((r) => `${r.emailAddress}: ${r.diagnosticCode || r.status || "bounced"}`)
          .join("; ") || "Email bounced";
      return {
        eventType: "bounce",
        status: "bounced",
        errorMessage: detail,
        suppress:
          isHardBounce && recipients.length > 0
            ? {
                emails: recipients.map((r) => r.emailAddress).filter(Boolean),
                reason: "hard_bounce",
                note: detail.slice(0, 300),
              }
            : undefined,
      };
    }
    case "complaint": {
      const recipients = message.complaint?.complainedRecipients ?? [];
      const detail = `Complaint from: ${recipients.map((r) => r.emailAddress).join(", ")}`;
      return {
        eventType: "complaint",
        status: "complained",
        errorMessage: detail,
        suppress:
          recipients.length > 0
            ? {
                emails: recipients.map((r) => r.emailAddress).filter(Boolean),
                reason: "complaint",
                note: message.complaint?.complaintFeedbackType || detail.slice(0, 300),
              }
            : undefined,
      };
    }
    case "reject":
      return { eventType: "reject", status: "failed", errorMessage: "Email rejected by mail relay" };
    case "open":
    case "click":
    case "deliverydelay":
    case "send":
      return { eventType: rawType, status: null, errorMessage: null };
    default:
      return { eventType: rawType, status: null, errorMessage: null };
  }
}
