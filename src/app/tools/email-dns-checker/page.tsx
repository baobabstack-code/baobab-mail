import type { Metadata } from "next";
import EmailDnsChecker from "@/components/EmailDnsChecker";
import { SiteShell } from "@/components/ui/SiteChrome";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd, buildDnsCheckerAppJsonLd } from "@/lib/seo";
import { absoluteUrl, site } from "@/config/site";

const url = absoluteUrl("/tools/email-dns-checker");
const title = "Free Email DNS Checker (SPF, DKIM, DMARC & MX)";
const description = `Instantly validate SPF, DKIM, DMARC, and MX records for any domain before sending production email. Free deliverability diagnostic tool by ${site.name}.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: {
    title: `${title} | ${site.name}`,
    description,
    url,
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

export default function EmailDnsCheckerPage() {
  return (
    <SiteShell>
      <JsonLd
        data={[
          buildDnsCheckerAppJsonLd(),
          buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Email DNS Checker", path: "/tools/email-dns-checker" },
          ]),
        ]}
      />
      <EmailDnsChecker />
    </SiteShell>
  );
}
