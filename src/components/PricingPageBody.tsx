"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { Container, Eyebrow, PageHeader, Section } from "./ui/Layout";
import { LinkButton } from "./ui/links";
import { Badge, Button } from "./ui/primitives";
import PesepayCheckoutModal from "./payments/PesepayCheckoutModal";
import { site } from "@/config/site";

const TRANSACTIONAL_PLANS = [
  {
    name: "Free",
    price: "$0",
    period: "/ mo",
    subtitle: "3,500 emails / mo · 150 / day",
    featured: false,
    ctaLabel: "Get started free",
    ctaHref: "/login?mode=signup",
    features: [
      "5 verified sending domains",
      "5 shared domain inboxes with routing rules",
      "REST API, 16-tool MCP server & SMTP relay",
      "Visual Email Builder & live HTML preview",
      "Event-triggered automations & dynamic segments",
      "Signed outbound webhooks",
      "30-day email & API log retention",
    ],
  },
  {
    name: "Pro",
    price: "$15",
    period: "/ mo",
    subtitle: "75,000 emails / mo · No daily limit",
    featured: true,
    badge: "Most popular",
    ctaLabel: "Start with Pro",
    ctaHref: "/login?mode=signup",
    features: [
      "Up to 25 verified domains",
      "25 shared inboxes (notes, labels & assignment)",
      "Batch & scheduled email API + A/B testing",
      "Engagement scoring & automated sunset policies",
      "Click & open tracking controls",
      "Team members & priority email support",
      "60-day email & API log retention",
    ],
  },
  {
    name: "Scale",
    price: "$49",
    period: "/ mo",
    subtitle: "250,000 emails / mo · No daily limit",
    featured: false,
    ctaLabel: "Start with Scale",
    ctaHref: "/login?mode=signup",
    features: [
      "Unlimited verified domains",
      "Unlimited shared domain inboxes & rules",
      "Unlimited templates, automations & webhooks",
      "Single-click CSV contact import/export",
      "Enforced TLS & dedicated support",
      "Volume overage rates from $0.50 / 1,000",
      "180-day email & API log retention",
    ],
  },
  {
    name: "Enterprise",
    price: "Custom",
    period: "",
    subtitle: "High-volume & custom SLAs",
    featured: false,
    ctaLabel: "Contact sales",
    ctaHref: `mailto:${site.salesEmail}`,
    external: true,
    features: [
      "Dedicated IP addresses & warmup",
      "Custom sending limits & throughput",
      "99.99% uptime SLA",
      "365-day data retention & audit logs",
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
    subtitle: "Up to 1,000 contacts · 3,500 sends / mo",
    featured: false,
    ctaLabel: "Get started free",
    ctaHref: "/login?mode=signup",
    features: [
      "Unlimited Audience lists & dynamic segments",
      "Visual Email Builder & HTML composer",
      "Event-triggered automations & goal exits",
      "Broadcast A/B testing (open/click winners)",
      "Automatic RFC 8058 unsubscribe handling",
      "CSV contact import & export",
    ],
  },
  {
    name: "Pro",
    price: "$29",
    period: "/ mo",
    subtitle: "Up to 25,000 contacts · Unlimited broadcasts",
    featured: true,
    badge: "Most popular",
    ctaLabel: "Start with Pro",
    ctaHref: "/login?mode=signup",
    features: [
      "Unlimited Audiences, segments & scoring",
      "Multi-step automations, webhooks & A/B splits",
      "Automated inactive contact sunset policies",
      "Scheduled campaign sends & reusable templates",
      "Click & open engagement tracking",
      "Team collaboration & shared inboxes",
    ],
  },
  {
    name: "Scale",
    price: "$79",
    period: "/ mo",
    subtitle: "Up to 100,000 contacts · Unlimited broadcasts",
    featured: false,
    ctaLabel: "Start with Scale",
    ctaHref: "/login?mode=signup",
    features: [
      "Everything in Pro",
      "Higher campaign throughput",
      "Webhook notifications on contact events",
      "180-day campaign & lifecycle analytics",
      "Priority deliverability monitoring",
      "Custom overage rates",
    ],
  },
  {
    name: "Enterprise",
    price: "Custom",
    period: "",
    subtitle: "250,000+ contacts · Dedicated IPs",
    featured: false,
    ctaLabel: "Contact sales",
    ctaHref: `mailto:${site.salesEmail}`,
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
  { feature: "Monthly emails", free: "3,500", pro: "75,000", scale: "250,000", enterprise: "Custom" },
  { feature: "Daily sending limit", free: "150 / day", pro: "Unlimited", scale: "Unlimited", enterprise: "Unlimited" },
  { feature: "Audience contacts", free: "1,000", pro: "25,000", scale: "100,000", enterprise: "Unlimited" },
  { feature: "Verified domains", free: "5", pro: "25", scale: "Unlimited", enterprise: "Unlimited" },
  { feature: "Shared domain inboxes & notes", free: "5", pro: "25", scale: "Unlimited", enterprise: "Unlimited" },
  { feature: "Smart inbound routing rules", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Developer REST API, 16-tool MCP & SMTP", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Visual Email Builder & Brand Kits", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Event automations, webhooks & A/B split", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Dynamic segments & engagement scoring", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Broadcasts & A/B testing", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Signed outbound webhooks", free: "Included", pro: "Included", scale: "Included", enterprise: "Included" },
  { feature: "Log & metrics retention", free: "30 days", pro: "60 days", scale: "180 days", enterprise: "365 days" },
  { feature: "Dedicated IP", free: "—", pro: "Optional add-on", scale: "Optional add-on", enterprise: "Included" },
];

const COMPETITOR_COMPARISON_ROWS = [
  {
    feature: "Permanent free plan",
    baobab: "3,500 / mo (150 / day)",
    postmark: "100 / mo",
    mailgun: "100 / day",
    sendgrid: "Retired (60-day trial)",
    loops: "4,000 / mo (branded)",
  },
  {
    feature: "Entry paid plan (50k–75k / mo)",
    baobab: "$15 / mo (75,000)",
    postmark: "$55 / mo (50,000)",
    mailgun: "$35 / mo (50,000)",
    sendgrid: "$19.95 / mo (50,000)",
    loops: "From $49 / mo",
  },
  {
    feature: "Transactional API, MCP & SMTP",
    baobab: "REST + MCP + SMTP 587",
    postmark: "REST + SMTP",
    mailgun: "REST + SMTP",
    sendgrid: "REST + SMTP",
    loops: "REST API",
  },
  {
    feature: "Domain-linked inbound webmail UI",
    baobab: "5–Unlimited inboxes included",
    postmark: "Webhook only",
    mailgun: "Routing only",
    sendgrid: "Parse webhook only",
    loops: "Not included",
  },
  {
    feature: "Broadcasts & branded templates",
    baobab: "Included in same workspace",
    postmark: "Basic broadcast stream",
    mailgun: "Separate product",
    sendgrid: "Billed separately",
    loops: "Included",
  },
  {
    feature: "Built-in domain registration & DNS check",
    baobab: "Included",
    postmark: "Not included",
    mailgun: "Not included",
    sendgrid: "Not included",
    loops: "Not included",
  },
  {
    feature: "No forced footer branding on Free",
    baobab: "Clean emails",
    postmark: "Clean emails",
    mailgun: "Clean emails",
    sendgrid: "Trial only",
    loops: "Loops footer on Free",
  },
];

const FAQ = [
  {
    q: "How does the Free plan work?",
    a: `Every new ${site.name} workspace includes 3,500 transactional emails per month (up to 150/day), 5 verified domains, 5 domain inboxes, 1,000 Audience contacts, and 30-day log retention with full access to the REST API, MCP server, inbound webmail, templates, webhooks, and metrics — no credit card required.`,
  },
  {
    q: "How fast can I integrate Baobab Mail into my app?",
    a: `In under 2 minutes. Generate a Bearer API key (bm_...) in your dashboard and call POST ${site.url}/api/emails from Node.js, Python, Go, PHP, Ruby, Rust, or any HTTP client — or connect over standard SMTP port 587.`,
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

interface LivePlanRow {
  priceMonthly: number;
  monthlyEmailLimit: number | null;
  dailyEmailLimit: number | null;
  domainLimit: number | null;
  inboxLimit: number | null;
  contactLimit: number | null;
  logRetentionDays: number;
}

export default function PricingPageBody() {
  const [product, setProduct] = useState<"transactional" | "marketing">("transactional");
  const [livePlans, setLivePlans] = useState<Record<string, LivePlanRow> | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState<{
    id: "pro" | "scale";
    name: string;
    price: number;
  } | null>(null);

  useEffect(() => {
    try {
      setIsSignedIn(Boolean(window.localStorage.getItem("auth_token")));
    } catch {
      setIsSignedIn(false);
    }
    if (typeof fetch !== "function") return;
    fetch("/api/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.data?.plans) setLivePlans(json.data.plans);
      })
      .catch(() => {});
  }, []);

  const transactionalPlans = TRANSACTIONAL_PLANS.map((card) => {
    const key = card.name.toLowerCase();
    const live = livePlans?.[key];
    if (!live || key === "enterprise") return card;
    const price = `$${live.priceMonthly}`;
    const monthly = live.monthlyEmailLimit !== null ? `${live.monthlyEmailLimit.toLocaleString()} emails / mo` : "Custom volume";
    const daily = live.dailyEmailLimit !== null ? `${live.dailyEmailLimit.toLocaleString()} / day` : "No daily limit";
    const domains = live.domainLimit === null ? "Unlimited verified domains" : `${live.domainLimit} verified sending domains`;
    const inboxes = live.inboxLimit === null ? "Unlimited domain inboxes" : `${live.inboxLimit} domain inboxes included`;
    return {
      ...card,
      price,
      subtitle: `${monthly} · ${daily}`,
      features: [
        domains,
        inboxes,
        ...card.features.slice(2, -1),
        `${live.logRetentionDays}-day email & API log retention`,
      ],
    };
  });

  const marketingPlans = MARKETING_PLANS.map((card) => {
    const key = card.name.toLowerCase();
    const live = livePlans?.[key];
    if (!live || key === "enterprise") return card;
    const contacts = live.contactLimit !== null ? `Up to ${live.contactLimit.toLocaleString()} contacts` : "Unlimited contacts";
    const sends =
      key === "free" && live.monthlyEmailLimit !== null
        ? `${live.monthlyEmailLimit.toLocaleString()} sends / mo`
        : "Unlimited campaigns";
    return {
      ...card,
      subtitle: `${contacts} · ${sends}`,
    };
  });

  const plans = product === "transactional" ? transactionalPlans : marketingPlans;

  return (
    <>
      <section
        style={{
          padding: "72px 0 40px",
          textAlign: "center",
          background: "var(--bg-hero)",
        }}
      >
        <Container narrow>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
            <Eyebrow>Pricing</Eyebrow>
            <h1 className="rs-h1">Start for free. Scale as you grow.</h1>
            <p className="rs-lead" style={{ maxWidth: 620 }}>
              Simple, predictable pricing for transactional emails and marketing broadcasts. Every plan includes our
              full REST API, branded templates, webhooks, and deliverability analytics.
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
                borderColor: plan.featured ? "var(--border-strong)" : "var(--border-subtle)",
                background: plan.featured ? "var(--bg-card-featured)" : "var(--bg-surface)",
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

              {(() => {
                const planKey = plan.name.toLowerCase();
                const isSelfServePaid = planKey === "pro" || planKey === "scale";
                const resolvedHref = isSelfServePaid
                  ? `/login?mode=signup&plan=${planKey}`
                  : plan.ctaHref;
                if (isSignedIn && isSelfServePaid) {
                  const numericPrice =
                    livePlans?.[planKey]?.priceMonthly ??
                    (planKey === "scale" ? 49 : 15);
                  return (
                    <Button
                      variant={plan.featured ? "primary" : "secondary"}
                      style={{ width: "100%", justifyContent: "center" }}
                      onClick={() =>
                        setCheckoutPlan({
                          id: planKey as "pro" | "scale",
                          name: plan.name,
                          price: numericPrice,
                        })
                      }
                    >
                      Upgrade to {plan.name} <ArrowRight size={14} />
                    </Button>
                  );
                }
                return (
                  <LinkButton
                    href={resolvedHref}
                    target={"external" in plan && plan.external ? "_blank" : undefined}
                    variant={plan.featured ? "primary" : "secondary"}
                    style={{ width: "100%" }}
                    icon={<ArrowRight size={14} />}
                    iconPosition="after"
                  >
                    {plan.ctaLabel}
                  </LinkButton>
                );
              })()}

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

      {/* Competitor Comparison (excluding AWS) */}
      <Section id="compare">
        <PageHeader
          as="h2"
          title={`How ${site.name} compares`}
          description="Side-by-side comparison against major managed email platforms — transactional API, inbound webmail, templates, broadcasts, and domains in one place."
        />
        <div className="rs-card" style={{ overflow: "hidden" }}>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label={`${site.name} vs major email platforms`}>
              <thead>
                <tr>
                  <th>Capability</th>
                  <th style={{ color: "var(--text-primary)" }}>{site.name}</th>
                  <th>Postmark</th>
                  <th>Mailgun</th>
                  <th>SendGrid</th>
                  <th>Loops</th>
                </tr>
              </thead>
              <tbody>
                {COMPETITOR_COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature}>
                    <td style={{ fontWeight: 500, color: "var(--text-primary)" }}>{row.feature}</td>
                    <td style={{ color: "var(--accent-emerald)", fontWeight: 600 }}>{row.baobab}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{row.postmark}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{row.mailgun}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{row.sendgrid}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{row.loops}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p style={{ margin: "12px 0 0", fontSize: 12, color: "var(--text-muted)", textAlign: "center" }}>
          Based on publicly published pricing and plan documentation as of December 2026. Provider pricing and quotas
          are subject to change.
        </p>
      </Section>

      {/* FAQ */}
      <Section alt narrow>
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
            background: "var(--bg-promo)",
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

      <PesepayCheckoutModal
        open={Boolean(checkoutPlan)}
        onClose={() => setCheckoutPlan(null)}
        title={checkoutPlan ? `Upgrade to ${site.name} ${checkoutPlan.name}` : "Upgrade Plan"}
        amountUsd={checkoutPlan?.price ?? 15}
        purpose="plan_upgrade"
        plan={checkoutPlan?.id}
        onSuccess={() => {
          setCheckoutPlan(null);
          window.location.assign("/?tab=settings");
        }}
      />
    </>
  );
}
