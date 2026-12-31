import type { Metadata } from "next";
import EmailHtmlChecker from "@/components/EmailHtmlChecker";
import { SiteShell } from "@/components/ui/SiteChrome";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";
import { absoluteUrl, site } from "@/config/site";

const url = absoluteUrl("/tools/email-html-checker");
const title = "Free HTML Email Compatibility & Gmail 102 KB Clip Checker";
const description = `Validate email HTML before sending. Detect Gmail 102 KB clipping, Outlook-breaking flex/grid CSS, missing alt text, blocked tags, and broken merge tags. Free tool by ${site.name}.`;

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

export default function EmailHtmlCheckerPage() {
  return (
    <SiteShell>
      <JsonLd
        data={[
          buildBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "HTML Email Checker", path: "/tools/email-html-checker" },
          ]),
        ]}
      />
      <EmailHtmlChecker />
    </SiteShell>
  );
}
