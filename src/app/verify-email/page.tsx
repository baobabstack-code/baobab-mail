"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";
import BrandLogo from "@/components/ui/BrandLogo";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { LinkButton } from "@/components/ui/links";
import { Spinner } from "@/components/ui/primitives";

function VerifyEmailInner() {
  const sp = useSearchParams();
  const token = sp.get("token") || "";
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Verification token is missing.");
      return;
    }
    api
      .verifyEmailToken(token)
      .then((res) => {
        setStatus("success");
        setMessage(res.message || "Your email address has been verified.");
      })
      .catch((err) => {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "Verification failed.");
      });
  }, [token]);

  return (
    <div
      className="rs-card"
      style={{
        width: "100%",
        maxWidth: 420,
        padding: "32px 28px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 16,
      }}
    >
      <BrandLogo size="large" href="/" />
      {status === "loading" ? (
        <Spinner label="Verifying your email…" />
      ) : status === "success" ? (
        <>
          <CheckCircle2 size={36} style={{ color: "var(--accent-emerald)" }} />
          <h1 className="rs-h3" style={{ fontSize: 20 }}>
            Email verified
          </h1>
          <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>{message}</p>
          <LinkButton href="/" variant="primary" size="lg" style={{ width: "100%" }}>
            Open Dashboard
          </LinkButton>
        </>
      ) : (
        <>
          <AlertCircle size={36} style={{ color: "var(--accent-rose)" }} />
          <h1 className="rs-h3" style={{ fontSize: 20 }}>
            Verification failed
          </h1>
          <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>{message}</p>
          <LinkButton href="/login" variant="secondary" size="lg" style={{ width: "100%" }}>
            Back to Sign in
          </LinkButton>
        </>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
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
        <VerifyEmailInner />
      </Suspense>
    </div>
  );
}
