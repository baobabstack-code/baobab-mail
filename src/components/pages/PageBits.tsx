"use client";

import React from "react";
import { CheckCircle2 } from "lucide-react";
import { Container, Eyebrow } from "../ui/Layout";
import { cn } from "../ui/primitives";

export function PageHero({
  eyebrow,
  title,
  lead,
  actions,
  note,
  aside,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  lead?: React.ReactNode;
  actions?: React.ReactNode;
  note?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section
      style={{
        padding: "56px 0",
        background:
          "radial-gradient(60% 50% at 50% 0%, rgba(255,255,255,0.07) 0%, transparent 70%), #000000",
      }}
    >
      <Container>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: aside ? "repeat(auto-fit, minmax(300px, 1fr))" : "1fr",
            gap: 36,
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
            <h1 className="rs-h1" style={{ fontSize: "clamp(32px, 4.5vw, 48px)" }}>
              {title}
            </h1>
            {lead ? <p className="rs-lead">{lead}</p> : null}
            {actions ? <ButtonRow>{actions}</ButtonRow> : null}
            {note ? <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>{note}</p> : null}
          </div>
          {aside ? <div>{aside}</div> : null}
        </div>
      </Container>
    </section>
  );
}

export function ButtonRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={className}
      style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}
    >
      {children}
    </div>
  );
}

export function IconTile({
  icon,
  tone = "brand",
}: {
  icon: React.ReactNode;
  tone?: "brand" | "warning" | "success";
}) {
  const colors =
    tone === "success"
      ? { bg: "var(--accent-emerald-bg)", fg: "var(--accent-emerald)", border: "var(--accent-emerald-border)" }
      : tone === "warning"
      ? { bg: "var(--accent-amber-bg)", fg: "var(--accent-amber)", border: "var(--accent-amber-border)" }
      : { bg: "rgba(255,255,255,0.06)", fg: "#ffffff", border: "var(--border-subtle)" };

  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 40,
        height: 40,
        borderRadius: 10,
        background: colors.bg,
        color: colors.fg,
        border: `1px solid ${colors.border}`,
        flexShrink: 0,
      }}
    >
      {icon}
    </span>
  );
}

export function FeatureCard({
  icon,
  title,
  children,
  headingAs = "h2",
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  children?: React.ReactNode;
  headingAs?: "h2" | "h3";
}) {
  const Heading = headingAs;
  return (
    <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12, height: "100%" }}>
      {icon ? <IconTile icon={icon} /> : null}
      <Heading className="rs-h3">{title}</Heading>
      {children}
    </div>
  );
}

export function Muted({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("rs-muted", className)} style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
      {children}
    </p>
  );
}

export function Grid({
  cols = 2,
  children,
  className,
}: {
  cols?: 1 | 2 | 3;
  children: React.ReactNode;
  className?: string;
}) {
  const minWidth = cols === 1 ? "100%" : cols === 3 ? "270px" : "300px";
  return (
    <div
      className={className}
      style={{
        display: "grid",
        gridTemplateColumns: cols === 1 ? "1fr" : `repeat(auto-fit, minmax(${minWidth}, 1fr))`,
        gap: 16,
      }}
    >
      {children}
    </div>
  );
}

export function CheckList({
  items,
  icon,
  iconColor,
}: {
  items: readonly React.ReactNode[];
  icon?: React.ReactNode;
  iconColor?: string;
}) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
      {items.map((item, i) => (
        <li key={typeof item === "string" ? item : i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          <span
            aria-hidden="true"
            style={{
              flexShrink: 0,
              marginTop: 2,
              color: iconColor ?? "var(--accent-emerald)",
              display: "inline-flex",
            }}
          >
            {icon ?? <CheckCircle2 size={16} />}
          </span>
          <span style={{ fontSize: 14, color: "var(--text-secondary)", overflowWrap: "anywhere" }}>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function PromoBand({
  eyebrow,
  title,
  children,
  actions,
  headingAs = "h2",
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  headingAs?: "h2" | "h3";
}) {
  const Heading = headingAs;
  return (
    <div
      className="rs-card"
      style={{
        padding: 28,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 20,
        background: "linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.01) 100%)",
        borderColor: "var(--border-default)",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: "1 1 320px" }}>
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <Heading className="rs-h3" style={{ fontSize: 20 }}>
          {title}
        </Heading>
        {children ? <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>{children}</p> : null}
      </div>
      {actions ? <ButtonRow>{actions}</ButtonRow> : null}
    </div>
  );
}
