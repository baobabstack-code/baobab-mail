"use client";

import { Loader2 } from "lucide-react";

export default function FullPageSpinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        background: "var(--bg-canvas)",
        color: "var(--text-secondary)",
      }}
      role="status"
    >
      <Loader2 size={22} className="rs-spin" aria-hidden="true" />
      <span style={{ fontSize: 13.5 }}>{label}</span>
    </div>
  );
}
