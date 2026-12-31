"use client";

import { Badge } from "./primitives";

type Tone = "success" | "info" | "warning" | "danger" | "neutral";

const TONES: Record<string, Tone> = {
  verified: "success",
  delivered: "success",
  published: "success",
  active: "success",
  subscribed: "success",
  sent: "info",
  scheduled: "info",
  opened: "info",
  clicked: "info",
  sending: "info",
  pending: "warning",
  draft: "warning",
  invited: "warning",
  paused: "warning",
  sandboxed: "warning",
  delivery_delayed: "warning",
  failed: "danger",
  bounced: "danger",
  complained: "danger",
  cancelled: "danger",
  unsubscribed: "neutral",
};

const LABELS: Record<string, string> = {
  complained: "spam complaint",
  delivery_delayed: "delayed",
  sandboxed: "sandbox",
};

export default function StatusBadge({ status }: { status: string }) {
  const key = status.toLowerCase();
  return (
    <Badge tone={TONES[key] ?? "neutral"} dot>
      {LABELS[key] ?? status}
    </Badge>
  );
}
