"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

interface MaintenanceState {
  enabled: boolean;
  banner: string;
}

export default function MaintenanceBanner() {
  const [maintenance, setMaintenance] = useState<MaintenanceState | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof fetch !== "function") return;
    let active = true;
    fetch("/api/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active) return;
        const m = json?.data?.maintenance;
        if (m && m.enabled) {
          setMaintenance({
            enabled: true,
            banner: typeof m.banner === "string" ? m.banner.trim() : "",
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!maintenance?.enabled || dismissed) return null;

  const message =
    maintenance.banner || "Scheduled maintenance is in progress. Core email delivery remains active.";

  return (
    <div
      role="status"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: "9px 16px",
        fontSize: 13,
        lineHeight: 1.4,
        background: "rgba(245, 158, 11, 0.12)",
        borderBottom: "1px solid rgba(245, 158, 11, 0.35)",
        color: "var(--text-primary)",
      }}
    >
      <AlertTriangle size={14} style={{ color: "var(--accent-amber, #d97706)", flexShrink: 0 }} />
      <span>{message}</span>
      <button
        type="button"
        aria-label="Dismiss maintenance notice"
        onClick={() => setDismissed(true)}
        style={{
          marginLeft: 4,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: "transparent",
          border: "none",
          color: "var(--text-secondary)",
          cursor: "pointer",
          padding: 2,
          borderRadius: 4,
        }}
      >
        <X size={14} />
      </button>
    </div>
  );
}
