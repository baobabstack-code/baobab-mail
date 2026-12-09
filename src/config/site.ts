/** Product identity for Baobab Mail (by Baobab Stack). */
export const site = {
  name: "Baobab Mail",
  company: "Baobab Stack",
  tagline: "Modern Email API, Custom Inboxes, Campaigns & Domains by Baobab Stack",
  description:
    "Baobab Mail is the all-in-one developer email platform by Baobab Stack. Send transactional emails, run scheduled campaigns, host custom domain inboxes, register African & global domains, and connect AI agents via MCP — starting free with 3,500 emails/month.",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://baobabmail.dev").replace(/\/$/, ""),
  companyUrl: "https://www.baobabstack.co.zw",
  contactUrl: "https://www.baobabstack.co.zw/contact",
  contactEmail: "support@baobabmail.dev",
  supportEmail: "support@baobabmail.dev",
  salesEmail: "sales@baobabmail.dev",
  logo: "/brand/baobab-mark.png",
  defaultFromEmail: "noreply@baobabmail.dev",
} as const;

export function absoluteUrl(path = "/"): string {
  return `${site.url}${path.startsWith("/") ? path : `/${path}`}`;
}
