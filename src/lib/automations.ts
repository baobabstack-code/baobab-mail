import crypto from "crypto";
import { query, type AutomationStep, type SegmentRule } from "./database";
import { getEmailProvider } from "./email-provider";
import { parseAddress } from "./email-provider/brevo";
import { renderTemplateString } from "./template-engine";
import { dispatchOutboundWebhooks } from "./outbound-webhooks";
import { findSuppressedRecipients } from "./suppressions";
import { assertCanSendEmails } from "./plans";
import { buildListUnsubscribeHeaders, buildUnsubscribeUrl } from "./unsubscribe";
import { injectEmailTracking } from "./email-tracking";
import { evaluateContactAgainstSegment } from "./segments";
import { assertSafePublicUrl } from "./ssrf";
import { recordContactEmailSent } from "./engagement";
import { site } from "@/config/site";

const MIN_DELAY_MS = 60 * 1000; // 1 minute
const MAX_DELAY_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

export function computeDelayMs(
  amount: number,
  unit: "minutes" | "hours" | "days" = "hours"
): number {
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 1;
  const multiplier =
    unit === "minutes"
      ? 60 * 1000
      : unit === "days"
        ? 24 * 60 * 60 * 1000
        : 60 * 60 * 1000;
  return Math.min(MAX_DELAY_MS, Math.max(MIN_DELAY_MS, Math.round(safeAmount * multiplier)));
}

function parseJsonObj(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

function flattenVars(
  email: string,
  contextData: Record<string, unknown>,
  unsubscribeUrl: string
): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(contextData)) {
    if (v === null || v === undefined) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      vars[k] = String(v);
    }
  }
  vars.email = email;
  if (vars.first_name) vars.FIRST_NAME = vars.first_name;
  if (vars.last_name) vars.LAST_NAME = vars.last_name;
  vars.unsubscribe_url = unsubscribeUrl;
  return vars;
}

export interface TrackEventInput {
  email: string;
  event_name: string;
  properties?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
  audience_id?: string | null;
}

export interface TrackEventResult {
  event_id: string;
  enrolled_automations: number;
  enrollment_ids: string[];
  goal_conversions: number;
  processed_now: {
    processed: number;
    emails_sent: number;
    delayed: number;
    completed: number;
    exited: number;
    failed: number;
  };
}

/**
 * Enrolls a contact into a single automation (respecting `allow_reentry`) and
 * returns the new enrollment ID if created, or `null` if skipped.
 */
export async function enrollContactInAutomation(params: {
  userId: string;
  automation: {
    id: string;
    allow_reentry: boolean;
  };
  email: string;
  contactId?: string | null;
  contextData: Record<string, unknown>;
  ignoreReentryGuard?: boolean;
}): Promise<string | null> {
  const { userId, automation, email, contactId, contextData, ignoreReentryGuard } = params;
  const cleanEmail = email.trim().toLowerCase();

  if (!ignoreReentryGuard && !automation.allow_reentry) {
    const existing = await query(
      "SELECT id FROM automation_enrollments WHERE automation_id = $1 AND LOWER(email) = $2 LIMIT 1",
      [automation.id, cleanEmail]
    );
    if (existing.rows.length > 0) return null;
  }

  const ins = await query(
    `INSERT INTO automation_enrollments (
       user_id, automation_id, email, contact_id, context_data,
       current_step_order, status, next_run_at
     ) VALUES ($1, $2, $3, $4, $5::jsonb, 0, 'active', NOW())
     RETURNING id`,
    [userId, automation.id, cleanEmail, contactId || null, JSON.stringify(contextData)]
  );

  await query(
    "UPDATE automations SET enrolled_count = enrolled_count + 1, updated_at = NOW() WHERE id = $1",
    [automation.id]
  );

  return String(ins.rows[0].id);
}

/**
 * Records a behavioral event (`POST /api/events`), optionally merges custom
 * attributes into matching contacts, enrolls the contact into matching active
 * automations, and immediately runs zero-delay first steps.
 */
export async function recordContactEventAndTrigger(
  userId: string,
  input: TrackEventInput
): Promise<TrackEventResult> {
  const email = input.email.trim().toLowerCase();
  const eventName = input.event_name.trim();
  const properties = input.properties && typeof input.properties === "object" ? input.properties : {};
  const attributes = input.attributes && typeof input.attributes === "object" ? input.attributes : {};

  const eventRes = await query(
    `INSERT INTO contact_events (user_id, email, event_name, properties)
     VALUES ($1, $2, $3, $4::jsonb)
     RETURNING id`,
    [userId, email, eventName, JSON.stringify(properties)]
  );
  const eventId = String(eventRes.rows[0].id);

  let contactId: string | null = null;
  let mergedContactAttrs: Record<string, unknown> = {};

  if (input.audience_id) {
    const ownedAud = await query(
      "SELECT id FROM audiences WHERE id = $1 AND user_id = $2 LIMIT 1",
      [input.audience_id, userId]
    );
    if (ownedAud.rows.length > 0) {
      const upserted = await query(
        `INSERT INTO contacts (audience_id, email, first_name, last_name, attributes)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (audience_id, email)
         DO UPDATE SET
           attributes = COALESCE(contacts.attributes, '{}'::jsonb) || EXCLUDED.attributes
         RETURNING id, first_name, last_name, attributes`,
        [
          input.audience_id,
          email,
          typeof attributes.first_name === "string" ? attributes.first_name : null,
          typeof attributes.last_name === "string" ? attributes.last_name : null,
          JSON.stringify(attributes),
        ]
      );
      if (upserted.rows[0]) {
        contactId = String(upserted.rows[0].id);
        mergedContactAttrs = {
          ...(upserted.rows[0].first_name ? { first_name: upserted.rows[0].first_name } : {}),
          ...(upserted.rows[0].last_name ? { last_name: upserted.rows[0].last_name } : {}),
          ...parseJsonObj(upserted.rows[0].attributes),
        };
      }
    }
  } else if (Object.keys(attributes).length > 0) {
    const upd = await query(
      `UPDATE contacts c
          SET attributes = COALESCE(c.attributes, '{}'::jsonb) || $1::jsonb
         FROM audiences a
        WHERE c.audience_id = a.id
          AND a.user_id = $2
          AND LOWER(c.email) = $3
        RETURNING c.id, c.first_name, c.last_name, c.attributes`,
      [JSON.stringify(attributes), userId, email]
    );
    if (upd.rows[0]) {
      contactId = String(upd.rows[0].id);
      mergedContactAttrs = {
        ...(upd.rows[0].first_name ? { first_name: upd.rows[0].first_name } : {}),
        ...(upd.rows[0].last_name ? { last_name: upd.rows[0].last_name } : {}),
        ...parseJsonObj(upd.rows[0].attributes),
      };
    }
  } else {
    const found = await query(
      `SELECT c.id, c.first_name, c.last_name, c.attributes
         FROM contacts c
         JOIN audiences a ON a.id = c.audience_id
        WHERE a.user_id = $1 AND LOWER(c.email) = $2
        ORDER BY c.created_at DESC
        LIMIT 1`,
      [userId, email]
    );
    if (found.rows[0]) {
      contactId = String(found.rows[0].id);
      mergedContactAttrs = {
        ...(found.rows[0].first_name ? { first_name: found.rows[0].first_name } : {}),
        ...(found.rows[0].last_name ? { last_name: found.rows[0].last_name } : {}),
        ...parseJsonObj(found.rows[0].attributes),
      };
    }
  }

  // Check if this event satisfies the goal/exit event for any active enrollments
  const exitedRes = await query(
    `UPDATE automation_enrollments ae
        SET status = 'exited',
            exited_reason = 'goal_converted',
            converted_at = NOW(),
            updated_at = NOW()
       FROM automations a
      WHERE ae.automation_id = a.id
        AND ae.user_id = $1
        AND ae.status = 'active'
        AND LOWER(ae.email) = $2
        AND a.exit_event IS NOT NULL
        AND LOWER(a.exit_event) = LOWER($3)
      RETURNING ae.automation_id`,
    [userId, email, eventName]
  );

  const goalConversions = exitedRes.rows.length;
  if (goalConversions > 0) {
    const countsByAuto = new Map<string, number>();
    for (const r of exitedRes.rows as Array<{ automation_id: string }>) {
      const aid = String(r.automation_id);
      countsByAuto.set(aid, (countsByAuto.get(aid) || 0) + 1);
    }
    for (const [aid, count] of countsByAuto.entries()) {
      await query(
        "UPDATE automations SET goal_converted_count = COALESCE(goal_converted_count, 0) + $1, updated_at = NOW() WHERE id = $2",
        [count, aid]
      );
    }
  }

  const autosRes = await query(
    `SELECT id, allow_reentry
       FROM automations
      WHERE user_id = $1
        AND status = 'active'
        AND trigger_type = 'event'
        AND LOWER(trigger_event) = LOWER($2)`,
    [userId, eventName]
  );

  const contextData: Record<string, unknown> = {
    ...mergedContactAttrs,
    ...attributes,
    ...properties,
    event_name: eventName,
  };

  const enrollmentIds: string[] = [];
  for (const auto of autosRes.rows as Array<{ id: string; allow_reentry: boolean }>) {
    const eid = await enrollContactInAutomation({
      userId,
      automation: auto,
      email,
      contactId,
      contextData,
    });
    if (eid) enrollmentIds.push(eid);
  }

  const processedNow =
    enrollmentIds.length > 0
      ? await processDueAutomationEnrollments(userId, enrollmentIds)
      : { processed: 0, emails_sent: 0, delayed: 0, completed: 0, exited: 0, failed: 0 };

  return {
    event_id: eventId,
    enrolled_automations: enrollmentIds.length,
    enrollment_ids: enrollmentIds,
    goal_conversions: goalConversions,
    processed_now: processedNow,
  };
}

/** Triggers active `contact_created` automations when a contact is added to an audience. */
export async function triggerContactCreatedAutomations(
  userId: string,
  contact: {
    id?: string;
    audience_id: string;
    email: string;
    first_name?: string | null;
    last_name?: string | null;
    attributes?: Record<string, unknown>;
  }
): Promise<number> {
  const autosRes = await query(
    `SELECT id, allow_reentry
       FROM automations
      WHERE user_id = $1
        AND status = 'active'
        AND trigger_type = 'contact_created'
        AND (audience_id IS NULL OR audience_id = $2)`,
    [userId, contact.audience_id]
  );
  if (autosRes.rows.length === 0) return 0;

  const contextData: Record<string, unknown> = {
    ...(contact.attributes || {}),
    ...(contact.first_name ? { first_name: contact.first_name } : {}),
    ...(contact.last_name ? { last_name: contact.last_name } : {}),
    email: contact.email,
  };

  const enrollmentIds: string[] = [];
  for (const auto of autosRes.rows as Array<{ id: string; allow_reentry: boolean }>) {
    const eid = await enrollContactInAutomation({
      userId,
      automation: auto,
      email: contact.email,
      contactId: contact.id || null,
      contextData,
    });
    if (eid) enrollmentIds.push(eid);
  }

  if (enrollmentIds.length > 0) {
    await processDueAutomationEnrollments(userId, enrollmentIds);
  }
  return enrollmentIds.length;
}

/**
 * Claims and executes due automation enrollments (`status = 'active' AND next_run_at <= NOW()`).
 * Safe to run concurrently across overlapping cron invocations via `FOR UPDATE SKIP LOCKED`.
 */
export async function processDueAutomationEnrollments(
  scopeUserId?: string,
  onlyIds?: string[]
): Promise<{
  processed: number;
  emails_sent: number;
  delayed: number;
  completed: number;
  exited: number;
  failed: number;
}> {
  const params: unknown[] = [];
  const clauses: string[] = ["ae.status = 'active'", "ae.next_run_at <= NOW()"];

  if (scopeUserId) {
    params.push(scopeUserId);
    clauses.push(`ae.user_id = $${params.length}`);
  }
  if (onlyIds && onlyIds.length > 0) {
    params.push(onlyIds);
    clauses.push(`ae.id = ANY($${params.length}::uuid[])`);
  }

  const dueRes = await query(
    `SELECT ae.*
       FROM automation_enrollments ae
      WHERE ${clauses.join(" AND ")}
      ORDER BY ae.next_run_at ASC
      LIMIT 50
      FOR UPDATE SKIP LOCKED`,
    params
  );

  const stats = {
    processed: dueRes.rows.length,
    emails_sent: 0,
    delayed: 0,
    completed: 0,
    exited: 0,
    failed: 0,
  };

  if (dueRes.rows.length === 0) return stats;

  const provider = getEmailProvider();
  const trackingBase = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");

  for (const enrollment of dueRes.rows as Array<Record<string, unknown>>) {
    const enrollmentId = String(enrollment.id);
    const userId = String(enrollment.user_id);
    const automationId = String(enrollment.automation_id);
    const email = String(enrollment.email);
    const contextData = parseJsonObj(enrollment.context_data);

    try {
      const autoRes = await query("SELECT * FROM automations WHERE id = $1 LIMIT 1", [automationId]);
      if (autoRes.rows.length === 0) {
        await query(
          "UPDATE automation_enrollments SET status = 'exited', last_error = 'Automation deleted', updated_at = NOW() WHERE id = $1",
          [enrollmentId]
        );
        stats.exited++;
        continue;
      }
      const automation = autoRes.rows[0] as Record<string, unknown>;

      const stepsRes = await query(
        `SELECT * FROM automation_steps
          WHERE automation_id = $1
          ORDER BY step_order ASC`,
        [automationId]
      );
      const steps = (stepsRes.rows as Array<AutomationStep & { config: unknown }>).map((s) => ({
        ...s,
        config: parseJsonObj(s.config),
      }));

      let cursorOrder = Number(enrollment.current_step_order || 0);
      let halted = false;

      // Guard against infinite loops (max 25 steps evaluated per enrollment per pass)
      for (let guard = 0; guard < 25; guard++) {
        const nextStep = steps.find((s) => s.step_order >= cursorOrder);
        if (!nextStep) {
          await query(
            "UPDATE automation_enrollments SET status = 'completed', current_step_order = $1, updated_at = NOW() WHERE id = $2",
            [cursorOrder, enrollmentId]
          );
          await query(
            "UPDATE automations SET completed_count = completed_count + 1, updated_at = NOW() WHERE id = $1",
            [automationId]
          );
          stats.completed++;
          halted = true;
          break;
        }

        if (nextStep.step_type === "delay") {
          const amount = Number(nextStep.config.amount ?? 1);
          const unitRaw = String(nextStep.config.unit ?? "hours");
          const unit = unitRaw === "minutes" || unitRaw === "days" ? unitRaw : "hours";
          const delayMs = computeDelayMs(amount, unit);
          const nextRunAt = new Date(Date.now() + delayMs).toISOString();

          await query(
            `UPDATE automation_enrollments
                SET current_step_order = $1,
                    next_run_at = $2,
                    updated_at = NOW()
              WHERE id = $3`,
            [nextStep.step_order + 1, nextRunAt, enrollmentId]
          );
          stats.delayed++;
          halted = true;
          break;
        }

        if (nextStep.step_type === "condition") {
          const rules = Array.isArray(nextStep.config.rules)
            ? (nextStep.config.rules as SegmentRule[])
            : nextStep.config.field
              ? [
                  {
                    field: String(nextStep.config.field),
                    operator: String(nextStep.config.operator || "equals") as SegmentRule["operator"],
                    value: nextStep.config.value as string | number | boolean | string[] | undefined,
                  },
                ]
              : [];
          const matchType = nextStep.config.match_type === "any" ? "any" : "all";
          const evalTarget = { ...contextData, email, attributes: contextData };
          const passed = evaluateContactAgainstSegment(evalTarget, rules, matchType);

          if (passed) {
            cursorOrder = nextStep.step_order + 1;
            continue;
          }

          if (nextStep.config.on_false === "skip_next") {
            cursorOrder = nextStep.step_order + 2;
            continue;
          }

          await query(
            `UPDATE automation_enrollments
                SET status = 'exited',
                    current_step_order = $1,
                    last_error = 'Condition evaluated false',
                    updated_at = NOW()
              WHERE id = $2`,
            [nextStep.step_order, enrollmentId]
          );
          stats.exited++;
          halted = true;
          break;
        }

        if (nextStep.step_type === "send_email") {
          const suppressed = await findSuppressedRecipients(userId, [email]);
          if (suppressed.length > 0) {
            await query(
              `UPDATE automation_enrollments
                  SET status = 'exited', last_error = 'Recipient is suppressed', updated_at = NOW()
                WHERE id = $1`,
              [enrollmentId]
            );
            stats.exited++;
            halted = true;
            break;
          }

          const fromEmail = String(nextStep.config.from_email || automation.from_email || "").trim();
          if (!fromEmail) {
            throw new Error("Automation step is missing a From email address");
          }
          const fromDomain = parseAddress(fromEmail).email.split("@")[1]?.toLowerCase();
          const domRes = await query(
            "SELECT * FROM domains WHERE user_id = $1 AND LOWER(domain) = $2 AND status = 'verified' LIMIT 1",
            [userId, fromDomain]
          );
          if (domRes.rows.length === 0) {
            throw new Error(`Sending domain "${fromDomain}" is not verified`);
          }
          const domain = domRes.rows[0] as Record<string, unknown>;

          await assertCanSendEmails(userId, 1);

          const unsubPayload = {
            u: userId,
            e: email,
            a: automation.audience_id ? String(automation.audience_id) : undefined,
            c: enrollment.contact_id ? String(enrollment.contact_id) : undefined,
          };
          const unsubscribeUrl = buildUnsubscribeUrl(unsubPayload);
          const unsubHeaders = buildListUnsubscribeHeaders(unsubPayload);
          const vars = flattenVars(email, contextData, unsubscribeUrl);

          const subjectTemplate = String(nextStep.config.subject || "(no subject)");
          const htmlTemplate = typeof nextStep.config.html_content === "string" ? nextStep.config.html_content : "";
          const textTemplate = typeof nextStep.config.text_content === "string" ? nextStep.config.text_content : "";

          const renderedSubject = renderTemplateString(subjectTemplate, vars);
          const renderedHtml = htmlTemplate
            ? renderTemplateString(htmlTemplate, vars, { escape: true })
            : undefined;
          const renderedText = textTemplate ? renderTemplateString(textTemplate, vars) : undefined;

          const emailLogId = crypto.randomUUID();
          const trackedHtml =
            renderedHtml && (domain.open_tracking || domain.click_tracking)
              ? injectEmailTracking(renderedHtml, emailLogId, trackingBase, {
                  openTracking: Boolean(domain.open_tracking),
                  clickTracking: Boolean(domain.click_tracking),
                })
              : renderedHtml;

          const messageId = await provider.sendEmail({
            from: fromEmail,
            to: [email],
            replyTo: automation.reply_to ? [String(automation.reply_to)] : undefined,
            subject: renderedSubject,
            html: trackedHtml,
            text: renderedText,
            headers: unsubHeaders,
            configurationSet: (domain.ses_configuration_set as string) || undefined,
          });

          await query(
            `INSERT INTO email_logs (
               id, domain_id, from_email, to_emails, subject, html_content, text_content,
               status, last_event, message_id, ses_message_id, provider, automation_id
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,'sent','sent',$8,$9,$10,$11)`,
            [
              emailLogId,
              domain.id,
              fromEmail,
              JSON.stringify([email]),
              renderedSubject,
              renderedHtml ?? null,
              renderedText ?? null,
              messageId,
              provider.name === "ses" ? messageId : null,
              provider.name,
              automationId,
            ]
          );

          dispatchOutboundWebhooks(userId, "email.sent", {
            email_id: emailLogId,
            automation_id: automationId,
            from: fromEmail,
            to: [email],
            subject: renderedSubject,
          }).catch(() => {});

          void recordContactEmailSent(userId, [email]).catch(() => {});

          stats.emails_sent++;
          cursorOrder = nextStep.step_order + 1;
          await query(
            "UPDATE automation_enrollments SET current_step_order = $1, updated_at = NOW() WHERE id = $2",
            [cursorOrder, enrollmentId]
          );
          continue;
        }

        if (nextStep.step_type === "call_webhook") {
          const rawUrl = String(nextStep.config.url || "").trim();
          if (!rawUrl) {
            throw new Error("call_webhook step is missing a target URL");
          }
          const safeUrl = await assertSafePublicUrl(rawUrl);
          const method = nextStep.config.method === "PUT" ? "PUT" : "POST";

          const unsubPayload = {
            u: userId,
            e: email,
            a: automation.audience_id ? String(automation.audience_id) : undefined,
            c: enrollment.contact_id ? String(enrollment.contact_id) : undefined,
          };
          const vars = flattenVars(email, contextData, buildUnsubscribeUrl(unsubPayload));

          const bodyTemplate =
            typeof nextStep.config.body_template === "string" && nextStep.config.body_template.trim()
              ? nextStep.config.body_template
              : "";
          const payloadText = bodyTemplate
            ? renderTemplateString(bodyTemplate, vars)
            : JSON.stringify({
                event: "automation.webhook",
                automation_id: automationId,
                enrollment_id: enrollmentId,
                email,
                data: contextData,
                timestamp: new Date().toISOString(),
              });

          const customHeaders: Record<string, string> = {
            "Content-Type": "application/json",
            "User-Agent": "baobabmail-automations/1.1",
          };
          if (nextStep.config.headers && typeof nextStep.config.headers === "object") {
            for (const [hk, hv] of Object.entries(nextStep.config.headers as Record<string, unknown>)) {
              if (typeof hv === "string" && hk.trim()) {
                customHeaders[hk.trim()] = renderTemplateString(hv, vars);
              }
            }
          }

          const resp = await fetch(safeUrl.toString(), {
            method,
            headers: customHeaders,
            body: payloadText,
            redirect: "error",
            signal: AbortSignal.timeout(8000),
          });
          if (!resp.ok) {
            throw new Error(`Webhook returned HTTP ${resp.status}`);
          }

          cursorOrder = nextStep.step_order + 1;
          await query(
            "UPDATE automation_enrollments SET current_step_order = $1, updated_at = NOW() WHERE id = $2",
            [cursorOrder, enrollmentId]
          );
          continue;
        }

        if (nextStep.step_type === "ab_split") {
          const suppressed = await findSuppressedRecipients(userId, [email]);
          if (suppressed.length > 0) {
            await query(
              `UPDATE automation_enrollments
                  SET status = 'exited', exited_reason = 'suppressed', last_error = 'Recipient is suppressed', updated_at = NOW()
                WHERE id = $1`,
              [enrollmentId]
            );
            stats.exited++;
            halted = true;
            break;
          }

          const fromEmail = String(nextStep.config.from_email || automation.from_email || "").trim();
          if (!fromEmail) {
            throw new Error("ab_split step is missing a From email address");
          }
          const fromDomain = parseAddress(fromEmail).email.split("@")[1]?.toLowerCase();
          const domRes = await query(
            "SELECT * FROM domains WHERE user_id = $1 AND LOWER(domain) = $2 AND status = 'verified' LIMIT 1",
            [userId, fromDomain]
          );
          if (domRes.rows.length === 0) {
            throw new Error(`Sending domain "${fromDomain}" is not verified`);
          }
          const domain = domRes.rows[0] as Record<string, unknown>;

          await assertCanSendEmails(userId, 1);

          const rawSplit = Number(nextStep.config.split_percent ?? 50);
          const splitPercent = Number.isFinite(rawSplit) ? Math.min(90, Math.max(10, Math.round(rawSplit))) : 50;
          const variant: "A" | "B" = crypto.randomInt(0, 100) < splitPercent ? "A" : "B";

          const unsubPayload = {
            u: userId,
            e: email,
            a: automation.audience_id ? String(automation.audience_id) : undefined,
            c: enrollment.contact_id ? String(enrollment.contact_id) : undefined,
          };
          const unsubscribeUrl = buildUnsubscribeUrl(unsubPayload);
          const unsubHeaders = buildListUnsubscribeHeaders(unsubPayload);
          const vars = flattenVars(email, { ...contextData, ab_variant: variant }, unsubscribeUrl);

          const subjectTemplate =
            variant === "A"
              ? String(nextStep.config.variant_a_subject || "(no subject)")
              : String(nextStep.config.variant_b_subject || nextStep.config.variant_a_subject || "(no subject)");
          const htmlTemplate =
            variant === "A"
              ? typeof nextStep.config.variant_a_html === "string"
                ? nextStep.config.variant_a_html
                : ""
              : typeof nextStep.config.variant_b_html === "string" && nextStep.config.variant_b_html
                ? nextStep.config.variant_b_html
                : typeof nextStep.config.variant_a_html === "string"
                  ? nextStep.config.variant_a_html
                  : "";

          const renderedSubject = renderTemplateString(subjectTemplate, vars);
          const renderedHtml = htmlTemplate
            ? renderTemplateString(htmlTemplate, vars, { escape: true })
            : undefined;

          const emailLogId = crypto.randomUUID();
          const trackedHtml =
            renderedHtml && (domain.open_tracking || domain.click_tracking)
              ? injectEmailTracking(renderedHtml, emailLogId, trackingBase, {
                  openTracking: Boolean(domain.open_tracking),
                  clickTracking: Boolean(domain.click_tracking),
                })
              : renderedHtml;

          const messageId = await provider.sendEmail({
            from: fromEmail,
            to: [email],
            replyTo: automation.reply_to ? [String(automation.reply_to)] : undefined,
            subject: renderedSubject,
            html: trackedHtml,
            headers: unsubHeaders,
            configurationSet: (domain.ses_configuration_set as string) || undefined,
          });

          await query(
            `INSERT INTO email_logs (
               id, domain_id, from_email, to_emails, subject, html_content,
               status, last_event, message_id, ses_message_id, provider, automation_id, ab_variant
             ) VALUES ($1,$2,$3,$4,$5,$6,'sent','sent',$7,$8,$9,$10,$11)`,
            [
              emailLogId,
              domain.id,
              fromEmail,
              JSON.stringify([email]),
              renderedSubject,
              renderedHtml ?? null,
              messageId,
              provider.name === "ses" ? messageId : null,
              provider.name,
              automationId,
              variant,
            ]
          );

          contextData.ab_variant = variant;
          void recordContactEmailSent(userId, [email]).catch(() => {});

          dispatchOutboundWebhooks(userId, "email.sent", {
            email_id: emailLogId,
            automation_id: automationId,
            ab_variant: variant,
            from: fromEmail,
            to: [email],
            subject: renderedSubject,
          }).catch(() => {});

          stats.emails_sent++;
          cursorOrder = nextStep.step_order + 1;
          await query(
            `UPDATE automation_enrollments
                SET current_step_order = $1,
                    context_data = $2::jsonb,
                    updated_at = NOW()
              WHERE id = $3`,
            [cursorOrder, JSON.stringify(contextData), enrollmentId]
          );
          continue;
        }

        cursorOrder = nextStep.step_order + 1;
      }

      if (!halted) {
        await query(
          "UPDATE automation_enrollments SET current_step_order = $1, updated_at = NOW() WHERE id = $2",
          [cursorOrder, enrollmentId]
        );
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      await query(
        "UPDATE automation_enrollments SET status = 'failed', last_error = $1, updated_at = NOW() WHERE id = $2",
        [reason.slice(0, 500), enrollmentId]
      );
      stats.failed++;
    }
  }

  return stats;
}
