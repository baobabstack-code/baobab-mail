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
    expect(PLANS.free.monthlyEmailLimit).toBe(3500);
    expect(PLANS.free.dailyEmailLimit).toBe(150);
    expect(PLANS.free.contactLimit).toBe(1000);
    expect(PLANS.pro.monthlyEmailLimit).toBe(75000);
    expect(PLANS.pro.dailyEmailLimit).toBeNull();
    expect(PLANS.scale.monthlyEmailLimit).toBe(250000);
    expect(PLANS.enterprise.monthlyEmailLimit).toBeNull();
  });
});

import { isSuperAdminEmail } from "../superadmin";
import { extractBareAddress, parseRawMime } from "../inboxes";

describe("Super Admin unrestricted access", () => {
  it("recognizes nyasha@baobabstack.co.zw case-insensitively and rejects others", () => {
    expect(isSuperAdminEmail("nyasha@baobabstack.co.zw")).toBe(true);
    expect(isSuperAdminEmail("NYASHA@BaobabStack.co.zw")).toBe(true);
    expect(isSuperAdminEmail("user@example.com")).toBe(false);
    expect(isSuperAdminEmail(null)).toBe(false);
  });
});

describe("Domain Inboxes MIME parser", () => {
  it("extracts display name and bare email address", () => {
    expect(extractBareAddress('"Jane Doe" <Jane@Example.com>')).toEqual({
      name: "Jane Doe",
      email: "jane@example.com",
    });
    expect(extractBareAddress("support@pianolingo.online")).toEqual({
      name: "",
      email: "support@pianolingo.online",
    });
  });

  it("parses multipart MIME email with plain text and HTML parts", () => {
    const raw = [
      "From: Alice <alice@example.com>",
      "To: support@pianolingo.online",
      "Subject: Need help",
      'Content-Type: multipart/alternative; boundary="bnd123"',
      "",
      "--bnd123",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Hello plain text!",
      "--bnd123",
      "Content-Type: text/html; charset=utf-8",
      "",
      "<p>Hello <b>HTML</b>!</p>",
      "--bnd123--",
    ].join("\r\n");

    const parsed = parseRawMime(raw);
    expect(parsed.headers.subject).toBe("Need help");
    expect(parsed.text).toBe("Hello plain text!");
    expect(parsed.html).toBe("<p>Hello <b>HTML</b>!</p>");
  });
});
