"use client";

import { useEffect, useState } from "react";
import { Lock, Mail, User } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { site } from "@/config/site";
import BrandLogo from "./ui/BrandLogo";
import { AppLink } from "./ui/links";
import { Alert, Button, Field } from "./ui/primitives";
import ThemeToggle from "./ui/ThemeToggle";

export default function LoginForm() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("mode") === "signup") setMode("signup");
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      if (mode === "signup") {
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
            {mode === "signup" ? `Create your ${site.name} account` : `Sign in to ${site.name}`}
          </h1>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
            {mode === "signup"
              ? "Start sending transactional emails and broadcasts in minutes."
              : "Manage emails, broadcasts, templates, audiences, domains, and API keys."}
          </p>
        </div>

        <div className="rs-segmented" style={{ width: "100%", display: "grid", gridTemplateColumns: "1fr 1fr" }}>
          <button
            type="button"
            className="rs-seg-btn"
            aria-pressed={mode === "signin"}
            onClick={() => {
              setMode("signin");
              setError("");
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
            }}
          >
            Create account
          </button>
        </div>

        {error ? <Alert intent="error">{error}</Alert> : null}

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

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={loading}
            disabled={!email || !password}
            style={{ width: "100%", marginTop: 4 }}
          >
            {mode === "signup" ? "Create account" : "Sign in"}
          </Button>
        </form>

        <div style={{ textAlign: "center", fontSize: 13 }}>
          <AppLink href="/" style={{ color: "var(--text-secondary)" }}>
            ← Back to {site.name}
          </AppLink>
        </div>
      </div>
    </div>
  );
}
