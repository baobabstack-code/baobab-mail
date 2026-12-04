"use client";

import { use, useState } from "react";
import { CheckCircle2, MailX } from "lucide-react";
import BrandLogo from "@/components/ui/BrandLogo";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { Alert, Button } from "@/components/ui/primitives";
import { site } from "@/config/site";

export default function UnsubscribePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [busy, setBusy] = useState(false);
  const [doneEmail, setDoneEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const confirmUnsubscribe = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to unsubscribe");
      }
      setDoneEmail(data.email || "your address");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process unsubscribe request");
    } finally {
      setBusy(false);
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
          maxWidth: 440,
          padding: "32px 28px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 16,
        }}
      >
        <BrandLogo href="/" />
        {doneEmail ? (
          <>
            <CheckCircle2 size={36} style={{ color: "var(--accent-emerald)", marginTop: 6 }} />
            <h1 className="rs-h3" style={{ fontSize: 20 }}>
              You&apos;re unsubscribed
            </h1>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
              <strong>{doneEmail}</strong> has been removed from future marketing broadcasts and added to the
              suppression list.
            </p>
          </>
        ) : (
          <>
            <MailX size={34} style={{ color: "var(--text-secondary)", marginTop: 6 }} />
            <h1 className="rs-h3" style={{ fontSize: 20 }}>
              Unsubscribe from emails
            </h1>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
              Click below to immediately opt out of future broadcast emails sent via {site.name}.
            </p>
            {error ? <Alert intent="error">{error}</Alert> : null}
            <Button variant="primary" size="lg" loading={busy} onClick={confirmUnsubscribe} style={{ width: "100%" }}>
              Confirm unsubscribe
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
