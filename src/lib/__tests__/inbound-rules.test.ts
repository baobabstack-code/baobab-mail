const mockQuery = jest.fn();
const mockSendEmail = jest.fn();
const mockAssertSafePublicUrl = jest.fn();

jest.mock("../database", () => ({
  query: (...args: unknown[]) => mockQuery(...args),
}));

jest.mock("../ses", () => ({
  sendEmail: (...args: unknown[]) => mockSendEmail(...args),
}));

jest.mock("../ssrf", () => ({
  assertSafePublicUrl: (...args: unknown[]) => mockAssertSafePublicUrl(...args),
}));

import {
  applyInboundRulesToMessage,
  evaluateInboundRule,
  isSafeRegexPattern,
} from "../inbound-rules";

describe("Smart Inbound Routing Rules Engine", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSendEmail.mockResolvedValue({ messageId: "fwd-1" });
    mockAssertSafePublicUrl.mockImplementation(async (url: string) => new URL(url));
  });

  test("isSafeRegexPattern rejects overly long, invalid, and nested-quantifier ReDoS patterns", () => {
    expect(isSafeRegexPattern("invoice|receipt")).toBe(true);
    expect(isSafeRegexPattern("^INV-[0-9]+$")).toBe(true);
    expect(isSafeRegexPattern("(a+)+$")).toBe(false);
    expect(isSafeRegexPattern("(.*)*")).toBe(false);
    expect(isSafeRegexPattern("a".repeat(121))).toBe(false);
    expect(isSafeRegexPattern("[unclosed")).toBe(false);
  });

  test("evaluateInboundRule matches from, to, subject, and body across operators", () => {
    const msg = {
      from: "billing@stripe.com",
      to: ["finance@baobabstack.co.zw"],
      subject: "Invoice #2041 Paid",
      body: "Thank you for paying your monthly subscription.",
    };

    expect(evaluateInboundRule({ match_field: "from", match_operator: "ends_with", match_value: "@stripe.com" }, msg)).toBe(true);
    expect(evaluateInboundRule({ match_field: "to", match_operator: "equals", match_value: "finance@baobabstack.co.zw" }, msg)).toBe(true);
    expect(evaluateInboundRule({ match_field: "subject", match_operator: "contains", match_value: "invoice" }, msg)).toBe(true);
    expect(evaluateInboundRule({ match_field: "subject", match_operator: "regex", match_value: "#[0-9]{4}" }, msg)).toBe(true);
    expect(evaluateInboundRule({ match_field: "body", match_operator: "contains", match_value: "subscription" }, msg)).toBe(true);
    expect(evaluateInboundRule({ match_field: "from", match_operator: "equals", match_value: "nobody@example.com" }, msg)).toBe(false);
  });

  test("applyInboundRulesToMessage applies labels, folder, assignee, increments hits, and respects SSRF guard", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    const origFetch = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;

    try {
      mockQuery.mockImplementation(async (sql: string) => {
        if (sql.includes("FROM inbound_rules")) {
          return {
            rows: [
              {
                id: "rule-1",
                match_field: "subject",
                match_operator: "contains",
                match_value: "invoice",
                action_label: "billing",
                action_folder: "archived",
                action_assign_to: "Finance@BaobabStack.co.zw",
                action_forward_to: "cfo@baobabstack.co.zw",
                action_webhook_url: "https://hooks.example.com/billing",
              },
            ],
          };
        }
        return { rows: [] };
      });

      const res = await applyInboundRulesToMessage({
        userId: "user-1",
        inboxId: "inb-1",
        inboxAddress: "support@baobabstack.co.zw",
        domainName: "baobabstack.co.zw",
        domainStatus: "verified",
        messageId: "msg-1",
        from: "vendor@stripe.com",
        to: ["support@baobabstack.co.zw"],
        subject: "Invoice #991",
        text: "Amount due: $15",
        html: null,
        isAutoMail: false,
      });

      expect(res.matchedRuleIds).toEqual(["rule-1"]);
      expect(res.labels).toEqual(["billing"]);
      expect(res.folder).toBe("archived");
      expect(res.assignedTo).toBe("finance@baobabstack.co.zw");

      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("UPDATE inbound_messages"),
        [["billing"], "archived", "finance@baobabstack.co.zw", "msg-1", "user-1"]
      );
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("hits_count"),
        [["rule-1"], "user-1"]
      );
      expect(mockSendEmail).toHaveBeenCalledTimes(1);
      // Let microtask webhook dispatch run
      await new Promise((r) => setTimeout(r, 15));
      expect(mockAssertSafePublicUrl).toHaveBeenCalledWith("https://hooks.example.com/billing");
      expect(fetchMock).toHaveBeenCalledWith(
        "https://hooks.example.com/billing",
        expect.objectContaining({ method: "POST", redirect: "error" })
      );
    } finally {
      global.fetch = origFetch;
    }
  });
});
