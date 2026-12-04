"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import BrandLogo from "./BrandLogo";
import { AppLink, LinkButton } from "./links";
import { Container } from "./Layout";
import { Button, Drawer } from "./primitives";
import { useAuth } from "@/contexts/AuthContext";
import { site } from "@/config/site";

export const NAV_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/tools/email-dns-checker", label: "DNS Checker" },
  { href: "/guides/ses-production-readiness", label: "Guides" },
  { href: "/launch-kit", label: "Launch Kit" },
] as const;

export function SiteHeader() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="rs-site-header">
      <Container>
        <div className="rs-site-bar">
          <BrandLogo />
          <nav className="rs-site-nav" aria-label="Main">
            {NAV_LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="rs-site-nav-link">
                {l.label}
              </Link>
            ))}
          </nav>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div className="rs-desktop-nav">
              {user ? (
                <LinkButton href="/" variant="primary" size="sm">
                  Dashboard
                </LinkButton>
              ) : (
                <>
                  <LinkButton href="/login" variant="ghost" size="sm">
                    Login
                  </LinkButton>
                  <LinkButton href="/login?mode=signup" variant="primary" size="sm">
                    Start free
                  </LinkButton>
                </>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              className="rs-mobile-nav-btn"
              aria-label="Open menu"
              onClick={() => setOpen(true)}
            >
              <Menu size={18} />
            </Button>
          </div>
        </div>
      </Container>

      <Drawer open={open} onClose={() => setOpen(false)} title={site.name} size="sm">
        <nav style={{ display: "flex", flexDirection: "column", gap: 4 }} aria-label="Mobile">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rs-site-nav-link"
              style={{ padding: "11px 12px", fontSize: 15 }}
              onClick={() => setOpen(false)}
            >
              {l.label}
            </Link>
          ))}
          <div style={{ height: 1, background: "var(--border-subtle)", margin: "12px 0" }} />
          <LinkButton href={user ? "/" : "/login"} variant="primary" onClick={() => setOpen(false)}>
            {user ? "Dashboard" : "Sign in"}
          </LinkButton>
        </nav>
      </Drawer>
    </header>
  );
}

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="rs-site-footer no-print">
      <Container>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: 32,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 12, gridColumn: "span 1" }}>
            <BrandLogo />
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)", maxWidth: 260 }}>
              {site.tagline}. Send transactional and broadcast email through Brevo or Amazon SES.
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-primary)" }}>Product</div>
            <AppLink href="/#features" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              Features
            </AppLink>
            <AppLink href="/pricing" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              Pricing
            </AppLink>
            <AppLink href="/launch-kit" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              Launch kit
            </AppLink>
            <AppLink
              href="/deployment-review"
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              Deployment review
            </AppLink>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-primary)" }}>Resources</div>
            <AppLink
              href="/tools/email-dns-checker"
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              Email DNS checker
            </AppLink>
            <AppLink
              href="/guides/ses-production-readiness"
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              SES production guide
            </AppLink>
            <AppLink
              href="/tools/ses-production-request-helper"
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              SES request helper
            </AppLink>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-primary)" }}>{site.company}</div>
            <a
              href={site.companyUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              baobabstack.co.zw
            </a>
            <a
              href={site.contactUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              Contact
            </a>
            <a
              href={`mailto:${site.contactEmail}`}
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              {site.contactEmail}
            </a>
          </div>
        </div>

        <div
          style={{
            marginTop: 44,
            paddingTop: 20,
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: 12,
            fontSize: 12.5,
            color: "var(--text-muted)",
          }}
        >
          <span>
            © {year} {site.company}. All rights reserved.
          </span>
          <span>
            Built on the open-source{" "}
            <a
              href={site.upstream.url}
              target="_blank"
              rel="noopener noreferrer"
              className="rs-link"
              style={{ color: "var(--text-secondary)" }}
            >
              {site.upstream.name}
            </a>{" "}
            project (MIT licence).
          </span>
        </div>
      </Container>
    </footer>
  );
}

/** Header + main + footer for public pages. */
export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main style={{ flex: 1 }}>{children}</main>
      <SiteFooter />
    </>
  );
}
