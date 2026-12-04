"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Lock } from "lucide-react";
import { api } from "@/lib/api";
import BrandLogo from "@/components/ui/BrandLogo";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { AppLink, LinkButton } from "@/components/ui/links";
import { Alert, Button, Field, Spinner } from "@/components/ui/primitives";
import { site } from "@/config/site";

function ResetPasswordInner() {
  const sp = useSearchParams();
  const token = sp.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reset password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="rs-card"
      style={{
        width: "100%",
        maxWidth: 420,
        padding: "32px 28px",
        display: "flex",
        flexDirection: "column",
        gap: 18,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}>
        <BrandLogo size="large" href="/" />
        <h1 style={{ margin: "4px 0 0", fontSize: 21, fontWeight: 600 }}>Choose a new password</h1>
      </div>

      {done ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center" }}>
          <CheckCircle2 size={34} style={{ color: "var(--accent-emerald)" }} />
          <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
            Your password has been updated. Sign in with your new password.
          </p>
          <LinkButton href="/login" variant="primary" size="lg" style={{ width: "100%" }}>
            Continue to sign in
          </LinkButton>
        </div>
      ) : !token ? (
        <Alert intent="error" title="Missing reset token">
          This password reset link is incomplete. Request a fresh reset link on the login page.
        </Alert>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {error ? <Alert intent="error">{error}</Alert> : null}
          <Field label="New password" required hint="Minimum 8 characters">
            <div className="rs-input-wrap">
              <span className="rs-input-icon-left">
                <Lock size={15} />
              </span>
              <input
                type="password"
                className="rs-input rs-input-with-left"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>
          </Field>
          <Field label="Confirm new password" required>
            <div className="rs-input-wrap">
              <span className="rs-input-icon-left">
                <Lock size={15} />
              </span>
              <input
                type="password"
                className="rs-input rs-input-with-left"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                minLength={8}
                required
              />
            </div>
          </Field>
          <Button type="submit" variant="primary" size="lg" loading={loading} style={{ width: "100%" }}>
            Update password
          </Button>
        </form>
      )}

      <div style={{ textAlign: "center", fontSize: 13 }}>
        <AppLink href="/login" style={{ color: "var(--text-secondary)" }}>
          ← Back to {site.name} sign in
        </AppLink>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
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
      <Suspense fallback={<Spinner />}>
        <ResetPasswordInner />
      </Suspense>
    </div>
  );
}
