import type { Metadata } from "next";
import { site } from "@/config/site";
import { buildFaqJsonLd, buildSoftwareApplicationJsonLd, DEFAULT_OG_IMAGES } from "@/lib/seo";
import { HOMEPAGE_FAQS } from "@/data/homepage-faqs";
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
    locale: "en_US",
    type: "website",
    images: DEFAULT_OG_IMAGES,
  },
  twitter: {
    card: "summary_large_image",
    title: `${site.name} — Email for Developers`,
    description: site.description,
    images: DEFAULT_OG_IMAGES,
  },
};

export default function Home() {
  return (
    <>
      <JsonLd data={[buildSoftwareApplicationJsonLd(), buildFaqJsonLd(HOMEPAGE_FAQS)]} />
      <HomeGate>
        <LandingPage />
      </HomeGate>
    </>
  );
}
