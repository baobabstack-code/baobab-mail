export interface AfricanTldSpec {
  tld: string;
  country: string;
  wholesale_cost: number;
  retail_register_price: number;
  retail_renew_price: number;
  retail_transfer_price: number;
  is_privacy_available: boolean;
  featured?: boolean;
}

/**
 * Curated African ccTLD & Pan-African TLD catalogue for Baobab Mail Domain Storefront.
 * Wholesale & retail USD prices can be customized anytime in /admin.
 */
export const AFRICAN_TLDS: AfricanTldSpec[] = [
  {
    tld: ".co.zw",
    country: "Zimbabwe",
    wholesale_cost: 6.5,
    retail_register_price: 12.99,
    retail_renew_price: 12.99,
    retail_transfer_price: 12.99,
    is_privacy_available: false,
    featured: true,
  },
  {
    tld: ".org.zw",
    country: "Zimbabwe",
    wholesale_cost: 6.5,
    retail_register_price: 12.99,
    retail_renew_price: 12.99,
    retail_transfer_price: 12.99,
    is_privacy_available: false,
  },
  {
    tld: ".ac.zw",
    country: "Zimbabwe (Academic)",
    wholesale_cost: 6.5,
    retail_register_price: 12.99,
    retail_renew_price: 12.99,
    retail_transfer_price: 12.99,
    is_privacy_available: false,
  },
  {
    tld: ".co.za",
    country: "South Africa",
    wholesale_cost: 6.5,
    retail_register_price: 11.99,
    retail_renew_price: 11.99,
    retail_transfer_price: 11.99,
    is_privacy_available: true,
    featured: true,
  },
  {
    tld: ".org.za",
    country: "South Africa",
    wholesale_cost: 6.5,
    retail_register_price: 11.99,
    retail_renew_price: 11.99,
    retail_transfer_price: 11.99,
    is_privacy_available: true,
  },
  {
    tld: ".net.za",
    country: "South Africa",
    wholesale_cost: 6.5,
    retail_register_price: 11.99,
    retail_renew_price: 11.99,
    retail_transfer_price: 11.99,
    is_privacy_available: true,
  },
  {
    tld: ".web.za",
    country: "South Africa",
    wholesale_cost: 6.5,
    retail_register_price: 11.99,
    retail_renew_price: 11.99,
    retail_transfer_price: 11.99,
    is_privacy_available: true,
  },
  {
    tld: ".africa",
    country: "Pan-African",
    wholesale_cost: 14.0,
    retail_register_price: 19.99,
    retail_renew_price: 19.99,
    retail_transfer_price: 19.99,
    is_privacy_available: true,
    featured: true,
  },
  {
    tld: ".co.ke",
    country: "Kenya",
    wholesale_cost: 10.0,
    retail_register_price: 14.99,
    retail_renew_price: 14.99,
    retail_transfer_price: 14.99,
    is_privacy_available: true,
    featured: true,
  },
  {
    tld: ".ke",
    country: "Kenya",
    wholesale_cost: 28.0,
    retail_register_price: 36.99,
    retail_renew_price: 36.99,
    retail_transfer_price: 36.99,
    is_privacy_available: true,
  },
  {
    tld: ".com.ng",
    country: "Nigeria",
    wholesale_cost: 6.0,
    retail_register_price: 9.99,
    retail_renew_price: 9.99,
    retail_transfer_price: 9.99,
    is_privacy_available: true,
    featured: true,
  },
  {
    tld: ".ng",
    country: "Nigeria",
    wholesale_cost: 12.0,
    retail_register_price: 17.99,
    retail_renew_price: 17.99,
    retail_transfer_price: 17.99,
    is_privacy_available: true,
  },
  {
    tld: ".co.bw",
    country: "Botswana",
    wholesale_cost: 14.0,
    retail_register_price: 19.99,
    retail_renew_price: 19.99,
    retail_transfer_price: 19.99,
    is_privacy_available: false,
    featured: true,
  },
  {
    tld: ".co.tz",
    country: "Tanzania",
    wholesale_cost: 14.0,
    retail_register_price: 19.99,
    retail_renew_price: 19.99,
    retail_transfer_price: 19.99,
    is_privacy_available: false,
  },
  {
    tld: ".co.ug",
    country: "Uganda",
    wholesale_cost: 25.0,
    retail_register_price: 34.99,
    retail_renew_price: 34.99,
    retail_transfer_price: 34.99,
    is_privacy_available: false,
  },
  {
    tld: ".com.gh",
    country: "Ghana",
    wholesale_cost: 35.0,
    retail_register_price: 46.99,
    retail_renew_price: 46.99,
    retail_transfer_price: 46.99,
    is_privacy_available: false,
  },
  {
    tld: ".co.zm",
    country: "Zambia",
    wholesale_cost: 24.0,
    retail_register_price: 32.99,
    retail_renew_price: 32.99,
    retail_transfer_price: 32.99,
    is_privacy_available: false,
  },
  {
    tld: ".rw",
    country: "Rwanda",
    wholesale_cost: 18.0,
    retail_register_price: 24.99,
    retail_renew_price: 24.99,
    retail_transfer_price: 24.99,
    is_privacy_available: false,
  },
  {
    tld: ".na",
    country: "Namibia",
    wholesale_cost: 38.0,
    retail_register_price: 49.99,
    retail_renew_price: 49.99,
    retail_transfer_price: 49.99,
    is_privacy_available: false,
  },
];

export const AFRICAN_TLD_SET = new Set(AFRICAN_TLDS.map((t) => t.tld.toLowerCase()));

export function isAfricanTld(tld: string): boolean {
  const clean = tld.trim().toLowerCase();
  const normalized = clean.startsWith(".") ? clean : `.${clean}`;
  return AFRICAN_TLD_SET.has(normalized);
}
