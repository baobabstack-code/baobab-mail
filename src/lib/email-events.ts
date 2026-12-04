import { query } from "./database";

export type EmailEventStatus =
  | "delivered"
  | "bounced"
  | "complained"
  | "failed";

export interface EmailEvent {
  /** Provider message ID returned when the email was sent. */
  messageId: string;
  /** Raw provider event name, stored in webhook_events.event_type. */
  eventType: string;
  /** New email_logs.status, or null to only record the event. */
  status: EmailEventStatus | null;
  errorMessage?: string | null;
  raw: unknown;
}

/**
 * Record a delivery event: update the matching email_logs row (looked up by
 * message_id, or ses_message_id for rows written before message_id was used)
 * and append a webhook_events row. Returns false when no email matched.
 */
import { dispatchOutboundWebhooks } from "./outbound-webhooks";

export async function applyEmailEvent(event: EmailEvent): Promise<boolean> {
  const rawJson = JSON.stringify(event.raw);
  try {
    const found = await query(
      `SELECT el.id, el.from_email, el.to_emails, el.subject, d.user_id
         FROM email_logs el
         LEFT JOIN domains d ON el.domain_id = d.id
        WHERE el.message_id = $1 OR el.ses_message_id = $1
        LIMIT 1`,
      [event.messageId]
    );

    if (found.rows.length === 0) {
      console.warn(`Email log not found for message ID: ${event.messageId}`);
      await query(
        `INSERT INTO webhook_events (email_log_id, event_type, event_data, processed)
         VALUES ($1, $2, $3, $4)`,
        [null, event.eventType, rawJson, false]
      );
      return false;
    }

    const row = found.rows[0];
    const emailLogId = row.id;

    if (event.status) {
      await query(
        `UPDATE email_logs
            SET status = $1, last_event = $1, error_message = $2, webhook_data = $3
          WHERE id = $4`,
        [event.status, event.errorMessage ?? null, rawJson, emailLogId]
      );
    }

    const lowerType = event.eventType.toLowerCase();
    if (lowerType.includes("open")) {
      await query(`UPDATE email_logs SET opened_at = COALESCE(opened_at, NOW()), last_event = 'opened' WHERE id = $1`, [emailLogId]).catch(() => {});
    } else if (lowerType.includes("click")) {
      await query(`UPDATE email_logs SET clicked_at = COALESCE(clicked_at, NOW()), last_event = 'clicked' WHERE id = $1`, [emailLogId]).catch(() => {});
    }

    await query(
      `INSERT INTO webhook_events (email_log_id, event_type, event_data, processed)
       VALUES ($1, $2, $3, $4)`,
      [emailLogId, event.eventType, rawJson, true]
    );

    if (row.user_id) {
      const normalizedEvent =
        event.status === "delivered"
          ? "email.delivered"
          : event.status === "bounced"
          ? "email.bounced"
          : event.status === "complained"
          ? "email.complained"
          : lowerType.includes("open")
          ? "email.opened"
          : lowerType.includes("click")
          ? "email.clicked"
          : lowerType.includes("delay")
          ? "email.delivery_delayed"
          : null;

      if (normalizedEvent) {
        await dispatchOutboundWebhooks(row.user_id, normalizedEvent, {
          email_id: emailLogId,
          from: row.from_email,
          to: row.to_emails,
          subject: row.subject,
          event_type: event.eventType,
        });
      }
    }

    return true;
  } catch (error) {
    console.error(`Failed to process ${event.eventType} event:`, error);
    try {
      await query(
        `INSERT INTO webhook_events (email_log_id, event_type, event_data, processed)
         VALUES ($1, $2, $3, $4)`,
        [null, event.eventType, rawJson, false]
      );
    } catch (insertError) {
      console.error("Failed to create webhook event record:", insertError);
    }
    return false;
  }
}
