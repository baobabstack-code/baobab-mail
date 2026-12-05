import type { Metadata } from "next";
import { absoluteUrl, site } from "@/config/site";
import DocsPageBody from "@/components/DocsPageBody";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";

const title = "API Documentation & REST Reference";
const description = `Complete REST API documentation, OpenAPI 3.0.3 Swagger explorer, SMTP relay guides, signed webhooks, and one-click unsubscribe for ${site.name}.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/docs") },
  openGraph: {
    title: `${title} | ${site.name}`,
    description,
    url: absoluteUrl("/docs"),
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

export default function DocsPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "API Documentation", path: "/docs" },
        ])}
      />
      <DocsPageBody />
    </>
  );
}
