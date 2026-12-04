"use client";

import { CheckCircle2 } from "lucide-react";
import { deploymentReview } from "@/config/launch-kit";
import { site } from "@/config/site";
import { SiteShell } from "../ui/SiteChrome";
import { LinkButton } from "../ui/links";
import { Section } from "../ui/Layout";
import { Alert } from "../ui/primitives";
import { ButtonRow, IconTile } from "./PageBits";

export default function DeploymentReviewThanksPage() {
  return (
    <SiteShell>
      <Section narrow>
        <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <IconTile icon={<CheckCircle2 size={20} />} tone="success" />
          <h1 className="rs-h2">Your deployment review is in the queue.</h1>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 15 }}>
            The review will use the deployment URL, GitHub issue, and concern you entered in Stripe checkout. Expect a
            concise written review focused on DNS authentication, provider readiness (Brevo or Amazon SES), webhook
            coverage, and launch risks.
          </p>
          <Alert intent="warning">
            Do not send credentials. If more context is needed, share sanitized config snippets or a public/private
            GitHub issue link through the same email used at checkout.
          </Alert>
          <ButtonRow>
            <LinkButton href="/" variant="primary">
              Back to {site.name}
            </LinkButton>
            <LinkButton href={deploymentReview.productUrl}>Review scope</LinkButton>
          </ButtonRow>
        </div>
      </Section>
    </SiteShell>
  );
}
