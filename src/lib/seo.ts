import { absoluteUrl, site } from "@/config/site";

export const DEFAULT_OG_IMAGES = [
  {
    url: absoluteUrl("/opengraph-image"),
    width: 1200,
    height: 630,
    alt: `${site.name} — Transactional Email API, Inbound Webmail & Branded Templates`,
  },
];

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export function buildOrganizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${site.url}/#organization`,
    name: site.company,
    alternateName: site.name,
    url: site.companyUrl,
    logo: {
      "@type": "ImageObject",
      url: absoluteUrl("/brand/baobab-mark-1024.jpg"),
      width: 1024,
      height: 1024,
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: site.contactEmail,
        url: site.contactUrl,
        availableLanguage: ["English"],
      },
    ],
  };
}

export function buildWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${site.url}/#website`,
    name: site.name,
    url: site.url,
    description: site.description,
    inLanguage: "en",
    publisher: { "@id": `${site.url}/#organization` },
  };
}

export function buildSoftwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${site.url}/#software`,
    name: site.name,
    applicationCategory: "DeveloperApplication",
    applicationSubCategory: "Transactional Email API & Cloud Email Infrastructure",
    operatingSystem: "Web, REST API, SMTP",
    url: site.url,
    description: site.description,
    publisher: { "@id": `${site.url}/#organization` },
    offers: [
      {
        "@type": "Offer",
        name: "Free",
        price: "0",
        priceCurrency: "USD",
        description: "1,000 transactional emails/month (50/day), 1 verified domain, 250 contacts, REST API, SMTP relay, inbound webmail, templates, and signed webhooks.",
      },
      {
        "@type": "Offer",
        name: "Pro",
        price: "20",
        priceCurrency: "USD",
        description: "50,000 transactional emails/month, up to 10 verified domains, batch & scheduled sending, 30-day log retention.",
      },
      {
        "@type": "Offer",
        name: "Scale",
        price: "90",
        priceCurrency: "USD",
        description: "100,000 transactional emails/month, up to 1,000 verified domains, 90-day analytics & log retention.",
      },
    ],
    featureList: [
      "Developer REST Email API (OpenAPI 3.0.3 & Swagger UI)",
      "Model Context Protocol (MCP) Server for Claude, Cursor & AI Agents",
      "SMTP Port 587 STARTTLS Relay",
      "Automated SPF, 2048-bit DKIM, DMARC, and MX DNS Verification",
      "Domain-Linked Inbound Webmail & Catch-All Mailboxes",
      "Domain Brand Kit Scanner & Branded HTML Email Template Generator",
      "Audiences, Contacts CSV Bulk Import & RFC 8058 Broadcast Campaigns",
      "HMAC-SHA256 Signed Delivery, Bounce, Open & Click Webhooks",
      "ICANN Domain Search & Registration Storefront",
    ],
  };
}

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function buildFaqJsonLd(faqs: ReadonlyArray<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };
}

export function buildDnsCheckerAppJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: `${site.name} Email DNS Readiness Checker`,
    url: absoluteUrl("/tools/email-dns-checker"),
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    description:
      "Free instant DNS lookup tool to validate SPF, DKIM, DMARC, and MX records for any sending domain.",
    publisher: { "@id": `${site.url}/#organization` },
  };
}
