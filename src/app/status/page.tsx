import type { Metadata } from "next";
import { site } from "@/config/site";
import StatusPageBody from "@/components/StatusPageBody";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";

const title = "System Status";
const description = `Live operational status for ${site.name} API, transactional email delivery, inbound mailboxes, and domain services.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/status" },
  openGraph: {
    title: `${title} | ${site.name}`,
    description,
    url: `${site.url}/status`,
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

export default function StatusPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "System Status", path: "/status" },
        ])}
      />
      <StatusPageBody />
    </>
  );
}
