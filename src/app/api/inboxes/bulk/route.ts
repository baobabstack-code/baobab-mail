import { NextRequest, NextResponse } from "next/server";
import { resolveRequestAuth, cors, denyIfSendingOnlyKey } from "@/lib/middleware";
import { query } from "@/lib/database";
import { parseCsvObjects } from "@/lib/bulk-csv";

interface BulkInboxEntry {
  address: string;
  display_name?: string;
  forward_to?: string;
  auto_reply_enabled?: boolean;
  auto_reply_subject?: string;
  auto_reply_body?: string;
}

export async function OPTIONS() {
  return cors(new NextResponse(null, { status: 200 }));
}

/**
 * POST /api/inboxes/bulk
 * Bulk creates up to 100 domain-linked mailboxes from a JSON array or CSV (`address,display_name,forward_to`).
 */
export async function POST(request: NextRequest) {
  const auth = await resolveRequestAuth(request);
  if (!auth) {
    return cors(NextResponse.json({ error: "Authentication required" }, { status: 401 }));
  }
  const sendingKeyDenied = denyIfSendingOnlyKey(auth);
  if (sendingKeyDenied) return sendingKeyDenied;

  try {
    const body = await request.json();
    const entries: BulkInboxEntry[] = [];

    if (Array.isArray(body.inboxes)) {
      for (const item of body.inboxes) {
        if (typeof item === "string") {
          entries.push({ address: item.trim().toLowerCase() });
        } else if (item && typeof item === "object" && item.address) {
          entries.push({
            address: String(item.address).trim().toLowerCase(),
            display_name: item.display_name ? String(item.display_name).trim() : undefined,
            forward_to: item.forward_to ? String(item.forward_to).trim().toLowerCase() : undefined,
            auto_reply_enabled: Boolean(item.auto_reply_enabled),
            auto_reply_subject: item.auto_reply_subject ? String(item.auto_reply_subject).trim() : undefined,
            auto_reply_body: item.auto_reply_body ? String(item.auto_reply_body).trim() : undefined,
          });
        }
      }
    } else if (typeof body.csv === "string" || typeof body.text === "string") {
      const parsed = parseCsvObjects(String(body.csv || body.text || ""), [
        "address",
        "display_name",
        "forward_to",
        "auto_reply_subject",
        "auto_reply_body",
      ]);
      for (const row of parsed) {
        const addr = (row.address || row.email || "").trim().toLowerCase();
        if (!addr) continue;
        entries.push({
          address: addr,
          display_name: row.display_name,
          forward_to: row.forward_to?.toLowerCase(),
          auto_reply_enabled: Boolean(row.auto_reply_body),
          auto_reply_subject: row.auto_reply_subject,
          auto_reply_body: row.auto_reply_body,
        });
      }
    }

    if (entries.length === 0) {
      return cors(NextResponse.json({ error: "Provide at least one mailbox address (e.g. hello@yourdomain.com)." }, { status: 400 }));
    }
    if (entries.length > 100) {
      return cors(NextResponse.json({ error: "Maximum 100 mailboxes per bulk import." }, { status: 400 }));
    }

    const domRes = await query("SELECT id, domain FROM domains WHERE user_id = $1", [auth.userId]);
    const domainMap = new Map<string, string>(
      (domRes.rows as Array<{ id: string; domain: string }>).map((d) => [d.domain.toLowerCase(), d.id])
    );

    let created = 0;
    let skipped = 0;
    let failed = 0;
    const results: Array<{ address: string; status: "created" | "skipped" | "failed"; message?: string }> = [];

    for (const entry of entries) {
      const atIdx = entry.address.lastIndexOf("@");
      if (atIdx <= 0 || atIdx === entry.address.length - 1) {
        failed++;
        results.push({ address: entry.address, status: "failed", message: "Invalid email format (expected user@domain.com)" });
        continue;
      }

      const localPart = entry.address.slice(0, atIdx).trim().toLowerCase();
      const domainName = entry.address.slice(atIdx + 1).trim().toLowerCase();
      const isCatchAll = localPart === "*";

      if (!isCatchAll && !/^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/i.test(localPart)) {
        failed++;
        results.push({ address: entry.address, status: "failed", message: "Invalid mailbox local part" });
        continue;
      }

      const domainId = domainMap.get(domainName);
      if (!domainId) {
        failed++;
        results.push({ address: entry.address, status: "failed", message: `Domain "${domainName}" is not in your workspace` });
        continue;
      }

      if (entry.forward_to && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entry.forward_to)) {
        failed++;
        results.push({ address: entry.address, status: "failed", message: "Invalid forward_to email" });
        continue;
      }

      const existing = await query("SELECT id FROM inboxes WHERE LOWER(address) = LOWER($1) LIMIT 1", [entry.address]);
      if (existing.rows.length > 0) {
        skipped++;
        results.push({ address: entry.address, status: "skipped", message: "Mailbox already exists" });
        continue;
      }

      await query(
        `INSERT INTO inboxes
           (user_id, domain_id, local_part, address, display_name, is_catch_all, forward_to, auto_reply_enabled, auto_reply_subject, auto_reply_body, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE)`,
        [
          auth.userId,
          domainId,
          localPart,
          entry.address,
          entry.display_name || (isCatchAll ? `Catch-All (${domainName})` : localPart),
          isCatchAll,
          entry.forward_to || null,
          Boolean(entry.auto_reply_enabled),
          entry.auto_reply_subject || null,
          entry.auto_reply_body || null,
        ]
      );
      created++;
      results.push({ address: entry.address, status: "created" });
    }

    return cors(
      NextResponse.json(
        { success: true, data: { total: entries.length, created, skipped, failed, results } },
        { status: created > 0 ? 201 : 200 }
      )
    );
  } catch (error) {
    console.error("POST /api/inboxes/bulk error:", error);
    return cors(NextResponse.json({ error: "Failed to bulk create mailboxes" }, { status: 500 }));
  }
}
