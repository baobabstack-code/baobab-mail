/** @jest-environment node */

import { mapSESEvent } from "@/lib/ses-events";

describe("SES webhook event mapping", () => {
  const baseMail = {
    messageId: "ses-msg-1",
    timestamp: "2026-12-04T10:00:00Z",
    source: "hello@pianolingo.online",
    destination: ["user@example.com"],
  };

  it("handles capitalized AWS Delivery notificationType", () => {
    const res = mapSESEvent({
      notificationType: "Delivery",
      mail: baseMail,
    });
    expect(res).toEqual({
      eventType: "delivery",
      status: "delivered",
      errorMessage: null,
    });
  });

  it("maps Permanent Bounce events and flags recipients for hard_bounce suppression", () => {
    const res = mapSESEvent({
      eventType: "Bounce",
      mail: baseMail,
      bounce: {
        bounceType: "Permanent",
        bounceSubType: "General",
        bouncedRecipients: [
          { emailAddress: "bad@example.com", diagnosticCode: "550 5.1.1 User unknown" },
        ],
        timestamp: "2026-12-04T10:01:00Z",
        feedbackId: "fb-1",
      },
    });
    expect(res.status).toBe("bounced");
    expect(res.suppress).toEqual({
      emails: ["bad@example.com"],
      reason: "hard_bounce",
      note: "bad@example.com: 550 5.1.1 User unknown",
    });
  });

  it("does not auto-suppress Transient soft bounces", () => {
    const res = mapSESEvent({
      eventType: "Bounce",
      mail: baseMail,
      bounce: {
        bounceType: "Transient",
        bounceSubType: "MailboxFull",
        bouncedRecipients: [{ emailAddress: "full@example.com" }],
        timestamp: "2026-12-04T10:01:00Z",
        feedbackId: "fb-2",
      },
    });
    expect(res.status).toBe("bounced");
    expect(res.suppress).toBeUndefined();
  });

  it("maps Complaint events and flags recipients for complaint suppression", () => {
    const res = mapSESEvent({
      notificationType: "Complaint",
      mail: baseMail,
      complaint: {
        complainedRecipients: [{ emailAddress: "spam@example.com" }],
        timestamp: "2026-12-04T10:02:00Z",
        feedbackId: "fb-3",
        complaintFeedbackType: "abuse",
      },
    });
    expect(res.status).toBe("complained");
    expect(res.suppress).toEqual({
      emails: ["spam@example.com"],
      reason: "complaint",
      note: "abuse",
    });
  });
});
