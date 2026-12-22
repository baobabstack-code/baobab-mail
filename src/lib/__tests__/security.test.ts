/** @jest-environment node */

import {
  buildSnsCanonicalString,
  isValidSnsSigningCertUrl,
  isValidSnsSubscribeUrl,
  timingSafeSecretMatch,
  verifySnsMessageSignature,
} from "@/lib/ses-events";
import { buildWelcomeAccountEmail, escapeHtml } from "@/lib/transactional-auth";
import { AccountSuspendedError } from "@/lib/auth";

describe("Security hardening helpers", () => {
  describe("AccountSuspendedError", () => {
    it("is an Error subclass with a clear support contact message", () => {
      const err = new AccountSuspendedError();
      expect(err).toBeInstanceOf(Error);
      expect(err.name).toBe("AccountSuspendedError");
      expect(err.message).toMatch(/suspended/i);
      expect(err.message).toContain("support@baobabmail.dev");
    });
  });

  describe("escapeHtml", () => {
    it("escapes script tags, quotes, and ampersands", () => {
      const payload = `<img src=x onerror="alert('xss')">&"`;
      expect(escapeHtml(payload)).toBe(
        "&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;&quot;"
      );
    });
  });

  describe("buildWelcomeAccountEmail", () => {
    it("renders branded welcome + verification email and escapes user name", () => {
      const mail = buildWelcomeAccountEmail({
        toEmail: "founder@example.com",
        name: "<b>Nyasha</b>",
        verifyUrl: "https://baobabmail.dev/verify-email?token=abc",
      });
      expect(mail.subject).toContain("Welcome to Baobab Mail");
      expect(mail.html).toContain("Thank you for joining Baobab Mail");
      expect(mail.html).toContain("3,500 emails/month");
      expect(mail.html).toContain("70+ auto-registered TLDs");
      expect(mail.html).toContain("Verify email &amp; open dashboard");
      expect(mail.html).toContain("/?tab=domains");
      expect(mail.html).toContain("/?tab=api-keys");
      expect(mail.html).toContain("/?tab=inboxes");
      expect(mail.html).toContain("/docs");
      expect(mail.html).not.toContain("<b>Nyasha</b>");
      expect(mail.html).toContain("&lt;b&gt;Nyasha&lt;/b&gt;");
      expect(mail.text).toContain("https://baobabmail.dev/verify-email?token=abc");
      expect(mail.text).toContain("70+ auto-registered TLDs");
    });
  });

  describe("AWS SNS URL & signature validation", () => {
    it("accepts only official HTTPS AWS SNS signing certificate URLs ending in .pem", () => {
      expect(
        isValidSnsSigningCertUrl(
          "https://sns.us-east-1.amazonaws.com/SimpleNotificationService-123456.pem"
        )
      ).toBe(true);
      expect(
        isValidSnsSigningCertUrl(
          "http://sns.us-east-1.amazonaws.com/SimpleNotificationService-123456.pem"
        )
      ).toBe(false);
      expect(
        isValidSnsSigningCertUrl(
          "https://sns.us-east-1.amazonaws.com.attacker.com/cert.pem"
        )
      ).toBe(false);
      expect(
        isValidSnsSigningCertUrl("https://sns.us-east-1.amazonaws.com/not-a-cert.txt")
      ).toBe(false);
    });

    it("accepts only official HTTPS AWS SNS SubscribeURLs", () => {
      expect(
        isValidSnsSubscribeUrl("https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription")
      ).toBe(true);
      expect(isValidSnsSubscribeUrl("https://evil.example.com/?Action=ConfirmSubscription")).toBe(
        false
      );
    });

    it("builds the AWS SNS canonical string in exact alphabetical order", () => {
      const canonical = buildSnsCanonicalString({
        Type: "Notification",
        MessageId: "msg-1",
        TopicArn: "arn:aws:sns:us-east-1:123456789012:baobab-mail-inbound",
        Message: "hello",
        Timestamp: "2026-12-09T00:00:00.000Z",
      });
      expect(canonical).toBe(
        [
          "Message\nhello\n",
          "MessageId\nmsg-1\n",
          "Timestamp\n2026-12-09T00:00:00.000Z\n",
          "TopicArn\narn:aws:sns:us-east-1:123456789012:baobab-mail-inbound\n",
          "Type\nNotification\n",
        ].join("")
      );
    });

    it("rejects spoofed SNS payloads before making any network request", async () => {
      const badCert = await verifySnsMessageSignature({
        Type: "Notification",
        SigningCertURL: "https://attacker.example/fake.pem",
        Signature: "ZmFrZQ==",
        SignatureVersion: "1",
      });
      expect(badCert.valid).toBe(false);
      expect(badCert.reason).toContain("SigningCertURL");

      const badTopic = await verifySnsMessageSignature(
        {
          Type: "Notification",
          SigningCertURL: "https://sns.us-east-1.amazonaws.com/cert.pem",
          TopicArn: "arn:aws:sns:us-east-1:999999999999:attacker-topic",
          Signature: "ZmFrZQ==",
          SignatureVersion: "1",
        },
        ["arn:aws:sns:us-east-1:123456789012:baobab-mail-inbound"]
      );
      expect(badTopic.valid).toBe(false);
      expect(badTopic.reason).toContain("TopicArn");
    });
  });

  describe("timingSafeSecretMatch", () => {
    it("matches identical secrets and rejects mismatched or empty values", () => {
      expect(timingSafeSecretMatch("super-secret-123", "super-secret-123")).toBe(true);
      expect(timingSafeSecretMatch("super-secret-123", "super-secret-124")).toBe(false);
      expect(timingSafeSecretMatch("short", "much-longer-secret")).toBe(false);
      expect(timingSafeSecretMatch("", "")).toBe(false);
    });
  });
});
