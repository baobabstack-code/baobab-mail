import { absoluteUrl, site } from "@/config/site";

export const DEFAULT_OG_IMAGES = [
  {
    url: absoluteUrl("/opengraph-image"),
    width: 1200,
    height: 630,
    alt: `${site.name} — Email API, Custom Inboxes, Campaigns & African/Global Domains`,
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
    sameAs: [site.companyUrl, "https://github.com/baobabstack-code/baobab-mail"],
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
        description: "3,500 transactional emails/month (150/day), 5 verified domains, 5 inboxes, 1,000 contacts, 30-day retention, REST API, MCP server, SMTP relay, templates, and signed webhooks.",
      },
      {
        "@type": "Offer",
        name: "Pro",
        price: "15",
        priceCurrency: "USD",
        description: "75,000 transactional emails/month, 25 verified domains, 25 inboxes included, 25,000 contacts, batch & scheduled sending, 60-day log retention.",
      },
      {
        "@type": "Offer",
        name: "Scale",
        price: "49",
        priceCurrency: "USD",
        description: "250,000 transactional emails/month, unlimited verified domains & inboxes, 100,000 contacts, 180-day analytics & log retention.",
      },
    ],
    featureList: [
      "Developer REST Email API (119 OpenAPI 3.0.3 endpoints & Swagger UI)",
      "Zero-dependency Node.js/TypeScript & Python SDKs v1.1.0 + Vercel AI SDK (baobabmail-ai-sdk)",
      "18-Tool Model Context Protocol (MCP) Server v1.2.0 for Claude, Cursor & AI Agents",
      "Cloud Email Sandbox Mode (sandbox: true & Sandbox API Keys)",
      "HTML Email Compatibility & Gmail 102 KB Clip Checker",
      "Event-Triggered Email Automations with Goal Exits, Webhooks & A/B Split Steps",
      "Visual Drag-and-Drop Email Builder with Brand Kit Sync & Light/Dark Preview",
      "Dynamic Segments, Custom JSON Attributes, Engagement Scoring & Sunset Rules",
      "Broadcast Campaigns with A/B Testing & RFC 8058 One-Click Unsubscribe",
      "Smart Inbound Routing Rules, Custom Labels & Team Shared Inboxes with Notes",
      "SMTP Port 587 STARTTLS Relay & Automated SPF/DKIM/DMARC/MX Verification",
      "76 Auto-Registered Global & African ICANN TLDs",
      "Local & Global Billing (EcoCash, InnBucks, O'mari, Zimswitch, Visa, Mastercard)",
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
