import type { Metadata } from "next";
import { site } from "@/config/site";
import { SiteShell } from "@/components/ui/SiteChrome";
import { Container, Eyebrow, PanelCard } from "@/components/ui/Layout";
import { Alert } from "@/components/ui/primitives";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";

const title = "Terms of Service & Anti-Spam Policy";
const description = `Terms of Service, Acceptable Use, and Anti-Spam Policy for ${site.name} by ${site.company}.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/terms" },
  openGraph: {
    title: `${title} | ${site.name}`,
    description,
    url: `${site.url}/terms`,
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

export default function TermsPage() {
  return (
    <SiteShell>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Terms & Anti-Spam Policy", path: "/terms" },
        ])}
      />
      <section style={{ padding: "56px 0 32px", background: "var(--bg-hero)", borderBottom: "1px solid var(--border-subtle)" }}>
        <Container narrow>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Eyebrow>Legal &amp; Acceptable Use</Eyebrow>
            <h1 className="rs-h1" style={{ fontSize: "clamp(30px, 4vw, 44px)" }}>
              Terms of Service &amp; Anti-Spam Policy
            </h1>
            <p className="rs-lead" style={{ margin: 0 }}>
              Last updated: December 5, 2026 · Operated by {site.company}
            </p>
          </div>
        </Container>
      </section>

      <section style={{ padding: "40px 0 80px" }}>
        <Container narrow>
          <PanelCard style={{ display: "flex", flexDirection: "column", gap: 22, lineHeight: 1.7, color: "var(--text-secondary)", fontSize: 14.5 }}>
            <Alert intent="warning" title="Zero-Tolerance Anti-Spam Policy">
              To protect deliverability for every customer on {site.name}, unsolicited bulk email (spam), purchased or
              scraped recipient lists, phishing, and malware are strictly prohibited and result in immediate account
              suspension.
            </Alert>

            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>1. Account Eligibility &amp; Verification</h2>
              <p style={{ margin: 0 }}>
                By creating an account on {site.name}, you agree to provide accurate contact information, verify your
                account email address before sending outbound messages, and maintain security over your password and{" "}
                <code className="rs-mono">bm_...</code> API keys. You are responsible for all activity initiated under
                your credentials.
              </p>
            </div>

            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>2. Acceptable Use &amp; Email Deliverability Standards</h2>
              <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>
                <li>Send only to recipients who have explicitly opted in or have an active transactional relationship with your service.</li>
                <li>Maintain a hard-bounce rate below <strong>2%</strong> and a spam complaint rate below <strong>0.1%</strong>.</li>
                <li>Never send phishing, credential harvesting, spoofing, illegal content, or malware.</li>
                <li>Respect all unsubscribe and suppression records; do not circumvent RFC 8058 unsubscribe headers or suppression lists.</li>
                <li>Only send from domains you own or are explicitly authorized to authenticate via SPF, DKIM, and DMARC.</li>
              </ul>
            </div>

            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>3. Domain Registration &amp; Reseller Terms</h2>
              <p style={{ margin: 0 }}>
                Domain registrations purchased through {site.name} are provisioned through ICANN-accredited registrar
                partners and are subject to ICANN policies and applicable registry rules. Domain registration fees are
                generally non-refundable once submitted to the registry.
              </p>
            </div>

            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>4. Plan Quotas, Suspension &amp; Availability</h2>
              <p style={{ margin: 0 }}>
                Usage is governed by your workspace&apos;s plan limits (daily/monthly email quotas, domain limits, and log
                retention). {site.company} may throttle or suspend sending immediately if abnormal bounce spikes, abuse
                reports, or policy violations are detected. The service is provided on an &ldquo;as-is&rdquo; and
                &ldquo;as-available&rdquo; basis unless governed by a separate written Enterprise SLA.
              </p>
            </div>

            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>5. Abuse Reports &amp; Contact</h2>
              <p style={{ margin: 0 }}>
                To report abuse, spam, or questions regarding these terms, contact{" "}
                <a href={`mailto:${site.contactEmail}`} style={{ color: "var(--accent)" }}>
                  {site.contactEmail}
                </a>{" "}
                or reach {site.company} at{" "}
                <a href={site.contactUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>
                  {site.contactUrl}
                </a>
                .
              </p>
            </div>
          </PanelCard>
        </Container>
      </section>
    </SiteShell>
  );
}
