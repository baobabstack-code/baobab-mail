"use client";

import { ArrowLeftRight, Building2, ChevronDown, PiggyBank } from "lucide-react";
import PricingCalculator from "./PricingCalculator";
import { Container, Eyebrow, PageHeader, Section } from "./ui/Layout";
import { LinkButton } from "./ui/links";
import { site } from "@/config/site";

const RESEND_TIERS = [
  { range: "0 – 3,000 emails", price: "Free" },
  { range: "3,001 – 50,000 emails", price: "$20/month" },
  { range: "50,001 – 100,000 emails", price: "$35/month" },
  { range: "100,001 – 200,000 emails", price: "$160/month" },
  { range: "200,001+ emails", price: "$350+/month" },
];

const PROVIDERS = [
  {
    name: "Brevo (free plan)",
    cost: "Free, about 300 emails a day",
    card: "No",
    bestFor: "Getting started and low volumes",
  },
  {
    name: "Amazon SES",
    cost: "Pay per use, about $0.10 per 1,000 emails",
    card: "Yes (AWS account)",
    bestFor: "Growing and high volumes",
  },
];

const FAQ = [
  {
    q: `Why does ${site.name} cost less?`,
    a: `${site.name} sends through your own Brevo or Amazon SES account, so there is no markup on every email. You pay the provider directly, and Brevo's free plan covers about 300 emails a day at no cost.`,
  },
  {
    q: "Is it really compatible with Resend?",
    a: `Yes. Point the Resend SDK at your ${site.name} URL (for example with the RESEND_BASE_URL environment variable) and your existing code keeps working.`,
  },
  {
    q: "What about deliverability?",
    a: `Brevo and Amazon SES are established sending services with strong deliverability. ${site.name} gives you the DNS records your domain needs to authenticate its mail.`,
  },
  {
    q: "Do I need an AWS account?",
    a: `No. You can start on Brevo's free plan without a card. If you choose Amazon SES, ${site.name} handles domain verification and DKIM setup for you.`,
  },
  {
    q: "What about support?",
    a: `${site.name} is open source with community support. For hands-on help with setup or production, ${site.company} is happy to help.`,
    contact: true,
  },
  {
    q: "Can I self-host it?",
    a: "Absolutely. It runs with Docker, on Vercel or on any Node.js host.",
  },
];

export default function PricingPageBody({ ctas }: { ctas?: React.ReactNode }) {
  return (
    <>
      <div
        style={{
          padding: "56px 0 40px",
          textAlign: "center",
          background:
            "radial-gradient(60% 50% at 50% 0%, rgba(255,255,255,0.08) 0%, transparent 70%), #000000",
        }}
      >
        <Container narrow>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
            <Eyebrow>Pricing</Eyebrow>
            <h1 className="rs-h1">Pricing calculator</h1>
            <p className="rs-lead" style={{ maxWidth: 680 }}>
              See what you would pay Resend for your email volume, and what the same volume costs with {site.name} on
              Brevo or Amazon SES. The estimate includes hosting and upkeep, not just sending fees.
            </p>
          </div>
        </Container>
      </div>

      <Container>
        <div style={{ paddingBottom: 48 }}>
          <PricingCalculator />
        </div>
      </Container>

      {ctas ? (
        <Section alt>
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>{ctas}</div>
        </Section>
      ) : null}

      <Section>
        <PageHeader as="h2" title={`Why teams choose ${site.name}`} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <PiggyBank size={20} />
            <h3 className="rs-h3">Lower sending costs</h3>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
              Use Brevo&apos;s free plan (about 300 emails a day, no card needed) or Amazon SES at about $0.10 per 1,000
              emails, with no markup on top.
            </p>
          </div>
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <ArrowLeftRight size={20} />
            <h3 className="rs-h3">One-line migration</h3>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
              Change one environment variable and your existing Resend SDK code sends through {site.name}. No other code
              changes.
            </p>
          </div>
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Building2 size={20} />
            <h3 className="rs-h3">Your domain, your control</h3>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
              Send from your own domain with your own provider account, on infrastructure you choose.
            </p>
          </div>
        </div>
      </Section>

      <Section alt>
        <PageHeader as="h2" title="How the numbers work" />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20 }}>
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 className="rs-h3">Resend pricing tiers</h3>
            <div className="rs-table-wrap">
              <table className="rs-table" aria-label="Resend pricing tiers">
                <thead>
                  <tr>
                    <th>Monthly volume</th>
                    <th>Price</th>
                  </tr>
                </thead>
                <tbody>
                  {RESEND_TIERS.map((t) => (
                    <tr key={t.range}>
                      <td>{t.range}</td>
                      <td style={{ color: t.price === "Free" ? "var(--accent-emerald)" : undefined, fontWeight: t.price === "Free" ? 600 : 400 }}>
                        {t.price}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 className="rs-h3">{site.name} formula</h3>
            <code
              className="rs-mono"
              style={{
                display: "block",
                padding: 12,
                borderRadius: 8,
                background: "#050507",
                border: "1px solid var(--border-subtle)",
                fontSize: 12.5,
              }}
            >
              Total = Platform fee + Hosting + Maintenance + (Volume ÷ 1,000) × Sending rate
            </code>
            <ul style={{ margin: 0, paddingLeft: 18, color: "var(--text-secondary)", fontSize: 13.5, display: "flex", flexDirection: "column", gap: 6 }}>
              <li>Platform fee: $0 when you self-host the open-source app</li>
              <li>
                Sending rate: $0 on Brevo&apos;s free plan (about 300 emails a day), or about $0.10 per 1,000 emails on
                Amazon SES
              </li>
              <li>Hosting and maintenance: your own server and time, adjustable in the calculator</li>
              <li>Linear pricing, with no tier jumps</li>
            </ul>
          </div>
        </div>

        <div className="rs-card rs-card-pad" style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <h3 className="rs-h3">Choosing a sending provider</h3>
          <div className="rs-table-wrap">
            <table className="rs-table" aria-label="Sending provider comparison">
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Cost</th>
                  <th>Card needed</th>
                  <th>Best for</th>
                </tr>
              </thead>
              <tbody>
                {PROVIDERS.map((p) => (
                  <tr key={p.name}>
                    <td style={{ fontWeight: 500 }}>{p.name}</td>
                    <td>{p.cost}</td>
                    <td>{p.card}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{p.bestFor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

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

      <Section>
        <div
          className="rs-card"
          style={{
            padding: 36,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 14,
            background: "linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)",
          }}
        >
          <h2 className="rs-h3" style={{ fontSize: 22 }}>
            Ready to start sending?
          </h2>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14.5 }}>
            Set up {site.name} and send your first email in a few minutes.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 12, marginTop: 4 }}>
            <LinkButton href="/" variant="primary" size="lg">
              Get started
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
