"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import BrandLogo from "../ui/BrandLogo";
import { Alert, Button, Field, Spinner } from "../ui/primitives";
import { errorMessage, useNotify } from "../ui/toast";

declare global {
  interface Window {
    Pesepay?: {
      create: (config: Record<string, unknown>) => {
        elements: () => {
          create: (
            type: "checkout",
            options: { referenceNumber: string }
          ) => {
            mount: (el: HTMLElement) => void;
            unmount?: () => void;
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

type CheckoutMethod = "ecocash" | "innbucks" | "card";

function getAuthHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? window.localStorage.getItem("auth_token") || "" : "";
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
  const [method, setMethod] = useState<CheckoutMethod>("ecocash");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [referenceNumber, setReferenceNumber] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const elementContainerRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setPolling(false);
  };

  useEffect(() => {
    if (!open) {
      stopPolling();
      setError("");
      setStatusMessage("");
      setReferenceNumber(null);
      setFallbackUrl(null);
      setPaid(false);
      setCopiedRef(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      stopPolling();
    };
  }, [open, onClose]);

  const startPollingStatus = (refNum: string) => {
    stopPolling();
    setPolling(true);
    let attempts = 0;
    pollTimerRef.current = setInterval(async () => {
      attempts += 1;
      if (attempts > 40) {
        stopPolling();
        setStatusMessage("Still awaiting confirmation. Click Check Status once you approve on your phone.");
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
          setStatusMessage("Payment confirmed!");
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
  };

  const handleSeamlessPay = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setStatusMessage("");
    const paymentMethodCode = method === "ecocash" ? "PZW211" : "PZW216";
    try {
      const res = await fetch("/api/payments/pesepay/initiate", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          purpose,
          plan,
          orderId,
          mode: "seamless",
          paymentMethodCode,
          phoneNumber: method === "ecocash" ? phone.trim() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Could not start payment");

      const refNum = String(json?.data?.referenceNumber || "");
      setReferenceNumber(refNum);
      setStatusMessage(
        json?.data?.description ||
          (method === "ecocash"
            ? "Prompt sent to your phone. Enter your EcoCash PIN to complete payment automatically."
            : "InnBucks payment session created. Approve it in your InnBucks app to complete.")
      );
      if (refNum) startPollingStatus(refNum);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEmbedded = async () => {
    setSubmitting(true);
    setError("");
    setStatusMessage("");
    setFallbackUrl(null);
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
      if (!res.ok) throw new Error(json?.error || "Could not initialize checkout");

      const refNum = String(json?.data?.referenceNumber || "");
      const redirectUrl = String(json?.data?.redirectUrl || "");
      setReferenceNumber(refNum);
      setFallbackUrl(redirectUrl || null);

      const loaded = await loadPesepayScript();
      if (loaded && window.Pesepay && elementContainerRef.current && refNum) {
        elementContainerRef.current.innerHTML = "";
        const pesepay = window.Pesepay.create({});
        const checkout = pesepay.elements().create("checkout", { referenceNumber: refNum });
        checkout.on("finished", async (ev) => {
          if (ev.outcome === "succeeded") {
            const check = await fetch(
              `/api/payments/pesepay/status?referenceNumber=${encodeURIComponent(refNum)}`,
              { headers: getAuthHeaders() }
            );
            const cJson = await check.json().catch(() => ({}));
            if (cJson?.data?.fulfilled || cJson?.data?.status === "SUCCESS") {
              setPaid(true);
              notify.success("Payment confirmed!", `${title} is now active. Invoice emailed.`);
              onSuccess();
            } else {
              startPollingStatus(refNum);
            }
          } else {
            setError("Payment was not completed. Please try again.");
          }
        });
        checkout.on("loaderror", () => {
          setStatusMessage(
            "Embedded card form was blocked by your browser. Click Open Secure Checkout below to finish payment."
          );
        });
        checkout.mount(elementContainerRef.current);
      } else {
        setStatusMessage("Click Open Secure Checkout below to complete your Visa, Mastercard, or Zimswitch payment.");
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualVerify = async () => {
    if (!referenceNumber) return;
    setSubmitting(true);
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
      setSubmitting(false);
    }
  };

  const handleCopyRef = () => {
    if (!referenceNumber || typeof navigator === "undefined") return;
    navigator.clipboard.writeText(referenceNumber).catch(() => {});
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  if (!open) return null;

  const methodLabel =
    method === "ecocash" ? "EcoCash (USD)" : method === "innbucks" ? "InnBucks (USD)" : "Card / Zimswitch";

  const planHighlightsMap: Record<"pro" | "scale", string[]> = {
    pro: [
      "75,000 emails / month",
      "25 domains & 25 inboxes",
      "25,000 audience contacts",
      "60-day analytics & log retention",
    ],
    scale: [
      "250,000 emails / month",
      "Unlimited domains & inboxes",
      "100,000 audience contacts",
      "180-day analytics & log retention",
    ],
  };

  const highlights: string[] =
    purpose === "plan_upgrade" && plan
      ? planHighlightsMap[plan]
      : [
          "Instant automated domain provisioning",
          "Auto-configured SPF, DKIM & DMARC ready",
          "Official VAT/accounting invoice emailed",
        ];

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
        {/* LEFT COLUMN — Order Summary */}
        <aside className="bm-checkout-summary">
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <BrandLogo size="medium" />
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 10.5,
                  fontWeight: 600,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  color: "var(--accent-emerald, #10b981)",
                  background: "rgba(16, 185, 129, 0.1)",
                  border: "1px solid rgba(16, 185, 129, 0.22)",
                  padding: "3px 8px",
                  borderRadius: 999,
                }}
              >
                <Lock size={10} /> Secure
              </span>
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-muted)", marginBottom: 4 }}>
                {purpose === "plan_upgrade" ? "Subscribe to" : "Domain checkout"}
              </div>
              <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text-primary)", letterSpacing: "-0.01em" }}>
                {title}
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 10 }}>
                <span
                  style={{
                    fontSize: 32,
                    fontWeight: 700,
                    letterSpacing: "-0.03em",
                    color: "var(--text-primary)",
                    fontVariantNumeric: "tabular-nums",
                    lineHeight: 1,
                  }}
                >
                  ${amountUsd.toFixed(2)}
                </span>
                <span style={{ fontSize: 13, color: "var(--text-secondary)", fontWeight: 500 }}>
                  USD {purpose === "plan_upgrade" ? "/ month" : "one-time"}
                </span>
              </div>
            </div>

            <div
              style={{
                borderTop: "1px solid var(--border-subtle)",
                borderBottom: "1px solid var(--border-subtle)",
                padding: "14px 0",
                display: "flex",
                flexDirection: "column",
                gap: 9,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-muted)" }}>
                Included
              </div>
              {highlights.map((item) => (
                <div key={item} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--text-secondary)" }}>
                  {purpose === "plan_upgrade" ? (
                    <Sparkles size={13} style={{ color: "var(--accent-emerald, #10b981)", flexShrink: 0 }} />
                  ) : (
                    <Globe size={13} style={{ color: "var(--accent-emerald, #10b981)", flexShrink: 0 }} />
                  )}
                  <span>{item}</span>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                <span>Subtotal</span>
                <span className="rs-mono">${amountUsd.toFixed(2)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-secondary)" }}>
                <span>Platform fee</span>
                <span className="rs-mono">$0.00</span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  paddingTop: 10,
                  marginTop: 2,
                  borderTop: "1px solid var(--border-subtle)",
                  fontWeight: 600,
                  fontSize: 14,
                  color: "var(--text-primary)",
                }}
              >
                <span>Total due today</span>
                <span className="rs-mono">${amountUsd.toFixed(2)} USD</span>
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

        {/* RIGHT COLUMN — Payment Flow */}
        <section className="bm-checkout-main">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, letterSpacing: "-0.015em", color: "var(--text-primary)" }}>
                {paid ? "Payment complete" : "Payment method"}
              </h2>
              {!paid ? (
                <p style={{ margin: "3px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
                  Pay seamlessly inside Baobab Mail — instant confirmation.
                </p>
              ) : null}
            </div>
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

          {paid ? (
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                gap: 16,
                padding: "10px 0",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10 }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 999,
                    background: "rgba(16, 185, 129, 0.12)",
                    border: "1px solid rgba(16, 185, 129, 0.28)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--accent-emerald, #10b981)",
                  }}
                >
                  <CheckCircle2 size={28} />
                </div>
                <h3 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: "-0.015em" }}>
                  Thank you for your payment!
                </h3>
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)", maxWidth: 380, lineHeight: 1.5 }}>
                  Your order is confirmed and active. We&apos;ve sent your official receipt and invoice to your account email.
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
                  <span style={{ color: "var(--accent-emerald, #10b981)", fontWeight: 600 }}>Paid</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--text-muted)" }}>Amount</span>
                  <span className="rs-mono" style={{ fontWeight: 600 }}>${amountUsd.toFixed(2)} USD</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--text-muted)" }}>Method</span>
                  <span>{methodLabel}</span>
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
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* Tactile Payment Method Selector */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <button
                  type="button"
                  className="bm-pay-option"
                  data-selected={method === "ecocash"}
                  onClick={() => {
                    setMethod("ecocash");
                    setError("");
                  }}
                >
                  <span className="bm-pay-radio">
                    {method === "ecocash" ? <span className="bm-pay-radio-dot" /> : null}
                  </span>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      background: "rgba(37, 99, 235, 0.1)",
                      color: "#2563eb",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Smartphone size={17} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>EcoCash (USD)</div>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      Instant mobile prompt on your phone — no redirect
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: "2px 7px",
                      borderRadius: 6,
                      background: "rgba(16, 185, 129, 0.1)",
                      color: "var(--accent-emerald, #10b981)",
                    }}
                  >
                    Instant
                  </span>
                </button>

                <button
                  type="button"
                  className="bm-pay-option"
                  data-selected={method === "innbucks"}
                  onClick={() => {
                    setMethod("innbucks");
                    setError("");
                  }}
                >
                  <span className="bm-pay-radio">
                    {method === "innbucks" ? <span className="bm-pay-radio-dot" /> : null}
                  </span>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      background: "rgba(245, 158, 11, 0.12)",
                      color: "#d97706",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Wallet size={17} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>InnBucks (USD)</div>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      Approve directly in your InnBucks wallet — in-app
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  className="bm-pay-option"
                  data-selected={method === "card"}
                  onClick={() => {
                    setMethod("card");
                    setError("");
                  }}
                >
                  <span className="bm-pay-radio">
                    {method === "card" ? <span className="bm-pay-radio-dot" /> : null}
                  </span>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      background: "rgba(113, 113, 122, 0.12)",
                      color: "var(--text-primary)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <CreditCard size={17} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>Visa, Mastercard &amp; Zimswitch</div>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      Debit/credit cards, Zimswitch &amp; O&apos;mari
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    {["VISA", "MC"].map((brand) => (
                      <span
                        key={brand}
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          letterSpacing: "0.04em",
                          padding: "2px 5px",
                          borderRadius: 4,
                          border: "1px solid var(--border-default)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {brand}
                      </span>
                    ))}
                  </div>
                </button>
              </div>

              {error ? <Alert intent="error">{error}</Alert> : null}

              {/* Live Pending Status Banner */}
              {statusMessage ? (
                <div
                  style={{
                    background: "var(--bg-subtle)",
                    border: "1px solid var(--border-default)",
                    borderRadius: 12,
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 600 }}>
                      {polling ? <span className="bm-live-dot" /> : null}
                      <span>{polling ? "Awaiting confirmation…" : "Payment Status"}</span>
                    </div>
                    {referenceNumber ? (
                      <button
                        type="button"
                        onClick={handleCopyRef}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11.5,
                          fontFamily: "monospace",
                          color: "var(--text-secondary)",
                          background: "var(--bg-surface)",
                          border: "1px solid var(--border-subtle)",
                          borderRadius: 6,
                          padding: "2px 7px",
                          cursor: "pointer",
                        }}
                        title="Copy reference number"
                      >
                        {referenceNumber}
                        {copiedRef ? <Check size={11} /> : <Copy size={11} />}
                      </button>
                    ) : null}
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                    {statusMessage}
                  </p>
                </div>
              ) : null}

              {/* Contextual Payment Form */}
              {method === "ecocash" || method === "innbucks" ? (
                <form onSubmit={handleSeamlessPay} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {method === "ecocash" ? (
                    <Field
                      label="EcoCash Mobile Number"
                      hint="Enter your Zimbabwe EcoCash number (e.g. 0771234567 or 0781234567)"
                      required
                    >
                      <input
                        type="tel"
                        className="rs-input rs-mono"
                        placeholder="0771 234 567"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        required
                        style={{ fontSize: 14, padding: "10px 12px" }}
                      />
                    </Field>
                  ) : (
                    <div
                      style={{
                        background: "var(--bg-subtle)",
                        border: "1px solid var(--border-subtle)",
                        borderRadius: 10,
                        padding: "11px 13px",
                        fontSize: 12.5,
                        color: "var(--text-secondary)",
                        lineHeight: 1.55,
                      }}
                    >
                      Click below to initiate your USD InnBucks payment. Once you approve it in your InnBucks app, this window updates automatically.
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 2 }}>
                    <Button
                      type="submit"
                      variant="primary"
                      loading={submitting}
                      style={{ width: "100%", justifyContent: "center", padding: "11px 16px", fontSize: 14 }}
                    >
                      <Lock size={14} /> Pay ${amountUsd.toFixed(2)} USD with{" "}
                      {method === "ecocash" ? "EcoCash" : "InnBucks"}
                    </Button>

                    {referenceNumber ? (
                      <Button
                        type="button"
                        variant="secondary"
                        loading={submitting}
                        onClick={handleManualVerify}
                        style={{ width: "100%", justifyContent: "center" }}
                      >
                        Check Payment Status Now
                      </Button>
                    ) : null}
                  </div>
                </form>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {!referenceNumber ? (
                    <Button
                      variant="primary"
                      loading={submitting}
                      onClick={handleStartEmbedded}
                      style={{ width: "100%", justifyContent: "center", padding: "11px 16px", fontSize: 14 }}
                    >
                      <Lock size={14} /> Continue to Card Checkout (${amountUsd.toFixed(2)} USD)
                    </Button>
                  ) : null}

                  <div
                    ref={elementContainerRef}
                    style={{
                      minHeight: referenceNumber && !fallbackUrl ? 120 : 0,
                      borderRadius: 12,
                      overflowY: "auto",
                      maxHeight: 520,
                    }}
                  />

                  {submitting ? <Spinner label="Initializing encrypted card session…" /> : null}

                  {fallbackUrl ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <a
                        href={fallbackUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rs-btn rs-btn-primary"
                        style={{
                          textDecoration: "none",
                          width: "100%",
                          justifyContent: "center",
                          padding: "11px 16px",
                          fontSize: 14,
                        }}
                      >
                        Open Secure Card Checkout <ExternalLink size={14} />
                      </a>
                      <Button
                        variant="secondary"
                        loading={submitting}
                        onClick={handleManualVerify}
                        style={{ width: "100%", justifyContent: "center" }}
                      >
                        I&apos;ve Paid — Verify Status
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
