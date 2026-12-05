import type { Metadata } from "next";
import { absoluteUrl, site } from "@/config/site";
import SwaggerUiBody from "@/components/SwaggerUiBody";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";

const title = "Interactive Swagger API Explorer (OpenAPI 3.0.3)";
const description = `Test all 82 ${site.name} REST API endpoints live in Swagger UI: transactional emails, batch sends, inbound mailboxes, DNS verification, templates, webhooks, and domains.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/docs/swagger") },
  openGraph: {
    title: `${title} | ${site.name}`,
    description,
    url: absoluteUrl("/docs/swagger"),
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

export default function SwaggerDocsPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "API Documentation", path: "/docs" },
          { name: "Swagger UI", path: "/docs/swagger" },
        ])}
      />
      <SwaggerUiBody />
    </>
  );
}
