"use client";

import { ArrowRight, ExternalLink } from "lucide-react";
import { Badge } from "../ui/primitives";
import { LinkButton } from "../ui/links";
import { ButtonRow, CheckList } from "./PageBits";

export default function OfferCta({
  compact,
  badgeIcon,
  badge,
  title,
  description,
  bullets,
  checkoutUrl,
  buyLabel,
  moreUrl,
  moreLabel,
}: {
  compact: boolean;
  badgeIcon: React.ReactElement;
  badge: string;
  title: string;
  description: React.ReactNode;
  bullets: readonly string[];
  checkoutUrl: string;
  buyLabel: string;
  moreUrl: string;
  moreLabel: string;
}) {
  return (
    <div className="rs-card rs-card-pad">
      <div
        style={{
          display: "grid",
          gridTemplateColumns: compact ? "1fr" : "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 24,
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
          <Badge tone="neutral">
            {badgeIcon} {badge}
          </Badge>
          <h2 className="rs-h3" style={{ fontSize: compact ? 18 : 22 }}>
            {title}
          </h2>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>{description}</p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <CheckList items={compact ? bullets.slice(0, 3) : bullets} />
          <ButtonRow>
            <LinkButton
              href={checkoutUrl}
              target="_blank"
              variant="primary"
              icon={<ExternalLink size={14} />}
              iconPosition="after"
            >
              {buyLabel}
            </LinkButton>
            <LinkButton href={moreUrl} variant="secondary" icon={<ArrowRight size={14} />} iconPosition="after">
              {moreLabel}
            </LinkButton>
          </ButtonRow>
        </div>
      </div>
    </div>
  );
}
