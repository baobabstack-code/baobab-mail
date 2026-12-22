/** @jest-environment node */
import {
  DEFAULT_CHECKOUT_FEE_CONFIG,
  calculateCheckoutFees,
  feeConfigFromPlatformSettings,
  roundUsd,
} from "../checkout-fees";

describe("Checkout Fee & Tax Pass-Through Calculator", () => {
  it("applies default 2% bank fee and 0% tax on a $15.00 Pro plan", () => {
    const out = calculateCheckoutFees(15, DEFAULT_CHECKOUT_FEE_CONFIG);
    expect(out.subtotalUsd).toBe(15);
    expect(out.bankFeePercent).toBe(2);
    expect(out.bankFeeFlatUsd).toBe(0);
    expect(out.bankFeeUsd).toBe(0.3);
    expect(out.taxRatePercent).toBe(0);
    expect(out.taxUsd).toBe(0);
    expect(out.totalBeforeGatewayUsd).toBe(15.3);
    expect(out.passFeesToCustomer).toBe(true);
    expect(out.pesepayCustomerPaysFee).toBe(true);
  });

  it("calculates combined percent + flat bank fee and 15% VAT with exact cent rounding", () => {
    const out = calculateCheckoutFees(13.49, {
      passFeesToCustomer: true,
      pesepayCustomerPaysFee: true,
      bankFeePercent: 2,
      bankFeeFlatUsd: 0.25,
      bankFeeLabel: "Bank & IMTT fee",
      taxRatePercent: 15,
      taxLabel: "VAT",
    });

    // 13.49 * 0.02 = 0.2698 + 0.25 = 0.5198 -> 0.52
    expect(out.bankFeeUsd).toBe(0.52);
    // 13.49 * 0.15 = 2.0235 -> 2.02
    expect(out.taxUsd).toBe(2.02);
    // 13.49 + 0.52 + 2.02 = 16.03
    expect(out.totalBeforeGatewayUsd).toBe(16.03);
    expect(out.bankFeeLabel).toBe("Bank & IMTT fee");
    expect(out.taxLabel).toBe("VAT");
  });

  it("zeros out bank fees and taxes when passFeesToCustomer is false", () => {
    const out = calculateCheckoutFees(49, {
      passFeesToCustomer: false,
      pesepayCustomerPaysFee: false,
      bankFeePercent: 3.5,
      bankFeeFlatUsd: 1,
      bankFeeLabel: "Bank fee",
      taxRatePercent: 15,
      taxLabel: "VAT",
    });

    expect(out.subtotalUsd).toBe(49);
    expect(out.bankFeeUsd).toBe(0);
    expect(out.taxUsd).toBe(0);
    expect(out.bankFeePercent).toBe(0);
    expect(out.bankFeeFlatUsd).toBe(0);
    expect(out.taxRatePercent).toBe(0);
    expect(out.totalBeforeGatewayUsd).toBe(49);
    expect(out.passFeesToCustomer).toBe(false);
    expect(out.pesepayCustomerPaysFee).toBe(false);
  });

  it("returns safe zeros for zero, negative, or non-finite subtotals", () => {
    for (const bad of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      const out = calculateCheckoutFees(bad, DEFAULT_CHECKOUT_FEE_CONFIG);
      expect(out.subtotalUsd).toBe(0);
      expect(out.bankFeeUsd).toBe(0);
      expect(out.taxUsd).toBe(0);
      expect(out.totalBeforeGatewayUsd).toBe(0);
    }
    expect(roundUsd(1.005)).toBe(1.01);
  });

  it("clamps platform settings cleanly via feeConfigFromPlatformSettings", () => {
    const cfg = feeConfigFromPlatformSettings({
      pass_fees_to_customer: true,
      pesepay_customer_pays_fee: false,
      bank_fee_percent: 99,
      bank_fee_flat_usd: -5,
      bank_fee_label: "  Settlement Fee  ",
      tax_rate_percent: 15,
      tax_label: "  ZIMRA VAT  ",
    });

    expect(cfg.passFeesToCustomer).toBe(true);
    expect(cfg.pesepayCustomerPaysFee).toBe(false);
    expect(cfg.bankFeePercent).toBe(25);
    expect(cfg.bankFeeFlatUsd).toBe(0);
    expect(cfg.bankFeeLabel).toBe("Settlement Fee");
    expect(cfg.taxRatePercent).toBe(15);
    expect(cfg.taxLabel).toBe("ZIMRA VAT");
  });
});
