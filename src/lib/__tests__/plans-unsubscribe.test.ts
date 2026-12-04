/** @jest-environment node */
jest.mock("../database", () => ({ query: jest.fn() }));

import {
  buildListUnsubscribeHeaders,
  buildUnsubscribeUrl,
  createUnsubscribeToken,
  verifyUnsubscribeToken,
} from "../unsubscribe";
import { normalizePlanTier, PLANS } from "../plans";

describe("One-click unsubscribe tokens (RFC 8058)", () => {
  it("creates and verifies a signed unsubscribe token round-trip", () => {
    const token = createUnsubscribeToken({
      u: "usr_456",
      e: "reader@example.com",
      a: "aud_123",
      c: "cnt_789",
    });

    const parsed = verifyUnsubscribeToken(token);
    expect(parsed).not.toBeNull();
    expect(parsed?.u).toBe("usr_456");
    expect(parsed?.e).toBe("reader@example.com");
    expect(parsed?.a).toBe("aud_123");
    expect(parsed?.c).toBe("cnt_789");
  });

  it("rejects tampered or malformed tokens", () => {
    const token = createUnsubscribeToken({
      u: "usr_1",
      e: "user@example.com",
      a: "aud_1",
    });
    const tampered = `${token.slice(0, -3)}xxx`;

    expect(verifyUnsubscribeToken(tampered)).toBeNull();
    expect(verifyUnsubscribeToken("not-a-valid-token")).toBeNull();
    expect(verifyUnsubscribeToken("")).toBeNull();
  });

  it("builds RFC 8058 List-Unsubscribe and List-Unsubscribe-Post headers", () => {
    const payload = { u: "usr_1", e: "reader@example.com", a: "aud_1" };
    const url = buildUnsubscribeUrl(payload);
    expect(url).toContain("/unsubscribe/");

    const headers = buildListUnsubscribeHeaders(payload);
    expect(headers["List-Unsubscribe"]).toBe(`<${url}>`);
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });
});

describe("SaaS plans & quota definitions", () => {
  it("normalizes unknown plan values safely to free", () => {
    expect(normalizePlanTier("pro")).toBe("pro");
    expect(normalizePlanTier("scale")).toBe("scale");
    expect(normalizePlanTier("enterprise")).toBe("enterprise");
    expect(normalizePlanTier("free")).toBe("free");
    expect(normalizePlanTier("unknown")).toBe("free");
    expect(normalizePlanTier(undefined)).toBe("free");
  });

  it("defines expected limits across tiers", () => {
    expect(PLANS.free.monthlyEmailLimit).toBe(3000);
    expect(PLANS.free.dailyEmailLimit).toBe(100);
    expect(PLANS.pro.monthlyEmailLimit).toBe(50000);
    expect(PLANS.pro.dailyEmailLimit).toBeNull();
    expect(PLANS.scale.monthlyEmailLimit).toBe(100000);
    expect(PLANS.enterprise.monthlyEmailLimit).toBeNull();
  });
});
