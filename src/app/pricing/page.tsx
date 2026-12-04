import type { Metadata } from "next";
import PricingPageBody from "@/components/PricingPageBody";
import { SiteShell } from "@/components/ui/SiteChrome";
import { absoluteUrl, site } from "@/config/site";

const title = "Pricing";
const description = `Simple, transparent SaaS pricing for ${site.name}. Start free with 3,000 emails/month and scale effortlessly for transactional emails and marketing broadcasts.`;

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
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} | ${site.name}`,
    description,
  },
};

export default function PricingPage() {
  return (
    <SiteShell>
      <PricingPageBody />
    </SiteShell>
  );
}
