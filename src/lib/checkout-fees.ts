import { getPlatformSettings, type PlatformSettingsMap } from "./admin-portal";

export interface CheckoutFeeConfig {
  passFeesToCustomer: boolean;
  pesepayCustomerPaysFee: boolean;
  bankFeePercent: number;
  bankFeeFlatUsd: number;
  bankFeeLabel: string;
  taxRatePercent: number;
  taxLabel: string;
}

export interface CheckoutFeeBreakdown {
  subtotalUsd: number;
  bankFeePercent: number;
  bankFeeFlatUsd: number;
  bankFeeLabel: string;
  bankFeeUsd: number;
  taxRatePercent: number;
  taxLabel: string;
  taxUsd: number;
  totalBeforeGatewayUsd: number;
  passFeesToCustomer: boolean;
  pesepayCustomerPaysFee: boolean;
}

export const DEFAULT_CHECKOUT_FEE_CONFIG: CheckoutFeeConfig = {
  passFeesToCustomer: true,
  pesepayCustomerPaysFee: true,
  bankFeePercent: 2,
  bankFeeFlatUsd: 0,
  bankFeeLabel: "Bank & settlement fee",
  taxRatePercent: 0,
  taxLabel: "VAT / Tax",
};

export function roundUsd(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function feeConfigFromPlatformSettings(
  settings: Partial<PlatformSettingsMap>
): CheckoutFeeConfig {
  return {
    passFeesToCustomer:
      typeof settings.pass_fees_to_customer === "boolean"
        ? settings.pass_fees_to_customer
        : DEFAULT_CHECKOUT_FEE_CONFIG.passFeesToCustomer,
    pesepayCustomerPaysFee:
      typeof settings.pesepay_customer_pays_fee === "boolean"
        ? settings.pesepay_customer_pays_fee
        : DEFAULT_CHECKOUT_FEE_CONFIG.pesepayCustomerPaysFee,
    bankFeePercent:
      typeof settings.bank_fee_percent === "number" && Number.isFinite(settings.bank_fee_percent)
        ? Math.max(0, Math.min(25, settings.bank_fee_percent))
        : DEFAULT_CHECKOUT_FEE_CONFIG.bankFeePercent,
    bankFeeFlatUsd:
      typeof settings.bank_fee_flat_usd === "number" && Number.isFinite(settings.bank_fee_flat_usd)
        ? Math.max(0, Math.min(50, settings.bank_fee_flat_usd))
        : DEFAULT_CHECKOUT_FEE_CONFIG.bankFeeFlatUsd,
    bankFeeLabel:
      typeof settings.bank_fee_label === "string" && settings.bank_fee_label.trim()
        ? settings.bank_fee_label.trim().slice(0, 60)
        : DEFAULT_CHECKOUT_FEE_CONFIG.bankFeeLabel,
    taxRatePercent:
      typeof settings.tax_rate_percent === "number" && Number.isFinite(settings.tax_rate_percent)
        ? Math.max(0, Math.min(40, settings.tax_rate_percent))
        : DEFAULT_CHECKOUT_FEE_CONFIG.taxRatePercent,
    taxLabel:
      typeof settings.tax_label === "string" && settings.tax_label.trim()
        ? settings.tax_label.trim().slice(0, 40)
        : DEFAULT_CHECKOUT_FEE_CONFIG.taxLabel,
  };
}

export async function getCheckoutFeeConfig(): Promise<CheckoutFeeConfig> {
  try {
    const settings = await getPlatformSettings();
    return feeConfigFromPlatformSettings(settings);
  } catch (err) {
    console.error("Failed to load checkout fee config from platform_settings, using defaults:", err);
    return { ...DEFAULT_CHECKOUT_FEE_CONFIG };
  }
}

export function calculateCheckoutFees(
  subtotalUsd: number,
  config: CheckoutFeeConfig = DEFAULT_CHECKOUT_FEE_CONFIG
): CheckoutFeeBreakdown {
  const subtotal = roundUsd(Math.max(0, Number.isFinite(subtotalUsd) ? subtotalUsd : 0));

  if (!config.passFeesToCustomer || subtotal <= 0) {
    return {
      subtotalUsd: subtotal,
      bankFeePercent: 0,
      bankFeeFlatUsd: 0,
      bankFeeLabel: config.bankFeeLabel || DEFAULT_CHECKOUT_FEE_CONFIG.bankFeeLabel,
      bankFeeUsd: 0,
      taxRatePercent: 0,
      taxLabel: config.taxLabel || DEFAULT_CHECKOUT_FEE_CONFIG.taxLabel,
      taxUsd: 0,
      totalBeforeGatewayUsd: subtotal,
      passFeesToCustomer: Boolean(config.passFeesToCustomer),
      pesepayCustomerPaysFee: Boolean(config.pesepayCustomerPaysFee),
    };
  }

  const effectiveBankFeePercent = Math.max(0, Number.isFinite(config.bankFeePercent) ? config.bankFeePercent : 0);
  const effectiveBankFeeFlat = Math.max(0, Number.isFinite(config.bankFeeFlatUsd) ? config.bankFeeFlatUsd : 0);
  const effectiveTaxPercent = Math.max(0, Number.isFinite(config.taxRatePercent) ? config.taxRatePercent : 0);

  const bankFeeUsd = roundUsd((subtotal * effectiveBankFeePercent) / 100 + effectiveBankFeeFlat);
  const taxUsd = roundUsd((subtotal * effectiveTaxPercent) / 100);
  const totalBeforeGatewayUsd = roundUsd(subtotal + bankFeeUsd + taxUsd);

  return {
    subtotalUsd: subtotal,
    bankFeePercent: effectiveBankFeePercent,
    bankFeeFlatUsd: effectiveBankFeeFlat,
    bankFeeLabel: config.bankFeeLabel || DEFAULT_CHECKOUT_FEE_CONFIG.bankFeeLabel,
    bankFeeUsd,
    taxRatePercent: effectiveTaxPercent,
    taxLabel: config.taxLabel || DEFAULT_CHECKOUT_FEE_CONFIG.taxLabel,
    taxUsd,
    totalBeforeGatewayUsd,
    passFeesToCustomer: true,
    pesepayCustomerPaysFee: Boolean(config.pesepayCustomerPaysFee),
  };
}
