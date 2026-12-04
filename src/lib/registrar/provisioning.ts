import { db, query } from "@/lib/database";
import { getRegistrarProvider, RegistrarError, type RegistrantContactData } from "./index";

export interface ProvisioningResult {
  orderId: string;
  alreadyProcessed: boolean;
  paymentStatus: string;
  completedCount: number;
  failedCount: number;
  refundFlagged: boolean;
  items: Array<{
    id: string;
    domain_name: string;
    action: string;
    provisioning_status: string;
    registrar_domain_id?: string | null;
    error_message?: string | null;
  }>;
}

/**
 * Transaction-safe, idempotent payment confirmation & registrar provisioning pipeline.
 *
 * 1. Atomically transitions `orders.payment_status` from `pending` -> `paid` with row locking
 *    so duplicate webhooks NEVER provision an order twice.
 * 2. Iterates `order_items` (`queued`): atomically claims each item (`processing`) and invokes
 *    `RegistrarProvider.registerDomain()` or `renewDomain()`.
 * 3. On success: upserts `registered_domains` and marks item `completed`.
 * 4. On failure: marks item `failed`, stores `error_code` / `error_message` / `correlation_id`,
 *    and sets `orders.refund_flagged = TRUE` so support/billing can refund cleanly.
 */
export async function processPaidOrder(
  orderId: string,
  paymentIntentId?: string | null
): Promise<ProvisioningResult> {
  const client = await db.connect();
  let claimedOrder: {
    id: string;
    user_id: string;
    registrant_contact_id: string | null;
    payment_status: string;
  } | null = null;

  try {
    await client.query("BEGIN");
    const lockRes = await client.query(
      "SELECT id, user_id, registrant_contact_id, payment_status FROM orders WHERE id = $1 FOR UPDATE",
      [orderId]
    );
    if (lockRes.rows.length === 0) {
      await client.query("ROLLBACK");
      throw new Error(`Order ${orderId} not found`);
    }

    const existing = lockRes.rows[0];
    if (existing.payment_status !== "pending") {
      // Idempotency guard: already paid/processed/refunded — do NOT run registrar calls again!
      const itemsRes = await client.query(
        "SELECT id, domain_name, action, provisioning_status, registrar_domain_id, error_message FROM order_items WHERE order_id = $1 ORDER BY created_at ASC",
        [orderId]
      );
      await client.query("COMMIT");
      const items = itemsRes.rows;
      return {
        orderId,
        alreadyProcessed: true,
        paymentStatus: existing.payment_status,
        completedCount: items.filter((i: { provisioning_status: string }) => i.provisioning_status === "completed").length,
        failedCount: items.filter((i: { provisioning_status: string }) => i.provisioning_status === "failed").length,
        refundFlagged: items.some((i: { provisioning_status: string }) => i.provisioning_status === "failed"),
        items,
      };
    }

    const upd = await client.query(
      `UPDATE orders
          SET payment_status = 'paid',
              payment_intent_id = COALESCE($2, payment_intent_id),
              updated_at = NOW()
        WHERE id = $1 AND payment_status = 'pending'
      RETURNING id, user_id, registrant_contact_id, payment_status`,
      [orderId, paymentIntentId || null]
    );
    claimedOrder = upd.rows[0];
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  if (!claimedOrder) {
    throw new Error(`Could not claim order ${orderId}`);
  }

  // Load registrant contact if attached
  let contact: RegistrantContactData | null = null;
  if (claimedOrder.registrant_contact_id) {
    const cRes = await query("SELECT * FROM registrant_contacts WHERE id = $1 LIMIT 1", [
      claimedOrder.registrant_contact_id,
    ]);
    if (cRes.rows[0]) {
      contact = cRes.rows[0] as RegistrantContactData;
    }
  }
  if (!contact) {
    const fallbackContact = await query(
      "SELECT * FROM registrant_contacts WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC LIMIT 1",
      [claimedOrder.user_id]
    );
    if (fallbackContact.rows[0]) {
      contact = fallbackContact.rows[0] as RegistrantContactData;
    }
  }

  const provider = getRegistrarProvider();
  const itemsRes = await query(
    "SELECT * FROM order_items WHERE order_id = $1 ORDER BY created_at ASC",
    [orderId]
  );

  let completedCount = 0;
  let failedCount = 0;
  const finalItems: ProvisioningResult["items"] = [];

  for (const item of itemsRes.rows as Array<{
    id: string;
    domain_name: string;
    action: "register" | "renew" | "transfer";
    years: number;
    provisioning_status: string;
  }>) {
    // Atomically mark queued -> processing so even concurrent workers cannot double-provision an item
    const claimItem = await query(
      `UPDATE order_items
          SET provisioning_status = 'processing', updated_at = NOW()
        WHERE id = $1 AND provisioning_status = 'queued'
      RETURNING id`,
      [item.id]
    );
    if (claimItem.rows.length === 0) {
      continue;
    }

    try {
      if (item.action === "register") {
        if (!contact) {
          throw new RegistrarError({
            code: "Dna.DomainService:Contact:10018",
            message: "Missing ICANN registrant contact details for registration.",
          });
        }

        const reg = await provider.registerDomain({
          domainName: item.domain_name,
          years: item.years,
          contact,
        });

        await query(
          `INSERT INTO registered_domains
             (user_id, domain_name, registrar_provider, registrar_domain_id, status, registered_at, expires_at, auto_renew, whois_privacy, transfer_lock, nameservers, registrant_contact_id)
           VALUES ($1, $2, $3, $4, $5, NOW(), $6, FALSE, TRUE, TRUE, $7::jsonb, $8)
           ON CONFLICT (domain_name) DO UPDATE SET
             registrar_domain_id = EXCLUDED.registrar_domain_id,
             status = EXCLUDED.status,
             expires_at = EXCLUDED.expires_at,
             nameservers = EXCLUDED.nameservers,
             updated_at = NOW()`,
          [
            claimedOrder.user_id,
            reg.domainName,
            provider.name,
            reg.domainId,
            reg.status,
            reg.expirationDate,
            JSON.stringify(reg.nameServers),
            claimedOrder.registrant_contact_id,
          ]
        );

        await query(
          `UPDATE order_items
              SET provisioning_status = 'completed',
                  registrar_domain_id = $2,
                  correlation_id = $3,
                  error_code = NULL,
                  error_message = NULL,
                  updated_at = NOW()
            WHERE id = $1`,
          [item.id, reg.domainId, reg.correlationId]
        );

        completedCount++;
        finalItems.push({
          id: item.id,
          domain_name: item.domain_name,
          action: item.action,
          provisioning_status: "completed",
          registrar_domain_id: reg.domainId,
          error_message: null,
        });
      } else if (item.action === "renew") {
        const ren = await provider.renewDomain({
          domainName: item.domain_name,
          years: item.years,
        });

        await query(
          `UPDATE registered_domains
              SET expires_at = $2,
                  status = 'active',
                  updated_at = NOW()
            WHERE user_id = $1 AND LOWER(domain_name) = LOWER($3)`,
          [claimedOrder.user_id, ren.expirationDate, item.domain_name]
        );

        await query(
          `UPDATE order_items
              SET provisioning_status = 'completed',
                  registrar_domain_id = COALESCE(NULLIF($2, ''), registrar_domain_id),
                  correlation_id = $3,
                  error_code = NULL,
                  error_message = NULL,
                  updated_at = NOW()
            WHERE id = $1`,
          [item.id, ren.domainId, ren.correlationId]
        );

        completedCount++;
        finalItems.push({
          id: item.id,
          domain_name: item.domain_name,
          action: item.action,
          provisioning_status: "completed",
          registrar_domain_id: ren.domainId || null,
          error_message: null,
        });
      } else {
        throw new RegistrarError({
          code: "Reseller:UnsupportedAction",
          message: `Action '${item.action}' is not yet enabled in Beta.`,
        });
      }
    } catch (err) {
      const regErr = err instanceof RegistrarError ? err : null;
      const errCode = regErr?.code || "Reseller:ProvisioningFailed";
      const errMsg = regErr?.message || (err instanceof Error ? err.message : "Provisioning failed");
      const corrId = regErr?.correlationId || null;

      console.error(
        `[Reseller] Provisioning failed for order=${orderId} item=${item.id} domain=${item.domain_name} code=${errCode} correlationId=${corrId}:`,
        regErr?.details || errMsg
      );

      await query(
        `UPDATE order_items
            SET provisioning_status = 'failed',
                correlation_id = $2,
                error_code = $3,
                error_message = $4,
                updated_at = NOW()
          WHERE id = $1`,
        [item.id, corrId, errCode, errMsg]
      );

      failedCount++;
      finalItems.push({
        id: item.id,
        domain_name: item.domain_name,
        action: item.action,
        provisioning_status: "failed",
        registrar_domain_id: null,
        error_message: errMsg,
      });
    }
  }

  const refundFlagged = failedCount > 0;
  if (refundFlagged) {
    await query("UPDATE orders SET refund_flagged = TRUE, updated_at = NOW() WHERE id = $1", [orderId]);
  }

  return {
    orderId,
    alreadyProcessed: false,
    paymentStatus: "paid",
    completedCount,
    failedCount,
    refundFlagged,
    items: finalItems,
  };
}
