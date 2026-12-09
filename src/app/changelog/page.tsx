import type { Metadata } from "next";
import { SiteShell } from "@/components/ui/SiteChrome";
import { Container, Eyebrow, PageHeader, Section } from "@/components/ui/Layout";
import { Badge } from "@/components/ui/primitives";
import JsonLd from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGES, buildBreadcrumbJsonLd } from "@/lib/seo";
import { absoluteUrl, site } from "@/config/site";

const title = "Changelog";
const description = `Latest product releases, API additions, SDK updates, and infrastructure improvements shipped on ${site.name}.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/changelog") },
  openGraph: {
    title: `${title} · ${site.name}`,
    description,
    url: absoluteUrl("/changelog"),
    images: DEFAULT_OG_IMAGES,
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} · ${site.name}`,
    description,
    images: [absoluteUrl("/opengraph-image")],
  },
};

const RELEASES = [
  {
    date: "December 9, 2026",
    tag: "Super Admin & Governance",
    title: "Super Admin Control Center, 1-Click User Impersonation, Custom RBAC & Live Pricing Controls",
    items: [
      "Launched the full Super Admin Control Center (/admin) to manage users, plans, custom monthly email limits, account suspensions, and live platform settings directly from the UI.",
      "Added 1-click User Impersonation with a persistent crimson return banner and immutable audit logging for every administrative action.",
      "Added Custom Roles & Permissions (RBAC) with 9 granular capabilities and live Free/Pro/Scale pricing, quota, and retention overrides.",
    ],
  },
  {
    date: "December 9, 2026",
    tag: "Campaigns & Onboarding",
    title: "Campaigns Studio, Branded Welcome Emails & Custom Brand Identity",
    items: [
      "Upgraded Campaigns with a 4-KPI dashboard, split-pane Desktop/Mobile live preview, test sends (/api/broadcasts/[id]/test), scheduled Cron dispatch, duplicate, and a Campaign Analytics funnel.",
      "Added automated branded Welcome & Quickstart onboarding emails for both password and GitHub/Google OAuth signups.",
      "Shipped the custom Baobab Mail geometric brand mark, hero artwork, favicon set, and dynamic OpenGraph + Twitter social share cards.",
    ],
  },
  {
    date: "December 9, 2026",
    tag: "Payments & Security",
    title: "Embedded Pesepay Checkout, Automated Payment Invoices & AWS SNS X.509 Hardening",
    items: [
      "Redesigned checkout into a two-column high-contrast dark/light modal with embedded Pesepay support for EcoCash, O'mari, InnBucks, Visa, Mastercard, and Zimswitch.",
      "Added automated itemized HTML + plain-text payment invoice and thank-you emails sent upon verified payment completion.",
      "Completed a full defensive security audit: added AWS SNS X.509 certificate signature + pinned topic ARN verification, hash-fragment OAuth token delivery, and fail-closed cron authentication.",
    ],
  },
  {
    date: "December 8, 2026",
    tag: "SDKs, Auth & Safety",
    title: "Official JS/TS & Python SDKs, GitHub/Google OAuth, Interactive Playground & SES Reputation Guardrails",
    items: [
      "Shipped zero-dependency official SDKs for Node.js/TypeScript (packages/baobabmail) and Python 3.9+ (packages/baobabmail-python) with HMAC-SHA256 webhook signature verification.",
      "Added GitHub and Google OAuth 2.0 social login endpoints (/api/auth/oauth/*) with signed state verification.",
      "Launched the Interactive Send Email Playground directly inside /docs#playground.",
      "Added automatic 30-day bounce (>5%) & complaint (>0.1%) circuit breakers, disposable email signup protection, and Super Admin live operating-cost analytics in /admin.",
    ],
  },
  {
    date: "December 8, 2026",
    tag: "Pricing & DNS",
    title: "More Generous Plans & Native baobabmail.dev System Sending / Receiving",
    items: [
      "Upgraded Free plan to 3,500 emails/month (150/day), 5 verified domains, 5 domain inboxes, 1,000 contacts, and 30-day log retention.",
      "Lowered Pro to $15/mo (75,000 emails, 25 domains, 25 inboxes) and Scale to $49/mo (250,000 emails, unlimited domains & inboxes).",
      "Migrated system authentication emails to noreply@baobabmail.dev with full SPF, 2048-bit DKIM, DMARC, Custom MAIL FROM, and live inbound SNS delivery.",
    ],
  },
  {
    date: "December 5, 2026",
    tag: "AI & Agents",
    title: "Baobab Mail MCP Server (/api/mcp)",
    items: [
      "Shipped a Streamable HTTP JSON-RPC 2.0 Model Context Protocol (MCP) server at https://baobabmail.dev/api/mcp for Claude, Cursor, and AI coding agents.",
      "Exposes 12 tools (send_email, check_email_dns, search_domains, manage domains/templates/inboxes, get_metrics) and 2 documentation resources.",
    ],
  },
  {
    date: "December 4, 2026",
    tag: "Platform Launch",
    title: "Domain-Linked Inbound Webmail, Brand Kit Scanner & Domain Reseller (Beta)",
    items: [
      "Launched automatic Catch-All (*@yourdomain.com) and dedicated domain inboxes with inline replies, forwarding, and auto-reply rules.",
      "Shipped Domain Brand Kit auto-extraction & branded HTML template generation.",
      "Launched the public Email DNS Readiness Checker (/tools/email-dns-checker) and ICANN Domain Search storefront (/domains-beta).",
    ],
  },
];

export default function ChangelogPage() {
  return (
    <SiteShell>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Changelog", path: "/changelog" },
        ])}
      />
      <Section>
        <Container narrow>
          <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
            <div>
              <Eyebrow>Product Updates</Eyebrow>
              <PageHeader
                title="Changelog"
                description={`Everything we've shipped on ${site.name} — new APIs, SDKs, deliverability tools, and pricing upgrades.`}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {RELEASES.map((release) => (
                <article
                  key={`${release.date}-${release.title}`}
                  className="rs-card rs-card-pad"
                  style={{ display: "flex", flexDirection: "column", gap: 12 }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <Badge tone="info">{release.tag}</Badge>
                    <time style={{ fontSize: 12.5, color: "var(--text-tertiary)" }}>{release.date}</time>
                  </div>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: "-0.015em" }}>
                    {release.title}
                  </h2>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 18,
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      fontSize: 13.5,
                      lineHeight: 1.6,
                      color: "var(--text-secondary)",
                    }}
                  >
                    {release.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </Container>
      </Section>
    </SiteShell>
  );
}
