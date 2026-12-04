"use client";

import {
  Activity,
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  ExternalLink,
  GitBranch,
  MailCheck,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { deploymentReview, launchKit, sesRequestHelper } from "@/config/launch-kit";
import { site } from "@/config/site";
import { SiteShell } from "../ui/SiteChrome";
import { Eyebrow, Section } from "../ui/Layout";
import { LinkButton } from "../ui/links";
import { CheckList, FeatureCard, Grid, IconTile, Muted, PageHero, PromoBand } from "./PageBits";

const readinessSteps = [
  {
    icon: <ShieldCheck size={18} />,
    title: "Authenticate the sending domain",
    copy: "Verify the domain in SES, publish DKIM records, keep SPF aligned with the real sender, and set a DMARC policy that reports failures before it rejects mail.",
    checks: ["DKIM records resolve", "SPF includes the sending path", "DMARC reporting address works"],
  },
  {
    icon: <MailCheck size={18} />,
    title: "Move SES out of sandbox deliberately",
    copy: "Confirm the production region, requested daily quota, expected peak send rate, suppression list behaviour, and the account identity that will own the launch.",
    checks: ["Production access approved", "Quota matches first-week traffic", "Region matches app config"],
  },
  {
    icon: <GitBranch size={18} />,
    title: "Wire bounce and complaint events",
    copy: `Use SNS or EventBridge to feed ${site.name} webhook handling, then test the path before any customer-facing transactional mail depends on it.`,
    checks: ["Bounce path tested", "Complaint path tested", "Suppression updates observable"],
  },
  {
    icon: <Activity size={18} />,
    title: "Run a production smoke test",
    copy: "Send a low-volume test from the production app path, inspect headers, confirm logs, and make sure rollback does not require editing secrets in a hurry.",
    checks: ["Headers show aligned domain", "App logs preserve message IDs", "Rollback owner is named"],
  },
];

const launchRisks = [
  "SES remains in sandbox while the app is already configured for production traffic.",
  "A DMARC record exists, but reports go nowhere or the policy hides DKIM alignment failures.",
  "Bounce and complaint webhooks are configured after launch instead of before the first real send.",
  "The team has no low-risk rollback path if DNS, secrets, or SES quotas are wrong.",
];

const handoffQuestions = [
  "Which domain and subdomain will send transactional mail?",
  "Which AWS account, SES region, and quota request own this launch?",
  "Where do bounces, complaints, and delivery events appear after a send?",
  "Who can roll back the sender configuration during the first production hour?",
];

export default function SesProductionGuidePage() {
  return (
    <SiteShell>
      <PageHero
        eyebrow="Free production checklist · Amazon SES"
        title={`Get ${site.name} ready for production Amazon SES traffic.`}
        lead={
          <>
            {site.name} sends through Brevo or Amazon SES. If you are using SES, work through this guide before pointing
            a real application at it. It focuses on the launch details that usually cause the first production incident:
            SES sandbox access, DNS authentication, webhook coverage, smoke tests, monitoring, and rollback ownership.
          </>
        }
        actions={
          <>
            <LinkButton href="/tools/email-dns-checker" variant="primary" icon={<MailCheck size={15} />}>
              Run DNS checker
            </LinkButton>
            <LinkButton href={sesRequestHelper.productUrl} icon={<ClipboardCheck size={15} />}>
              Draft SES request
            </LinkButton>
            <LinkButton
              href={deploymentReview.checkoutUrl}
              target="_blank"
              icon={<ExternalLink size={14} />}
              iconPosition="after"
            >
              Book review for {deploymentReview.price}
            </LinkButton>
          </>
        }
        aside={
          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
              <IconTile icon={<ClipboardList size={18} />} />
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <Eyebrow>Preflight order</Eyebrow>
                <h2 className="rs-h3">Do not launch by DNS alone</h2>
              </div>
            </div>
            <Muted>
              Passing SPF, DKIM, and DMARC is necessary, but production readiness also depends on SES account state,
              event handling, send-rate limits, and the human rollback path.
            </Muted>
          </div>
        }
      />

      <Section id="checklist">
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 24, maxWidth: 720 }}>
          <Eyebrow>Checklist</Eyebrow>
          <h2 className="rs-h2">Four steps before the first production send</h2>
        </div>
        <Grid cols={2}>
          {readinessSteps.map((step) => (
            <FeatureCard key={step.title} icon={step.icon} title={step.title} headingAs="h3">
              <Muted>{step.copy}</Muted>
              <CheckList items={step.checks} />
            </FeatureCard>
          ))}
        </Grid>
      </Section>

      <Section alt>
        <Grid cols={2}>
          <div
            className="rs-card rs-card-pad"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 16,
              borderColor: "var(--accent-amber-border)",
            }}
          >
            <IconTile icon={<TriangleAlert size={18} />} tone="warning" />
            <h2 className="rs-h3">Common launch risks</h2>
            <CheckList items={launchRisks} icon={<TriangleAlert size={16} />} iconColor="var(--accent-amber)" />
          </div>

          <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Eyebrow>Handoff questions</Eyebrow>
            <h2 className="rs-h3">What a reviewer needs before launch</h2>
            <Muted>
              A useful deployment review does not need secrets. It needs the public sending domain, the intended SES
              region, the deployment notes, and the specific risk you want checked before production traffic.
            </Muted>
            <CheckList items={handoffQuestions} icon={<ArrowRight size={15} />} iconColor="#ffffff" />
          </div>
        </Grid>

        <div style={{ marginTop: 28 }}>
          <PromoBand
            eyebrow="Need a second set of eyes?"
            title="Turn the checklist into a deployment review."
            actions={
              <>
                <LinkButton
                  href={deploymentReview.checkoutUrl}
                  target="_blank"
                  variant="primary"
                  icon={<ExternalLink size={14} />}
                  iconPosition="after"
                >
                  Book review
                </LinkButton>
                <LinkButton href={launchKit.productUrl} icon={<ArrowRight size={14} />} iconPosition="after">
                  View launch kit
                </LinkButton>
              </>
            }
          >
            The {deploymentReview.price} review covers one {site.name} deployment plan and returns a concise priority
            report across DNS, SES state, webhook handling, smoke tests, and rollback risk.
          </PromoBand>
        </div>
      </Section>
    </SiteShell>
  );
}
