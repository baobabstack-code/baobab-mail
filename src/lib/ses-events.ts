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
