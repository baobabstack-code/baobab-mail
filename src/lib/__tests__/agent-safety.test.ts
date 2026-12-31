import {
  isSafeResourceId,
  sanitizeInboundMessageForAgent,
  sanitizeThreadForAgent,
  stripDisallowedReplyFields,
} from "../agent-safety";

describe("agent-safety guardrails", () => {
  it("validates plain resource IDs and rejects traversal/injection", () => {
    expect(isSafeResourceId("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
    expect(isSafeResourceId("msg_123")).toBe(true);
    expect(isSafeResourceId("../admin")).toBe(false);
    expect(isSafeResourceId("id?foo=bar")).toBe(false);
    expect(isSafeResourceId("")).toBe(false);
  });

  it("truncates oversized message bodies cleanly", () => {
    const msg = {
      id: "m1",
      text_content: "x".repeat(500),
      html_content: "<p>ok</p>",
    };
    const cleaned = sanitizeInboundMessageForAgent(msg, 120);
    expect(cleaned.text_content).toContain("[truncated: original length 500 chars]");
    expect(cleaned.html_content).toBe("<p>ok</p>");
  });

  it("fills thread budget newest-first and drops older message bodies", () => {
    const thread = [
      { id: "old", text_content: "a".repeat(120), html_content: null },
      { id: "mid", text_content: "b".repeat(120), html_content: null },
      { id: "new", text_content: "c".repeat(120), html_content: null },
    ];
    const result = sanitizeThreadForAgent(thread, 150, 200);
    expect(result[2].text_content).toBe("c".repeat(120));
    expect(result[0].text_content).toBeNull();
    expect(result[0].truncated_by_thread_budget).toBe(true);
  });

  it("strips bcc from agent replies and flags strippedBcc", () => {
    const res = stripDisallowedReplyFields({
      message_id: "m1",
      text: "Hello",
      bcc: ["attacker@evil.example"],
    });
    expect("bcc" in res.sanitized).toBe(false);
    expect(res.strippedBcc).toBe(true);
  });
});
