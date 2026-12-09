import crypto from "crypto";
import { query } from "./database";
import { PLANS } from "./plans";
import { processPaidOrder } from "./registrar/provisioning";

export type PesepayPurpose = "plan_upgrade" | "domain_order";

export interface PesepayInitiateResult {
  referenceNumber: string;
  redirectUrl: string;
  pollUrl: string;
}

export interface PesepayTransactionResult {
  referenceNumber: string;
  pollUrl?: string;
  transactionStatus: string;
  transactionStatusCode?: number;
  transactionStatusDescription?: string;
  merchantReference?: string;
  amountDetails?: {
    amount?: number;
    currencyCode?: string;
    defaultCurrencyAmount?: number;
    defaultCurrencyCode?: string;
  };
  transactionMetadata?: Record<string, string>;
}

export const PESEPAY_TERMINAL_STATUSES = new Set([
  "SUCCESS",
  "FAILED",
  "CANCELLED",
  "DECLINED",
  "EXPIRED",
  "REVERSED",
  "TIME_OUT",
  "ERROR",
]);

export function isPesepayTerminalStatus(status: string): boolean {
  return PESEPAY_TERMINAL_STATUSES.has(status.trim().toUpperCase());
}

export function isPesepayConfigured(): boolean {
  const integrationKey = (process.env.PESEPAY_INTEGRATION_KEY || "").trim();
  const encryptionKey = (process.env.PESEPAY_ENCRYPTION_KEY || "").trim();
  return Boolean(integrationKey && encryptionKey.length === 32);
}

export function getPesepayBaseUrl(): string {
  if (process.env.PESEPAY_API_BASE_URL) {
    return process.env.PESEPAY_API_BASE_URL.replace(/\/$/, "");
  }
  if (process.env.PESEPAY_SANDBOX === "true") {
    return "https://api.test.sandbox.pesepay.com/payments-engine";
  }
  return "https://api.pesepay.com/api/payments-engine";
}

/**
 * Official Pesepay AES-256-CBC payload encryption:
 * - Key: 32-character UTF-8 encryption key
 * - IV: first 16 characters of encryption key (UTF-8)
 * - Output: Base64-encoded ciphertext
 */
export function encryptPesepayPayload(data: unknown, encryptionKey: string): string {
  if (encryptionKey.length !== 32) {
    throw new Error("PESEPAY_ENCRYPTION_KEY must be exactly 32 characters.");
  }
  const key = Buffer.from(encryptionKey, "utf8");
  const iv = Buffer.from(encryptionKey.substring(0, 16), "utf8");
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  let encrypted = cipher.update(JSON.stringify(data), "utf8", "base64");
  encrypted += cipher.final("base64");
  return encrypted;
}

/**
 * Official Pesepay AES-256-CBC payload decryption.
 */
export function decryptPesepayPayload<T = unknown>(payload: string, encryptionKey: string): T {
  if (encryptionKey.length !== 32) {
    throw new Error("PESEPAY_ENCRYPTION_KEY must be exactly 32 characters.");
  }
  const key = Buffer.from(encryptionKey, "utf8");
  const iv = Buffer.from(encryptionKey.substring(0, 16), "utf8");
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
  let decrypted = decipher.update(payload, "base64", "utf8");
  decrypted += decipher.final("utf8");
  return JSON.parse(decrypted) as T;
}

function getPesepayKeys(): { integrationKey: string; encryptionKey: string } {
  const integrationKey = (process.env.PESEPAY_INTEGRATION_KEY || "").trim();
  const encryptionKey = (process.env.PESEPAY_ENCRYPTION_KEY || "").trim();
  if (!integrationKey || encryptionKey.length !== 32) {
    throw new Error(
      "Pesepay is not configured. Set PESEPAY_INTEGRATION_KEY and a 32-character PESEPAY_ENCRYPTION_KEY in environment variables."
    );
  }
  return { integrationKey, encryptionKey };
}

export async function ensurePesepayTable(): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS pesepay_transactions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      reference_number TEXT UNIQUE NOT NULL,
      merchant_reference TEXT NOT NULL,
      user_id UUID NOT NULL,
      purpose TEXT NOT NULL,
      target_plan TEXT,
      order_id UUID,
      amount NUMERIC(12, 2) NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_mode TEXT NOT NULL DEFAULT 'embedded',
      payment_method_code TEXT,
      status TEXT NOT NULL DEFAULT 'INITIATED',
      poll_url TEXT,
      redirect_url TEXT,
      fulfilled_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

export async function initiatePesepayTransaction(params: {
  amount: number;
  currencyCode?: string;
  reasonForPayment: string;
  resultUrl: string;
  returnUrl: string;
  merchantReference: string;
}): Promise<PesepayInitiateResult> {
  const { integrationKey, encryptionKey } = getPesepayKeys();
  const body = {
    amountDetails: {
      amount: Number(params.amount.toFixed(2)),
      currencyCode: params.currencyCode || "USD",
    },
    reasonForPayment: params.reasonForPayment,
    resultUrl: params.resultUrl,
    returnUrl: params.returnUrl,
    merchantReference: params.merchantReference,
  };

  const res = await fetch(`${getPesepayBaseUrl()}/v1/payments/initiate`, {
    method: "POST",
    headers: {
      authorization: integrationKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({ payload: encryptPesepayPayload(body, encryptionKey) }),
  });

  const json = (await res.json().catch(() => ({}))) as { payload?: string; message?: string };
  if (!res.ok || !json.payload) {
    throw new Error(json.message || `Pesepay initiate failed (HTTP ${res.status})`);
  }
  return decryptPesepayPayload<PesepayInitiateResult>(json.payload, encryptionKey);
}

export async function makePesepaySeamlessPayment(params: {
  amount: number;
  currencyCode?: string;
  reasonForPayment: string;
  resultUrl: string;
  returnUrl: string;
  merchantReference: string;
  paymentMethodCode: string;
  customer: { email: string; phoneNumber?: string; name?: string };
  paymentMethodRequiredFields: Record<string, string>;
}): Promise<PesepayTransactionResult> {
  const { integrationKey, encryptionKey } = getPesepayKeys();
  const body = {
    amountDetails: {
      amount: Number(params.amount.toFixed(2)),
      currencyCode: params.currencyCode || "USD",
    },
    merchantReference: params.merchantReference,
    reasonForPayment: params.reasonForPayment,
    resultUrl: params.resultUrl,
    returnUrl: params.returnUrl,
    paymentMethodCode: params.paymentMethodCode,
    customer: params.customer,
    paymentMethodRequiredFields: params.paymentMethodRequiredFields,
  };

  const res = await fetch(`${getPesepayBaseUrl()}/v2/payments/make-payment`, {
    method: "POST",
    headers: {
      authorization: integrationKey,
      "content-type": "application/json",
    },
    body: JSON.stringify({ payload: encryptPesepayPayload(body, encryptionKey) }),
  });

  const json = (await res.json().catch(() => ({}))) as { payload?: string; message?: string };
  if (!res.ok || !json.payload) {
    throw new Error(json.message || `Pesepay seamless payment failed (HTTP ${res.status})`);
  }
  return decryptPesepayPayload<PesepayTransactionResult>(json.payload, encryptionKey);
}

export async function checkPesepayPaymentStatus(
  referenceNumber: string
): Promise<PesepayTransactionResult> {
  const { integrationKey, encryptionKey } = getPesepayKeys();
  const url = new URL(`${getPesepayBaseUrl()}/v1/payments/check-payment`);
  url.searchParams.set("referenceNumber", referenceNumber);

  const res = await fetch(url.toString(), {
    method: "GET",
    headers: {
      authorization: integrationKey,
      "content-type": "application/json",
    },
  });

  const json = (await res.json().catch(() => ({}))) as { payload?: string; message?: string };
  if (!res.ok || !json.payload) {
    throw new Error(json.message || `Pesepay status check failed (HTTP ${res.status})`);
  }
  return decryptPesepayPayload<PesepayTransactionResult>(json.payload, encryptionKey);
}

/**
 * Verifies a Pesepay transaction server-to-server via Check Payment Status
 * and fulfills the plan upgrade or domain order idempotently on SUCCESS.
 */
export async function reconcilePesepayTransaction(referenceNumber: string): Promise<{
  status: string;
  fulfilled: boolean;
  purpose?: string;
  targetPlan?: string | null;
  orderId?: string | null;
  description?: string;
}> {
  await ensurePesepayTable();
  const txRes = await query(
    "SELECT * FROM pesepay_transactions WHERE reference_number = $1 LIMIT 1",
    [referenceNumber]
  );
  if (txRes.rows.length === 0) {
    return { status: "UNKNOWN", fulfilled: false };
  }

  const row = txRes.rows[0] as {
    id: string;
    user_id: string;
    purpose: PesepayPurpose;
    target_plan: string | null;
    order_id: string | null;
    amount: string;
    currency: string;
    status: string;
    fulfilled_at: string | null;
  };

  if (row.fulfilled_at) {
    return {
      status: "SUCCESS",
      fulfilled: true,
      purpose: row.purpose,
      targetPlan: row.target_plan,
      orderId: row.order_id,
    };
  }

  const live = await checkPesepayPaymentStatus(referenceNumber);
  const liveStatus = (live.transactionStatus || "PENDING").toUpperCase();

  await query(
    "UPDATE pesepay_transactions SET status = $1, updated_at = NOW() WHERE id = $2",
    [liveStatus, row.id]
  );

  if (liveStatus !== "SUCCESS") {
    return {
      status: liveStatus,
      fulfilled: false,
      purpose: row.purpose,
      targetPlan: row.target_plan,
      orderId: row.order_id,
      description: live.transactionStatusDescription,
    };
  }

  // Verify paid currency and amount strictly match expected order (with 1 cent tolerance)
  const expectedAmount = Number(row.amount);
  const expectedCurrency = (row.currency || "USD").toUpperCase();
  const paidCurrency = String(live.amountDetails?.currencyCode || "").toUpperCase();
  const rawPaidAmount = live.amountDetails?.amount;

  if (paidCurrency && paidCurrency !== expectedCurrency) {
    console.error("Pesepay currency mismatch:", { referenceNumber, expectedCurrency, paidCurrency });
    return { status: "CURRENCY_MISMATCH", fulfilled: false };
  }
  if (rawPaidAmount === undefined || !Number.isFinite(Number(rawPaidAmount)) || Number(rawPaidAmount) + 0.01 < expectedAmount) {
    console.error("Pesepay amount mismatch:", { referenceNumber, expectedAmount, paidAmount: rawPaidAmount });
    return { status: "AMOUNT_MISMATCH", fulfilled: false };
  }

  // Claim idempotently
  const claim = await query(
    "UPDATE pesepay_transactions SET fulfilled_at = NOW(), status = 'SUCCESS', updated_at = NOW() WHERE id = $1 AND fulfilled_at IS NULL RETURNING id",
    [row.id]
  );
  if (claim.rows.length === 0) {
    return {
      status: "SUCCESS",
      fulfilled: true,
      purpose: row.purpose,
      targetPlan: row.target_plan,
      orderId: row.order_id,
    };
  }

  if (row.purpose === "plan_upgrade" && (row.target_plan === "pro" || row.target_plan === "scale")) {
    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await query(
      "UPDATE users SET plan = $1, subscription_status = 'active', current_period_end = $2 WHERE id = $3",
      [row.target_plan, periodEnd, row.user_id]
    );
  } else if (row.purpose === "domain_order" && row.order_id) {
    await query("UPDATE orders SET payment_status = 'paid' WHERE id = $1", [row.order_id]);
    await processPaidOrder(row.order_id, referenceNumber).catch((err) => {
      console.error("Pesepay domain provisioning error:", err);
    });
  }

  return {
    status: "SUCCESS",
    fulfilled: true,
    purpose: row.purpose,
    targetPlan: row.target_plan,
    orderId: row.order_id,
  };
}

export function getPlanUpgradeAmountUsd(plan: "pro" | "scale"): number {
  return PLANS[plan].priceMonthly ?? (plan === "scale" ? 49 : 15);
}
