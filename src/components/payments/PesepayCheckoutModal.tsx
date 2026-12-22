"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import BrandLogo from "../ui/BrandLogo";
import { Alert, Button, Spinner } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";
import type { CheckoutFeeBreakdown } from "@/lib/checkout-fees";

declare global {
  interface Window {
    Pesepay?: {
      create: (config: Record<string, unknown>) => {
        elements: (options?: Record<string, unknown>) => {
          create: (
            type: "checkout",
            options: Record<string, unknown>
          ) => {
            mount: (el: HTMLElement) => void;
            unmount?: () => void;
            destroy?: () => void;
            on: (event: string, cb: (payload: Record<string, unknown>) => void) => void;
          };
        };
      };
    };
  }
}

export interface PesepayCheckoutProps {
  open: boolean;
  onClose: () => void;
  title: string;
  amountUsd: number;
  purpose: "plan_upgrade" | "domain_order";
  plan?: "pro" | "scale";
  orderId?: string;
  onSuccess: () => void;
}

function getAuthHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? window.localStorage.getItem("auth_token") || "" : "";
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function isDarkThemeActive(): boolean {
  if (typeof document === "undefined") return true;
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light") return false;
  if (attr === "dark") return true;
  return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
}

function buildPesepayTheme(dark: boolean): Record<string, unknown> {
  if (dark) {
    return {
      preset: "night",
      colors: {
        primary: "#10b981",
        primaryText: "#052e16",
        background: "#18181b",
        surface: "#18181b",
        text: "#fafafa",
        textSecondary: "#a1a1aa",
        border: "#27272a",
        borderFocus: "#10b981",
        error: "#f87171",
      },
      spacing: {
        borderRadius: "10px",
        padding: "12px",
        gap: "12px",
      },
    };
  }
  return {
    colors: {
      primary: "#09090b",
      primaryText: "#ffffff",
      background: "#ffffff",
      surface: "#ffffff",
      text: "#09090b",
      textSecondary: "#52525b",
      border: "#e4e4e7",
      borderFocus: "#09090b",
      error: "#dc2626",
    },
    spacing: {
      borderRadius: "10px",
      padding: "12px",
      gap: "12px",
    },
  };
}

function loadPesepayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Pesepay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://js.pesepay.com/v1/pesepay.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Pesepay)));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const s = document.createElement("script");
    s.src = "https://js.pesepay.com/v1/pesepay.js";
    s.async = true;
    s.onload = () => resolve(Boolean(window.Pesepay));
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

const PESEPAY_BUTTON_TILES_CSS = `
  .pesepay-pm {
    display: grid !important;
    grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
    gap: 8px !important;
  }
  @media (max-width: 420px) {
    .pesepay-pm {
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    }
  }
  .pesepay-pm-heading {
    grid-column: 1 / -1 !important;
    margin: 10px 0 2px !important;
    font-size: 11px !important;
    font-weight: 600 !important;
    letter-spacing: 0.05em !important;
  }
  .pesepay-pm-heading:first-child {
    margin-top: 0 !important;
  }
  .pesepay-pm-row {
    margin-bottom: 0 !important;
    border-radius: 10px !important;
    transition: border-color 140ms ease, transform 140ms ease, box-shadow 140ms ease !important;
  }
  .pesepay-pm-row:hover {
    border-color: var(--pesepay-color-primary, var(--pesepay-color-border-focus)) !important;
    transform: translateY(-1px);
  }
  .pesepay-pm-row.pesepay-pm-chosen {
    grid-column: 1 / -1 !important;
    border-color: var(--pesepay-color-primary, var(--pesepay-color-border-focus)) !important;
    box-shadow: 0 0 0 1px var(--pesepay-color-primary, var(--pesepay-color-border-focus)) !important;
    transform: none !important;
  }
  .pesepay-pm-option {
    position: relative !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    min-height: 46px !important;
    padding: 10px 8px !important;
    gap: 0 !important;
  }
  .pesepay-pm-row.pesepay-pm-chosen .pesepay-pm-option {
    justify-content: flex-start !important;
    min-height: 40px !important;
    padding: 10px 12px 8px !important;
  }
  .pesepay-pm-option input[type="radio"] {
    position: absolute !important;
    opacity: 0 !important;
    width: 1px !important;
    height: 1px !important;
    margin: 0 !important;
    pointer-events: none !important;
  }
  .pesepay-pm-option:has(.pesepay-pm-logo) .pesepay-pm-name {
    display: none !important;
  }
  .pesepay-pm-logo {
    height: 22px !important;
    width: auto !important;
    max-width: 82px !important;
    object-fit: contain !important;
  }
  .pesepay-pm-total,
  .pesepay-pm-error,
  .pesepay-pm-hint,
  .pesepay-pm-note,
  .pesepay-co-pay,
  .pesepay-co-error,
  .pesepay-co-status,
  .pesepay-co-done {
    grid-column: 1 / -1 !important;
  }
`;

function injectPesepayShadowStyles(root: Element | ShadowRoot, observedRoots?: WeakSet<ShadowRoot>) {
  const visit = (node: Element | ShadowRoot) => {
    if (node instanceof ShadowRoot) {
      if (!node.querySelector('style[data-bm-pm-style="1"]')) {
        const styleEl = document.createElement("style");
        styleEl.setAttribute("data-bm-pm-style", "1");
        styleEl.textContent = PESEPAY_BUTTON_TILES_CSS;
        node.appendChild(styleEl);
      }
      if (observedRoots && !observedRoots.has(node)) {
        observedRoots.add(node);
        const childObserver = new MutationObserver(() => injectPesepayShadowStyles(node, observedRoots));
        childObserver.observe(node, { childList: true, subtree: true });
      }
    }
    const children = node.querySelectorAll("*");
    for (let i = 0; i < children.length; i += 1) {
      const sr = (children[i] as HTMLElement).shadowRoot;
      if (sr) visit(sr);
    }
  };
  visit(root);
}

export default function PesepayCheckoutModal({
  open,
  onClose,
  title,
  amountUsd,
  purpose,
  plan,
  orderId,
  onSuccess,
}: PesepayCheckoutProps) {
  const notify = useNotify();
  const [initializing, setInitializing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [referenceNumber, setReferenceNumber] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [livePlanHighlights, setLivePlanHighlights] = useState<string[] | null>(null);
  const [feeBreakdown, setFeeBreakdown] = useState<CheckoutFeeBreakdown | null>(null);
  const [liveGatewayFee, setLiveGatewayFee] = useState<{
    fee: number;
    total: number;
    methodCode: string | null;
  } | null>(null);

  useEffect(() => {
    if (!open || purpose !== "plan_upgrade" || !plan) return;
    fetch("/api/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const def = json?.data?.plans?.[plan];
        if (!def) return;
        const lines: string[] = [];
        if (def.monthlyEmailLimit !== null) {
          lines.push(`${Number(def.monthlyEmailLimit).toLocaleString()} emails / month`);
        } else {
          lines.push("Custom monthly email volume");
        }
        lines.push(
          def.domainLimit === null
            ? "Unlimited domains & inboxes"
            : `${def.domainLimit} domains & ${def.inboxLimit ?? def.domainLimit} inboxes`
        );
        if (def.contactLimit !== null) {
          lines.push(`${Number(def.contactLimit).toLocaleString()} audience contacts`);
        }
        if (def.logRetentionDays) {
          lines.push(`${def.logRetentionDays}-day analytics & log retention`);
        }
        setLivePlanHighlights(lines);
      })
      .catch(() => {});
  }, [open, purpose, plan]);

  const elementContainerRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedCheckoutRef = useRef<{ unmount?: () => void; destroy?: () => void } | null>(null);
  const initiatedForOpenRef = useRef(false);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startPollingStatus = useCallback(
    (refNum: string) => {
      stopPolling();
      let attempts = 0;
      pollTimerRef.current = setInterval(async () => {
        attempts += 1;
        if (attempts > 40) {
          stopPolling();
          setStatusMessage("Still awaiting confirmation. Click Verify Status once payment completes.");
          return;
        }
        try {
          const res = await fetch(
            `/api/payments/pesepay/status?referenceNumber=${encodeURIComponent(refNum)}`,
            { headers: getAuthHeaders() }
          );
          const json = await res.json();
          if (!res.ok) return;
          const data = json?.data;
          if (data?.fulfilled || data?.status === "SUCCESS") {
            stopPolling();
            setPaid(true);
            setStatusMessage("");
            notify.success("Payment confirmed!", `${title} is now active. Invoice emailed.`);
            onSuccess();
          } else if (data?.terminal) {
            stopPolling();
            setError(data?.description || `Payment ended with status: ${data?.status}`);
            setStatusMessage("");
          }
        } catch {
          // retry on next tick
        }
      }, 3000);
    },
    [notify, onSuccess, stopPolling, title]
  );

  const initCheckoutSession = useCallback(async () => {
    setInitializing(true);
    setError("");
    setStatusMessage("");
    setFallbackUrl(null);
    setReferenceNumber(null);
    setFeeBreakdown(null);
    setLiveGatewayFee(null);

    try {
      mountedCheckoutRef.current?.unmount?.();
      mountedCheckoutRef.current?.destroy?.();
      mountedCheckoutRef.current = null;
      if (elementContainerRef.current) {
        elementContainerRef.current.innerHTML = "";
      }
    } catch {
      // ignore cleanup errors
    }

    try {
      const res = await fetch("/api/payments/pesepay/initiate", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          purpose,
          plan,
          orderId,
          mode: "embedded",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Could not initialize checkout session");

      const refNum = String(json?.data?.referenceNumber || "");
      const redirectUrl = String(json?.data?.redirectUrl || "");
      if (json?.data?.feeBreakdown) {
        setFeeBreakdown(json.data.feeBreakdown as CheckoutFeeBreakdown);
      }
      setReferenceNumber(refNum);
      setFallbackUrl(redirectUrl || null);

      const loaded = await loadPesepayScript();
      if (loaded && window.Pesepay && elementContainerRef.current && refNum) {
        elementContainerRef.current.innerHTML = "";
        const theme = buildPesepayTheme(isDarkThemeActive());
        const pesepay = window.Pesepay.create({ theme });
        const checkout = pesepay.elements({ theme }).create("checkout", {
          referenceNumber: refNum,
          theme,
        });
        mountedCheckoutRef.current = checkout;

        checkout.on("change", (ev) => {
          const amt = ev?.amount as { value?: unknown; fee?: unknown; total?: unknown } | null | undefined;
          if (amt && typeof amt === "object") {
            const feeNum = Number(amt.fee);
            const totalNum = Number(amt.total);
            if (Number.isFinite(feeNum) && Number.isFinite(totalNum) && totalNum > 0) {
              setLiveGatewayFee({
                fee: Math.max(0, feeNum),
                total: totalNum,
                methodCode: typeof ev.paymentMethodCode === "string" ? ev.paymentMethodCode : null,
              });
              return;
            }
          }
          setLiveGatewayFee(null);
        });

        checkout.on("finished", async (ev) => {
          if (ev.outcome === "succeeded") {
            const check = await fetch(
              `/api/payments/pesepay/status?referenceNumber=${encodeURIComponent(refNum)}`,
              { headers: getAuthHeaders() }
            );
            const cJson = await check.json().catch(() => ({}));
            if (cJson?.data?.fulfilled || cJson?.data?.status === "SUCCESS") {
              stopPolling();
              setPaid(true);
              notify.success("Payment confirmed!", `${title} is now active. Invoice emailed.`);
              onSuccess();
            } else {
              startPollingStatus(refNum);
            }
          } else if (ev.outcome === "failed" || ev.outcome === "reversed") {
            setError("Payment was declined or cancelled. Click Retry to try again.");
          } else {
            startPollingStatus(refNum);
          }
        });

        checkout.on("loaderror", (ev) => {
          if (typeof ev.fallbackUrl === "string" && ev.fallbackUrl) {
            setFallbackUrl(ev.fallbackUrl);
          }
          setStatusMessage(
            "Embedded payment form couldn't load in this browser. Use Open Secure Checkout below."
          );
        });

        checkout.mount(elementContainerRef.current);
        injectPesepayShadowStyles(elementContainerRef.current);
        window.setTimeout(() => {
          if (elementContainerRef.current) injectPesepayShadowStyles(elementContainerRef.current);
        }, 250);
      } else {
        setStatusMessage("Use Open Secure Checkout below to complete your payment.");
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setInitializing(false);
    }
  }, [notify, onSuccess, orderId, plan, purpose, startPollingStatus, stopPolling, title]);

  useEffect(() => {
    if (!open || !elementContainerRef.current) return;
    const host = elementContainerRef.current;
    const observedRoots = new WeakSet<ShadowRoot>();
    injectPesepayShadowStyles(host, observedRoots);
    const observer = new MutationObserver(() => {
      injectPesepayShadowStyles(host, observedRoots);
      const txt = host.textContent || "";
      if (/could not reach pesepay|connection and try again|failed to load/i.test(txt)) {
        setStatusMessage(
          "Pesepay's card gateway had a temporary connection hiccup. Click Reload Form below to retry, or use Hosted Checkout."
        );
      }
    });
    observer.observe(host, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [open, referenceNumber]);

  useEffect(() => {
    if (!open) {
      initiatedForOpenRef.current = false;
      stopPolling();
      try {
        mountedCheckoutRef.current?.unmount?.();
        mountedCheckoutRef.current?.destroy?.();
      } catch {
        // ignore
      }
      mountedCheckoutRef.current = null;
      setError("");
      setStatusMessage("");
      setReferenceNumber(null);
      setFallbackUrl(null);
      setPaid(false);
      setCopiedRef(false);
      setFeeBreakdown(null);
      setLiveGatewayFee(null);
      return;
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);

    if (!initiatedForOpenRef.current) {
      initiatedForOpenRef.current = true;
      void initCheckoutSession();
    }

    return () => {
      window.removeEventListener("keydown", onKey);
      stopPolling();
    };
  }, [open, onClose, initCheckoutSession, stopPolling]);

  const handleManualVerify = async () => {
    if (!referenceNumber) return;
    setVerifying(true);
    setError("");
    try {
      const res = await fetch(
        `/api/payments/pesepay/status?referenceNumber=${encodeURIComponent(referenceNumber)}`,
        { headers: getAuthHeaders() }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Status check failed");
      if (json?.data?.fulfilled || json?.data?.status === "SUCCESS") {
        stopPolling();
        setPaid(true);
        notify.success("Payment confirmed!", "Your official invoice has been emailed.");
        onSuccess();
      } else {
        setStatusMessage(`Current status: ${json?.data?.status || "PENDING"}`);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setVerifying(false);
    }
  };

  const handleCopyRef = () => {
    if (!referenceNumber || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(referenceNumber).catch(() => {});
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  if (!open) return null;

  const highlights: string[] =
    purpose === "plan_upgrade" && plan
      ? livePlanHighlights || ["Instant workspace plan upgrade", "Official invoice & receipt emailed"]
      : [
          "Instant automated domain provisioning",
          "Auto-configured SPF, DKIM & DMARC ready",
          "Official invoice & receipt emailed",
        ];

  const subtotal = feeBreakdown?.subtotalUsd ?? amountUsd;
  const bankFeeUsd = feeBreakdown?.bankFeeUsd ?? 0;
  const taxUsd = feeBreakdown?.taxUsd ?? 0;
  const totalBeforeGateway = feeBreakdown?.totalBeforeGatewayUsd ?? amountUsd;
  const displayedTotal = liveGatewayFee ? liveGatewayFee.total : totalBeforeGateway;
  const gatewayFeePending = Boolean(feeBreakdown?.pesepayCustomerPaysFee && !liveGatewayFee);

  return (
    <div
      className="rs-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bm-checkout-shell">
        {/* LEFT COLUMN — Premier Order Summary (Stripe Checkout style) */}
        <aside className="bm-checkout-summary">
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  color: "var(--text-secondary)",
                }}
                title="Back to Baobab Mail"
              >
                <ArrowLeft size={15} />
                <BrandLogo size="medium" />
              </button>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 10.5,
                  fontWeight: 600,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  color: "#10b981",
                  background: "rgba(16, 185, 129, 0.12)",
                  border: "1px solid rgba(16, 185, 129, 0.25)",
                  padding: "3px 8px",
                  borderRadius: 999,
                }}
              >
                <Lock size={10} /> Secure
              </span>
            </div>

            <div>
              <div style={{ fontSize: 12.5, fontWeight: 500, color: "var(--text-secondary)", marginBottom: 4 }}>
                {purpose === "plan_upgrade" ? `Subscribe to ${title}` : title}
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6 }}>
                <span
                  style={{
                    fontSize: 34,
                    fontWeight: 700,
                    letterSpacing: "-0.03em",
                    color: "var(--text-primary)",
                    fontVariantNumeric: "tabular-nums",
                    lineHeight: 1,
                  }}
                >
                  US${displayedTotal.toFixed(2)}
                </span>
                <span style={{ fontSize: 12.5, color: "var(--text-secondary)", fontWeight: 500 }}>
                  due today
                </span>
              </div>
              {gatewayFeePending ? (
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>
                  + payment method fee calculated on selection
                </div>
              ) : null}
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>
                {purpose === "plan_upgrade"
                  ? `Then US$${subtotal.toFixed(2)}/mo plus applicable fees & taxes · Cancel anytime`
                  : "One-time registration payment · Instant provisioning"}
              </div>
            </div>

            {/* Line item breakdown */}
            <div
              style={{
                borderTop: "1px solid var(--border-subtle)",
                paddingTop: 16,
                display: "flex",
                flexDirection: "column",
                gap: 10,
                fontSize: 13,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>{title}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                    {purpose === "plan_upgrade" ? "Billed monthly" : "1-year registration"}
                  </div>
                </div>
                <span className="rs-mono" style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  US${subtotal.toFixed(2)}
                </span>
              </div>

              <div
                style={{
                  borderTop: "1px solid var(--border-subtle)",
                  paddingTop: 12,
                  marginTop: 4,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {highlights.map((item) => (
                  <div
                    key={item}
                    style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--text-secondary)" }}
                  >
                    {purpose === "plan_upgrade" ? (
                      <CheckCircle2 size={13} style={{ color: "#10b981", flexShrink: 0 }} />
                    ) : (
                      <Globe size={13} style={{ color: "#10b981", flexShrink: 0 }} />
                    )}
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                borderTop: "1px solid var(--border-subtle)",
                paddingTop: 14,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                fontSize: 13,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                <span>Subtotal</span>
                <span className="rs-mono">US${subtotal.toFixed(2)}</span>
              </div>
              {bankFeeUsd > 0 && feeBreakdown ? (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)", gap: 10 }}>
                  <span>
                    {feeBreakdown.bankFeeLabel}
                    {feeBreakdown.bankFeePercent > 0 ? ` (${feeBreakdown.bankFeePercent}%)` : ""}
                  </span>
                  <span className="rs-mono">US${bankFeeUsd.toFixed(2)}</span>
                </div>
              ) : null}
              {taxUsd > 0 && feeBreakdown ? (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)", gap: 10 }}>
                  <span>
                    {feeBreakdown.taxLabel}
                    {feeBreakdown.taxRatePercent > 0 ? ` (${feeBreakdown.taxRatePercent}%)` : ""}
                  </span>
                  <span className="rs-mono">US${taxUsd.toFixed(2)}</span>
                </div>
              ) : null}
              {liveGatewayFee && liveGatewayFee.fee > 0 ? (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)", gap: 10 }}>
                  <span>Payment gateway fee</span>
                  <span className="rs-mono">US${liveGatewayFee.fee.toFixed(2)}</span>
                </div>
              ) : feeBreakdown?.pesepayCustomerPaysFee ? (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)", gap: 10 }}>
                  <span>Payment gateway fee</span>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>2%–3% on selection</span>
                </div>
              ) : bankFeeUsd === 0 && taxUsd === 0 ? (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                  <span>Processing &amp; bank fees</span>
                  <span className="rs-mono">US$0.00</span>
                </div>
              ) : null}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  paddingTop: 10,
                  marginTop: 2,
                  borderTop: "1px solid var(--border-subtle)",
                  fontWeight: 700,
                  fontSize: 14.5,
                  color: "var(--text-primary)",
                  gap: 10,
                }}
              >
                <span>Total due today</span>
                <span className="rs-mono" style={{ textAlign: "right" }}>
                  US${displayedTotal.toFixed(2)}
                  {gatewayFeePending ? (
                    <span style={{ display: "block", fontSize: 10.5, fontWeight: 400, color: "var(--text-muted)" }}>
                      + gateway fee
                    </span>
                  ) : null}
                </span>
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              paddingTop: 14,
              borderTop: "1px solid var(--border-subtle)",
              fontSize: 11.5,
              color: "var(--text-muted)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Mail size={13} style={{ flexShrink: 0 }} />
              <span>Official invoice &amp; receipt emailed automatically</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <ShieldCheck size={13} style={{ flexShrink: 0 }} />
              <span>256-bit TLS encrypted · Instant activation</span>
            </div>
          </div>
        </aside>

        {/* RIGHT COLUMN — Native Pesepay Payment Methods (EcoCash, O'mari, Visa, Mastercard, Zimswitch) */}
        <section className="bm-checkout-main">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, letterSpacing: "-0.015em", color: "var(--text-primary)" }}>
                {paid ? "Payment confirmed" : "Payment method"}
              </h2>
              {!paid ? (
                <p style={{ margin: "3px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
                  Select your preferred payment method below to complete checkout.
                </p>
              ) : null}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {referenceNumber && !paid ? (
                <button
                  type="button"
                  onClick={handleCopyRef}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 11,
                    fontFamily: "monospace",
                    color: "var(--text-secondary)",
                    background: "var(--bg-subtle)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 7,
                    padding: "4px 8px",
                    cursor: "pointer",
                  }}
                  title="Copy payment reference"
                >
                  {referenceNumber.slice(0, 14)}…
                  {copiedRef ? <Check size={11} /> : <Copy size={11} />}
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close checkout"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: "1px solid var(--border-subtle)",
                  background: "transparent",
                  color: "var(--text-secondary)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {paid ? (
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                gap: 16,
                padding: "12px 0",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10 }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 999,
                    background: "rgba(16, 185, 129, 0.14)",
                    border: "1px solid rgba(16, 185, 129, 0.32)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#10b981",
                  }}
                >
                  <CheckCircle2 size={28} />
                </div>
                <h3 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: "-0.015em" }}>
                  Thank you for your payment!
                </h3>
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)", maxWidth: 380, lineHeight: 1.55 }}>
                  Your order is confirmed and active. We&apos;ve sent your official invoice and receipt to your account email.
                </p>
              </div>

              <div
                style={{
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 12,
                  padding: "14px 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 9,
                  fontSize: 13,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--text-muted)" }}>Status</span>
                  <span style={{ color: "#10b981", fontWeight: 600 }}>Paid</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--text-muted)" }}>Amount Paid</span>
                  <span className="rs-mono" style={{ fontWeight: 600 }}>US${amountUsd.toFixed(2)}</span>
                </div>
                {referenceNumber ? (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ color: "var(--text-muted)" }}>Reference</span>
                    <code className="rs-mono" style={{ fontSize: 12 }}>{referenceNumber}</code>
                  </div>
                ) : null}
              </div>

              <Button
                variant="primary"
                onClick={onClose}
                style={{ width: "100%", justifyContent: "center", padding: "11px 16px" }}
              >
                Continue to Baobab Mail
              </Button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14, flex: 1 }}>
              {error ? (
                <Alert
                  intent="error"
                  action={
                    <Button variant="secondary" size="sm" onClick={initCheckoutSession}>
                      <RefreshCw size={12} /> Retry
                    </Button>
                  }
                >
                  {error}
                </Alert>
              ) : null}

              {statusMessage ? (
                <Alert
                  intent="warning"
                  action={
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Button variant="secondary" size="sm" onClick={initCheckoutSession}>
                        <RefreshCw size={12} /> Reload Form
                      </Button>
                      {fallbackUrl ? (
                        <a
                          href={fallbackUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rs-btn rs-btn-primary rs-btn-sm"
                          style={{ textDecoration: "none" }}
                        >
                          Open Hosted Checkout <ExternalLink size={12} />
                        </a>
                      ) : null}
                    </div>
                  }
                >
                  {statusMessage}
                </Alert>
              ) : null}

              {initializing ? (
                <div style={{ padding: "36px 0" }}>
                  <Spinner label="Loading secure payment methods…" />
                </div>
              ) : null}

              {/* Native Pesepay Checkout Element (EcoCash, O'mari, InnBucks, Visa, Mastercard, Zimswitch with official logos & dark theme) */}
              <div
                ref={elementContainerRef}
                className="rs-pesepay-host"
                style={{
                  minHeight: initializing ? 0 : 220,
                  borderRadius: 12,
                }}
              />

              {/* Subtle bottom action strip for fallback / manual status check */}
              {referenceNumber && !initializing ? (
                <div
                  style={{
                    marginTop: "auto",
                    paddingTop: 12,
                    borderTop: "1px solid var(--border-subtle)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  {fallbackUrl ? (
                    <a
                      href={fallbackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        fontSize: 12.5,
                        color: "var(--text-secondary)",
                        textDecoration: "none",
                      }}
                    >
                      Prefer hosted checkout? Open in new tab <ExternalLink size={12} />
                    </a>
                  ) : (
                    <span />
                  )}
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <Button variant="ghost" size="sm" onClick={initCheckoutSession}>
                      <RefreshCw size={12} /> Reload Form
                    </Button>
                    <Button variant="secondary" size="sm" loading={verifying} onClick={handleManualVerify}>
                      Verify Payment Status
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
