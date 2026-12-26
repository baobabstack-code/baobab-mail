import crypto from "crypto";
import { query } from "./database";
import { sendEmail } from "./ses";
import { applyInboundRulesToMessage } from "./inbound-rules";

/**
 * Automatically creates a ready-to-use default Catch-All inbox (`*@domain`) for a domain
 * if the domain doesn't already have any inbox. Best-effort & idempotent.
 */
export async function ensureDefaultInboxForDomain(
  userId: string,
  domainId: string,
  domainName: string
): Promise<void> {
  try {
    const existing = await query("SELECT 1 FROM inboxes WHERE domain_id = $1 LIMIT 1", [domainId]);
    if (existing.rows.length > 0) return;

    const cleanDomain = domainName.trim().toLowerCase();
    await query(
      `INSERT INTO inboxes
         (user_id, domain_id, local_part, address, display_name, is_catch_all, is_active)
       VALUES ($1, $2, '*', $3, $4, TRUE, TRUE)
       ON CONFLICT (address) DO NOTHING`,
      [userId, domainId, `*@${cleanDomain}`, cleanDomain]
    );
  } catch (err) {
    console.warn("[Inboxes] ensureDefaultInboxForDomain skipped:", err);
  }
}

/** Ensures every domain owned by the user has at least one active inbox. */
export async function ensureDefaultInboxesForUser(userId: string): Promise<void> {
  try {
    const missing = await query(
      `SELECT d.id, d.domain
         FROM domains d
        WHERE d.user_id = $1
          AND NOT EXISTS (SELECT 1 FROM inboxes i WHERE i.domain_id = d.id)`,
      [userId]
    );
    for (const row of missing.rows as Array<{ id: string; domain: string }>) {
      await ensureDefaultInboxForDomain(userId, row.id, row.domain);
    }
  } catch {
    // Non-fatal
  }
}

export interface InboundPayload {
  fromEmail: string;
  fromName?: string | null;
  toEmails: string[];
  ccEmails?: string[];
  replyTo?: string | null;
  subject?: string | null;
  text?: string | null;
  html?: string | null;
  headers?: Record<string, string>;
  messageId?: string | null;
  inReplyTo?: string | null;
}

export function extractBareAddress(raw: string): { email: string; name: string } {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(.*?)\s*<([^<>]+)>$/);
  if (match) {
    return {
      name: match[1].replace(/^["']|["']$/g, "").trim(),
      email: match[2].trim().toLowerCase(),
    };
  }
  return { name: "", email: trimmed.replace(/[<>]/g, "").trim().toLowerCase() };
}

function extractCharset(contentType: string): string {
  const m = contentType.match(/charset\s*=\s*"?([^";\s]+)"?/i);
  const raw = (m?.[1] || "utf-8").trim().toLowerCase();
  if (raw === "utf8" || raw === "utf-8") return "utf-8";
  if (raw === "latin1" || raw === "latin-1" || raw === "iso8859-1" || raw === "iso-8859-1") {
    return "iso-8859-1";
  }
  return raw;
}

function decodeBytes(bytes: Uint8Array, charset = "utf-8"): string {
  try {
    return new TextDecoder(charset, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
}

function decodeQuotedPrintable(input: string, charset = "utf-8"): string {
  const unfolded = input.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    const ch = unfolded[i];
    if (ch === "=" && i + 2 < unfolded.length && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && cp <= 0x7f) {
        bytes.push(cp);
      } else {
        for (const b of Buffer.from(ch, "utf8")) {
          bytes.push(b);
        }
      }
    }
  }
  return decodeBytes(Uint8Array.from(bytes), charset);
}

/**
 * Decodes RFC 2047 encoded words in MIME headers (e.g. `=?UTF-8?B?...?=` or `=?UTF-8?Q?...?=`).
 */
export function decodeMimeHeader(value: string): string {
  if (!value || !value.includes("=?")) return value;
  // Per RFC 2047 §6.2, collapse linear whitespace between adjacent encoded words.
  const collapsed = value.replace(/(\?=)[ \t]+(=\?)/g, "$1$2");
  return collapsed.replace(
    /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
    (full, rawCharset: string, encoding: string, encodedText: string) => {
      try {
        const charset = extractCharset(`charset=${rawCharset}`);
        if (encoding.toUpperCase() === "B") {
          const buf = Buffer.from(encodedText.replace(/\s+/g, ""), "base64");
          return decodeBytes(buf, charset);
        }
        return decodeQuotedPrintable(encodedText.replace(/_/g, " "), charset);
      } catch {
        return full;
      }
    }
  );
}

const DECODED_ADDRESS_HEADERS = new Set(["subject", "from", "to", "cc", "reply-to"]);

/**
 * Lightweight RFC 5322 / MIME parser for raw incoming messages (AWS SES SNS `content` or Cloudflare Email Workers).
 */
export function parseRawMime(raw: string): {
  headers: Record<string, string>;
  text: string | null;
  html: string | null;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  const splitIdx = normalized.indexOf("\n\n");
  const headerBlock = splitIdx >= 0 ? normalized.slice(0, splitIdx) : normalized;
  const bodyBlock = splitIdx >= 0 ? normalized.slice(splitIdx + 2) : "";

  const headers: Record<string, string> = {};
  const unfolded = headerBlock.replace(/\n[ \t]+/g, " ");
  for (const line of unfolded.split("\n")) {
    const colon = line.indexOf(":");
    if (colon > 0) {
      const k = line.slice(0, colon).trim().toLowerCase();
      const v = line.slice(colon + 1).trim();
      if (k) {
        headers[k] = DECODED_ADDRESS_HEADERS.has(k) ? decodeMimeHeader(v) : v;
      }
    }
  }

  const contentType = headers["content-type"] || "text/plain";
  const boundaryMatch = contentType.match(/boundary="?([^";\s]+)"?/i);

  const decodeBody = (body: string, cte: string, ct: string) => {
    const enc = cte.toLowerCase();
    const charset = extractCharset(ct);
    if (enc.includes("base64")) {
      try {
        return decodeBytes(Buffer.from(body.replace(/\s+/g, ""), "base64"), charset);
      } catch {
        return body;
      }
    }
    if (enc.includes("quoted-printable")) {
      return decodeQuotedPrintable(body, charset);
    }
    return body;
  };

  if (!boundaryMatch) {
    const decoded = decodeBody(bodyBlock, headers["content-transfer-encoding"] || "", contentType);
    if (contentType.toLowerCase().includes("text/html")) {
      return { headers, text: null, html: decoded.trim() || null };
    }
    return { headers, text: decoded.trim() || null, html: null };
  }

  const boundary = boundaryMatch[1];
  const parts = bodyBlock.split(`--${boundary}`);
  let text: string | null = null;
  let html: string | null = null;

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === "--") continue;
    const pSplit = trimmed.indexOf("\n\n");
    if (pSplit < 0) continue;
    const pHeadersRaw = trimmed.slice(0, pSplit).replace(/\n[ \t]+/g, " ");
    const pBody = trimmed.slice(pSplit + 2);
    const pHeaders: Record<string, string> = {};
    for (const l of pHeadersRaw.split("\n")) {
      const c = l.indexOf(":");
      if (c > 0) pHeaders[l.slice(0, c).trim().toLowerCase()] = l.slice(c + 1).trim();
    }
    const pCtRaw = pHeaders["content-type"] || "text/plain";
    const pCt = pCtRaw.toLowerCase();
    const pCte = pHeaders["content-transfer-encoding"] || "";

    if (pCt.includes("multipart/")) {
      const nested = parseRawMime(`${pHeadersRaw}\n\n${pBody}`);
      if (!text && nested.text) text = nested.text;
      if (!html && nested.html) html = nested.html;
    } else if (pCt.includes("text/plain") && !text) {
      text = decodeBody(pBody, pCte, pCtRaw).trim() || null;
    } else if (pCt.includes("text/html") && !html) {
      html = decodeBody(pBody, pCte, pCtRaw).trim() || null;
    }
  }

  return { headers, text, html };
}

/**
 * Routes an inbound email to matching domain-linked inbox(es) (exact match first, then catch-all `*@domain`),
 * stores in `inbound_messages`, and runs optional auto-forwarding and auto-reply.
 */
export interface InboundDeliveryResult {
  deliveredCount: number;
  messageIds: string[];
  matchedInboxes: string[];
  unmatchedRecipients: Array<{ email: string; reason: string }>;
  ownerUserIds: string[];
}

export async function deliverInboundMessage(payload: InboundPayload): Promise<InboundDeliveryResult> {
  const sender = extractBareAddress(payload.fromEmail);
  const recipients = payload.toEmails
    .map((r) => extractBareAddress(r).email)
    .filter((e) => e.includes("@"));

  if (recipients.length === 0) {
    return {
      deliveredCount: 0,
      messageIds: [],
      matchedInboxes: [],
      unmatchedRecipients: [],
      ownerUserIds: [],
    };
  }

  const deliveredIds: string[] = [];
  const matchedInboxes: string[] = [];
  const unmatchedRecipients: Array<{ email: string; reason: string }> = [];
  const ownerUserIdSet = new Set<string>();
  const seenInboxIds = new Set<string>();

  for (const rcpt of recipients) {
    const [, domainPart] = rcpt.split("@");
    if (!domainPart) continue;

    // 1. Exact inbox match first, else catch-all for that domain
    const inboxRes = await query(
      `SELECT i.*, d.domain AS domain_name, d.status AS domain_status, d.ses_configuration_set
         FROM inboxes i
         JOIN domains d ON i.domain_id = d.id
        WHERE i.is_active = TRUE
          AND (
            LOWER(i.address) = $1
            OR (i.is_catch_all = TRUE AND LOWER(d.domain) = $2)
          )
        ORDER BY CASE WHEN LOWER(i.address) = $1 THEN 0 ELSE 1 END ASC
        LIMIT 1`,
      [rcpt.toLowerCase(), domainPart.toLowerCase()]
    );

    if (inboxRes.rows.length === 0) {
      // Look up domain owner so unmatched inbound attempts still appear in Dashboard → Logs
      const domRes = await query(
        `SELECT user_id, domain FROM domains WHERE LOWER(domain) = $1 LIMIT 1`,
        [domainPart.toLowerCase()]
      );
      if (domRes.rows.length > 0) {
        const domOwner = domRes.rows[0] as { user_id: string; domain: string };
        if (domOwner.user_id) ownerUserIdSet.add(domOwner.user_id);
        unmatchedRecipients.push({
          email: rcpt,
          reason: `No active mailbox for ${rcpt} and no catch-all enabled on ${domOwner.domain}`,
        });
      } else {
        unmatchedRecipients.push({
          email: rcpt,
          reason: `Domain ${domainPart} is not added to any Baobab Mail workspace`,
        });
      }
      continue;
    }

    const inbox = inboxRes.rows[0] as {
      id: string;
      user_id: string;
      domain_id: string;
      address: string;
      display_name?: string;
      domain_name: string;
      domain_status: string;
      ses_configuration_set?: string | null;
      forward_to?: string | null;
      auto_reply_enabled?: boolean;
      auto_reply_subject?: string | null;
      auto_reply_body?: string | null;
    };

    if (inbox.user_id) ownerUserIdSet.add(inbox.user_id);
    if (seenInboxIds.has(inbox.id)) continue;
    seenInboxIds.add(inbox.id);
    matchedInboxes.push(inbox.address);

    const subject = (payload.subject || "(no subject)").trim() || "(no subject)";
    const messageId = payload.messageId || `<inb-${crypto.randomUUID()}@${inbox.domain_name}>`;
    const threadKey =
      payload.inReplyTo ||
      crypto
        .createHash("sha256")
        .update(`${inbox.id}:${subject.replace(/^(re|fwd):\s*/i, "").toLowerCase()}`)
        .digest("hex")
        .slice(0, 32);

    const ins = await query(
      `INSERT INTO inbound_messages
         (user_id, inbox_id, domain_id, direction, from_email, from_name, to_emails, cc_emails, reply_to,
          subject, text_content, html_content, headers, message_id, in_reply_to, thread_id, folder, is_read)
       VALUES ($1,$2,$3,'inbound',$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,'inbox',FALSE)
       RETURNING id`,
      [
        inbox.user_id,
        inbox.id,
        inbox.domain_id,
        sender.email,
        payload.fromName || sender.name || null,
        recipients,
        payload.ccEmails || [],
        payload.replyTo || sender.email,
        subject,
        payload.text || null,
        payload.html || null,
        JSON.stringify(payload.headers || {}),
        messageId,
        payload.inReplyTo || null,
        threadKey,
      ]
    );
    deliveredIds.push(ins.rows[0].id);

    // Avoid auto-forward/auto-reply loops on automated mail
    const autoSubmitted = (payload.headers?.["auto-submitted"] || "").toLowerCase();
    const precedence = (payload.headers?.["precedence"] || "").toLowerCase();
    const isAutoMail =
      (autoSubmitted && autoSubmitted !== "no") ||
      precedence === "bulk" ||
      precedence === "auto_reply" ||
      sender.email === inbox.address.toLowerCase();

    // Apply Smart Inbound Routing Rules (labels, folder, team assignment, forwarding, webhooks)
    await applyInboundRulesToMessage({
      userId: inbox.user_id,
      inboxId: inbox.id,
      inboxAddress: inbox.address,
      inboxDisplayName: inbox.display_name,
      domainName: inbox.domain_name,
      domainStatus: inbox.domain_status,
      sesConfigurationSet: inbox.ses_configuration_set,
      messageId: ins.rows[0].id,
      from: sender.email,
      to: recipients,
      subject,
      text: payload.text || null,
      html: payload.html || null,
      isAutoMail,
    }).catch((e) => console.error("[Inbox] Routing rules failed:", e));

    // Best-effort Auto-Forward via SES if domain is verified
    if (inbox.forward_to && inbox.domain_status === "verified" && !isAutoMail) {
      const fromAddr = inbox.address.startsWith("*@")
        ? `inbox@${inbox.domain_name}`
        : inbox.address;
      void sendEmail({
        from: `${inbox.display_name || inbox.domain_name} <${fromAddr}>`,
        to: [inbox.forward_to],
        replyTo: [sender.email],
        subject: `Fwd: ${subject}`,
        text: `Forwarded from ${rcpt} (original sender: ${sender.email}):\n\n${payload.text || ""}`,
        html: payload.html
          ? `<p style="font-size:12px;color:#666;">Forwarded from <strong>${rcpt}</strong> (from ${sender.email})</p><hr/>${payload.html}`
          : undefined,
        configurationSet: inbox.ses_configuration_set || undefined,
        headers: { "Auto-Submitted": "auto-forwarded" },
      }).catch((e) => console.error("[Inbox] Auto-forward failed:", e));
    }

    // Best-effort Auto-Reply via SES if enabled & domain is verified
    if (
      inbox.auto_reply_enabled &&
      inbox.auto_reply_body &&
      inbox.domain_status === "verified" &&
      !isAutoMail &&
      sender.email.includes("@")
    ) {
      const fromAddr = inbox.address.startsWith("*@")
        ? `noreply@${inbox.domain_name}`
        : inbox.address;
      void sendEmail({
        from: `${inbox.display_name || inbox.domain_name} <${fromAddr}>`,
        to: [sender.email],
        subject: inbox.auto_reply_subject || `Re: ${subject}`,
        text: inbox.auto_reply_body,
        configurationSet: inbox.ses_configuration_set || undefined,
        headers: {
          "Auto-Submitted": "auto-replied",
          "In-Reply-To": messageId,
        },
      }).catch((e) => console.error("[Inbox] Auto-reply failed:", e));
    }
  }

  return {
    deliveredCount: deliveredIds.length,
    messageIds: deliveredIds,
    matchedInboxes,
    unmatchedRecipients,
    ownerUserIds: Array.from(ownerUserIdSet),
  };
}
