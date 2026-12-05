/** @jest-environment node */
import { extractTemplateVariables, renderTemplateString } from "../template-engine";
import { generateWebhookSecret, signWebhookPayload } from "../outbound-webhooks";

describe("template-engine", () => {
  it("extracts unique variable keys across subject, html, and text", () => {
    const keys = extractTemplateVariables(
      "Welcome {{first_name}}!",
      "<h1>Hello {{ first_name }} from {{company}}</h1>{{{raw_html}}}",
      "Contact {{support_email}}"
    );
    expect(keys).toEqual(["first_name", "company", "raw_html", "support_email"]);
  });

  it("renders variables with HTML escaping by default and preserves triple-brace raw HTML", () => {
    const html = renderTemplateString(
      "<p>Hi {{name}}</p><div>{{{badge}}}</div><span>{{missing}}</span>",
      { name: "<script>alert(1)</script>", badge: "<b>PRO</b>" },
      { escape: true, fallbacks: [{ key: "missing", fallback: "Default" }] }
    );

    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("<div><b>PRO</b></div>");
    expect(html).toContain("<span>Default</span>");
  });
});

describe("outbound-webhooks", () => {
  it("generates whsec_-prefixed signing secrets", () => {
    const secret = generateWebhookSecret();
    expect(secret.startsWith("whsec_")).toBe(true);
    expect(secret.length).toBeGreaterThan(20);
  });

  it("produces deterministic Svix-style v1 HMAC-SHA256 signatures", () => {
    const sig1 = signWebhookPayload("whsec_testsecret", "msg_123", 1700000000, '{"type":"email.sent"}');
    const sig2 = signWebhookPayload("whsec_testsecret", "msg_123", 1700000000, '{"type":"email.sent"}');
    const sigDiff = signWebhookPayload("whsec_other", "msg_123", 1700000000, '{"type":"email.sent"}');

    expect(sig1.startsWith("v1,")).toBe(true);
    expect(sig1).toBe(sig2);
    expect(sig1).not.toBe(sigDiff);
  });
});
