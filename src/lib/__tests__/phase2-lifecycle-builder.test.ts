const mockQuery = jest.fn();
const mockSendEmail = jest.fn();
const mockFindSuppressedRecipients = jest.fn();
const mockAssertCanSendEmails = jest.fn();
const mockDispatchOutboundWebhooks = jest.fn();
const mockAssertSafePublicUrl = jest.fn();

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

jest.mock("../ssrf", () => ({
  assertSafePublicUrl: (...args: unknown[]) => mockAssertSafePublicUrl(...args),
}));

import { processDueAutomationEnrollments, recordContactEventAndTrigger } from "../automations";
import {
  applyAudienceSunsetPolicies,
  classifyEngagementTier,
  computeEngagementScore,
} from "../engagement";
import {
  DEFAULT_BUILDER_BLOCKS,
  applyBrandProfileToTheme,
  compileBlocksToEmailHtml,
} from "../email-builder";
import { BaobabMail } from "../../../packages/baobabmail/src/index";

describe("Phase 2 Lifecycle, Engagement, Visual Builder & SDK v1.1.0", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSendEmail.mockResolvedValue("msg-p2-1");
    mockFindSuppressedRecipients.mockResolvedValue([]);
    mockAssertCanSendEmails.mockResolvedValue(undefined);
    mockDispatchOutboundWebhooks.mockResolvedValue(undefined);
    mockAssertSafePublicUrl.mockImplementation(async (url: string) => new URL(url));
  });

  test("goal/exit-on-event exits active enrollments and counts goal_conversions", async () => {
    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes("INSERT INTO contact_events")) return { rows: [{ id: "evt-goal" }] };
      if (sql.includes("FROM contacts c")) return { rows: [] };
      if (sql.includes("exited_reason = 'goal_converted'")) {
        return { rows: [{ automation_id: "auto-trial" }] };
      }
      if (sql.includes("goal_converted_count")) return { rows: [] };
      if (sql.includes("FROM automations") && sql.includes("trigger_type = 'event'")) {
        return { rows: [] };
      }
      return { rows: [] };
    });

    const res = await recordContactEventAndTrigger("user-1", {
      email: "upgraded@acme.dev",
      event_name: "subscription.upgraded",
    });

    expect(res.goal_conversions).toBe(1);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("goal_converted_count"),
      [1, "auto-trial"]
    );
  });

  test("call_webhook step sends payload safely and fails on SSRF rejection", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    const origFetch = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;

    try {
      mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
        if (sql.includes("FROM automation_enrollments ae")) {
          return {
            rows: [
              {
                id: "enr-wh",
                user_id: "user-1",
                automation_id: "auto-wh",
                email: "alice@acme.dev",
                context_data: { first_name: "Alice" },
                current_step_order: 0,
              },
            ],
          };
        }
        if (sql.includes("SELECT * FROM automations WHERE id")) {
          return { rows: [{ id: params[0], from_email: "hi@baobabmail.dev", audience_id: null }] };
        }
        if (sql.includes("FROM automation_steps")) {
          return {
            rows: [
              {
                id: "st-wh",
                step_order: 0,
                step_type: "call_webhook",
                config: {
                  url: "https://hooks.example.com/signup",
                  method: "POST",
                  body_template: '{"user":"{{email}}","name":"{{first_name}}"}',
                },
              },
            ],
          };
        }
        return { rows: [] };
      });

      const okStats = await processDueAutomationEnrollments("user-1");
      expect(okStats.completed).toBe(1);
      expect(okStats.failed).toBe(0);
      expect(fetchMock).toHaveBeenCalledWith(
        "https://hooks.example.com/signup",
        expect.objectContaining({
          method: "POST",
          body: '{"user":"alice@acme.dev","name":"Alice"}',
          redirect: "error",
        })
      );

      // Now simulate SSRF guard blocking metadata IP
      mockAssertSafePublicUrl.mockRejectedValueOnce(new Error("Blocked private host"));
      const failStats = await processDueAutomationEnrollments("user-1");
      expect(failStats.failed).toBe(1);
    } finally {
      global.fetch = origFetch;
    }
  });

  test("ab_split step sends Variant A or B and records ab_variant in email_logs", async () => {
    const insertParams: unknown[][] = [];
    mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes("INSERT INTO email_logs")) insertParams.push(params);
      if (sql.includes("FROM automation_enrollments ae")) {
        return {
          rows: [
            {
              id: "enr-ab",
              user_id: "user-1",
              automation_id: "auto-ab",
              email: "split@acme.dev",
              context_data: { first_name: "Tino" },
              current_step_order: 0,
            },
          ],
        };
      }
      if (sql.includes("SELECT * FROM automations WHERE id")) {
        return { rows: [{ id: "auto-ab", from_email: "hi@baobabmail.dev", audience_id: null }] };
      }
      if (sql.includes("FROM automation_steps")) {
        return {
          rows: [
            {
              id: "st-ab",
              step_order: 0,
              step_type: "ab_split",
              config: {
                split_percent: 50,
                variant_a_subject: "Subject A {{first_name}}",
                variant_a_html: "<p>A</p>",
                variant_b_subject: "Subject B {{first_name}}",
                variant_b_html: "<p>B</p>",
              },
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
    expect(stats.emails_sent).toBe(1);
    expect(stats.completed).toBe(1);
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    const chosenSubject = mockSendEmail.mock.calls[0][0].subject;
    expect(["Subject A Tino", "Subject B Tino"]).toContain(chosenSubject);
    expect(["A", "B"]).toContain(insertParams[0]?.[10]);
  });

  test("engagement scoring, tier classification, and automated sunset policies", async () => {
    const now = new Date("2026-12-26T12:00:00Z");

    expect(computeEngagementScore({ emailsSent: 0, opens: 0, clicks: 0, now })).toBe(50);
    expect(classifyEngagementTier({ emailsSent: 0, opens: 0, clicks: 0, now })).toBe("new");

    const highScore = computeEngagementScore({
      emailsSent: 5,
      opens: 5,
      clicks: 3,
      lastEngagedAt: new Date("2026-12-25T12:00:00Z"),
      now,
    });
    expect(highScore).toBeGreaterThanOrEqual(80);
    expect(
      classifyEngagementTier({
        emailsSent: 5,
        opens: 5,
        clicks: 3,
        score: highScore,
        lastEngagedAt: new Date("2026-12-25T12:00:00Z"),
        now,
      })
    ).toBe("engaged");

    const lowScore = computeEngagementScore({ emailsSent: 8, opens: 0, clicks: 0, now });
    expect(lowScore).toBeLessThan(30);
    expect(classifyEngagementTier({ emailsSent: 8, opens: 0, clicks: 0, score: lowScore, now })).toBe(
      "inactive"
    );

    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM audiences") && sql.includes("sunset_enabled = TRUE")) {
        return {
          rows: [
            {
              id: "aud-1",
              user_id: "user-1",
              sunset_after_days: 90,
              sunset_min_sends: 3,
              sunset_action: "unsubscribe",
            },
          ],
        };
      }
      if (sql.includes("UPDATE contacts")) {
        return { rows: [{ id: "c-1" }, { id: "c-2" }] };
      }
      return { rows: [] };
    });

    const sunset = await applyAudienceSunsetPolicies("user-1");
    expect(sunset).toEqual({ audiences_checked: 1, contacts_sunset: 2, unsubscribed: 2 });
  });

  test("visual email builder compiles responsive HTML preserving merge tags and syncs Brand Kit", () => {
    const synced = applyBrandProfileToTheme({
      primaryColor: "#1d4ed8",
      theme: "dark",
      brandName: "Acme Co",
      logoUrl: "https://acme.co/logo.png",
    });
    expect(synced.theme.accentColor).toBe("#1d4ed8");
    expect(synced.theme.backgroundColor).toBe("#09090b");
    expect(synced.brandName).toBe("Acme Co");

    const html = compileBlocksToEmailHtml(DEFAULT_BUILDER_BLOCKS, synced.theme);
    expect(html).toContain("max-width:600px");
    expect(html).toContain("#1d4ed8");
    expect(html).toContain("{{first_name}}");
    expect(html).toContain("{{unsubscribe_url}}");
  });

  test("Node SDK v1.1.0 calls events.track, automations.list, and segments.create", async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    const fakeFetch = jest.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method || "GET" });
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true }),
      };
    });

    const client = new BaobabMail("bm_test_key", {
      baseUrl: "https://baobabmail.dev/api",
      fetch: fakeFetch as unknown as typeof fetch,
    });

    await client.events.track({ email: "a@b.com", event_name: "user.signed_up" });
    await client.automations.list();
    await client.segments.create({
      audience_id: "aud-1",
      name: "Engaged",
      rules: [{ field: "engagement_tier", operator: "equals", value: "engaged" }],
    });
    await client.analytics.lifecycle();

    expect(calls).toEqual([
      { url: "https://baobabmail.dev/api/events", method: "POST" },
      { url: "https://baobabmail.dev/api/automations", method: "GET" },
      { url: "https://baobabmail.dev/api/segments", method: "POST" },
      { url: "https://baobabmail.dev/api/analytics/lifecycle", method: "GET" },
    ]);
  });
});
