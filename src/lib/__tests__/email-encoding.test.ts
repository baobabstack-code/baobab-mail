/** @jest-environment node */

import { decodeMimeHeader, parseRawMime } from "@/lib/inboxes";
import { repairUtf8Mojibake } from "@/lib/mojibake";
import { buildWelcomeAccountEmail } from "@/lib/transactional-auth";

describe("Email UTF-8 encoding, MIME decoding & mojibake repair", () => {
  it("decodes multi-byte UTF-8 quoted-printable MIME parts cleanly", () => {
    const raw = [
      "From: =?UTF-8?B?QmFvYmFiIE1haWwg4oCUIFRlc3Q=?= <noreply@baobabmail.dev>",
      "To: support@pianolingo.online",
      "Subject: =?UTF-8?Q?Welcome_to_Baobab_Mail_=E2=80=94_thank_you!?=",
      "MIME-Version: 1.0",
      'Content-Type: multipart/alternative; boundary="b1"',
      "",
      "--b1",
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: quoted-printable",
      "",
      "1,000 contacts =E2=80=94 no card. Go =E2=86=92 Docs =C2=B7 Pricing =F0=9F=9A=80",
      "--b1",
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: quoted-printable",
      "",
      "<p>1,000 contacts =E2=80=94 no card. Go =E2=86=92 Docs =C2=B7 Pricing =F0=9F=9A=80</p>",
      "--b1--",
    ].join("\r\n");

    const parsed = parseRawMime(raw);
    expect(parsed.headers.subject).toBe("Welcome to Baobab Mail — thank you!");
    expect(parsed.headers.from).toBe("Baobab Mail — Test <noreply@baobabmail.dev>");
    expect(parsed.text).toBe("1,000 contacts — no card. Go → Docs · Pricing 🚀");
    expect(parsed.html).toBe("<p>1,000 contacts — no card. Go → Docs · Pricing 🚀</p>");
  });

  it("decodes RFC 2047 B and Q encoded words and collapses whitespace between adjacent words", () => {
    expect(decodeMimeHeader("=?UTF-8?B?V2VsY29tZSDigJQ=?= =?UTF-8?Q?_Hello?=")).toBe("Welcome — Hello");
    expect(decodeMimeHeader("Plain ASCII subject")).toBe("Plain ASCII subject");
  });

  it("repairs Latin-1 and Windows-1252 UTF-8 mojibake without touching genuine UTF-8", () => {
    // Raw Latin-1 byte-decoded UTF-8 (what old String.fromCharCode produced)
    expect(repairUtf8Mojibake("1,000 â\u0080\u0094 no card")).toBe("1,000 — no card");
    expect(repairUtf8Mojibake("Open dashboard â\u0086\u0092")).toBe("Open dashboard →");
    expect(repairUtf8Mojibake("Docs Â· Pricing")).toBe("Docs · Pricing");

    // Windows-1252 remapped UTF-8 mojibake
    expect(repairUtf8Mojibake("1,000 â€” no card")).toBe("1,000 — no card");
    expect(repairUtf8Mojibake("Open dashboard â†’")).toBe("Open dashboard →");

    // Genuine UTF-8 and plain ASCII stay unchanged
    expect(repairUtf8Mojibake("Welcome — Go → Docs · Pricing 🚀 café")).toBe(
      "Welcome — Go → Docs · Pricing 🚀 café"
    );
  });

  it("emits pure ASCII HTML entities in buildWelcomeAccountEmail HTML body", () => {
    const mail = buildWelcomeAccountEmail({
      toEmail: "support@pianolingo.online",
      name: "Piano",
      verifyUrl: "https://baobabmail.dev/verify-email?token=test123",
    });

    expect(/[^\x00-\x7F]/.test(mail.html)).toBe(false);
    expect(mail.html).toContain("&mdash;");
    expect(mail.html).toContain("&rarr;");
    expect(mail.html).toContain("&middot;");
  });
});
