import type { Metadata } from "next";
import { ShieldCheck, Lock, KeyRound, Activity, MailCheck, Server } from "lucide-react";
import { SiteShell } from "@/components/ui/SiteChrome";
import { Container, Eyebrow, PageHeader, Section } from "@/components/ui/Layout";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";
import { absoluteUrl, site } from "@/config/site";

const title = "Security & Deliverability";
const description = `How ${site.name} protects your transactional emails, API keys, webhooks, and domain sender reputation with TLS, 2048-bit DKIM, SPF, DMARC, HMAC-SHA256 webhooks, and automated abuse guardrails.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/security") },
  openGraph: {
    title: `${title} · ${site.name}`,
    description,
    url: absoluteUrl("/security"),
    images: DEFAULT_OG_IMAGES,
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} · ${site.name}`,
    description,
    images: [absoluteUrl("/opengraph-image")],
  },
};

const PILLARS = [
  {
    icon: MailCheck,
    title: "Enforced SPF, 2048-bit DKIM, DMARC & Custom MAIL FROM",
    body: "Every verified sending domain is configured with 2048-bit Easy DKIM CNAMEs, SPF authorization, DMARC policies, and aligned MAIL FROM records so mailbox providers verify message authenticity automatically.",
  },
  {
    icon: Lock,
    title: "TLS Everywhere & HSTS Preload",
    body: "All API, dashboard, MCP, and webhook traffic is encrypted over HTTPS with Strict-Transport-Security (2-year max-age, includeSubDomains, preload). Outbound SMTP relay enforces STARTTLS on port 587.",
  },
  {
    icon: KeyRound,
    title: "Scoped API Keys & Hashed Credentials",
    body: "API keys (bm_...) are SHA-256 hashed at rest, shown once on creation, and can be restricted to a single sending domain or full workspace access. Passwords use strong salted bcrypt hashing.",
  },
  {
    icon: ShieldCheck,
    title: "HMAC-SHA256 Webhooks & X.509 SNS Verification",
    body: "Outbound delivery, bounce, open, click, and complaint webhooks are signed with your per-endpoint secret (whsec_...). Inbound AWS SNS event and email webhooks verify X.509 certificates and pinned topic ARNs before processing.",
  },
  {
    icon: Activity,
    title: "Automated Bounce & Complaint Circuit Breakers",
    body: "Real-time suppression lists block repeat sends to hard-bounced, complained, or unsubscribed recipients. Workspaces exceeding 5% bounce rate or 0.1% complaint rate are automatically paused to protect shared IP reputation.",
  },
  {
    icon: Server,
    title: "RFC 8058 One-Click Unsubscribe, RBAC & Audit Trails",
    body: "Campaigns automatically inject List-Unsubscribe and List-Unsubscribe-Post headers. Administrative actions, custom roles, and impersonation sessions are recorded in an immutable audit log alongside clear plan retention windows (30 to 365 days).",
  },
];

export default function SecurityPage() {
  return (
    <SiteShell>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Security & Deliverability", path: "/security" },
        ])}
      />
      <Section>
        <Container>
          <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
            <div style={{ maxWidth: 680 }}>
              <Eyebrow>Trust &amp; Infrastructure</Eyebrow>
              <PageHeader
                title="Security &amp; Deliverability"
                description={`Built from day one to protect your domain reputation, API credentials, and recipient privacy across every transactional email, broadcast, and inbound mailbox on ${site.name}.`}
              />
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
                gap: 16,
              }}
            >
              {PILLARS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rs-card rs-card-pad"
                    style={{ display: "flex", flexDirection: "column", gap: 10 }}
                  >
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 9,
                        display: "grid",
                        placeItems: "center",
                        background: "var(--bg-muted, rgba(255,255,255,0.06))",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <Icon size={17} />
                    </div>
                    <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{item.title}</h2>
                    <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: "var(--text-secondary)" }}>
                      {item.body}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <h2 className="rs-h3" style={{ margin: 0 }}>Responsible Disclosure &amp; Abuse Reporting</h2>
              <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)", lineHeight: 1.65 }}>
                To report a security vulnerability or email abuse involving a {site.name} domain, contact{" "}
                <a href={`mailto:${site.contactEmail}`} style={{ color: "var(--text-primary)" }}>
                  {site.contactEmail}
                </a>{" "}
                or reach out via{" "}
                <a href={site.contactUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--text-primary)" }}>
                  {site.company}
                </a>
                .
              </p>
            </div>
          </div>
        </Container>
      </Section>
    </SiteShell>
  );
}
