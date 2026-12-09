/** @jest-environment node */
import {
  decryptPesepayPayload,
  encryptPesepayPayload,
  getPlanUpgradeAmountUsd,
  isPesepayTerminalStatus,
} from "../pesepay";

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
});
