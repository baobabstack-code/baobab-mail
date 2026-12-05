import type { Metadata } from "next";
import { site } from "@/config/site";
import { buildSoftwareApplicationJsonLd } from "@/lib/seo";
import JsonLd from "@/components/seo/JsonLd";
import HomeGate from "@/components/HomeGate";
import LandingPage from "@/components/LandingPage";

export const metadata: Metadata = {
  title: `${site.name} — Transactional Email API, Inbound Webmail & Branded Templates`,
  description: site.description,
  alternates: {
    canonical: site.url,
  },
  openGraph: {
    title: `${site.name} — Email for Developers`,
    description: site.description,
    url: site.url,
    siteName: site.name,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${site.name} — Email for Developers`,
    description: site.description,
  },
};

export default function Home() {
  return (
    <>
      <JsonLd data={buildSoftwareApplicationJsonLd()} />
      <HomeGate>
        <LandingPage />
      </HomeGate>
    </>
  );
}
