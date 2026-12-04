"use client";

import { ArrowRight, ExternalLink, GitBranch, Server, ShieldCheck } from "lucide-react";
import { deploymentReview, launchKit, sesProductionGuide } from "@/config/launch-kit";
import { site } from "@/config/site";
import { SiteShell } from "../ui/SiteChrome";
import { AppLink, LinkButton } from "../ui/links";
import { Eyebrow, Section } from "../ui/Layout";
import { CheckList, FeatureCard, Grid, Muted, PageHero, PromoBand } from "./PageBits";

const sections = [
  {
    icon: <Server size={18} />,
    title: "Infrastructure preflight",
    copy: "Confirm the database, secrets, provider account, sending limits, DNS ownership, and deployment target before the first production rollout.",
  },
  {
    icon: <ShieldCheck size={18} />,
    title: "Deliverability setup",
    copy: "Work through domain verification, DKIM, SPF, DMARC, bounce handling, webhook wiring, and safe sender-domain testing.",
  },
  {
    icon: <GitBranch size={18} />,
    title: "Launch and rollback",
    copy: `Use smoke tests, monitoring checks, API-key rotation notes, and rollback steps before pointing production apps at ${site.name}.`,
  },
];

export default function LaunchKitPage() {
  return (
    <SiteShell>
      <PageHero
        eyebrow={`Optional ${launchKit.price} launch kit`}
        title={`Ship ${site.name} without missing the DNS and provider details.`}
        lead={
          <>
            {site.name} is built on open-source, MIT-licensed code and works with Brevo or Amazon SES. This launch kit
            gives you a practical checklist for the parts that usually slow down production email rollouts:
            authentication records, sending limits, webhook events, smoke tests, and rollback planning.
          </>
        }
        actions={
          <>
            <LinkButton
              href={launchKit.checkoutUrl}
              target="_blank"
              variant="primary"
              size="lg"
              icon={<ExternalLink size={15} />}
              iconPosition="after"
            >
              Buy for {launchKit.price}
            </LinkButton>
            <LinkButton href="#included-checklist" size="lg" icon={<ArrowRight size={15} />} iconPosition="after">
              See what is included
            </LinkButton>
          </>
        }
        note="Stripe checkout redirects to the printable kit after purchase."
        aside={
          <div
            id="included-checklist"
            className="rs-card rs-card-pad"
            style={{ display: "flex", flexDirection: "column", gap: 16, scrollMarginTop: 80 }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <Eyebrow>Included checklist</Eyebrow>
              <h2 className="rs-h3">{launchKit.name}</h2>
            </div>
            <div style={{ height: 1, background: "var(--border-subtle)" }} />
            <CheckList items={launchKit.bullets} />
          </div>
        }
      />

      <Section>
        <Grid cols={3}>
          {sections.map((section) => (
            <FeatureCard key={section.title} icon={section.icon} title={section.title}>
              <Muted>{section.copy}</Muted>
            </FeatureCard>
          ))}
        </Grid>

        <div style={{ marginTop: 28 }}>
          <PromoBand
            title="Need implementation help instead of a checklist?"
            actions={
              <LinkButton
                href={deploymentReview.checkoutUrl}
                target="_blank"
                variant="primary"
                icon={<ExternalLink size={14} />}
                iconPosition="after"
              >
                Book deployment review
              </LinkButton>
            }
          >
            Start with a narrow {deploymentReview.price} review of your {site.name} deployment plan before committing to
            custom work. Using Amazon SES? Read the free{" "}
            <AppLink href={sesProductionGuide.productUrl}>SES production readiness guide</AppLink> too.
          </PromoBand>
        </div>
      </Section>
    </SiteShell>
  );
}
