"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Lock, Mail, User } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { site } from "@/config/site";
import BrandLogo from "./ui/BrandLogo";
import { AppLink } from "./ui/links";
import { Alert, Button, Field } from "./ui/primitives";
import ThemeToggle from "./ui/ThemeToggle";
import {
  calcDomainCartSubtotal,
  readDomainCart,
  subscribeDomainCart,
  type DomainCartItem,
} from "@/lib/domain-cart";

export default function LoginForm() {
  const { login, register, refreshUser } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savedCart, setSavedCart] = useState<DomainCartItem[]>([]);
  const [oauthProviders, setOauthProviders] = useState<{ github: boolean; google: boolean }>({
    github: false,
    google: false,
  });

  useEffect(() => {
    setSavedCart(readDomainCart());
    return subscribeDomainCart(setSavedCart);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("mode") === "signup") setMode("signup");
    if (sp.get("mode") === "forgot") setMode("forgot");
    const oauthErr = sp.get("oauth_error");
    if (oauthErr) setError(oauthErr);

    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const oauthToken = hashParams.get("oauth_token") || sp.get("oauth_token");
    if (oauthToken) {
      api.setToken(oauthToken);
      window.history.replaceState({}, "", "/login");
      refreshUser().catch(() => {
        api.clearToken();
        setError("Could not complete social sign-in. Please try again.");
      });
    }

    fetch("/api/auth/providers")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.data) {
          setOauthProviders({
            github: Boolean(json.data.github),
            google: Boolean(json.data.google),
          });
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    try {
      if (mode === "forgot") {
        const res = await api.forgotPassword(email.trim());
        setNotice(
          res?.message ||
            "If an account exists for that email, a password reset link has been sent."
        );
      } else if (mode === "signup") {
        await register(email, password, name);
      } else {
        await login(email, password);
      }
    } catch (err: unknown) {
      setError((err as { message?: string })?.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "32px 16px",
        background: "var(--bg-hero)",
      }}
    >
      <div style={{ position: "absolute", top: 18, right: 20 }}>
        <ThemeToggle />
      </div>
      <div
        className="rs-card"
        style={{
          width: "100%",
          maxWidth: 410,
          padding: "32px 28px",
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
          <BrandLogo size="large" href="/" />
          <h1 style={{ margin: "4px 0 0", fontSize: 21, fontWeight: 600, letterSpacing: "-0.02em" }}>
            {mode === "forgot"
              ? "Reset your password"
              : mode === "signup"
              ? `Create your ${site.name} account`
              : `Sign in to ${site.name}`}
          </h1>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
            {mode === "forgot"
              ? "Enter your account email and we will send you a secure password reset link."
              : mode === "signup"
              ? "Start sending transactional emails and broadcasts in minutes."
              : "Manage emails, broadcasts, templates, audiences, domains, and API keys."}
          </p>
        </div>

        {mode !== "forgot" ? (
          <div className="rs-segmented" style={{ width: "100%", display: "grid", gridTemplateColumns: "1fr 1fr" }}>
            <button
              type="button"
              className="rs-seg-btn"
              aria-pressed={mode === "signin"}
              onClick={() => {
                setMode("signin");
                setError("");
                setNotice("");
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              className="rs-seg-btn"
              aria-pressed={mode === "signup"}
              onClick={() => {
                setMode("signup");
                setError("");
                setNotice("");
              }}
            >
              Create account
            </button>
          </div>
        ) : null}

        {mode !== "forgot" && savedCart.length > 0 ? (
          <Alert intent="info">
            {savedCart.length} domain{savedCart.length === 1 ? "" : "s"} saved in your cart (
            <strong>${calcDomainCartSubtotal(savedCart).toFixed(2)} USD</strong>) — sign in to continue straight to
            checkout.
          </Alert>
        ) : null}

        {error ? <Alert intent="error">{error}</Alert> : null}
        {notice ? <Alert intent="success">{notice}</Alert> : null}

        {mode !== "forgot" && (oauthProviders.github || oauthProviders.google) ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {oauthProviders.github ? (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={() => window.location.assign("/api/auth/oauth/github")}
              >
                Continue with GitHub
              </button>
            ) : null}
            {oauthProviders.google ? (
              <button
                type="button"
                className="rs-btn rs-btn-secondary"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={() => window.location.assign("/api/auth/oauth/google")}
              >
                Continue with Google
              </button>
            ) : null}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                fontSize: 12,
                color: "var(--text-tertiary)",
                margin: "4px 0",
              }}
            >
              <span style={{ flex: 1, height: 1, background: "var(--border-subtle)" }} />
              <span>or continue with email</span>
              <span style={{ flex: 1, height: 1, background: "var(--border-subtle)" }} />
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {mode === "signup" ? (
            <Field label="Name">
              <div className="rs-input-wrap">
                <span className="rs-input-icon-left">
                  <User size={15} />
                </span>
                <input
                  type="text"
                  name="name"
                  autoComplete="name"
                  className="rs-input rs-input-with-left"
                  placeholder="Alex Moyo"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={loading}
                />
              </div>
            </Field>
          ) : null}

          <Field label="Email address" required>
            <div className="rs-input-wrap">
              <span className="rs-input-icon-left">
                <Mail size={15} />
              </span>
              <input
                type="email"
                name="email"
                autoComplete="email"
                className="rs-input rs-input-with-left"
                placeholder="you@yourdomain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                required
              />
            </div>
          </Field>

          {mode !== "forgot" ? (
            <Field
              label="Password"
              required
              hint={mode === "signup" ? "Minimum 8 characters." : undefined}
            >
              <div className="rs-input-wrap">
                <span className="rs-input-icon-left">
                  <Lock size={15} />
                </span>
                <input
                  type="password"
                  name="password"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  className="rs-input rs-input-with-left"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  required
                  minLength={mode === "signup" ? 8 : 1}
                />
              </div>
            </Field>
          ) : null}

          {mode === "signin" ? (
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -6 }}>
              <button
                type="button"
                onClick={() => {
                  setMode("forgot");
                  setError("");
                  setNotice("");
                }}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  color: "var(--accent)",
                  fontSize: 12.5,
                  cursor: "pointer",
                }}
              >
                Forgot password?
              </button>
            </div>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={loading}
            disabled={!email || (mode !== "forgot" && !password)}
            style={{ width: "100%", marginTop: 4 }}
          >
            {mode === "forgot"
              ? "Send reset link"
              : mode === "signup"
              ? "Create account"
              : "Sign in"}
          </Button>
          {mode === "signup" ? (
            <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "var(--text-muted)", textAlign: "center", lineHeight: 1.5 }}>
              By creating an account, you agree to our{" "}
              <a href="/terms" style={{ color: "var(--accent)" }}>
                Terms &amp; Anti-Spam Policy
              </a>{" "}
              and{" "}
              <a href="/privacy" style={{ color: "var(--accent)" }}>
                Privacy Policy
              </a>
              .
            </p>
          ) : null}
        </form>

        {mode === "forgot" ? (
          <div style={{ textAlign: "center" }}>
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError("");
                setNotice("");
              }}
              style={{
                background: "none",
                border: "none",
                color: "var(--text-secondary)",
                fontSize: 13,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <ArrowLeft size={13} /> Back to sign in
            </button>
          </div>
        ) : (
          <div style={{ textAlign: "center", fontSize: 13 }}>
            <AppLink href="/" style={{ color: "var(--text-secondary)" }}>
              ← Back to {site.name}
            </AppLink>
          </div>
        )}
      </div>
    </div>
  );
}
