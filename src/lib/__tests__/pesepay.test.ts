/** @jest-environment node */
import {
  decryptPesepayPayload,
  encryptPesepayPayload,
  getPlanUpgradeAmountUsd,
  isPesepayTerminalStatus,
} from "../pesepay";
import { buildPaymentInvoiceEmail } from "../transactional-auth";

describe("Pesepay AES-256-CBC Client & Helpers", () => {
  const testKey = "12345678901234567890123456789012"; // 32 chars

  it("encrypts and decrypts payloads round-trip using AES-256-CBC with IV = first 16 chars", () => {
    const sample = {
      amountDetails: { amount: 15, currencyCode: "USD" },
      merchantReference: "BM-TEST-1",
      reasonForPayment: "Baobab Mail Pro Plan",
    };

    const cipher = encryptPesepayPayload(sample, testKey);
    expect(typeof cipher).toBe("string");
    expect(cipher.length).toBeGreaterThan(20);
    expect(cipher).not.toContain("BM-TEST-1");

    const decoded = decryptPesepayPayload<typeof sample>(cipher, testKey);
    expect(decoded).toEqual(sample);
  });

  it("rejects encryption keys that are not 32 characters", () => {
    expect(() => encryptPesepayPayload({ a: 1 }, "too-short")).toThrow(/32 characters/i);
    expect(() => decryptPesepayPayload("abc", "too-short")).toThrow(/32 characters/i);
  });

  it("identifies terminal Pesepay statuses accurately and maps plan prices", () => {
    expect(isPesepayTerminalStatus("SUCCESS")).toBe(true);
    expect(isPesepayTerminalStatus("FAILED")).toBe(true);
    expect(isPesepayTerminalStatus("PROCESSING")).toBe(false);
    expect(isPesepayTerminalStatus("INITIATED")).toBe(false);

    expect(getPlanUpgradeAmountUsd("pro")).toBe(15);
    expect(getPlanUpgradeAmountUsd("scale")).toBe(49);
  });

  it("builds an itemized HTML and plain-text invoice + thank-you email and escapes user input", () => {
    const email = buildPaymentInvoiceEmail({
      toEmail: "nyasha@baobabstack.co.zw",
      customerName: "Nyasha <script>alert(1)</script>",
      invoiceNumber: "INV-20261209-ABC123",
      referenceNumber: "PSP-REF-999",
      paymentMethod: "EcoCash",
      currency: "USD",
      totalAmount: 15,
      paidAt: "2026-12-09T10:00:00.000Z",
      purpose: "plan_upgrade",
      planName: "Pro",
      nextBillingDate: "2027-01-08T10:00:00.000Z",
      items: [
        {
          description: "Baobab Mail Pro Plan — Monthly Subscription",
          quantity: 1,
          unitAmount: 15,
          totalAmount: 15,
        },
      ],
    });

    expect(email.subject).toContain("INV-20261209-ABC123");
    expect(email.html).toContain("Thank you for your payment");
    expect(email.html).toContain("PAID");
    expect(email.html).toContain("EcoCash");
    expect(email.html).toContain("$15.00 USD");
    expect(email.html).toContain("Baobab Mail Pro Plan");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.text).toContain("INV-20261209-ABC123");
    expect(email.text).toContain("Total Paid: $15.00 USD");
  });

  it("renders itemized bank fee, tax, and gateway fee lines in invoice emails", () => {
    const email = buildPaymentInvoiceEmail({
      toEmail: "billing@acme.co.zw",
      customerName: "Acme Ltd",
      invoiceNumber: "INV-20261222-FEE001",
      referenceNumber: "PSP-REF-777",
      paymentMethod: "EcoCash",
      currency: "USD",
      totalAmount: 17.86,
      paidAt: "2026-12-22T12:00:00.000Z",
      purpose: "plan_upgrade",
      planName: "Pro",
      items: [
        { description: "Baobab Mail Pro Plan — Monthly Subscription", quantity: 1, unitAmount: 15, totalAmount: 15 },
        { description: "Bank & settlement fee", quantity: 1, unitAmount: 0.3, totalAmount: 0.3 },
        { description: "VAT / Tax", quantity: 1, unitAmount: 2.25, totalAmount: 2.25 },
        { description: "Payment processing fee (Pesepay)", quantity: 1, unitAmount: 0.31, totalAmount: 0.31 },
      ],
    });

    expect(email.html).toContain("Bank &amp; settlement fee");
    expect(email.html).toContain("$0.30 USD");
    expect(email.html).toContain("VAT / Tax");
    expect(email.html).toContain("$2.25 USD");
    expect(email.html).toContain("Payment processing fee (Pesepay)");
    expect(email.html).toContain("$0.31 USD");
    expect(email.html).toContain("$17.86 USD");
    expect(email.text).toContain("Bank & settlement fee");
    expect(email.text).toContain("Payment processing fee (Pesepay)");
    expect(email.text).toContain("Total Paid: $17.86 USD");
  });
});
