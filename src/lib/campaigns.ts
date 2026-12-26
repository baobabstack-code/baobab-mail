import crypto from "crypto";
import { query, type BroadcastAbConfig } from "./database";
import { getEmailProvider } from "./email-provider";
import { parseAddress } from "./email-provider/brevo";
import { renderTemplateString } from "./template-engine";
import { dispatchOutboundWebhooks } from "./outbound-webhooks";
import { findSuppressedRecipients } from "./suppressions";
import { assertCanSendEmails, QuotaExceededError } from "./plans";
import { buildListUnsubscribeHeaders, buildUnsubscribeUrl } from "./unsubscribe";
import { injectEmailTracking } from "./email-tracking";
import { filterContactsBySegment, loadSegmentForUser } from "./segments";
import { recordContactEmailSent } from "./engagement";
import { site } from "@/config/site";

export class CampaignDispatchError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface CampaignDispatchResult {
  broadcast: Record<string, unknown>;
  sent_count: number;
  failed_count: number;
  total_recipients: number;
  ab_testing?: boolean;
}

export interface AbVariantStats {
  sent: number;
  opened: number;
  clicked: number;
  openRate: number;
  clickRate: number;
}

export interface BroadcastAbStats {
  variantA: AbVariantStats;
  variantB: AbVariantStats;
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

function parseAbConfig(raw: unknown): BroadcastAbConfig | null {
  const obj = parseJsonObj(raw);
  if (typeof obj.variant_b_subject !== "string" || !obj.variant_b_subject.trim()) {
    return null;
  }
  return {
    variant_b_subject: obj.variant_b_subject.trim(),
    variant_b_html_content: typeof obj.variant_b_html_content === "string" ? obj.variant_b_html_content : null,
    variant_b_text_content: typeof obj.variant_b_text_content === "string" ? obj.variant_b_text_content : null,
    test_percent: Math.min(50, Math.max(10, Number(obj.test_percent) || 20)),
    winner_metric: obj.winner_metric === "click_rate" ? "click_rate" : "open_rate",
    wait_hours: Math.min(72, Math.max(1, Number(obj.wait_hours) || 4)),
    phase: obj.phase === "testing" || obj.phase === "completed" ? obj.phase : "draft",
    sample_size: typeof obj.sample_size === "number" ? obj.sample_size : undefined,
    test_sent_at: typeof obj.test_sent_at === "string" ? obj.test_sent_at : null,
    winner_variant: obj.winner_variant === "A" || obj.winner_variant === "B" ? obj.winner_variant : null,
    winner_selected_at: typeof obj.winner_selected_at === "string" ? obj.winner_selected_at : null,
  };
}

function buildContactTemplateVars(
  contact: Record<string, unknown>,
  unsubscribeUrl: string
): Record<string, string> {
  const vars: Record<string, string> = {};
  const attrs = parseJsonObj(contact.attributes);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      vars[k] = String(v);
    }
  }
  vars.email = String(contact.email || "");
  vars.first_name = String(contact.first_name || "");
  vars.last_name = String(contact.last_name || "");
  vars.FIRST_NAME = String(contact.first_name || "");
  vars.LAST_NAME = String(contact.last_name || "");
  vars.unsubscribe_url = unsubscribeUrl;
  return vars;
}

function shuffleWithCrypto<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function sendBroadcastEmailToContact(params: {
  userId: string;
  broadcastId: string;
  audienceId: string;
  fromEmail: string;
  replyTo?: string | null;
  domain: Record<string, unknown>;
  contact: Record<string, unknown>;
  subject: string;
  htmlContent?: string | null;
  textContent?: string | null;
  abVariant: "A" | "B" | null;
  provider: ReturnType<typeof getEmailProvider>;
  trackingBase: string;
}): Promise<boolean> {
  const {
    userId,
    broadcastId,
    audienceId,
    fromEmail,
    replyTo,
    domain,
    contact,
    subject,
    htmlContent,
    textContent,
    abVariant,
    provider,
    trackingBase,
  } = params;

  const email = String(contact.email);
  const unsubPayload = {
    u: userId,
    e: email,
    a: audienceId,
    c: String(contact.id || ""),
  };
  const unsubscribeUrl = buildUnsubscribeUrl(unsubPayload);
  const unsubHeaders = buildListUnsubscribeHeaders(unsubPayload);
  const vars = buildContactTemplateVars(contact, unsubscribeUrl);

  const renderedSubject = renderTemplateString(subject, vars);
  const renderedHtml = htmlContent
    ? renderTemplateString(htmlContent, vars, { escape: true })
    : undefined;
  const renderedText = textContent
    ? renderTemplateString(textContent, vars)
    : undefined;

  const emailLogId = crypto.randomUUID();
  const trackedHtml =
    renderedHtml && (domain.open_tracking || domain.click_tracking)
      ? injectEmailTracking(renderedHtml, emailLogId, trackingBase, {
          openTracking: Boolean(domain.open_tracking),
          clickTracking: Boolean(domain.click_tracking),
        })
      : renderedHtml;

  try {
    const messageId = await provider.sendEmail({
      from: fromEmail,
      to: [email],
      replyTo: replyTo ? [replyTo] : undefined,
      subject: renderedSubject,
      html: trackedHtml,
      text: renderedText,
      headers: unsubHeaders,
      configurationSet: (domain.ses_configuration_set as string) || undefined,
    });

    await query(
      `INSERT INTO email_logs (
        id, domain_id, from_email, to_emails, subject, html_content, text_content,
        status, last_event, message_id, ses_message_id, provider, broadcast_id, ab_variant
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,'sent','sent',$8,$9,$10,$11,$12)`,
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
        broadcastId,
        abVariant,
      ]
    );
    void recordContactEmailSent(userId, [email]).catch(() => {});
    return true;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    await query(
      `INSERT INTO email_logs (
        domain_id, from_email, to_emails, subject, html_content, text_content,
        status, last_event, provider, error_message, broadcast_id, ab_variant
      ) VALUES ($1,$2,$3,$4,$5,$6,'failed','failed',$7,$8,$9,$10)`,
      [
        domain.id,
        fromEmail,
        JSON.stringify([email]),
        renderedSubject,
        renderedHtml ?? null,
        renderedText ?? null,
        provider.name,
        reason,
        broadcastId,
        abVariant,
      ]
    );
    return false;
  }
}

async function resolveRecipients(
  userId: string,
  audienceId: string,
  segmentId?: string | null
): Promise<Array<Record<string, unknown>>> {
  const contactsRes = await query(
    "SELECT * FROM contacts WHERE audience_id = $1 AND unsubscribed = FALSE",
    [audienceId]
  );
  let candidates = contactsRes.rows as Array<Record<string, unknown>>;

  if (segmentId) {
    const segment = await loadSegmentForUser(segmentId, userId);
    if (!segment) {
      throw new CampaignDispatchError("Selected segment was not found", 404);
    }
    if (segment.audience_id !== audienceId) {
      throw new CampaignDispatchError("Selected segment does not belong to the campaign audience", 400);
    }
    candidates = filterContactsBySegment(candidates, segment.rules, segment.match_type);
  }

  const suppressed = new Set(
    await findSuppressedRecipients(
      userId,
      candidates.map((c) => String(c.email))
    )
  );
  return candidates.filter((c) => !suppressed.has(String(c.email).toLowerCase()));
}

/** Computes live open/click performance per A/B variant for a broadcast. */
export async function getBroadcastAbStats(broadcastId: string): Promise<BroadcastAbStats> {
  const res = await query(
    `SELECT ab_variant,
            COUNT(*)::int AS sent,
            COUNT(*) FILTER (WHERE opened_at IS NOT NULL OR last_event IN ('open', 'click'))::int AS opened,
            COUNT(*) FILTER (WHERE clicked_at IS NOT NULL OR last_event = 'click')::int AS clicked
       FROM email_logs
      WHERE broadcast_id = $1
        AND ab_variant IN ('A', 'B')
        AND status <> 'failed'
      GROUP BY ab_variant`,
    [broadcastId]
  );

  const build = (variant: "A" | "B"): AbVariantStats => {
    const row = (res.rows as Array<{ ab_variant: string; sent: number; opened: number; clicked: number }>).find(
      (r) => r.ab_variant === variant
    );
    const sent = row?.sent || 0;
    const opened = row?.opened || 0;
    const clicked = row?.clicked || 0;
    return {
      sent,
      opened,
      clicked,
      openRate: sent > 0 ? Number(((opened / sent) * 100).toFixed(2)) : 0,
      clickRate: sent > 0 ? Number(((clicked / sent) * 100).toFixed(2)) : 0,
    };
  };

  return {
    variantA: build("A"),
    variantB: build("B"),
  };
}

/**
 * Shared campaign / broadcast dispatcher used by:
 *  - POST /api/broadcasts/[id]/send (immediate launch)
 *  - GET /api/cron/process-scheduled (automated scheduled campaign launches)
 * Supports optional dynamic segment filtering and A/B subject/HTML split testing.
 */
export async function dispatchCampaign(
  id: string,
  userId: string
): Promise<CampaignDispatchResult> {
  const bRes = await query("SELECT * FROM broadcasts WHERE id = $1 AND user_id = $2", [id, userId]);
  if (bRes.rows.length === 0) {
    throw new CampaignDispatchError("Campaign not found", 404);
  }
  const broadcast = bRes.rows[0] as Record<string, unknown>;
  if (broadcast.status === "sent" || broadcast.status === "sending" || broadcast.status === "testing") {
    throw new CampaignDispatchError("Campaign has already been sent or is currently testing", 400);
  }
  if (!broadcast.audience_id) {
    throw new CampaignDispatchError("Please select an audience before sending", 400);
  }
  if (!broadcast.from_email || !broadcast.subject || (!broadcast.html_content && !broadcast.text_content)) {
    throw new CampaignDispatchError("From address, subject, and content are required to send", 400);
  }

  const fromEmail = String(broadcast.from_email);
  const fromDomain = parseAddress(fromEmail).email.split("@")[1]?.toLowerCase();
  const domRes = await query(
    "SELECT * FROM domains WHERE user_id = $1 AND LOWER(domain) = $2 AND status = 'verified' LIMIT 1",
    [userId, fromDomain]
  );
  if (domRes.rows.length === 0) {
    throw new CampaignDispatchError(
      `Sending domain "${fromDomain}" must be added and verified before sending a campaign.`,
      400
    );
  }
  const domain = domRes.rows[0] as Record<string, unknown>;

  const recipients = await resolveRecipients(
    userId,
    String(broadcast.audience_id),
    broadcast.segment_id ? String(broadcast.segment_id) : null
  );
  if (recipients.length === 0) {
    throw new CampaignDispatchError(
      "This audience or segment has no active unsuppressed contacts to send to.",
      400
    );
  }

  try {
    await assertCanSendEmails(userId, recipients.length);
  } catch (qErr) {
    if (qErr instanceof QuotaExceededError) {
      throw new CampaignDispatchError(qErr.message, 429);
    }
    throw qErr;
  }

  // Atomically claim campaign so concurrent cron + manual clicks cannot double-send
  const claim = await query(
    `UPDATE broadcasts
        SET status = 'sending', domain_id = $1, total_recipients = $2
      WHERE id = $3 AND status IN ('draft', 'scheduled')
    RETURNING id`,
    [domain.id, recipients.length, id]
  );
  if (claim.rows.length === 0) {
    throw new CampaignDispatchError("Campaign is already sending or sent", 400);
  }

  const provider = getEmailProvider();
  const trackingBase = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
  const abConfig = broadcast.ab_test_enabled ? parseAbConfig(broadcast.ab_config) : null;

  let sentCount = 0;
  let failedCount = 0;

  if (abConfig) {
    const shuffled = shuffleWithCrypto(recipients);
    const shouldHoldout = shuffled.length >= 4;
    const sampleSize = shouldHoldout
      ? Math.max(2, Math.min(shuffled.length - 1, Math.round(shuffled.length * (abConfig.test_percent / 100))))
      : shuffled.length;
    const sample = shuffled.slice(0, sampleSize);
    const splitIdx = Math.ceil(sample.length / 2);

    for (let i = 0; i < sample.length; i++) {
      const contact = sample[i];
      const isA = i < splitIdx;
      const ok = await sendBroadcastEmailToContact({
        userId,
        broadcastId: id,
        audienceId: String(broadcast.audience_id),
        fromEmail,
        replyTo: broadcast.reply_to ? String(broadcast.reply_to) : null,
        domain,
        contact,
        subject: isA ? String(broadcast.subject) : abConfig.variant_b_subject,
        htmlContent: isA
          ? (broadcast.html_content as string) || null
          : abConfig.variant_b_html_content || (broadcast.html_content as string) || null,
        textContent: isA
          ? (broadcast.text_content as string) || null
          : abConfig.variant_b_text_content || (broadcast.text_content as string) || null,
        abVariant: isA ? "A" : "B",
        provider,
        trackingBase,
      });
      if (ok) sentCount++;
      else failedCount++;
    }

    const nextAbConfig: BroadcastAbConfig = {
      ...abConfig,
      phase: shouldHoldout ? "testing" : "completed",
      sample_size: sample.length,
      test_sent_at: new Date().toISOString(),
    };
    const finalStatus = shouldHoldout ? (sentCount > 0 ? "testing" : "failed") : sentCount > 0 ? "sent" : "failed";

    const updatedRes = await query(
      `UPDATE broadcasts
          SET status = $1,
              sent_at = CASE WHEN $1 = 'sent' THEN NOW() ELSE sent_at END,
              sent_count = $2,
              failed_count = $3,
              ab_config = $4::jsonb
        WHERE id = $5
        RETURNING *`,
      [finalStatus, sentCount, failedCount, JSON.stringify(nextAbConfig), id]
    );

    dispatchOutboundWebhooks(userId, "email.sent", {
      broadcast_id: id,
      ab_testing: shouldHoldout,
      sample_size: sample.length,
      sent_count: sentCount,
      failed_count: failedCount,
      total_recipients: recipients.length,
    }).catch(() => {});

    return {
      broadcast: updatedRes.rows[0],
      sent_count: sentCount,
      failed_count: failedCount,
      total_recipients: recipients.length,
      ab_testing: shouldHoldout,
    };
  }

  for (const contact of recipients) {
    const ok = await sendBroadcastEmailToContact({
      userId,
      broadcastId: id,
      audienceId: String(broadcast.audience_id),
      fromEmail,
      replyTo: broadcast.reply_to ? String(broadcast.reply_to) : null,
      domain,
      contact,
      subject: String(broadcast.subject),
      htmlContent: (broadcast.html_content as string) || null,
      textContent: (broadcast.text_content as string) || null,
      abVariant: null,
      provider,
      trackingBase,
    });
    if (ok) sentCount++;
    else failedCount++;
  }

  const finalStatus = sentCount > 0 ? "sent" : "failed";
  const updatedRes = await query(
    `UPDATE broadcasts
        SET status = $1, sent_at = NOW(), sent_count = $2, failed_count = $3
      WHERE id = $4
      RETURNING *`,
    [finalStatus, sentCount, failedCount, id]
  );

  dispatchOutboundWebhooks(userId, "email.sent", {
    broadcast_id: id,
    sent_count: sentCount,
    failed_count: failedCount,
    total_recipients: recipients.length,
  }).catch(() => {});

  return {
    broadcast: updatedRes.rows[0],
    sent_count: sentCount,
    failed_count: failedCount,
    total_recipients: recipients.length,
  };
}

/**
 * Selects the winning A/B variant (automatically by metric or forced manually)
 * and sends it to all remaining unsent active contacts in the broadcast audience/segment.
 */
export async function evaluateAndCompleteAbTest(
  broadcastId: string,
  userId: string,
  forceWinner?: "A" | "B"
): Promise<{
  broadcast: Record<string, unknown>;
  winner: "A" | "B";
  stats: BroadcastAbStats;
  sent_count: number;
  failed_count: number;
}> {
  const claim = await query(
    `UPDATE broadcasts
        SET status = 'sending'
      WHERE id = $1 AND user_id = $2 AND status = 'testing'
    RETURNING *`,
    [broadcastId, userId]
  );
  if (claim.rows.length === 0) {
    throw new CampaignDispatchError("Campaign is not currently in A/B testing state", 400);
  }
  const broadcast = claim.rows[0] as Record<string, unknown>;
  const abConfig = parseAbConfig(broadcast.ab_config);
  if (!abConfig || !broadcast.audience_id) {
    await query("UPDATE broadcasts SET status = 'testing' WHERE id = $1", [broadcastId]);
    throw new CampaignDispatchError("Invalid A/B test configuration", 400);
  }

  const stats = await getBroadcastAbStats(broadcastId);
  let winner: "A" | "B";
  if (forceWinner === "A" || forceWinner === "B") {
    winner = forceWinner;
  } else if (abConfig.winner_metric === "click_rate") {
    winner = stats.variantB.clickRate > stats.variantA.clickRate ? "B" : "A";
  } else {
    winner = stats.variantB.openRate > stats.variantA.openRate ? "B" : "A";
  }

  const fromEmail = String(broadcast.from_email);
  const fromDomain = parseAddress(fromEmail).email.split("@")[1]?.toLowerCase();
  const domRes = await query(
    "SELECT * FROM domains WHERE user_id = $1 AND LOWER(domain) = $2 AND status = 'verified' LIMIT 1",
    [userId, fromDomain]
  );
  if (domRes.rows.length === 0) {
    await query("UPDATE broadcasts SET status = 'testing' WHERE id = $1", [broadcastId]);
    throw new CampaignDispatchError(`Sending domain "${fromDomain}" is no longer verified.`, 400);
  }
  const domain = domRes.rows[0] as Record<string, unknown>;

  const allRecipients = await resolveRecipients(
    userId,
    String(broadcast.audience_id),
    broadcast.segment_id ? String(broadcast.segment_id) : null
  );

  const alreadySentRes = await query(
    "SELECT to_emails FROM email_logs WHERE broadcast_id = $1",
    [broadcastId]
  );
  const alreadySent = new Set<string>();
  for (const row of alreadySentRes.rows as Array<{ to_emails: unknown }>) {
    const list = Array.isArray(row.to_emails)
      ? row.to_emails
      : typeof row.to_emails === "string"
        ? JSON.parse(row.to_emails)
        : [];
    for (const email of list) {
      if (typeof email === "string") alreadySent.add(email.toLowerCase());
    }
  }

  const holdout = allRecipients.filter((c) => !alreadySent.has(String(c.email).toLowerCase()));

  if (holdout.length > 0) {
    try {
      await assertCanSendEmails(userId, holdout.length);
    } catch (qErr) {
      await query("UPDATE broadcasts SET status = 'testing' WHERE id = $1", [broadcastId]);
      if (qErr instanceof QuotaExceededError) {
        throw new CampaignDispatchError(qErr.message, 429);
      }
      throw qErr;
    }
  }

  const provider = getEmailProvider();
  const trackingBase = (process.env.NEXTAUTH_URL || site.url).replace(/\/$/, "");
  const winnerSubject = winner === "A" ? String(broadcast.subject) : abConfig.variant_b_subject;
  const winnerHtml =
    winner === "A"
      ? (broadcast.html_content as string) || null
      : abConfig.variant_b_html_content || (broadcast.html_content as string) || null;
  const winnerText =
    winner === "A"
      ? (broadcast.text_content as string) || null
      : abConfig.variant_b_text_content || (broadcast.text_content as string) || null;

  let extraSent = 0;
  let extraFailed = 0;
  for (const contact of holdout) {
    const ok = await sendBroadcastEmailToContact({
      userId,
      broadcastId,
      audienceId: String(broadcast.audience_id),
      fromEmail,
      replyTo: broadcast.reply_to ? String(broadcast.reply_to) : null,
      domain,
      contact,
      subject: winnerSubject,
      htmlContent: winnerHtml,
      textContent: winnerText,
      abVariant: winner,
      provider,
      trackingBase,
    });
    if (ok) extraSent++;
    else extraFailed++;
  }

  const totalSent = Number(broadcast.sent_count || 0) + extraSent;
  const totalFailed = Number(broadcast.failed_count || 0) + extraFailed;
  const nextAbConfig: BroadcastAbConfig = {
    ...abConfig,
    phase: "completed",
    winner_variant: winner,
    winner_selected_at: new Date().toISOString(),
  };

  const updatedRes = await query(
    `UPDATE broadcasts
        SET status = 'sent',
            sent_at = NOW(),
            sent_count = $1,
            failed_count = $2,
            ab_config = $3::jsonb
      WHERE id = $4
      RETURNING *`,
    [totalSent, totalFailed, JSON.stringify(nextAbConfig), broadcastId]
  );

  return {
    broadcast: updatedRes.rows[0],
    winner,
    stats,
    sent_count: extraSent,
    failed_count: extraFailed,
  };
}

/** Processes any A/B testing broadcasts whose wait window has elapsed. */
export async function processDueAbTests(scopeUserId?: string): Promise<{
  evaluated: number;
  completed: number;
  failed: number;
}> {
  const params: unknown[] = [];
  let userClause = "";
  if (scopeUserId) {
    params.push(scopeUserId);
    userClause = `AND user_id = $1`;
  }

  const res = await query(
    `SELECT id, user_id, ab_config
       FROM broadcasts
      WHERE status = 'testing'
        ${userClause}
      LIMIT 20`,
    params
  );

  let completed = 0;
  let failed = 0;
  let evaluated = 0;
  const now = Date.now();

  for (const row of res.rows as Array<{ id: string; user_id: string; ab_config: unknown }>) {
    const ab = parseAbConfig(row.ab_config);
    if (!ab || !ab.test_sent_at) continue;
    const readyAt = new Date(ab.test_sent_at).getTime() + ab.wait_hours * 3600 * 1000;
    if (Number.isNaN(readyAt) || readyAt > now) continue;

    evaluated++;
    try {
      await evaluateAndCompleteAbTest(row.id, row.user_id);
      completed++;
    } catch (err) {
      console.error(`Auto A/B completion failed for broadcast ${row.id}:`, err);
      failed++;
    }
  }

  return { evaluated, completed, failed };
}
