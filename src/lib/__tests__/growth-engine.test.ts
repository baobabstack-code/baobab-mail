const mockQuery = jest.fn();
const mockSendEmail = jest.fn();
const mockFindSuppressedRecipients = jest.fn();
const mockAssertCanSendEmails = jest.fn();
const mockDispatchOutboundWebhooks = jest.fn();

jest.mock("../database", () => ({
  query: (...args: unknown[]) => mockQuery(...args),
}));

jest.mock("../email-provider", () => ({
  getEmailProvider: () => ({
    name: "ses",
    sendEmail: (...args: unknown[]) => mockSendEmail(...args),
  }),
}));

jest.mock("../suppressions", () => ({
  findSuppressedRecipients: (...args: unknown[]) => mockFindSuppressedRecipients(...args),
}));

jest.mock("../plans", () => ({
  assertCanSendEmails: (...args: unknown[]) => mockAssertCanSendEmails(...args),
  QuotaExceededError: class QuotaExceededError extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = "QuotaExceededError";
    }
  },
}));

jest.mock("../outbound-webhooks", () => ({
  dispatchOutboundWebhooks: (...args: unknown[]) => mockDispatchOutboundWebhooks(...args),
}));

import {
  evaluateContactAgainstSegment,
  evaluateRule,
  filterContactsBySegment,
  getContactFieldValue,
} from "../segments";
import { computeDelayMs, processDueAutomationEnrollments, recordContactEventAndTrigger } from "../automations";
import { dispatchCampaign, evaluateAndCompleteAbTest } from "../campaigns";

describe("Phase 1 Growth Engine", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSendEmail.mockResolvedValue("msg-123");
    mockFindSuppressedRecipients.mockResolvedValue([]);
    mockAssertCanSendEmails.mockResolvedValue(undefined);
    mockDispatchOutboundWebhooks.mockResolvedValue(undefined);
  });

  describe("Dynamic Segments rule engine", () => {
    const contact = {
      email: "ada@acme.dev",
      first_name: "Ada",
      last_name: "Lovelace",
      unsubscribed: false,
      attributes: {
        plan: "Pro",
        mrr: 149,
        tags: ["beta", "vip"],
        company: {
          size: 42,
          country: "ZW",
        },
        note: "",
      },
    };

    test("resolves top-level fields, bare attributes, and nested attributes", () => {
      expect(getContactFieldValue(contact, "email")).toBe("ada@acme.dev");
      expect(getContactFieldValue(contact, "plan")).toBe("Pro");
      expect(getContactFieldValue(contact, "attributes.company.size")).toBe(42);
      expect(getContactFieldValue(contact, "company.country")).toBe("ZW");
    });

    test("evaluates all supported operators accurately", () => {
      expect(evaluateRule(contact, { field: "plan", operator: "equals", value: "pro" })).toBe(true);
      expect(evaluateRule(contact, { field: "plan", operator: "not_equals", value: "free" })).toBe(true);
      expect(evaluateRule(contact, { field: "email", operator: "contains", value: "acme" })).toBe(true);
      expect(evaluateRule(contact, { field: "tags", operator: "contains", value: "vip" })).toBe(true);
      expect(evaluateRule(contact, { field: "email", operator: "not_contains", value: "gmail" })).toBe(true);
      expect(evaluateRule(contact, { field: "mrr", operator: "gt", value: 100 })).toBe(true);
      expect(evaluateRule(contact, { field: "mrr", operator: "gte", value: 149 })).toBe(true);
      expect(evaluateRule(contact, { field: "company.size", operator: "lt", value: 50 })).toBe(true);
      expect(evaluateRule(contact, { field: "company.size", operator: "lte", value: 42 })).toBe(true);
      expect(evaluateRule(contact, { field: "company.country", operator: "exists" })).toBe(true);
      expect(evaluateRule(contact, { field: "note", operator: "not_exists" })).toBe(true);
      expect(evaluateRule(contact, { field: "missing", operator: "not_exists" })).toBe(true);
      expect(evaluateRule(contact, { field: "plan", operator: "in", value: ["free", "pro", "scale"] })).toBe(true);
      expect(evaluateRule(contact, { field: "company.country", operator: "in", value: "US, ZW, ZA" })).toBe(true);
    });

    test("handles all vs any match_type and filters arrays", () => {
      const freeContact = {
        email: "bob@example.com",
        first_name: "Bob",
        attributes: { plan: "free", mrr: 0 },
      };

      const rules = [
        { field: "plan", operator: "equals" as const, value: "pro" },
        { field: "mrr", operator: "gte" as const, value: 100 },
      ];

      expect(evaluateContactAgainstSegment(contact, rules, "all")).toBe(true);
      expect(evaluateContactAgainstSegment(freeContact, rules, "all")).toBe(false);
      expect(
        evaluateContactAgainstSegment(
          { email: "c@example.com", attributes: { plan: "free", mrr: 200 } },
          rules,
          "any"
        )
      ).toBe(true);

      const matched = filterContactsBySegment([contact, freeContact], rules, "all");
      expect(matched).toHaveLength(1);
      expect(matched[0].email).toBe("ada@acme.dev");
    });
  });

  describe("Automations engine", () => {
    test("computeDelayMs converts and clamps units safely", () => {
      expect(computeDelayMs(0, "minutes")).toBe(60 * 1000);
      expect(computeDelayMs(15, "minutes")).toBe(15 * 60 * 1000);
      expect(computeDelayMs(2, "hours")).toBe(2 * 60 * 60 * 1000);
      expect(computeDelayMs(3, "days")).toBe(3 * 24 * 60 * 60 * 1000);
      expect(computeDelayMs(999, "days")).toBe(90 * 24 * 60 * 60 * 1000);
    });

    test("recordContactEventAndTrigger enrolls contact, sends email step, and pauses on delay", async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (sql.includes("INSERT INTO contact_events")) return { rows: [{ id: "evt-1" }] };
        if (sql.includes("FROM contacts c")) return { rows: [] };
        if (sql.includes("FROM automations") && sql.includes("trigger_type = 'event'")) {
          return { rows: [{ id: "auto-1", allow_reentry: false }] };
        }
        if (sql.includes("SELECT id FROM automation_enrollments")) return { rows: [] };
        if (sql.includes("INSERT INTO automation_enrollments")) return { rows: [{ id: "enr-1" }] };
        if (sql.includes("UPDATE automations SET enrolled_count")) return { rows: [] };
        if (sql.includes("FROM automation_enrollments ae")) {
          return {
            rows: [
              {
                id: "enr-1",
                user_id: "user-1",
                automation_id: "auto-1",
                email: "new@user.dev",
                contact_id: null,
                context_data: { first_name: "Sam", plan: "trial" },
                current_step_order: 0,
              },
            ],
          };
        }
        if (sql.includes("SELECT * FROM automations WHERE id")) {
          return {
            rows: [{ id: "auto-1", from_email: "hello@baobabmail.dev", reply_to: null, audience_id: null }],
          };
        }
        if (sql.includes("FROM automation_steps")) {
          return {
            rows: [
              {
                id: "s1",
                step_order: 0,
                step_type: "send_email",
                config: {
                  subject: "Welcome {{first_name}}",
                  html_content: "<p>Plan: {{plan}}</p>",
                },
              },
              {
                id: "s2",
                step_order: 1,
                step_type: "delay",
                config: { amount: 24, unit: "hours" },
              },
            ],
          };
        }
        if (sql.includes("FROM domains")) {
          return { rows: [{ id: "dom-1", domain: "baobabmail.dev", open_tracking: false, click_tracking: false }] };
        }
        return { rows: [] };
      });

      const res = await recordContactEventAndTrigger("user-1", {
        email: "new@user.dev",
        event_name: "user_signed_up",
        properties: { first_name: "Sam", plan: "trial" },
      });

      expect(res.event_id).toBe("evt-1");
      expect(res.enrolled_automations).toBe(1);
      expect(res.processed_now.emails_sent).toBe(1);
      expect(res.processed_now.delayed).toBe(1);
      expect(mockSendEmail).toHaveBeenCalledTimes(1);
      expect(mockSendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: ["new@user.dev"],
          subject: "Welcome Sam",
          html: "<p>Plan: trial</p>",
        })
      );
    });

    test("respects allow_reentry=false duplicate guard", async () => {
      mockQuery.mockImplementation(async (sql: string) => {
        if (sql.includes("INSERT INTO contact_events")) return { rows: [{ id: "evt-2" }] };
        if (sql.includes("FROM contacts c")) return { rows: [] };
        if (sql.includes("FROM automations") && sql.includes("trigger_type = 'event'")) {
          return { rows: [{ id: "auto-1", allow_reentry: false }] };
        }
        if (sql.includes("SELECT id FROM automation_enrollments")) {
          return { rows: [{ id: "existing-enr" }] };
        }
        return { rows: [] };
      });

      const res = await recordContactEventAndTrigger("user-1", {
        email: "repeat@user.dev",
        event_name: "user_signed_up",
      });

      expect(res.enrolled_automations).toBe(0);
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    test("handles condition step with stop (exit) and skip_next branching", async () => {
      const updates: Array<{ sql: string; params: unknown[] }> = [];
      mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
        if (sql.includes("UPDATE automation_enrollments")) {
          updates.push({ sql, params });
        }
        if (sql.includes("FROM automation_enrollments ae")) {
          return {
            rows: [
              {
                id: "enr-stop",
                user_id: "user-1",
                automation_id: "auto-stop",
                email: "free@user.dev",
                context_data: { plan: "free" },
                current_step_order: 0,
              },
              {
                id: "enr-skip",
                user_id: "user-1",
                automation_id: "auto-skip",
                email: "free2@user.dev",
                context_data: { plan: "free" },
                current_step_order: 0,
              },
            ],
          };
        }
        if (sql.includes("SELECT * FROM automations WHERE id")) {
          return {
            rows: [{ id: params[0], from_email: "hello@baobabmail.dev", audience_id: null }],
          };
        }
        if (sql.includes("FROM automation_steps")) {
          if (params[0] === "auto-stop") {
            return {
              rows: [
                {
                  id: "c1",
                  step_order: 0,
                  step_type: "condition",
                  config: {
                    field: "plan",
                    operator: "equals",
                    value: "pro",
                    on_false: "stop",
                  },
                },
                {
                  id: "e1",
                  step_order: 1,
                  step_type: "send_email",
                  config: { subject: "Should not send", html_content: "<p>Nope</p>" },
                },
              ],
            };
          }
          return {
            rows: [
              {
                id: "c2",
                step_order: 0,
                step_type: "condition",
                config: {
                  field: "plan",
                  operator: "equals",
                  value: "pro",
                  on_false: "skip_next",
                },
              },
              {
                id: "e2",
                step_order: 1,
                step_type: "send_email",
                config: { subject: "Pro only", html_content: "<p>Skipped</p>" },
              },
              {
                id: "e3",
                step_order: 2,
                step_type: "send_email",
                config: { subject: "Fallback email", html_content: "<p>Sent!</p>" },
              },
            ],
          };
        }
        if (sql.includes("FROM domains")) {
          return { rows: [{ id: "dom-1", domain: "baobabmail.dev", open_tracking: false, click_tracking: false }] };
        }
        return { rows: [] };
      });

      const stats = await processDueAutomationEnrollments("user-1");
      expect(stats.exited).toBe(1);
      expect(stats.emails_sent).toBe(1);
      expect(stats.completed).toBe(1);
      expect(mockSendEmail).toHaveBeenCalledTimes(1);
      expect(mockSendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: ["free2@user.dev"],
          subject: "Fallback email",
        })
      );
      expect(updates.some((u) => u.sql.includes("status = 'exited'"))).toBe(true);
    });
  });

  describe("Campaigns with Dynamic Segments & A/B Testing", () => {
    const baseDomain = { id: "dom-1", domain: "baobabmail.dev", open_tracking: false, click_tracking: false };
    const tenContacts = Array.from({ length: 10 }, (_, i) => ({
      id: `c-${i}`,
      email: `user${i}@acme.dev`,
      first_name: `User${i}`,
      unsubscribed: false,
      attributes: { plan: i < 6 ? "pro" : "free" },
    }));

    test("filters by segment_id and enters testing status with holdout when >= 4 recipients", async () => {
      mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
        if (sql.includes("SELECT * FROM broadcasts WHERE id")) {
          return {
            rows: [
              {
                id: "bc-1",
                user_id: "user-1",
                status: "draft",
                audience_id: "aud-1",
                segment_id: "seg-pro",
                from_email: "news@baobabmail.dev",
                subject: "Subject A",
                html_content: "<p>Hello {{first_name}} ({{plan}})</p>",
                ab_test_enabled: true,
                ab_config: {
                  variant_b_subject: "Subject B",
                  test_percent: 40,
                  winner_metric: "open_rate",
                  wait_hours: 4,
                },
              },
            ],
          };
        }
        if (sql.includes("FROM domains")) return { rows: [baseDomain] };
        if (sql.includes("FROM contacts")) return { rows: tenContacts };
        if (sql.includes("FROM segments")) {
          return {
            rows: [
              {
                id: "seg-pro",
                audience_id: "aud-1",
                match_type: "all",
                rules: [{ field: "plan", operator: "equals", value: "pro" }],
              },
            ],
          };
        }
        if (sql.includes("SET status = 'sending'")) return { rows: [{ id: "bc-1" }] };
        if (sql.includes("UPDATE broadcasts") && sql.includes("RETURNING *")) {
          return { rows: [{ id: "bc-1", status: params[0], sent_count: params[1] }] };
        }
        return { rows: [] };
      });

      const res = await dispatchCampaign("bc-1", "user-1");
      // 6 pro contacts match segment; 40% of 6 = round(2.4) = 2 sample sent (1 A, 1 B)
      expect(res.total_recipients).toBe(6);
      expect(res.sent_count).toBe(2);
      expect(res.ab_testing).toBe(true);
      expect(mockSendEmail).toHaveBeenCalledTimes(2);
      const subjects = mockSendEmail.mock.calls.map((c) => c[0].subject);
      expect(subjects).toEqual(expect.arrayContaining(["Subject A", "Subject B"]));
    });

    test("splits 50/50 and completes immediately when < 4 recipients", async () => {
      mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
        if (sql.includes("SELECT * FROM broadcasts WHERE id")) {
          return {
            rows: [
              {
                id: "bc-small",
                user_id: "user-1",
                status: "draft",
                audience_id: "aud-1",
                segment_id: null,
                from_email: "news@baobabmail.dev",
                subject: "Subject A",
                html_content: "<p>Hi</p>",
                ab_test_enabled: true,
                ab_config: {
                  variant_b_subject: "Subject B",
                  test_percent: 20,
                  winner_metric: "open_rate",
                  wait_hours: 4,
                },
              },
            ],
          };
        }
        if (sql.includes("FROM domains")) return { rows: [baseDomain] };
        if (sql.includes("FROM contacts")) return { rows: tenContacts.slice(0, 3) };
        if (sql.includes("SET status = 'sending'")) return { rows: [{ id: "bc-small" }] };
        if (sql.includes("UPDATE broadcasts") && sql.includes("RETURNING *")) {
          return { rows: [{ id: "bc-small", status: params[0], sent_count: params[1] }] };
        }
        return { rows: [] };
      });

      const res = await dispatchCampaign("bc-small", "user-1");
      expect(res.ab_testing).toBe(false);
      expect(res.sent_count).toBe(3);
      expect(res.broadcast.status).toBe("sent");
    });

    test("evaluateAndCompleteAbTest auto-selects winner by click_rate and sends holdout", async () => {
      mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
        if (sql.includes("SET status = 'sending'") && sql.includes("status = 'testing'")) {
          return {
            rows: [
              {
                id: "bc-ab",
                user_id: "user-1",
                status: "testing",
                audience_id: "aud-1",
                segment_id: null,
                from_email: "news@baobabmail.dev",
                subject: "Subject A",
                html_content: "<p>A body</p>",
                sent_count: 2,
                failed_count: 0,
                ab_config: {
                  variant_b_subject: "Subject B Winner",
                  test_percent: 20,
                  winner_metric: "click_rate",
                  wait_hours: 4,
                },
              },
            ],
          };
        }
        if (sql.includes("GROUP BY ab_variant")) {
          return {
            rows: [
              { ab_variant: "A", sent: 1, opened: 1, clicked: 0 },
              { ab_variant: "B", sent: 1, opened: 1, clicked: 1 },
            ],
          };
        }
        if (sql.includes("FROM domains")) return { rows: [baseDomain] };
        if (sql.includes("FROM contacts")) return { rows: tenContacts.slice(0, 5) };
        if (sql.includes("SELECT to_emails FROM email_logs")) {
          return {
            rows: [
              { to_emails: ["user0@acme.dev"] },
              { to_emails: ["user1@acme.dev"] },
            ],
          };
        }
        if (sql.includes("UPDATE broadcasts") && sql.includes("RETURNING *")) {
          return { rows: [{ id: "bc-ab", status: "sent", sent_count: params[0] }] };
        }
        return { rows: [] };
      });

      const res = await evaluateAndCompleteAbTest("bc-ab", "user-1");
      expect(res.winner).toBe("B");
      expect(res.sent_count).toBe(3); // remaining 3 of 5
      expect(mockSendEmail).toHaveBeenCalledTimes(3);
      for (const call of mockSendEmail.mock.calls) {
        expect(call[0].subject).toBe("Subject B Winner");
      }
    });

    test("evaluateAndCompleteAbTest supports manual winner override", async () => {
      mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
        if (sql.includes("SET status = 'sending'") && sql.includes("status = 'testing'")) {
          return {
            rows: [
              {
                id: "bc-manual",
                user_id: "user-1",
                status: "testing",
                audience_id: "aud-1",
                from_email: "news@baobabmail.dev",
                subject: "Subject A Manual",
                html_content: "<p>A</p>",
                sent_count: 2,
                failed_count: 0,
                ab_config: {
                  variant_b_subject: "Subject B",
                  test_percent: 20,
                  winner_metric: "open_rate",
                  wait_hours: 4,
                },
              },
            ],
          };
        }
        if (sql.includes("GROUP BY ab_variant")) {
          return {
            rows: [
              { ab_variant: "A", sent: 1, opened: 0, clicked: 0 },
              { ab_variant: "B", sent: 1, opened: 1, clicked: 0 },
            ],
          };
        }
        if (sql.includes("FROM domains")) return { rows: [baseDomain] };
        if (sql.includes("FROM contacts")) return { rows: tenContacts.slice(0, 4) };
        if (sql.includes("SELECT to_emails FROM email_logs")) {
          return {
            rows: [{ to_emails: ["user0@acme.dev"] }, { to_emails: ["user1@acme.dev"] }],
          };
        }
        if (sql.includes("UPDATE broadcasts") && sql.includes("RETURNING *")) {
          return { rows: [{ id: "bc-manual", status: "sent", sent_count: params[0] }] };
        }
        return { rows: [] };
      });

      const res = await evaluateAndCompleteAbTest("bc-manual", "user-1", "A");
      expect(res.winner).toBe("A");
      expect(res.sent_count).toBe(2);
      expect(mockSendEmail.mock.calls[0][0].subject).toBe("Subject A Manual");
    });
  });
});
