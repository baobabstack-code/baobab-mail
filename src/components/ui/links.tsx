"use client";

import React, { forwardRef } from "react";
import Link from "next/link";
import { cn } from "./primitives";

function isInternal(href: string) {
  return href.startsWith("/") && !href.startsWith("//");
}

type LinkButtonProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  appearance?: "primary" | "secondary" | "outline" | "subtle" | "transparent";
  variant?: "primary" | "secondary" | "ghost";
  size?: "small" | "medium" | "large" | "sm" | "md" | "lg";
  icon?: React.ReactNode;
  iconPosition?: "before" | "after";
  "data-testid"?: string;
};

export const LinkButton = forwardRef<HTMLAnchorElement, LinkButtonProps>(function LinkButton(
  {
    href,
    appearance,
    variant,
    size = "md",
    icon,
    iconPosition = "before",
    target,
    rel,
    className,
    children,
    ...props
  },
  ref
) {
  const external = !isInternal(href);
  const resolvedVariant =
    variant ??
    (appearance === "primary"
      ? "primary"
      : appearance === "subtle" || appearance === "transparent"
      ? "ghost"
      : "secondary");
  const resolvedSize =
    size === "large" || size === "lg" ? "lg" : size === "small" || size === "sm" ? "sm" : "md";

  const cls = cn("rs-btn", `rs-btn-${resolvedVariant}`, resolvedSize !== "md" && `rs-btn-${resolvedSize}`, className);
  const content = (
    <>
      {icon && iconPosition === "before" ? icon : null}
      {children}
      {icon && iconPosition === "after" ? icon : null}
    </>
  );

  if (external || target === "_blank") {
    return (
      <a
        ref={ref}
        href={href}
        target={target}
        rel={rel ?? (external && target === "_blank" ? "noopener noreferrer" : undefined)}
        className={cls}
        {...props}
      >
        {content}
      </a>
    );
  }

  return (
    <Link ref={ref} href={href} className={cls} {...props}>
      {content}
    </Link>
  );
});

type AppLinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  inline?: boolean;
};

export function AppLink({ href, target, rel, className, inline: _inline, ...props }: AppLinkProps) {
  void _inline;
  const external = !isInternal(href);
  if (external || target === "_blank") {
    return (
      <a
        href={href}
        target={target}
        rel={rel ?? (external && target === "_blank" ? "noopener noreferrer" : undefined)}
        className={cn("rs-link", className)}
        {...props}
      />
    );
  }
  return <Link href={href} className={cn("rs-link", className)} {...props} />;
}
