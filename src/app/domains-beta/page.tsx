import type { Metadata } from "next";
import { site } from "@/config/site";
import DomainStorefrontBody from "@/components/reseller/DomainStorefrontBody";

export const metadata: Metadata = {
  title: `Domain Registration (Beta) · ${site.name}`,
  description: `Search available domains, register with WHOIS privacy, and manage nameservers directly on ${site.name} (Beta).`,
};

export default function DomainsBetaPage() {
  return <DomainStorefrontBody />;
}
