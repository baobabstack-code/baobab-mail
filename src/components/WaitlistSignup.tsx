"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { CheckCircle2, Mail, RotateCw } from "lucide-react";
import { site } from "@/config/site";
import { Alert, Button, cn, Field } from "./ui/primitives";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

interface WaitlistSignupProps {
  estimatedVolume?: number;
  onSuccess?: () => void;
  compact?: boolean;
  className?: string;
  trackingContext?: string;
}

interface UTMParams {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

interface FormData {
  email: string;
  estimatedVolume?: number;
  currentProvider?: string;
  referralSource?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

interface ApiResponse {
  success: boolean;
  message: string;
  data?: {
    id: string;
    email: string;
    created_at: string;
  };
}

interface FormState {
  email: string;
  volume: string | number;
  currentProvider: string;
  loading: boolean;
  submitted: boolean;
  error: string;
  emailError: string;
  retryCount: number;
  optimisticSubmit: boolean;
}

const captureUTMParams = (): UTMParams => {
  if (typeof window === "undefined") return {};

  const urlParams = new URLSearchParams(window.location.search);
  return {
    utmSource: urlParams.get("utm_source") || undefined,
    utmMedium: urlParams.get("utm_medium") || undefined,
    utmCampaign: urlParams.get("utm_campaign") || undefined,
  };
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function WaitlistSignup({
  estimatedVolume,
  onSuccess,
  compact = false,
  className = "",
  trackingContext = "unknown",
}: WaitlistSignupProps) {
  const baseId = useId();
  const emailErrorId = `${baseId}-email-error`;

  const [formState, setFormState] = useState<FormState>({
    email: "",
    volume: estimatedVolume || "",
    currentProvider: "",
    loading: false,
    submitted: false,
    error: "",
    emailError: "",
    retryCount: 0,
    optimisticSubmit: false,
  });

  const utmParamsRef = useRef<UTMParams>({});

  const trackEvent = useCallback((eventName: string, properties: Record<string, unknown> = {}) => {
    if (typeof window !== "undefined" && window.gtag) {
      window.gtag("event", eventName, {
        ...properties,
        timestamp: new Date().toISOString(),
        user_agent: navigator.userAgent,
        referrer: document.referrer,
        ...utmParamsRef.current,
      });
    }

    if (process.env.NODE_ENV === "development") {
      console.log("Analytics Event:", eventName, properties);
    }
  }, []);

  useEffect(() => {
    utmParamsRef.current = captureUTMParams();

    trackEvent("waitlist_form_viewed", {
      context: trackingContext,
      has_estimated_volume: !!estimatedVolume,
      compact_mode: compact,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      const emailError =
        formState.email && !EMAIL_REGEX.test(formState.email)
          ? "Please enter a valid email address"
          : "";
      setFormState((prev) => (prev.emailError === emailError ? prev : { ...prev, emailError }));
    }, 300);

    return () => clearTimeout(timeoutId);
  }, [formState.email]);

  const handleOptimisticUpdate = useCallback(() => {
    setFormState((prev) => ({
      ...prev,
      optimisticSubmit: true,
      loading: true,
      error: "",
    }));

    trackEvent("waitlist_form_submitted_optimistic", {
      context: trackingContext,
      email_domain: formState.email.split("@")[1],
      has_volume: !!formState.volume,
      has_provider: !!formState.currentProvider,
    });
  }, [trackingContext, formState.email, formState.volume, formState.currentProvider, trackEvent]);

  const handleRetry = useCallback(() => {
    setFormState((prev) => ({
      ...prev,
      error: "",
      loading: false,
      optimisticSubmit: false,
      retryCount: prev.retryCount + 1,
    }));

    trackEvent("waitlist_form_retry", {
      context: trackingContext,
      retry_count: formState.retryCount + 1,
    });
  }, [trackingContext, formState.retryCount, trackEvent]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setFormState((prev) => ({
      ...prev,
      error: "",
      emailError: "",
    }));

    if (!formState.email) {
      setFormState((prev) => ({ ...prev, emailError: "Email is required" }));
      trackEvent("waitlist_form_validation_error", {
        context: trackingContext,
        error_type: "email_required",
      });
      return;
    }

    if (!EMAIL_REGEX.test(formState.email)) {
      setFormState((prev) => ({ ...prev, emailError: "Please enter a valid email address" }));
      trackEvent("waitlist_form_validation_error", {
        context: trackingContext,
        error_type: "email_invalid",
      });
      return;
    }

    handleOptimisticUpdate();

    try {
      const formData: FormData = {
        email: formState.email.trim(),
        estimatedVolume: formState.volume ? parseInt(formState.volume.toString(), 10) : undefined,
        currentProvider: formState.currentProvider.trim() || undefined,
        referralSource: (typeof document !== "undefined" ? document.referrer : "") || undefined,
        ...utmParamsRef.current,
      };

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formData),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      const result: ApiResponse = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Failed to join waitlist");
      }

      setFormState((prev) => ({
        ...prev,
        submitted: true,
        loading: false,
        optimisticSubmit: false,
      }));

      trackEvent("waitlist_form_submitted_success", {
        context: trackingContext,
        email_domain: formState.email.split("@")[1],
        has_volume: !!formState.volume,
        has_provider: !!formState.currentProvider,
        retry_count: formState.retryCount,
        signup_id: result.data?.id,
      });

      onSuccess?.();
    } catch (err: unknown) {
      const errorObj = err as { message?: string; name?: string };
      let errorMessage = "Failed to join waitlist. Please try again.";
      let errorType = "unknown";

      if (errorObj.name === "AbortError") {
        errorMessage = "Request timed out. Please check your connection and try again.";
        errorType = "timeout";
      } else if (errorObj.message?.includes("409")) {
        errorMessage = "This email is already on our waitlist.";
        errorType = "duplicate";
      } else if (errorObj.message) {
        errorMessage = errorObj.message;
        errorType = "api_error";
      } else {
        errorType = "network_error";
      }

      setFormState((prev) => ({
        ...prev,
        error: errorMessage,
        loading: false,
        optimisticSubmit: false,
      }));

      trackEvent("waitlist_form_submitted_error", {
        context: trackingContext,
        error_type: errorType,
        error_message: errorMessage,
        retry_count: formState.retryCount,
      });
    }
  };

  const rootStyle: React.CSSProperties = {
    padding: compact ? 16 : 24,
    minWidth: 0,
  };

  if (formState.submitted) {
    return (
      <div className={cn(className)} style={rootStyle}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 8,
          }}
          role="status"
        >
          <CheckCircle2 size={44} style={{ color: "var(--accent-emerald)" }} aria-hidden="true" />
          <h3 className="rs-h3">You&apos;re on the waitlist!</h3>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
            We&apos;ll notify you when the hosted version of {site.name} becomes available.
          </p>
          {formState.volume ? (
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Expected volume: {parseInt(formState.volume.toString(), 10).toLocaleString("en-US")} emails/month
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className={cn(className)} style={rootStyle}>
      {!compact && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 6,
            marginBottom: 20,
          }}
        >
          <Mail size={28} style={{ color: "#ffffff" }} aria-hidden="true" />
          <h3 className="rs-h3">Join the waitlist</h3>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
            Be the first to know when hosted {site.name} launches.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Field
          label="Email address"
          required
          error={formState.emailError ? <span id={emailErrorId}>{formState.emailError}</span> : undefined}
        >
          <input
            type="email"
            required
            className="rs-input"
            value={formState.email}
            onChange={(e) => {
              const value = e.target.value;
              setFormState((prev) => ({ ...prev, email: value }));
              trackEvent("waitlist_form_email_input", {
                context: trackingContext,
                has_value: !!value,
              });
            }}
            onBlur={() => {
              trackEvent("waitlist_form_email_blur", {
                context: trackingContext,
                email_domain: formState.email.split("@")[1] || "",
                is_valid: EMAIL_REGEX.test(formState.email),
              });
            }}
            placeholder="you@company.com"
            autoComplete="email"
            aria-invalid={!!formState.emailError}
            aria-describedby={formState.emailError ? emailErrorId : undefined}
            disabled={formState.loading}
          />
        </Field>

        <Field label="Expected monthly email volume (optional)" hint="Helps us understand your needs.">
          <input
            type="number"
            className="rs-input"
            value={formState.volume.toString()}
            onChange={(e) => {
              const value = e.target.value;
              setFormState((prev) => ({ ...prev, volume: value }));
              trackEvent("waitlist_form_volume_input", {
                context: trackingContext,
                volume: parseInt(value, 10) || 0,
              });
            }}
            placeholder="e.g. 50000"
            min={0}
            inputMode="numeric"
            disabled={formState.loading}
          />
        </Field>

        {!compact && (
          <Field label="Current email provider (optional)">
            <input
              type="text"
              className="rs-input"
              value={formState.currentProvider}
              onChange={(e) => {
                const value = e.target.value;
                setFormState((prev) => ({ ...prev, currentProvider: value }));
                trackEvent("waitlist_form_provider_input", {
                  context: trackingContext,
                  provider: value.toLowerCase(),
                });
              }}
              placeholder="e.g. Resend, SendGrid, Mailgun"
              maxLength={100}
              disabled={formState.loading}
            />
          </Field>
        )}

        {formState.error && (
          <Alert
            intent="error"
            action={
              formState.retryCount < 3 ? (
                <Button type="button" size="sm" variant="secondary" onClick={handleRetry}>
                  <RotateCw size={13} /> Try again
                </Button>
              ) : undefined
            }
          >
            {formState.error}
          </Alert>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          style={{ width: "100%" }}
          loading={formState.loading}
          disabled={formState.loading || !!formState.emailError || !formState.email}
          onClick={() => {
            trackEvent("waitlist_form_submit_clicked", {
              context: trackingContext,
              has_email: !!formState.email,
              has_volume: !!formState.volume,
              has_provider: !!formState.currentProvider,
            });
          }}
        >
          {formState.loading
            ? formState.optimisticSubmit
              ? "Joining..."
              : "Submitting..."
            : "Join waitlist"}
        </Button>
      </form>

      <p style={{ margin: "14px 0 0", textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
        We&apos;ll only use your email to tell you about the hosted {site.name} launch. No spam, and you can
        unsubscribe at any time.
      </p>
    </div>
  );
}
