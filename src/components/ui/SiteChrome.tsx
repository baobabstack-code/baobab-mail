"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, ShoppingCart } from "lucide-react";
import BrandLogo from "./BrandLogo";
import { AppLink, LinkButton } from "./links";
import { Container } from "./Layout";
import { Button, Drawer } from "./primitives";
import ThemeToggle from "./ThemeToggle";
import { useAuth } from "@/contexts/AuthContext";
import { readDomainCart, subscribeDomainCart } from "@/lib/domain-cart";
import { site } from "@/config/site";

export const NAV_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/domains", label: "Domains" },
  { href: "/docs", label: "Docs" },
  { href: "/pricing", label: "Pricing" },
  { href: "/tools/email-dns-checker", label: "DNS Checker" },
] as const;

export function SiteHeader() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const isAdmin = Boolean(user?.is_super_admin || user?.is_admin);

  useEffect(() => {
    setCartCount(readDomainCart().length);
    return subscribeDomainCart((items) => setCartCount(items.length));
  }, []);

  const loginHref = cartCount > 0 ? "/login?next=%2Fdomains%3Fcheckout%3D1" : "/login";
  const signupHref =
    cartCount > 0 ? "/login?mode=signup&next=%2Fdomains%3Fcheckout%3D1" : "/login?mode=signup";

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
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {cartCount > 0 ? (
              <LinkButton
                href="/domains?cart=1"
                variant="secondary"
                size="sm"
                aria-label="Open domain cart"
              >
                <ShoppingCart size={14} />
                <span>Cart ({cartCount})</span>
              </LinkButton>
            ) : null}
            <ThemeToggle />
            <div className="rs-desktop-nav">
              {user ? (
                <>
                  {isAdmin ? (
                    <LinkButton href="/admin" variant="ghost" size="sm">
                      Admin
                    </LinkButton>
                  ) : null}
                  <LinkButton href="/" variant="primary" size="sm">
                    Dashboard
                  </LinkButton>
                </>
              ) : (
                <>
                  <LinkButton href={loginHref} variant="ghost" size="sm">
                    Login
                  </LinkButton>
                  <LinkButton href={signupHref} variant="primary" size="sm">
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
          {cartCount > 0 ? (
            <LinkButton
              href="/domains?cart=1"
              variant="secondary"
              aria-label="Open domain cart"
              onClick={() => setOpen(false)}
            >
              <ShoppingCart size={14} /> Cart ({cartCount})
            </LinkButton>
          ) : null}
          {isAdmin ? (
            <LinkButton href="/admin" variant="secondary" onClick={() => setOpen(false)}>
              Super Admin
            </LinkButton>
          ) : null}
          <LinkButton href={user ? "/" : loginHref} variant="primary" onClick={() => setOpen(false)}>
            {user ? "Dashboard" : "Login"}
          </LinkButton>
        </nav>
      </Drawer>
    </header>
  );
}

export function SiteFooter() {
  const year = new Date().getFullYear();
  const router = useRouter();
  const { user } = useAuth();
  const clickCountRef = useRef(0);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleHiddenAdminTrigger = () => {
    clickCountRef.current += 1;
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    if (clickCountRef.current >= 3) {
      clickCountRef.current = 0;
      router.push(user?.is_super_admin || user?.is_admin ? "/admin" : "/login?next=/admin");
      return;
    }
    clickTimerRef.current = setTimeout(() => {
      clickCountRef.current = 0;
    }, 1500);
  };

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
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <BrandLogo />
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)", maxWidth: 260 }}>
              Email for developers. Send transactional emails and broadcasts at scale with reliable deliverability.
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
            <AppLink href="/login" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              Dashboard
            </AppLink>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-primary)" }}>Developers</div>
            <AppLink href="/docs" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              API documentation
            </AppLink>
            <AppLink href="/docs/swagger" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              Swagger UI (OpenAPI)
            </AppLink>
            <AppLink
              href="/tools/email-dns-checker"
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              Email DNS checker
            </AppLink>
            <AppLink href="/#integrate" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              SDK quickstart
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
            <AppLink href="/security" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              Security &amp; Deliverability
            </AppLink>
            <AppLink href="/changelog" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              Changelog
            </AppLink>
            <AppLink href="/status" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              System status
            </AppLink>
            <AppLink href="/privacy" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              Privacy policy
            </AppLink>
            <AppLink href="/terms" style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}>
              Terms &amp; Anti-Spam
            </AppLink>
            <a
              href={site.contactUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              Contact
            </a>
            <a
              href={`mailto:${site.salesEmail}`}
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              {site.salesEmail}
            </a>
            <a
              href={`mailto:${site.supportEmail}`}
              style={{ fontSize: 13, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              {site.supportEmail}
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
            <span
              onClick={handleHiddenAdminTrigger}
              style={{ cursor: "default", userSelect: "none" }}
            >
              ©
            </span>{" "}
            {year} {site.company}. All rights reserved.
          </span>
          <span>{site.name} · Managed Email Infrastructure</span>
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
