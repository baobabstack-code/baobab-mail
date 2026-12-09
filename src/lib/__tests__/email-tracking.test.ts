/** @jest-environment node */
import {
  injectEmailTracking,
  signTrackingToken,
  verifyTrackingToken,
} from "../email-tracking";

describe("Native Open & Click Tracking", () => {
  it("signs and verifies open and click tokens securely", () => {
    const openTok = signTrackingToken("open", "em_1");
    expect(verifyTrackingToken("open", "em_1", openTok)).toBe(true);
    expect(verifyTrackingToken("open", "em_2", openTok)).toBe(false);

    const clickTok = signTrackingToken("click", "em_1", "https://baobabmail.dev/docs");
    expect(verifyTrackingToken("click", "em_1", clickTok, "https://baobabmail.dev/docs")).toBe(true);
    expect(verifyTrackingToken("click", "em_1", clickTok, "https://evil.example")).toBe(false);
  });

  it("injects open pixel and rewrites http/https links while skipping unsubscribe links", () => {
    const html =
      '<html><body><p>Hello</p><a href="https://example.com/welcome">Start</a><a href="https://baobabmail.dev/unsubscribe/abc">Unsubscribe</a></body></html>';
    const tracked = injectEmailTracking(html, "em_42", "https://baobabmail.dev", {
      openTracking: true,
      clickTracking: true,
    });

    expect(tracked).toContain("https://baobabmail.dev/api/t/o/em_42?t=");
    expect(tracked).toContain("https://baobabmail.dev/api/t/c/em_42?u=https%3A%2F%2Fexample.com%2Fwelcome&t=");
    // Unsubscribe link must remain untouched
    expect(tracked).toContain('href="https://baobabmail.dev/unsubscribe/abc"');
  });
});
