"use client";

import Link from "next/link";
import { site } from "@/config/site";

export default function BrandLogo({
  href = "/",
  size = "medium",
  showByline = false,
  className,
}: {
  href?: string | null;
  size?: "medium" | "large";
  showByline?: boolean;
  className?: string;
}) {
  const iconSize = size === "large" ? 38 : 28;
  const content = (
    <>
      <span
        aria-hidden="true"
        className="rs-brand-mark"
        style={{
          width: iconSize,
          height: iconSize,
          borderRadius: size === "large" ? 10 : 7,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          flexShrink: 0,
          background: "#09090b",
          border: "1px solid rgba(255, 255, 255, 0.14)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/baobab-mark.png"
          alt=""
          width={iconSize}
          height={iconSize}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      </span>
      <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.15, minWidth: 0 }}>
        <span
          style={{
            fontWeight: 600,
            fontSize: size === "large" ? 18 : 15,
            letterSpacing: "-0.02em",
            color: "var(--text-primary)",
            whiteSpace: "nowrap",
          }}
        >
          {site.name}
        </span>
        {showByline ? (
          <span style={{ fontSize: 11, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
            by {site.company}
          </span>
        ) : null}
      </span>
    </>
  );

  const style: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 10,
    textDecoration: "none",
    color: "var(--text-primary)",
    minWidth: 0,
  };

  if (href === null) {
    return (
      <span style={style} className={className}>
        {content}
      </span>
    );
  }
  return (
    <Link href={href} style={style} className={className} aria-label={`${site.name} home`}>
      {content}
    </Link>
  );
}
