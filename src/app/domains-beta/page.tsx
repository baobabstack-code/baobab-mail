import type { Metadata } from "next";
import { absoluteUrl, site } from "@/config/site";
import DomainStorefrontBody from "@/components/reseller/DomainStorefrontBody";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";

const title = "Domain Name Search & Registration";
const description = `Search live ICANN domain availability across .com, .io, .ai, .dev, .app, and more. Register domains with WHOIS privacy and instant email DNS setup on ${site.name}.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/domains-beta") },
  openGraph: {
    title: `${title} | ${site.name}`,
    description,
    url: absoluteUrl("/domains-beta"),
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

export default function DomainsBetaPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Domain Search", path: "/domains-beta" },
        ])}
      />
      <DomainStorefrontBody />
    </>
  );
}
