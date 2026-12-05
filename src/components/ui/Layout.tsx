"use client";

import React from "react";
import { cn } from "./primitives";

export function Container({
  children,
  narrow,
  fluid,
  className,
}: {
  children: React.ReactNode;
  narrow?: boolean;
  fluid?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("rs-container", narrow && "rs-container-narrow", fluid && "rs-container-fluid", className)}>
      {children}
    </div>
  );
}

export function Section({
  children,
  alt,
  narrow,
  id,
  className,
}: {
  children: React.ReactNode;
  alt?: boolean;
  narrow?: boolean;
  id?: string;
  className?: string;
}) {
  return (
    <section id={id} className={cn("rs-section", alt && "rs-section-alt", className)}>
      <Container narrow={narrow}>{children}</Container>
    </section>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  as = "h1",
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  as?: "h1" | "h2";
}) {
  const Heading = as;
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 16,
        marginBottom: 24,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, flex: "1 1 300px" }}>
        <Heading
          style={{
            margin: 0,
            fontSize: as === "h1" ? 24 : 20,
            fontWeight: 600,
            letterSpacing: "-0.025em",
            color: "var(--text-primary)",
          }}
        >
          {title}
        </Heading>
        {description ? (
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>{actions}</div>
      ) : null}
    </div>
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return <span className="rs-eyebrow">{children}</span>;
}

export function PanelCard({
  children,
  className,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div className={cn("rs-card rs-card-pad", className)} style={style}>
      {children}
    </div>
  );
}
