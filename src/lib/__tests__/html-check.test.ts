import { analyzeEmailHtml, GMAIL_CLIP_LIMIT_BYTES } from "../html-check";

describe("analyzeEmailHtml", () => {
  it("passes clean responsive table-based email HTML", () => {
    const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body><table width="600"><tr><td><h1>Hi {{first_name}}</h1><img src="https://example.com/a.png" alt="Logo" /><a href="{{unsubscribe_url}}">Unsubscribe</a></td></tr></table></body></html>`;
    const report = analyzeEmailHtml(html);
    expect(report.overallStatus).toBe("pass");
    expect(report.score).toBe(100);
    expect(report.gmailClipped).toBe(false);
    expect(report.counts.fail).toBe(0);
    expect(report.counts.warn).toBe(0);
  });

  it("flags Gmail 102 KB clip limit when oversized", () => {
    const huge = `<p>${"a".repeat(GMAIL_CLIP_LIMIT_BYTES + 200)}</p><a href="{{unsubscribe_url}}">Unsubscribe</a>`;
    const report = analyzeEmailHtml(huge);
    expect(report.gmailClipped).toBe(true);
    expect(report.overallStatus).toBe("fail");
    expect(report.checks.find((c) => c.id === "gmail-clip-limit")?.severity).toBe("fail");
  });

  it("detects flex/grid CSS, blocked tags, CSS variables, missing alt, and broken merge tags", () => {
    const bad = `<div style="display:flex;color:var(--primary);"><script>alert(1)</script><img src="https://x.com/i.png" />{{name</div>`;
    const report = analyzeEmailHtml(bad);
    expect(report.counts.fail).toBeGreaterThanOrEqual(2);
    expect(report.checks.find((c) => c.id === "unsupported-layout-css")?.severity).toBe("fail");
    expect(report.checks.find((c) => c.id === "blocked-tags")?.severity).toBe("fail");
    expect(report.checks.find((c) => c.id === "modern-css-variables")?.severity).toBe("warn");
    expect(report.checks.find((c) => c.id === "image-alt-text")?.severity).toBe("warn");
    expect(report.checks.find((c) => c.id === "merge-tags")?.severity).toBe("warn");
  });

  it("warns on wide fixed widths and missing unsubscribe link", () => {
    const html = `<table width="900"><tr><td>Hello world</td></tr></table>`;
    const report = analyzeEmailHtml(html);
    expect(report.checks.find((c) => c.id === "container-width")?.severity).toBe("warn");
    expect(report.checks.find((c) => c.id === "unsubscribe-link")?.severity).toBe("warn");
  });
});
