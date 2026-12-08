/** Product identity for Baobab Mail (by Baobab Stack). */
export const site = {
  name: "Baobab Mail",
  company: "Baobab Stack",
  tagline: "Email API platform by Baobab Stack",
  description:
    "Baobab Mail is a modern developer email platform by Baobab Stack. Send transactional emails, broadcasts, and branded templates with a clean REST API, automated DNS authentication, signed webhooks, and real-time analytics.",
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
