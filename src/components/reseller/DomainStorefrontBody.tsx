"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Globe,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { SiteShell } from "../ui/SiteChrome";
import { Container, PanelCard } from "../ui/Layout";
import { Alert, Badge, Button, Drawer, Field, Modal, Spinner } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";
import { isAfricanTld } from "@/lib/registrar/african-tlds";
import {
  calcDomainCartItemTotal,
  calcDomainCartSubtotal,
  readDomainCart,
  writeDomainCart,
  type DomainCartItem,
} from "@/lib/domain-cart";
import PesepayCheckoutModal from "../payments/PesepayCheckoutModal";

interface SearchResult {
  domainName: string;
  tld: string;
  status: string;
  available: boolean;
  isPremium: boolean;
  isDocumentRequired: boolean;
  registerPrice: number;
  renewPrice: number;
  transferPrice: number;
  currency: string;
  minYears: number;
  maxYears: number;
  isPrivacyAvailable: boolean;
  reason?: string | null;
}

type CartItem = DomainCartItem;

interface RegistrantForm {
  id?: string;
  first_name: string;
  last_name: string;
  organization: string;
  email: string;
  phone_country_code: string;
  phone: string;
  address1: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

interface ProvisionSummary {
  orderId: string;
  completedCount: number;
  failedCount: number;
  refundFlagged: boolean;
  items: Array<{
    domain_name: string;
    provisioning_status: string;
    error_message?: string | null;
  }>;
}

export default function DomainStorefrontBody() {
  const { user } = useAuth();
  const notify = useNotify();

  const [queryText, setQueryText] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [regionFilter, setRegionFilter] = useState<"all" | "africa" | "global">("all");
  const [providerMeta, setProviderMeta] = useState<{ provider: string; mode: string } | null>(null);
  const [dbTlds, setDbTlds] = useState<
    Array<{ tld: string; retail_register_price: number; is_african: boolean }>
  >([]);

  useEffect(() => {
    fetch("/api/domains/tlds")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (Array.isArray(json?.data?.tlds)) {
          setDbTlds(json.data.tlds);
        }
        if (json?.data?.provider) {
          setProviderMeta(json.data.provider);
        }
      })
      .catch(() => {});
  }, []);

  // Persistent Shopping Cart
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const handledIntentRef = useRef(false);

  // Checkout & ICANN Registrant Modal
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [loadingContact, setLoadingContact] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<{
    orderId: string;
    totalAmount: number;
    feeBreakdown?: {
      subtotalUsd: number;
      bankFeeUsd: number;
      bankFeeLabel: string;
      taxUsd: number;
      taxLabel: string;
      totalBeforeGatewayUsd: number;
      pesepayCustomerPaysFee: boolean;
    } | null;
    checkoutUrl: string | null;
    sandboxCheckoutEnabled: boolean;
    providerMode: string;
  } | null>(null);
  const [confirmingSandbox, setConfirmingSandbox] = useState(false);
  const [pesepayOpen, setPesepayOpen] = useState(false);
  const [provisionResult, setProvisionResult] = useState<ProvisionSummary | null>(null);

  const [contact, setContact] = useState<RegistrantForm>({
    first_name: "",
    last_name: "",
    organization: "",
    email: "",
    phone_country_code: "1",
    phone: "",
    address1: "",
    city: "",
    state: "",
    postal_code: "",
    country: "US",
  });

  // Restore cart from localStorage
  useEffect(() => {
    setCart(readDomainCart());
    setCartHydrated(true);
  }, []);

  const persistCart = useCallback((next: CartItem[]) => {
    setCart(next);
    writeDomainCart(next);
  }, []);

  const runSearch = useCallback(async (term: string) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    setSearching(true);
    setSearchError("");
    try {
      const res = await api.searchResellerDomains(cleaned);
      setResults(res.data?.results || []);
      setProviderMeta({
        provider: res.data?.provider || "mock",
        mode: res.data?.mode || "mock",
      });
    } catch (err) {
      setSearchError(errorMessage(err));
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(queryText);
  };

  const inCart = (domainName: string) => cart.some((c) => c.domainName === domainName);

  const toggleCartItem = (item: SearchResult) => {
    if (inCart(item.domainName)) {
      persistCart(cart.filter((c) => c.domainName !== item.domainName));
    } else {
      const minYrs = Math.max(1, item.minYears || 1);
      persistCart([
        ...cart,
        {
          domainName: item.domainName,
          tld: item.tld,
          years: minYrs,
          registerPrice: item.registerPrice,
          renewPrice: item.renewPrice,
          isPremium: item.isPremium,
          minYears: minYrs,
          maxYears: item.maxYears,
        },
      ]);
      notify.success(`Added ${item.domainName} to cart`);
    }
  };

  const updateYears = (domainName: string, years: number) => {
    persistCart(cart.map((c) => (c.domainName === domainName ? { ...c, years } : c)));
  };

  const cartTotal = calcDomainCartSubtotal(cart);

  const openCheckout = useCallback(async () => {
    setCartOpen(false);
    setPendingOrder(null);
    setProvisionResult(null);
    setCheckoutOpen(true);

    if (!user) return;
    setLoadingContact(true);
    try {
      const res = await api.getRegistrantContacts();
      const first = res.data?.contacts?.[0];
      if (first) {
        setContact({
          id: first.id,
          first_name: first.first_name || "",
          last_name: first.last_name || "",
          organization: first.organization || "",
          email: first.email || user.email || "",
          phone_country_code: first.phone_country_code || "1",
          phone: first.phone || "",
          address1: first.address1 || "",
          city: first.city || "",
          state: first.state || "",
          postal_code: first.postal_code || "",
          country: first.country || "US",
        });
      } else {
        setContact((c) => ({ ...c, email: c.email || user.email || "" }));
      }
    } catch {
      setContact((c) => ({ ...c, email: c.email || user.email || "" }));
    } finally {
      setLoadingContact(false);
    }
  }, [user]);

  // Auto-resume checkout modal or cart drawer when returning from sign-in or header Cart button
  useEffect(() => {
    if (!cartHydrated || handledIntentRef.current || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("checkout") === "1") {
      handledIntentRef.current = true;
      window.history.replaceState({}, "", "/domains");
      if (cart.length > 0) {
        void openCheckout();
      }
    } else if (sp.get("cart") === "1") {
      handledIntentRef.current = true;
      window.history.replaceState({}, "", "/domains");
      setCartOpen(true);
    }
  }, [cartHydrated, user, cart.length, openCheckout]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || cart.length === 0) return;

    setSubmittingOrder(true);
    try {
      const savedContact = await api.saveRegistrantContact({ ...contact });
      const contactId = savedContact.data?.contact?.id;
      if (!contactId) throw new Error("Could not save registrant contact.");

      const ordRes = await api.createResellerOrder({
        registrantContactId: contactId,
        items: cart.map((c) => ({
          domainName: c.domainName,
          action: "register",
          years: c.years,
        })),
      });

      const orderData = ordRes.data;
      if (orderData?.checkoutUrl) {
        window.location.href = orderData.checkoutUrl;
        return;
      }

      setPendingOrder({
        orderId: orderData.order.id,
        totalAmount: Number(orderData.order.total_amount),
        feeBreakdown: orderData.feeBreakdown || null,
        checkoutUrl: orderData.checkoutUrl || null,
        sandboxCheckoutEnabled: Boolean(orderData.sandboxCheckoutEnabled),
        providerMode: orderData.providerMode || "mock",
      });
      notify.success(
        "Order created",
        orderData.sandboxCheckoutEnabled
          ? "Complete sandbox payment to provision your domains."
          : "Order saved. Complete payment below to register your domains."
      );
    } catch (err) {
      notify.error("Checkout error", errorMessage(err));
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleSandboxPay = async () => {
    if (!pendingOrder) return;
    setConfirmingSandbox(true);
    try {
      const res = await api.confirmSandboxPayment(pendingOrder.orderId);
      const result: ProvisionSummary = res.data;
      setProvisionResult(result);
      persistCart([]);
      if (result.failedCount === 0) {
        notify.success(
          "Domains provisioned!",
          `${result.completedCount} domain${result.completedCount === 1 ? "" : "s"} registered.`
        );
      } else {
        notify.info(
          "Order processed with partial failures",
          `${result.completedCount} completed, ${result.failedCount} failed (flagged for refund).`
        );
      }
    } catch (err) {
      notify.error("Provisioning failed", errorMessage(err));
    } finally {
      setConfirmingSandbox(false);
    }
  };

  return (
    <SiteShell>
      <section style={{ padding: "56px 0 36px", background: "var(--bg-hero)", borderBottom: "1px solid var(--border-subtle)" }}>
        <Container fluid>
          <div style={{ maxWidth: 780, margin: "0 auto", textAlign: "center" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <Badge tone="info">
                <Globe size={11} /> LIVE REGISTRAR
              </Badge>
              {providerMeta ? (
                <Badge tone="neutral">
                  {providerMeta.mode === "live"
                    ? "Live ICANN Registry"
                    : providerMeta.mode === "ote" || providerMeta.mode === "dev"
                    ? "Test Registry (OTE)"
                    : "Sandbox Mode · No Real Charges"}
                </Badge>
              ) : null}
            </div>
            <h1 className="rs-h1" style={{ marginBottom: 12 }}>
              Search & Register Domains
            </h1>
            <p style={{ margin: "0 auto 24px", maxWidth: 600, fontSize: 15, color: "var(--text-secondary)" }}>
              Find your next domain, register it with ICANN WHOIS privacy, manage nameservers, and connect it straight
              to Baobab Mail. Instant ICANN registration with automatic DNS &amp; email setup.
            </p>

            <form
              onSubmit={handleSearchSubmit}
              style={{
                display: "flex",
                gap: 10,
                maxWidth: 640,
                margin: "0 auto",
                flexWrap: "wrap",
              }}
            >
              <div className="rs-input-wrap" style={{ flex: 1, minWidth: 240 }}>
                <span className="rs-input-icon-left">
                  <Search size={16} />
                </span>
                <input
                  type="text"
                  className="rs-input rs-input-with-left"
                  style={{ height: 44, fontSize: 15 }}
                  placeholder="Search domains (e.g. mybrand or acme.co.za)"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                />
              </div>
              <Button type="submit" variant="primary" size="lg" loading={searching}>
                Search domains
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => setCartOpen(true)}
                aria-label="Open domain cart"
              >
                <ShoppingCart size={16} />
                <span>Cart ({cart.length})</span>
              </Button>
            </form>

            {/* Live Featured TLDs from PostgreSQL tld_pricing */}
            {dbTlds.length > 0 ? (
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  marginTop: 16,
                }}
              >
                {dbTlds.slice(0, 8).map((t) => (
                  <button
                    key={t.tld}
                    type="button"
                    onClick={() => {
                      const base = (queryText.trim().split(".")[0] || "mybrand").replace(/[^a-zA-Z0-9-]/g, "") || "mybrand";
                      const q = `${base}${t.tld}`;
                      setQueryText(q);
                      setRegionFilter(t.is_african ? "africa" : "all");
                      runSearch(q);
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "5px 11px",
                      borderRadius: 999,
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-surface)",
                      fontSize: 12,
                      color: "var(--text-primary)",
                      cursor: "pointer",
                    }}
                  >
                    <strong className="rs-mono">{t.tld}</strong>
                    <span style={{ color: "var(--text-secondary)" }}>${t.retail_register_price.toFixed(2)}/yr</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </Container>
      </section>

      <section style={{ padding: "36px 0 72px" }}>
        <Container fluid>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18, flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 13, color: "var(--text-secondary)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <ShieldCheck size={15} style={{ color: "var(--accent-emerald)" }} /> Free WHOIS Privacy
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Lock size={15} style={{ color: "var(--accent)" }} /> Registrar Transfer Lock
              </span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <Link href="/dashboard" className="rs-btn rs-btn-secondary rs-btn-sm" style={{ textDecoration: "none" }}>
                <Globe size={14} /> My Domains Dashboard
              </Link>
              {user?.is_super_admin || user?.is_admin ? (
                <Link href="/admin" className="rs-btn rs-btn-ghost rs-btn-sm" style={{ textDecoration: "none" }}>
                  Admin Pricing
                </Link>
              ) : null}
            </div>
          </div>

          {searchError ? (
            <div style={{ marginBottom: 16 }}>
              <Alert intent="error">{searchError}</Alert>
            </div>
          ) : null}

          {searching ? (
            <PanelCard>
              <Spinner label="Checking live registry availability across active TLDs…" />
            </PanelCard>
          ) : results.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div className="rs-segmented" role="tablist" aria-label="Filter TLD region">
                  {(
                    [
                      ["all", `All (${results.length})`],
                      ["africa", `African TLDs (${results.filter((r) => isAfricanTld(r.tld)).length})`],
                      ["global", `Global TLDs (${results.filter((r) => !isAfricanTld(r.tld)).length})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={regionFilter === id}
                      className="rs-seg-btn"
                      onClick={() => setRegionFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rs-card" style={{ overflow: "hidden" }}>
                <div className="rs-table-wrap">
                  <table className="rs-table" aria-label="Domain availability results">
                    <thead>
                      <tr>
                        <th>Domain</th>
                        <th>Availability</th>
                        <th>1st Year</th>
                        <th>Renewal</th>
                        <th style={{ textAlign: "right" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results
                        .filter((r) =>
                          regionFilter === "africa"
                            ? isAfricanTld(r.tld)
                            : regionFilter === "global"
                            ? !isAfricanTld(r.tld)
                            : true
                        )
                        .map((r) => {
                          const added = inCart(r.domainName);
                          return (
                            <tr key={r.domainName}>
                              <td>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span style={{ fontWeight: 600, fontSize: 14.5 }}>{r.domainName}</span>
                              {r.isPremium ? <Badge tone="warning">Premium · 1 yr</Badge> : null}
                              {r.isDocumentRequired ? <Badge tone="info">Docs required</Badge> : null}
                            </div>
                          </td>
                          <td>
                            {r.available ? (
                              <Badge tone="success" dot>
                                Available
                              </Badge>
                            ) : (
                              <Badge tone="neutral">{r.status === "NOTAVAILABLE" ? "Taken" : r.status}</Badge>
                            )}
                          </td>
                          <td style={{ fontWeight: 600 }}>
                            ${r.registerPrice.toFixed(2)}
                            <span style={{ fontSize: 12, fontWeight: 400, color: "var(--text-muted)" }}>/yr</span>
                          </td>
                          <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>
                            ${r.renewPrice.toFixed(2)}/yr
                          </td>
                          <td style={{ textAlign: "right" }}>
                            {r.available ? (
                              <Button
                                size="sm"
                                variant={added ? "secondary" : "primary"}
                                onClick={() => toggleCartItem(r)}
                              >
                                {added ? (
                                  <>
                                    <Check size={13} /> In cart
                                  </>
                                ) : (
                                  <>
                                    <Plus size={13} /> Add to cart
                                  </>
                                )}
                              </Button>
                            ) : (
                              <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Unavailable</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </div>
            </div>
          ) : (
            <PanelCard style={{ textAlign: "center", padding: "48px 24px" }}>
              <Globe size={28} style={{ color: "var(--text-muted)", marginBottom: 10 }} />
              <h2 className="rs-h3" style={{ marginBottom: 6 }}>
                Find your domain across 75+ global &amp; African extensions
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
                Enter any name above to check availability across .co.za, .com, .io, .dev, .ai, .app, .org, and more
                with transparent pricing.
              </p>
            </PanelCard>
          )}
        </Container>
      </section>

      {/* Persistent Shopping Cart Drawer */}
      <Drawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        title={`Domain Cart (${cart.length})`}
        subtitle="Review registration years and proceed to ICANN checkout."
        footer={
          cart.length > 0 ? (
            <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Total due</div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>${cartTotal.toFixed(2)} USD</div>
              </div>
              <Button variant="primary" onClick={openCheckout}>
                Proceed to Checkout <ArrowRight size={14} />
              </Button>
            </div>
          ) : undefined
        }
      >
        {cart.length === 0 ? (
          <div style={{ textAlign: "center", padding: "40px 12px", color: "var(--text-muted)", fontSize: 13.5 }}>
            Your cart is empty. Search for a domain and click <strong>Add to cart</strong>.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {cart.map((item) => (
              <div
                key={item.domainName}
                style={{
                  padding: 14,
                  borderRadius: 10,
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-surface)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: 600 }}>{item.domainName}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    aria-label={`Remove ${item.domainName}`}
                    onClick={() => persistCart(cart.filter((c) => c.domainName !== item.domainName))}
                  >
                    <Trash2 size={14} style={{ color: "var(--accent-rose)" }} />
                  </Button>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <select
                    className="rs-select"
                    style={{ width: 130 }}
                    aria-label={`Registration years for ${item.domainName}`}
                    value={item.years}
                    disabled={item.isPremium}
                    onChange={(e) => updateYears(item.domainName, Number(e.target.value))}
                  >
                    {(() => {
                      const minYr = Math.max(1, item.minYears || 1);
                      const maxYr = Math.max(minYr, Math.min(5, item.maxYears || 5));
                      return Array.from({ length: maxYr - minYr + 1 }, (_, i) => minYr + i).map((yr) => (
                        <option key={yr} value={yr}>
                          {yr} year{yr === 1 ? "" : "s"}
                        </option>
                      ));
                    })()}
                  </select>
                  <span style={{ fontWeight: 600 }}>${calcDomainCartItemTotal(item).toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>

      {/* Checkout & ICANN Registrant Profile Modal */}
      <Modal
        open={checkoutOpen}
        onClose={() => !submittingOrder && !confirmingSandbox && setCheckoutOpen(false)}
        size="lg"
        title="Domain Checkout & ICANN Registrant Profile"
        subtitle="ICANN requires accurate registrant contact details for all domain registrations."
      >
        {!user ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "12px 0" }}>
            <Alert intent="info" title="Sign in required">
              Your cart ({cart.length} domain{cart.length === 1 ? "" : "s"} · ${cartTotal.toFixed(2)}) is saved. Sign in
              or create an account to complete registration and manage your domains.
            </Alert>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Link
                href="/login?next=%2Fdomains%3Fcheckout%3D1"
                className="rs-btn rs-btn-primary"
                style={{ textDecoration: "none" }}
              >
                Sign in to checkout
              </Link>
              <Link
                href="/login?mode=signup&next=%2Fdomains%3Fcheckout%3D1"
                className="rs-btn rs-btn-secondary"
                style={{ textDecoration: "none" }}
              >
                Create free account
              </Link>
            </div>
          </div>
        ) : provisionResult ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Alert
              intent={provisionResult.failedCount === 0 ? "success" : "warning"}
              title={
                provisionResult.failedCount === 0
                  ? "Registration Complete!"
                  : "Registration completed with items flagged for refund"
              }
            >
              Order <code>{provisionResult.orderId.slice(0, 8)}</code>: {provisionResult.completedCount} registered,{" "}
              {provisionResult.failedCount} failed.
            </Alert>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {provisionResult.items.map((it) => (
                <div
                  key={it.domain_name}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 12px",
                    borderRadius: 8,
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-surface)",
                    fontSize: 13.5,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>{it.domain_name}</div>
                    {it.error_message ? (
                      <div style={{ fontSize: 12, color: "var(--accent-rose)" }}>{it.error_message}</div>
                    ) : null}
                  </div>
                  <Badge tone={it.provisioning_status === "completed" ? "success" : "danger"}>
                    {it.provisioning_status === "completed" ? (
                      <>
                        <CheckCircle2 size={11} /> Completed
                      </>
                    ) : (
                      <>
                        <AlertTriangle size={11} /> Failed · Refund Flagged
                      </>
                    )}
                  </Badge>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button variant="secondary" onClick={() => setCheckoutOpen(false)}>
                Close
              </Button>
              <Link href="/dashboard" className="rs-btn rs-btn-primary" style={{ textDecoration: "none" }}>
                Go to My Domains Dashboard <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        ) : pendingOrder ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {(() => {
              const fb = pendingOrder.feeBreakdown;
              const payable = fb?.totalBeforeGatewayUsd ?? pendingOrder.totalAmount;
              const hasFees = Boolean(fb && (fb.bankFeeUsd > 0 || fb.taxUsd > 0));
              const feeNotes: string[] = [];
              if (fb && fb.bankFeeUsd > 0) feeNotes.push(`${fb.bankFeeLabel}: $${fb.bankFeeUsd.toFixed(2)}`);
              if (fb && fb.taxUsd > 0) feeNotes.push(`${fb.taxLabel}: $${fb.taxUsd.toFixed(2)}`);
              if (fb?.pesepayCustomerPaysFee) feeNotes.push("gateway fee added on method selection");

              const modeLabel = pendingOrder.providerMode.endsWith("-live")
                ? "Live ICANN registry"
                : pendingOrder.providerMode.endsWith("-dev") || pendingOrder.providerMode.endsWith("-ote")
                ? "Test registry"
                : "Sandbox mode";

              return (
                <>
                  <Alert intent="info" title="Pending Order Ready for Payment">
                    Order <code>{pendingOrder.orderId.slice(0, 8)}</code> · Total{" "}
                    <strong>${payable.toFixed(2)} USD</strong>
                    {hasFees ? ` (incl. ${feeNotes.join(", ")})` : fb?.pesepayCustomerPaysFee ? " (+ gateway fee on selection)" : ""}{" "}
                    · {modeLabel}.
                  </Alert>
                  {pendingOrder.sandboxCheckoutEnabled ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
                        Pay directly in-app via EcoCash, InnBucks, Visa, Mastercard, or Zimswitch — or complete a sandbox test
                        payment in Beta mode.
                      </p>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
                        <Button variant="secondary" onClick={() => setPendingOrder(null)} disabled={confirmingSandbox}>
                          Back
                        </Button>
                        <Button variant="primary" onClick={() => setPesepayOpen(true)}>
                          Pay with EcoCash / Card (${payable.toFixed(2)})
                        </Button>
                        <Button variant="secondary" loading={confirmingSandbox} onClick={handleSandboxPay}>
                          Sandbox Test Pay
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                      <Button variant="secondary" onClick={() => setPendingOrder(null)}>
                        Back
                      </Button>
                      <Button variant="primary" onClick={() => setPesepayOpen(true)}>
                        Pay with EcoCash / Card (${payable.toFixed(2)})
                      </Button>
                    </div>
                  )}
                </>
              );
            })()}
            <PesepayCheckoutModal
              open={pesepayOpen}
              onClose={() => setPesepayOpen(false)}
              title={`Domain Order #${pendingOrder.orderId.slice(0, 8)}`}
              amountUsd={pendingOrder.totalAmount}
              purpose="domain_order"
              orderId={pendingOrder.orderId}
              onSuccess={() => {
                setPesepayOpen(false);
                setPendingOrder(null);
                setCheckoutOpen(false);
                persistCart([]);
                notify.success("Order paid!", "Your domains are being provisioned — check My Domains Dashboard.");
              }}
            />
          </div>
        ) : loadingContact ? (
          <Spinner label="Loading saved registrant profile…" />
        ) : (
          <form onSubmit={handleCreateOrder} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="First name" required>
                <input
                  className="rs-input"
                  value={contact.first_name}
                  onChange={(e) => setContact({ ...contact, first_name: e.target.value })}
                  required
                />
              </Field>
              <Field label="Last name" required>
                <input
                  className="rs-input"
                  value={contact.last_name}
                  onChange={(e) => setContact({ ...contact, last_name: e.target.value })}
                  required
                />
              </Field>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="Organization (optional)">
                <input
                  className="rs-input"
                  placeholder="Baobab Stack Pvt Ltd"
                  value={contact.organization}
                  onChange={(e) => setContact({ ...contact, organization: e.target.value })}
                />
              </Field>
              <Field label="Registrant Email" required>
                <input
                  type="email"
                  className="rs-input"
                  value={contact.email}
                  onChange={(e) => setContact({ ...contact, email: e.target.value })}
                  required
                />
              </Field>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 10 }}>
              <Field label="Dial code" required hint="Digits only">
                <input
                  className="rs-input"
                  placeholder="263"
                  value={contact.phone_country_code}
                  onChange={(e) => setContact({ ...contact, phone_country_code: e.target.value.replace(/[^0-9]/g, "") })}
                  required
                />
              </Field>
              <Field label="Phone number" required hint="Digits only">
                <input
                  className="rs-input"
                  placeholder="771234567"
                  value={contact.phone}
                  onChange={(e) => setContact({ ...contact, phone: e.target.value.replace(/[^0-9]/g, "") })}
                  required
                />
              </Field>
            </div>

            <Field label="Street address" required>
              <input
                className="rs-input"
                placeholder="123 Samora Machel Ave"
                value={contact.address1}
                onChange={(e) => setContact({ ...contact, address1: e.target.value })}
                required
              />
            </Field>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 120px 100px", gap: 10 }}>
              <Field label="City" required>
                <input
                  className="rs-input"
                  value={contact.city}
                  onChange={(e) => setContact({ ...contact, city: e.target.value })}
                  required
                />
              </Field>
              <Field label="State / Province" required>
                <input
                  className="rs-input"
                  value={contact.state}
                  onChange={(e) => setContact({ ...contact, state: e.target.value })}
                  required
                />
              </Field>
              <Field label="Postal code" required>
                <input
                  className="rs-input"
                  value={contact.postal_code}
                  onChange={(e) => setContact({ ...contact, postal_code: e.target.value })}
                  required
                />
              </Field>
              <Field label="Country" required hint="ISO-2">
                <input
                  className="rs-input"
                  maxLength={2}
                  placeholder="ZW"
                  value={contact.country}
                  onChange={(e) => setContact({ ...contact, country: e.target.value.toUpperCase() })}
                  required
                />
              </Field>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: 8,
                paddingTop: 12,
                borderTop: "1px solid var(--border-subtle)",
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {cart.length} domain{cart.length === 1 ? "" : "s"} in order
                </div>
                <div style={{ fontSize: 17, fontWeight: 700 }}>${cartTotal.toFixed(2)} USD</div>
              </div>
              <Button type="submit" variant="primary" loading={submittingOrder}>
                Save Contact & Continue to Payment
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {cart.length > 0 && !cartOpen && !checkoutOpen ? (
        <div
          role="region"
          aria-label="Saved domain cart"
          style={{
            position: "fixed",
            left: "50%",
            bottom: 20,
            transform: "translateX(-50%)",
            zIndex: 40,
            width: "min(680px, calc(100vw - 24px))",
            background: "var(--bg-card)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 12,
            boxShadow: "var(--shadow-lg)",
            padding: "12px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
            <ShoppingCart size={15} style={{ color: "var(--text-primary)", flexShrink: 0 }} />
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 13 }}>
              <strong style={{ color: "var(--text-primary)", whiteSpace: "nowrap" }}>
                {cart.length} domain{cart.length === 1 ? "" : "s"} in cart
              </strong>
              {cart.slice(0, 2).map((item) => (
                <span
                  key={item.domainName}
                  className="rs-mono"
                  style={{
                    fontSize: 11.5,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "var(--bg-subtle)",
                    border: "1px solid var(--border-subtle)",
                    color: "var(--text-secondary)",
                    maxWidth: 180,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {item.domainName}
                </span>
              ))}
              {cart.length > 2 ? (
                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>+{cart.length - 2} more</span>
              ) : null}
              <span style={{ color: "var(--text-muted)" }}>·</span>
              <strong className="rs-mono" style={{ color: "var(--text-primary)", whiteSpace: "nowrap" }}>
                ${cartTotal.toFixed(2)} USD
              </strong>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <Button type="button" variant="secondary" size="sm" onClick={() => setCartOpen(true)}>
              View Cart
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={() => void openCheckout()}>
              Checkout <ArrowRight size={13} />
            </Button>
          </div>
        </div>
      ) : null}
    </SiteShell>
  );
}
