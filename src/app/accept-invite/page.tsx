"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, AlertCircle } from "lucide-react";
import BrandLogo from "@/components/ui/BrandLogo";
import { Spinner } from "@/components/ui/primitives";
import { site } from "@/config/site";

export default function AcceptInvitePage() {
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [role, setRole] = useState("");

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const id = sp.get("id") || "";
    const token = sp.get("token") || "";
    if (!id || !token) {
      setStatus("error");
      setMessage("This invitation link is missing required parameters.");
      return;
    }

    fetch("/api/team/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, token }),
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Could not accept invitation");
        setMemberEmail(json?.data?.email || "");
        setRole(json?.data?.role || "member");
        setStatus("success");
      })
      .catch((err: unknown) => {
        setStatus("error");
        setMessage((err as { message?: string })?.message || "Invalid or expired invitation link.");
      });
  }, []);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: "var(--bg-hero)",
      }}
    >
      <div
        className="rs-card"
        style={{
          width: "100%",
          maxWidth: 420,
          padding: 32,
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
        }}
      >
        <BrandLogo size="large" href="/" />
        {status === "loading" ? (
          <Spinner label="Confirming your invitation…" />
        ) : status === "success" ? (
          <>
            <CheckCircle2 size={32} style={{ color: "var(--accent-emerald, #10b981)" }} />
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Invitation accepted</h1>
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.6 }}>
              <strong>{memberEmail}</strong> is now active as a <strong>{role}</strong> on {site.name}. Sign in to get
              started.
            </p>
            <Link href="/login" className="rs-btn rs-btn-primary" style={{ textDecoration: "none", marginTop: 6 }}>
              Continue to {site.name}
            </Link>
          </>
        ) : (
          <>
            <AlertCircle size={32} style={{ color: "var(--status-danger, #ef4444)" }} />
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Invitation invalid</h1>
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>{message}</p>
            <Link href="/login" className="rs-btn rs-btn-secondary" style={{ textDecoration: "none", marginTop: 6 }}>
              Go to sign in
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
