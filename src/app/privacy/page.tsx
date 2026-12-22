import type { Metadata } from "next";
import { site } from "@/config/site";
import { SiteShell } from "@/components/ui/SiteChrome";
import { Container, Eyebrow, PanelCard } from "@/components/ui/Layout";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";

const title = "Privacy Policy";
const description = `How ${site.company} collects, uses, and protects your data on ${site.name}.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/privacy" },
  openGraph: {
    title: `${title} | ${site.name}`,
    description,
    url: `${site.url}/privacy`,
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

export default function PrivacyPage() {
  return (
    <SiteShell>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Privacy Policy", path: "/privacy" },
        ])}
      />
      <section style={{ padding: "56px 0 32px", background: "var(--bg-hero)", borderBottom: "1px solid var(--border-subtle)" }}>
        <Container narrow>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Eyebrow>Legal &amp; Privacy</Eyebrow>
            <h1 className="rs-h1" style={{ fontSize: "clamp(30px, 4vw, 44px)" }}>
              Privacy Policy
            </h1>
            <p className="rs-lead" style={{ margin: 0 }}>
              Last updated: December 5, 2026 · Operated by {site.company} ({site.url})
            </p>
          </div>
        </Container>
      </section>

      <section style={{ padding: "40px 0 80px" }}>
        <Container narrow>
          <PanelCard style={{ display: "flex", flexDirection: "column", gap: 22, lineHeight: 1.7, color: "var(--text-secondary)", fontSize: 14.5 }}>
            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>1. Information We Collect</h2>
              <p style={{ margin: 0 }}>
                When you create a {site.name} workspace, we collect account information such as your name, email address,
                bcrypt-hashed password, sending domains, DNS verification status, API key metadata (hashes only),
                email templates, audience contacts, outbound/inbound email logs, webhook configurations, and ICANN
                registrant details if you register domains through our reseller storefront.
              </p>
            </div>

            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>2. How We Use Information</h2>
              <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>
                <li>Authenticate your workspace, issue scoped API keys, and enforce plan quotas.</li>
                <li>Deliver transactional emails, broadcasts, and inbound webmail replies on your verified domains.</li>
                <li>Process delivery, bounce, complaint, open, click, and one-click unsubscribe events to protect sender reputation.</li>
                <li>Verify DNS records (SPF, DKIM, DMARC, MX) and provision domain registrations with ICANN-accredited registrars.</li>
                <li>Prevent abuse, spam, phishing, unauthorized access, and denial-of-service attacks.</li>
              </ul>
            </div>

            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>3. Subprocessors &amp; Infrastructure</h2>
              <p style={{ margin: 0 }}>
                {site.name} uses trusted cloud subprocessors strictly to deliver the service: <strong>Vercel</strong>{" "}
                (application hosting), <strong>Neon PostgreSQL</strong> (encrypted database storage),{" "}
                <strong>Amazon Web Services (SES &amp; SNS)</strong> (email transport and delivery events),{" "}
                <strong>Name.com</strong> (ICANN domain registrar operations when you purchase domains), and{" "}
                <strong>Pesepay</strong> (payment processing for EcoCash, InnBucks, O&apos;mari, Zimswitch, Visa, and
                Mastercard). We never sell your data or your
                recipients&apos; email addresses to third parties.
              </p>
            </div>

            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>4. Data Retention &amp; Security</h2>
              <p style={{ margin: 0 }}>
                All traffic is encrypted in transit via HTTPS/TLS. Passwords are stored using bcrypt hashing, API keys
                are stored as SHA-256 digests, and outbound webhooks are signed with HMAC-SHA256. Email &amp; API logs
                are retained according to your plan tier (1 to 90 days) unless deleted earlier. Hard-bounce and
                unsubscribe suppressions are retained to ensure we do not re-email opted-out recipients.
              </p>
            </div>

            <div>
              <h2 className="rs-h3" style={{ color: "var(--text-primary)", marginBottom: 8 }}>5. Your Rights (GDPR / Privacy)</h2>
              <p style={{ margin: 0 }}>
                You may export your contacts, delete domains, templates, audiences, or request full workspace deletion at
                any time. Recipients can unsubscribe from broadcasts with one click via RFC 8058 unsubscribe headers.
                For privacy requests, email{" "}
                <a href={`mailto:${site.contactEmail}`} style={{ color: "var(--accent)" }}>
                  {site.contactEmail}
                </a>{" "}
                or visit{" "}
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
