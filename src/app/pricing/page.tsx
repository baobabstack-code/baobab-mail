import type { Metadata } from "next";
import PricingPageBody from "@/components/PricingPageBody";
import { SiteShell } from "@/components/ui/SiteChrome";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd, buildFaqJsonLd } from "@/lib/seo";
import { absoluteUrl, site } from "@/config/site";

const title = "Pricing — Free 5,000 Transactional Emails/Month";
const description = `Simple, transparent SaaS pricing for ${site.name}. Start free with 5,000 transactional emails/month, 5 verified domains, 5 inboxes, REST API, MCP server, SMTP relay, templates, and signed webhooks.`;

const PRICING_FAQS = [
  {
    q: "How does the Free plan work?",
    a: `Every new ${site.name} workspace includes 5,000 transactional emails per month (up to 200/day), 5 verified domains, 5 domain inboxes, 2,500 Audience contacts, and 30-day log retention with full access to the API, MCP server, inbound webmail, templates, webhooks, and metrics — no credit card required.`,
  },
  {
    q: "How fast can I integrate Baobab Mail into my app?",
    a: `In under 2 minutes. Generate a Bearer API key (bm_...) in your dashboard and call POST ${site.url}/api/emails from Node.js, Python, Go, PHP, Ruby, Rust, or any HTTP client — or connect over standard SMTP port 587.`,
  },
  {
    q: "Can I use both Transactional Emails and Broadcasts in one workspace?",
    a: "Yes. Transactional emails, reusable templates, Audiences, and Broadcast campaigns all live in the same dashboard and share your verified sending domains and webhook setup.",
  },
  {
    q: "How do I verify my sending domain?",
    a: `Add your domain in the Domains tab. ${site.name} generates the exact SPF, DKIM, and DMARC records to add to your DNS provider and verifies them automatically.`,
  },
  {
    q: "What happens if I exceed my monthly email quota?",
    a: "You can upgrade to a higher plan anytime from your workspace or contact our team for custom high-volume pricing without service interruption.",
  },
];

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/pricing") },
  openGraph: {
    title: `${title} | ${site.name}`,
    description,
    url: absoluteUrl("/pricing"),
    siteName: site.name,
    type: "website",
    images: DEFAULT_OG_IMAGES,
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} | ${site.name}`,
    description,
    images: DEFAULT_OG_IMAGES.map((img) => img.url),
  },
};

export default function PricingPage() {
  return (
    <SiteShell>
      <JsonLd
        data={[
          buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Pricing", path: "/pricing" },
          ]),
          buildFaqJsonLd(PRICING_FAQS),
        ]}
      />
      <PricingPageBody />
    </SiteShell>
  );
}
