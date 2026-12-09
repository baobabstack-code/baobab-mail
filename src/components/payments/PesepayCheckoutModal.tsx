"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CreditCard, ExternalLink, Smartphone } from "lucide-react";
import { Alert, Badge, Button, Field, Modal, Spinner } from "../ui/primitives";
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
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://js.pesepay.com/v1/pesepay.js"]');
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
  const [tab, setTab] = useState<"seamless" | "embedded">("seamless");
  const [methodCode, setMethodCode] = useState<"PZW211" | "PZW212">("PZW211");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [referenceNumber, setReferenceNumber] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);

  const elementContainerRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopPolling();
      setError("");
      setStatusMessage("");
      setReferenceNumber(null);
      setFallbackUrl(null);
      setPaid(false);
    }
    return () => stopPolling();
  }, [open]);

  const startPollingStatus = (refNum: string) => {
    stopPolling();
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
          notify.success("Payment confirmed!", `${title} is now active.`);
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
    try {
      const res = await fetch("/api/payments/pesepay/initiate", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          purpose,
          plan,
          orderId,
          mode: "seamless",
          paymentMethodCode: methodCode,
          phoneNumber: phone.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Could not start payment");

      const refNum = String(json?.data?.referenceNumber || "");
      setReferenceNumber(refNum);
      setStatusMessage(
        json?.data?.description || "Prompt sent to your phone. Approve it to complete payment automatically."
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
              notify.success("Payment confirmed!", `${title} is now active.`);
              onSuccess();
            } else {
              startPollingStatus(refNum);
            }
          } else {
            setError("Payment was not completed. Please try again.");
          }
        });
        checkout.on("loaderror", () => {
          setStatusMessage("Embedded form could not load (content blocker or sandbox). Use the secure checkout button below.");
        });
        checkout.mount(elementContainerRef.current);
      } else {
        setStatusMessage("Click below to complete card / Zimswitch payment securely.");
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
        notify.success("Payment confirmed!");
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={`Total due: $${amountUsd.toFixed(2)} USD · Pay directly inside Baobab Mail via EcoCash, InnBucks, Visa, Mastercard, or Zimswitch.`}
      size="md"
    >
      {paid ? (
        <div style={{ textAlign: "center", padding: "20px 8px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <CheckCircle2 size={36} style={{ color: "var(--accent-emerald, #10b981)" }} />
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Payment Confirmed</h3>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
            Reference <code className="rs-mono">{referenceNumber}</code> verified. Your account has been updated.
          </p>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="rs-segmented" style={{ width: "100%", display: "grid", gridTemplateColumns: "1fr 1fr" }}>
            <button
              type="button"
              className="rs-seg-btn"
              aria-pressed={tab === "seamless"}
              onClick={() => {
                setTab("seamless");
                setError("");
              }}
            >
              <Smartphone size={14} /> EcoCash / InnBucks (In-App)
            </button>
            <button
              type="button"
              className="rs-seg-btn"
              aria-pressed={tab === "embedded"}
              onClick={() => {
                setTab("embedded");
                setError("");
              }}
            >
              <CreditCard size={14} /> Card / Zimswitch / All
            </button>
          </div>

          {error ? <Alert intent="error">{error}</Alert> : null}
          {statusMessage ? (
            <Alert intent="info" title={referenceNumber ? `Ref: ${referenceNumber}` : "Payment Status"}>
              {statusMessage}
            </Alert>
          ) : null}

          {tab === "seamless" ? (
            <form onSubmit={handleSeamlessPay} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", gap: 8 }}>
                {(
                  [
                    ["PZW211", "EcoCash (USD)"],
                    ["PZW212", "InnBucks (USD)"],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    className={`rs-btn ${methodCode === code ? "rs-btn-primary" : "rs-btn-secondary"}`}
                    style={{ flex: 1, justifyContent: "center" }}
                    onClick={() => setMethodCode(code)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {methodCode === "PZW211" ? (
                <Field label="EcoCash Phone Number" required>
                  <input
                    type="tel"
                    className="rs-input rs-mono"
                    placeholder="0771234567"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                </Field>
              ) : (
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-secondary)" }}>
                  InnBucks generates an instant payment code directly inside Baobab Mail — no redirect required.
                </p>
              )}

              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
                {referenceNumber ? (
                  <Button type="button" variant="secondary" loading={submitting} onClick={handleManualVerify}>
                    Check Status
                  </Button>
                ) : null}
                <Button type="submit" variant="primary" loading={submitting}>
                  Pay ${amountUsd.toFixed(2)} USD
                </Button>
              </div>
            </form>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  Visa, Mastercard, Zimswitch, EcoCash, InnBucks &amp; O&apos;mari
                </span>
                <Badge tone="info">Embedded Checkout</Badge>
              </div>

              {!referenceNumber ? (
                <Button variant="primary" loading={submitting} onClick={handleStartEmbedded}>
                  <CreditCard size={14} /> Load Embedded Checkout (${amountUsd.toFixed(2)} USD)
                </Button>
              ) : null}

              <div ref={elementContainerRef} />

              {submitting ? <Spinner label="Initializing secure payment session…" /> : null}

              {fallbackUrl ? (
                <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
                  <a
                    href={fallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rs-btn rs-btn-secondary"
                    style={{ textDecoration: "none" }}
                  >
                    Open Hosted Checkout <ExternalLink size={13} />
                  </a>
                  <Button variant="primary" loading={submitting} onClick={handleManualVerify}>
                    I&apos;ve Paid — Verify Status
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
