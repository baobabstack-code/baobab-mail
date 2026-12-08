/** @jest-environment node */
import crypto from "node:crypto";
import { BaobabMail, BaobabMailError, verifyWebhookSignature } from "../../../packages/baobabmail/src/index";

describe("BaobabMail Official JS/TS SDK", () => {
  it("requires an API key", () => {
    expect(() => new BaobabMail("")).toThrow(/API key/i);
  });

  it("sends emails with Bearer auth and Idempotency-Key header", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ success: true, data: { id: "em_123" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const mail = new BaobabMail("bm_test_key", {
      baseUrl: "https://baobabmail.dev/api",
      fetch: mockFetch,
    });

    const res = await mail.emails.send({
      from: "Acme <hello@acme.com>",
      to: "user@example.com",
      subject: "Hello",
      html: "<p>Hi</p>",
      idempotencyKey: "idem-1",
    });

    expect(res.success).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://baobabmail.dev/api/emails");
    const hdrs = calls[0].init?.headers as Record<string, string>;
    expect(hdrs.Authorization).toBe("Bearer bm_test_key");
    expect(hdrs["Idempotency-Key"]).toBe("idem-1");
  });

  it("throws BaobabMailError with status code on API failure", async () => {
    const mockFetch = (async () =>
      new Response(JSON.stringify({ error: "Monthly quota reached" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;

    const mail = new BaobabMail("bm_test_key", { fetch: mockFetch });
    await expect(
      mail.emails.send({ from: "a@b.com", to: "c@d.com", subject: "Hi", text: "Yo" })
    ).rejects.toMatchObject({ name: "BaobabMailError", status: 429 });

    try {
      await mail.domains.list();
    } catch (err) {
      expect(err).toBeInstanceOf(BaobabMailError);
    }
  });

  it("verifies HMAC-SHA256 webhook signatures in hex and v1 base64 formats", () => {
    const payload = JSON.stringify({ type: "email.delivered", id: "em_1" });
    const secret = "whsec_supersecret";
    const hex = crypto.createHmac("sha256", "supersecret").update(payload).digest("hex");
    const b64 = crypto.createHmac("sha256", "supersecret").update(payload).digest("base64");

    expect(verifyWebhookSignature(payload, `sha256=${hex}`, secret)).toBe(true);
    expect(verifyWebhookSignature(payload, `v1,${b64}`, secret)).toBe(true);
    expect(verifyWebhookSignature(payload, "sha256=deadbeef", secret)).toBe(false);
  });
});
