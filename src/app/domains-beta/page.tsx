import type { Metadata } from "next";
import { absoluteUrl, site } from "@/config/site";
import DomainStorefrontBody from "@/components/reseller/DomainStorefrontBody";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";

const title = "African & Global Domain Search — .co.zw, .co.za, .africa, .com";
const description = `Search and register African and global domains including .co.zw, .co.za, .africa, .co.ke, .com.ng, .co.bw, .com, .io, and .dev with instant email DNS setup on ${site.name}.`;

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
