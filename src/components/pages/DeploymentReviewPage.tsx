"use client";

import { Activity, ExternalLink, MailCheck, ShieldCheck } from "lucide-react";
import { deploymentReview } from "@/config/launch-kit";
import { site } from "@/config/site";
import { SiteShell } from "../ui/SiteChrome";
import { LinkButton } from "../ui/links";
import { Eyebrow, Section } from "../ui/Layout";
import { Alert } from "../ui/primitives";
import { CheckList, FeatureCard, Grid, Muted, PageHero } from "./PageBits";

const reviewAreas = [
  {
    icon: <ShieldCheck size={18} />,
    title: "DNS authentication",
    copy: "DKIM, SPF, DMARC, sender domains, and the common record-shape mistakes that hurt deliverability.",
  },
  {
    icon: <MailCheck size={18} />,
    title: "Provider readiness",
    copy: "For Amazon SES: sandbox status and region choice. For Brevo or SES: suppression handling, bounce events, complaint events, and safe test sending.",
  },
  {
    icon: <Activity size={18} />,
    title: "Launch risk",
    copy: "Webhook gaps, smoke-test coverage, rollback steps, and the highest-priority fixes before production traffic.",
  },
];

export default function DeploymentReviewPage() {
  return (
    <SiteShell>
      <PageHero
        eyebrow={`${deploymentReview.price} manual deployment review`}
        title="Catch the DNS and provider mistakes before customers see them."
        lead={
          <>
            Send one {site.name} deployment URL, GitHub issue, or rollout note through Stripe checkout. You get a concise
            review focused on email-authentication risk, Brevo or Amazon SES readiness, webhook coverage, and the next
            fixes to make.
          </>
        }
        actions={
          <>
            <LinkButton
              href={deploymentReview.checkoutUrl}
              target="_blank"
              variant="primary"
              size="lg"
              icon={<ExternalLink size={15} />}
              iconPosition="after"
            >
              Book review for {deploymentReview.price}
            </LinkButton>
            <LinkButton href="/tools/email-dns-checker" size="lg" icon={<MailCheck size={15} />}>
              Run DNS check
            </LinkButton>
          </>
        }
        note="Stripe checkout asks for a deployment URL or GitHub issue and your main concern. Do not include API keys, AWS keys, SMTP passwords, database credentials, or other secrets."
        aside={
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <Eyebrow>Included</Eyebrow>
              <h2 className="rs-h3">{deploymentReview.name}</h2>
            </div>
            <div style={{ height: 1, background: "var(--border-subtle)" }} />
            <CheckList items={deploymentReview.bullets} />
          </div>
        }
      />

      <Section id="scope">
        <Grid cols={3}>
          {reviewAreas.map((area) => (
            <FeatureCard key={area.title} icon={area.icon} title={area.title}>
              <Muted>{area.copy}</Muted>
            </FeatureCard>
          ))}
        </Grid>

        <div style={{ marginTop: 28 }}>
          <Alert intent="warning" title="Narrow by design">
            This is a one-page review of one deployment plan, not a full implementation contract, live debugging
            session, or deliverability guarantee. For custom development, use the professional support path after the
            review identifies the concrete work.
          </Alert>
        </div>
      </Section>
    </SiteShell>
  );
}
