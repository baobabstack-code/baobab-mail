import { query } from "./database";
import type { Suppression, SuppressionReason } from "./database";
import { parseAddress } from "./email-provider/brevo";

function normalizeEmail(input: string): string {
  return parseAddress(input).email.trim().toLowerCase();
}

export async function listSuppressions(
  userId: string,
  filters: { q?: string; reason?: string } = {}
): Promise<Suppression[]> {
  const conditions = ["user_id = $1"];
  const params: unknown[] = [userId];

  if (filters.reason) {
    params.push(filters.reason);
    conditions.push(`reason = $${params.length}`);
  }
  if (filters.q?.trim()) {
    params.push(`%${filters.q.trim()}%`);
    conditions.push(`(email ILIKE $${params.length} OR COALESCE(note, '') ILIKE $${params.length})`);
  }

  const res = await query(
    `SELECT * FROM suppressions WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC LIMIT 500`,
    params
  );
  return res.rows;
}

export async function addSuppression(
  userId: string,
  email: string,
  reason: SuppressionReason = "manual",
  note?: string | null
): Promise<Suppression | null> {
  const normalized = normalizeEmail(email);
  if (!normalized || !normalized.includes("@")) return null;

  try {
    const res = await query(
      `INSERT INTO suppressions (user_id, email, reason, note)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, email)
       DO UPDATE SET reason = EXCLUDED.reason, note = COALESCE(EXCLUDED.note, suppressions.note)
       RETURNING *`,
      [userId, normalized, reason, note ?? null]
    );
    return res.rows[0] ?? null;
  } catch (err) {
    console.warn("Failed to record suppression:", err);
    return null;
  }
}

export async function removeSuppression(userId: string, id: string): Promise<boolean> {
  const res = await query("DELETE FROM suppressions WHERE id = $1 AND user_id = $2", [id, userId]);
  return (res.rowCount ?? 0) > 0;
}

/**
 * Given a list of recipient addresses, returns the normalized emails that are
 * currently on this user's suppression list. Fails open if the table isn't ready.
 */
export async function findSuppressedRecipients(
  userId: string,
  recipients: string[]
): Promise<string[]> {
  const normalized = Array.from(new Set(recipients.map(normalizeEmail).filter(Boolean)));
  if (normalized.length === 0) return [];

  try {
    const res = await query(
      `SELECT LOWER(email) AS email
         FROM suppressions
        WHERE user_id = $1
          AND LOWER(email) = ANY($2)`,
      [userId, normalized]
    );
    return res.rows.map((r) => String(r.email));
  } catch {
    return [];
  }
}
