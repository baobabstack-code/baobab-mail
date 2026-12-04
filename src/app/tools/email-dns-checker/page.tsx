import type { Metadata } from "next";
import EmailDnsChecker from "@/components/EmailDnsChecker";
import { SiteShell } from "@/components/ui/SiteChrome";
import { absoluteUrl, site } from "@/config/site";

const url = absoluteUrl("/tools/email-dns-checker");

export const metadata: Metadata = {
  title: "Email DNS Readiness Checker",
  description: `Check SPF, DMARC, DKIM, and MX records for any sending domain before launching production email on ${site.name}.`,
  alternates: { canonical: url },
  openGraph: {
    title: "Email DNS Readiness Checker",
    description: `Inspect public SPF, DKIM, DMARC, and MX records for any sending domain with ${site.name}.`,
    url,
    siteName: site.name,
    type: "website",
  },
};

export default function EmailDnsCheckerPage() {
  return (
    <SiteShell>
      <EmailDnsChecker />
    </SiteShell>
  );
}
