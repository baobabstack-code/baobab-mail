import type { Metadata } from "next";
import { absoluteUrl, site } from "@/config/site";
import DomainStorefrontBody from "@/components/reseller/DomainStorefrontBody";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";

const title = "Domain Search & Registration — .co.za, .com, .io, .dev, .ai";
const description = `Search and register 83 auto-registrable ICANN domains including .co.za, .com, .io, .dev, and .ai with instant email DNS setup on ${site.name}.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/domains") },
  openGraph: {
    title: `${title} | ${site.name}`,
    description,
    url: absoluteUrl("/domains"),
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

export default function DomainsStorePage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Domains", path: "/domains" },
        ])}
      />
      <DomainStorefrontBody />
    </>
  );
}
