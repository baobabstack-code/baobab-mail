import { query, type InboundRule } from "./database";
import { sendEmail } from "./ses";
import { assertSafePublicUrl } from "./ssrf";

const MAX_REGEX_LEN = 120;

/**
 * Guards against catastrophic backtracking (ReDoS) on user-supplied regex patterns.
 * Rejects patterns longer than 120 chars, invalid syntax, and nested quantifiers.
 */
export function isSafeRegexPattern(pattern: string): boolean {
  if (!pattern || typeof pattern !== "string" || pattern.length > MAX_REGEX_LEN) {
    return false;
  }
  // Reject common nested quantifier patterns like (a+)+, (.*)*, (\w+)+, (a|aa)+
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(pattern)) {
    return false;
  }
  if (/(\+|\*|\?|\})\s*(\+|\*|\{)/.test(pattern)) {
    return false;
  }
  try {
    new RegExp(pattern, "i");
    return true;
  } catch {
    return false;
  }
}

export interface EvaluatableInboundMessage {
  from: string;
  to: string[];
  subject: string;
  body: string;
}

export function evaluateInboundRule(
  rule: Pick<InboundRule, "match_field" | "match_operator" | "match_value">,
  msg: EvaluatableInboundMessage
): boolean {
  const needle = String(rule.match_value || "").trim();
  if (!needle) return false;

  const candidates =
    rule.match_field === "from"
      ? [msg.from]
      : rule.match_field === "to"
        ? msg.to
        : rule.match_field === "body"
          ? [msg.body]
          : [msg.subject];

  const needleLower = needle.toLowerCase();

  for (const raw of candidates) {
    const val = String(raw || "");
    const valLower = val.toLowerCase();
    switch (rule.match_operator) {
      case "equals":
        if (valLower === needleLower) return true;
        break;
      case "ends_with":
        if (valLower.endsWith(needleLower)) return true;
        break;
      case "regex":
        if (isSafeRegexPattern(needle)) {
          try {
            if (new RegExp(needle, "i").test(val)) return true;
          } catch {
            return false;
          }
        }
        break;
      case "contains":
      default:
        if (valLower.includes(needleLower)) return true;
        break;
    }
  }
  return false;
}

export interface ApplyInboundRulesParams {
  userId: string;
  inboxId: string;
  inboxAddress: string;
  inboxDisplayName?: string;
  domainName: string;
  domainStatus: string;
  sesConfigurationSet?: string | null;
  messageId: string;
  from: string;
  to: string[];
  subject: string;
  text: string | null;
  html: string | null;
  isAutoMail: boolean;
}

export interface ApplyInboundRulesResult {
  matchedRuleIds: string[];
  labels: string[];
  assignedTo: string | null;
  folder: "inbox" | "archived" | "trash";
}

/**
 * Evaluates enabled routing rules for a newly delivered inbound message,
 * applies labels/folder/assignment updates, increments rule hit counts,
 * and triggers optional forward or SSRF-guarded webhook actions.
 */
export async function applyInboundRulesToMessage(
  params: ApplyInboundRulesParams
): Promise<ApplyInboundRulesResult> {
  const rulesRes = await query(
    `SELECT *
       FROM inbound_rules
      WHERE user_id = $1
        AND enabled = TRUE
        AND (inbox_id IS NULL OR inbox_id = $2)
      ORDER BY priority ASC, created_at ASC`,
    [params.userId, params.inboxId]
  );

  const rules = rulesRes.rows as InboundRule[];
  const result: ApplyInboundRulesResult = {
    matchedRuleIds: [],
    labels: [],
    assignedTo: null,
    folder: "inbox",
  };
  if (rules.length === 0) return result;

  const evalMsg: EvaluatableInboundMessage = {
    from: params.from,
    to: params.to,
    subject: params.subject,
    body: `${params.text || ""}\n${params.html ? params.html.replace(/<[^>]+>/g, " ") : ""}`,
  };

  const labelSet = new Set<string>();
  const forwards: string[] = [];
  const webhooks: string[] = [];

  for (const rule of rules) {
    if (!evaluateInboundRule(rule, evalMsg)) continue;
    result.matchedRuleIds.push(rule.id);

    if (rule.action_label && rule.action_label.trim()) {
      labelSet.add(rule.action_label.trim().slice(0, 64));
    }
    if (
      rule.action_folder === "archived" ||
      rule.action_folder === "trash" ||
      rule.action_folder === "inbox"
    ) {
      result.folder = rule.action_folder;
    }
    if (rule.action_assign_to && rule.action_assign_to.trim()) {
      result.assignedTo = rule.action_assign_to.trim().toLowerCase();
    }
    if (rule.action_forward_to && rule.action_forward_to.trim()) {
      forwards.push(rule.action_forward_to.trim());
    }
    if (rule.action_webhook_url && rule.action_webhook_url.trim()) {
      webhooks.push(rule.action_webhook_url.trim());
    }
  }

  result.labels = Array.from(labelSet).slice(0, 10);
  if (result.matchedRuleIds.length === 0) return result;

  await query(
    `UPDATE inbound_messages
        SET labels = $1::text[],
            folder = $2,
            assigned_to = COALESCE($3, assigned_to),
            assigned_at = CASE WHEN $3 IS NOT NULL THEN NOW() ELSE assigned_at END
      WHERE id = $4 AND user_id = $5`,
    [result.labels, result.folder, result.assignedTo, params.messageId, params.userId]
  );

  await query(
    `UPDATE inbound_rules
        SET hits_count = COALESCE(hits_count, 0) + 1,
            last_hit_at = NOW(),
            updated_at = NOW()
      WHERE id = ANY($1::uuid[]) AND user_id = $2`,
    [result.matchedRuleIds, params.userId]
  );

  // Best-effort rule forwarding (never forward auto-submitted mail to prevent loops)
  if (!params.isAutoMail && params.domainStatus === "verified" && forwards.length > 0) {
    const fromAddr = params.inboxAddress.startsWith("*@")
      ? `inbox@${params.domainName}`
      : params.inboxAddress;
    for (const target of forwards) {
      void sendEmail({
        from: `${params.inboxDisplayName || params.domainName} <${fromAddr}>`,
        to: [target],
        replyTo: [params.from],
        subject: `Fwd: ${params.subject}`,
        text: `Routed from ${params.inboxAddress} (sender: ${params.from}):\n\n${params.text || ""}`,
        html: params.html
          ? `<p style="font-size:12px;color:#666;">Routed from <strong>${params.inboxAddress}</strong> (sender: ${params.from})</p><hr/>${params.html}`
          : undefined,
        configurationSet: params.sesConfigurationSet || undefined,
        headers: { "Auto-Submitted": "auto-forwarded" },
      }).catch((err) => console.error("[InboundRules] Forward failed:", err));
    }
  }

  // Best-effort SSRF-guarded rule webhooks (Slack/Zapier/custom)
  for (const rawUrl of webhooks) {
    void (async () => {
      try {
        const safeUrl = await assertSafePublicUrl(rawUrl);
        await fetch(safeUrl.toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "baobabmail-inbound-rules/1.0",
          },
          body: JSON.stringify({
            event: "inbound.rule_matched",
            message_id: params.messageId,
            inbox: params.inboxAddress,
            from: params.from,
            to: params.to,
            subject: params.subject,
            labels: result.labels,
            assigned_to: result.assignedTo,
            folder: result.folder,
            snippet: (params.text || "").slice(0, 240),
            timestamp: new Date().toISOString(),
          }),
          redirect: "error",
          signal: AbortSignal.timeout(8000),
        });
      } catch (err) {
        console.warn("[InboundRules] Webhook dispatch skipped/failed:", err);
      }
    })();
  }

  return result;
}
