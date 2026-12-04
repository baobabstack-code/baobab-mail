"use client";

import { useState } from "react";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { Container, Eyebrow, PageHeader, Section } from "./ui/Layout";
import { LinkButton } from "./ui/links";
import { Badge } from "./ui/primitives";
import { site } from "@/config/site";

const TRANSACTIONAL_PLANS = [
  {
    name: "Free",
    price: "$0",
    period: "/ mo",
    subtitle: "3,000 emails / mo · 100 / day",
    featured: false,
    ctaLabel: "Get started free",
    ctaHref: "/login?mode=signup",
    features: [
      "1 verified sending domain",
      "Resend-compatible REST API & SDKs",
      "SMTP relay credentials",
      "Templates & live HTML preview",
      "Signed outbound webhooks",
      "1-day email & API log retention",
    ],
  },
  {
    name: "Pro",
    price: "$20",
    period: "/ mo",
    subtitle: "50,000 emails / mo · No daily limit",
    featured: true,
    badge: "Most popular",
    ctaLabel: "Start with Pro",
    ctaHref: "/login?mode=signup",
    features: [
      "Up to 10 verified domains",
      "Batch & scheduled email API",
      "Click & open tracking controls",
      "30-day email & API log retention",
      "Team members & role permissions",
      "Priority email support",
    ],
  },
  {
    name: "Scale",
    price: "$90",
    period: "/ mo",
    subtitle: "100,000 emails / mo · No daily limit",
    featured: false,
    ctaLabel: "Start with Scale",
    ctaHref: "/login?mode=signup",
    features: [
      "Up to 1,000 verified domains",
      "90-day log & deliverability metrics",
      "Unlimited templates & webhooks",
      "Single-click CSV contact import/export",
      "Enforced TLS & dedicated support",
      "Custom overage rates",
    ],
  },
  {
    name: "Enterprise",
    price: "Custom",
    period: "",
    subtitle: "High-volume & custom SLAs",
    featured: false,
    ctaLabel: "Contact sales",
    ctaHref: site.contactUrl,
    external: true,
    features: [
      "Dedicated IP addresses & warmup",
      "Custom sending limits & throughput",
      "99.99% uptime SLA",
      "Custom data retention & audit logs",
      "Dedicated deliverability engineer",
      "Custom invoicing & security review",
    ],
  },
];

const MARKETING_PLANS = [
  {
    name: "Free",
    price: "$0",
    period: "/ mo",
    subtitle: "Up to 1,000 contacts · Unlimited broadcasts",
    featured: false,
    ctaLabel: "Get started free",
    ctaHref: "/login?mode=signup",
    features: [
      "1 Audience list",
      "Rich HTML broadcast composer",
      "{{first_name}} & contact variables",
      "Automatic unsubscribe handling",
      "CSV contact import & export",
      "Real-time broadcast metrics",
    ],
  },
  {
    name: "Pro",
    price: "$40",
    period: "/ mo",
    subtitle: "Up to 5,000 contacts · Unlimited broadcasts",
    featured: true,
    badge: "Most popular",
    ctaLabel: "Start with Pro",
    ctaHref: "/login?mode=signup",
    features: [
      "Unlimited Audiences & segments",
      "Scheduled campaign sends",
      "Reusable campaign templates",
      "Click & open engagement tracking",
      "Contact sync via Audiences API",
      "Team collaboration included",
    ],
  },
  {
    name: "Scale",
    price: "$110",
    period: "/ mo",
    subtitle: "Up to 25,000 contacts · Unlimited broadcasts",
    featured: false,
    ctaLabel: "Start with Scale",
    ctaHref: "/login?mode=signup",
    features: [
      "Everything in Pro",
      "Higher campaign throughput",
      "Webhook notifications on contact events",
      "90-day campaign analytics",
      "Priority deliverability monitoring",
      "Custom overage rates",
    ],
  },
  {
    name: "Enterprise",
    price: "Custom",
    period: "",
    subtitle: "100,000+ contacts · Dedicated IPs",
    featured: false,
    ctaLabel: "Contact sales",
    ctaHref: site.contactUrl,
    external: true,
    features: [
      "Dedicated marketing IP pool",
      "Custom sending cadence & warmup",
      "Dedicated account manager",
      "Custom SLA & security review",
      "Custom invoicing",
      "Migration assistance",
    ],
  },
];

const COMPARISON_ROWS = [
  { feature: "Monthly emails", free: "3,000", pro: "50,000", scale: "100,000", enterprise: "Custom" },
  { feature: "Daily sending limit", free: "100 / day", pro: "Unlimited", scale: "Unlimited", enterprise: "Unlimited" },
  { feature: "Verified domains", free: "1", pro: "10", scale: "1,000", enterprise: "Unlimited" },
  { feature: "Resend-compatible API & SDK", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Broadcasts & Audiences", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Templates & variables", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Signed outbound webhooks", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Log & metrics retention", free: "1 day", pro: "30 days", scale: "90 days", enterprise: "Custom" },
  { feature: "Dedicated IP", free: "—", pro: "Optional add-on", scale: "Optional add-on", enterprise: "Included" },
];

const FAQ = [
  {
    q: "How does the Free plan work?",
    a: `Every new ${site.name} workspace includes 3,000 transactional emails per month (up to 100/day) and 1,000 Audience contacts with full access to the API, templates, webhooks, and metrics — no credit card required.`,
  },
  {
    q: "Is it really drop-in compatible with the Resend SDK?",
    a: `Yes. Set RESEND_BASE_URL to your ${site.name} API URL and pass your ${site.name} API key. Existing code sending single, batch, or scheduled emails continues working without refactoring.`,
  },
  {
    q: "Can I use both Transactional Emails and Broadcasts in one workspace?",
    a: "Yes. Transactional emails, reusable templates, Audiences, and Broadcast campaigns all live in the same dashboard and share your verified sending domains and webhook setup.",
  },
  {
    q: "How do I verify my sending domain?",
    a: `Add your domain in the Domains tab. ${site.name} generates the exact SPF, DKIM, and DMARC records to add to your DNS provider and verifies them automatically.`,
  },
  {
    q: "What happens if I exceed my monthly email quota?",
    a: "You can upgrade to a higher plan anytime from your workspace or contact our team for custom high-volume pricing without service interruption.",
  },
  {
    q: "Do you offer custom enterprise plans or migration help?",
    a: `Yes — reach out to the ${site.company} team for dedicated IP pools, custom SLAs, or hands-on migration assistance.`,
    contact: true,
  },
];

export default function PricingPageBody() {
  const [product, setProduct] = useState<"transactional" | "marketing">("transactional");
  const plans = product === "transactional" ? TRANSACTIONAL_PLANS : MARKETING_PLANS;

  return (
    <>
      <section
        style={{
          padding: "72px 0 40px",
          textAlign: "center",
          background:
            "radial-gradient(60% 50% at 50% 0%, rgba(255,255,255,0.08) 0%, transparent 70%), #000000",
        }}
      >
        <Container narrow>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
            <Eyebrow>Pricing</Eyebrow>
            <h1 className="rs-h1">Start for free. Scale as you grow.</h1>
            <p className="rs-lead" style={{ maxWidth: 620 }}>
              Simple, predictable pricing for transactional emails and marketing broadcasts. Every plan includes our
              full Resend-compatible API, templates, webhooks, and deliverability analytics.
            </p>

            <div className="rs-segmented" role="group" aria-label="Pricing category" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="rs-seg-btn"
                aria-pressed={product === "transactional"}
                onClick={() => setProduct("transactional")}
              >
                Transactional Emails
              </button>
              <button
                type="button"
                className="rs-seg-btn"
                aria-pressed={product === "marketing"}
                onClick={() => setProduct("marketing")}
              >
                Marketing & Broadcasts
              </button>
            </div>
          </div>
        </Container>
      </section>

      {/* Plan Cards */}
      <Container>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
            gap: 16,
            paddingBottom: 72,
          }}
        >
          {plans.map((plan) => (
            <div
              key={plan.name}
              className="rs-card rs-card-pad"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 18,
                borderColor: plan.featured ? "rgba(255,255,255,0.34)" : "var(--border-subtle)",
                background: plan.featured
                  ? "linear-gradient(180deg, rgba(255,255,255,0.055) 0%, #0a0a0a 100%)"
                  : "var(--bg-surface)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <h2 className="rs-h3" style={{ fontSize: 18 }}>
                  {plan.name}
                </h2>
                {"badge" in plan && plan.badge ? <Badge tone="info">{plan.badge}</Badge> : null}
              </div>

              <div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                  <span style={{ fontSize: 38, fontWeight: 600, letterSpacing: "-0.03em" }}>{plan.price}</span>
                  {plan.period ? (
                    <span style={{ fontSize: 13.5, color: "var(--text-muted)" }}>{plan.period}</span>
                  ) : null}
                </div>
                <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>{plan.subtitle}</div>
              </div>

              <LinkButton
                href={plan.ctaHref}
                target={"external" in plan && plan.external ? "_blank" : undefined}
                variant={plan.featured ? "primary" : "secondary"}
                style={{ width: "100%" }}
                icon={<ArrowRight size={14} />}
                iconPosition="after"
              >
                {plan.ctaLabel}
              </LinkButton>

              <div style={{ height: 1, background: "var(--border-subtle)" }} />

              <ul
                style={{
                  listStyle: "none",
                  margin: 0,
                  padding: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  flex: 1,
                }}
              >
                {plan.features.map((feat) => (
                  <li
                    key={feat}
                    style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13.5, color: "var(--text-secondary)" }}
                  >
                    <Check size={15} style={{ color: "var(--accent-emerald)", flexShrink: 0, marginTop: 2 }} />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Container>

      {/* Feature Matrix */}
      <Section alt>
        <PageHeader as="h2" title="Compare plans" description="Every feature included across transactional and marketing plans." />
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label="Plan feature comparison">
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>Free</th>
                  <th>Pro</th>
                  <th>Scale</th>
                  <th>Enterprise</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature}>
                    <td style={{ fontWeight: 500, color: "var(--text-primary)" }}>{row.feature}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{row.free}</td>
                    <td style={{ color: "var(--text-primary)", fontWeight: 500 }}>{row.pro}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{row.scale}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{row.enterprise}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      {/* FAQ */}
      <Section narrow>
        <PageHeader as="h2" title="Frequently asked questions" />
        <div>
          {FAQ.map((item) => (
            <details key={item.q} className="rs-details">
              <summary>
                <span>{item.q}</span>
                <ChevronDown size={16} className="rs-details-chev" />
              </summary>
              <p style={{ margin: "0 0 18px", color: "var(--text-secondary)", fontSize: 14, lineHeight: 1.65 }}>
                {item.a}
                {item.contact ? (
                  <>
                    {" "}
                    <a href={site.contactUrl} target="_blank" rel="noopener noreferrer" className="rs-link">
                      Contact {site.company}
                    </a>
                    .
                  </>
                ) : null}
              </p>
            </details>
          ))}
        </div>
      </Section>

      {/* Final CTA */}
      <Section alt>
        <div
          className="rs-card"
          style={{
            padding: 40,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 14,
            background: "linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)",
          }}
        >
          <h2 className="rs-h3" style={{ fontSize: 24 }}>
            Ready to start sending?
          </h2>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14.5 }}>
            Create your free {site.name} account and send your first email in minutes.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 12, marginTop: 6 }}>
            <LinkButton href="/login?mode=signup" variant="primary" size="lg">
              Get started free
            </LinkButton>
            <LinkButton href={site.contactUrl} target="_blank" variant="secondary" size="lg">
              Talk to {site.company}
            </LinkButton>
          </div>
        </div>
      </Section>
    </>
  );
}
