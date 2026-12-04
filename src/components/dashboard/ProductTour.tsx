"use client";

import { useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Compass,
  FileCode2,
  Globe,
  KeyRound,
  Mail,
  Radio,
  ShieldBan,
  Sparkles,
  Webhook,
  X,
} from "lucide-react";
import { site } from "@/config/site";
import { Badge, Button } from "../ui/primitives";

export interface TourStep {
  tab: string;
  badge: string;
  title: string;
  description: string;
  tip: string;
  icon: React.ReactNode;
}

export const PRODUCT_TOUR_STEPS: TourStep[] = [
  {
    tab: "quickstart",
    badge: "Step 1 of 9",
    title: `Welcome to ${site.name}`,
    description:
      "Getting Started tracks your workspace checklist automatically and gives you copy-ready code snippets for Node.js, Python, cURL, and SMTP.",
    tip: "Press Ctrl+K (or ⌘K on Mac) anytime to jump across the dashboard or toggle Light / Dark theme.",
    icon: <Sparkles size={17} style={{ color: "var(--accent-emerald)" }} />,
  },
  {
    tab: "domains",
    badge: "Step 2 of 9",
    title: "Verify Your Sending Domain & SMTP",
    description:
      "Add your domain to generate SPF, DKIM, and DMARC records. Once verified, configure click/open tracking, TLS policy, or grab SMTP port 587 relay credentials.",
    tip: "Hover over any row icon (DNS, Settings, SMTP) for quick tooltips.",
    icon: <Globe size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "apikeys",
    badge: "Step 3 of 9",
    title: "Create Scoped API Keys",
    description:
      "Generate Full Access keys for full automation, or Sending Access keys locked strictly to a single verified domain for your microservices.",
    tip: "Set BAOBAB_MAIL_API_URL to your workspace API URL and send Authorization: Bearer bm_... from any backend.",
    icon: <KeyRound size={17} style={{ color: "var(--accent-amber)" }} />,
  },
  {
    tab: "emails",
    badge: "Step 4 of 9",
    title: "Send, Schedule & Inspect Emails",
    description:
      "Send immediate or scheduled emails directly from the composer (with Live HTML Preview), inspect desktop/mobile renders, view timelines, or re-send any past email.",
    tip: "Click any row in the Emails table to inspect its full headers, HTML preview, and delivery events.",
    icon: <Mail size={17} style={{ color: "var(--accent-emerald)" }} />,
  },
  {
    tab: "templates",
    badge: "Step 5 of 9",
    title: "Build Reusable Templates",
    description:
      "Write HTML templates once with {{variable}} placeholders and fallback defaults. Preview desktop & mobile live, then trigger them by template_id via API.",
    tip: "Variables like {{first_name}} are detected automatically as you type.",
    icon: <FileCode2 size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "broadcasts",
    badge: "Step 6 of 9",
    title: "Audiences & Broadcast Campaigns",
    description:
      "Import contacts via CSV under Audiences, manage unsubscribes, and send personalized newsletters or changelogs to an entire Audience from Broadcasts.",
    tip: "Unsubscribed and suppressed contacts are skipped automatically when sending broadcasts.",
    icon: <Radio size={17} style={{ color: "var(--accent-amber)" }} />,
  },
  {
    tab: "suppressions",
    badge: "Step 7 of 9",
    title: "Automatic Bounce & Complaint Protection",
    description:
      "Hard bounces and spam complaints are automatically recorded here and blocked from future sends to keep your sender reputation healthy.",
    tip: "You can also manually suppress any email address or remove entries once resolved.",
    icon: <ShieldBan size={17} style={{ color: "var(--accent-rose)" }} />,
  },
  {
    tab: "webhooks",
    badge: "Step 8 of 9",
    title: "Real-Time Signed Webhooks",
    description:
      "Register your backend endpoint to receive HMAC-SHA256 signed events (email.delivered, email.bounced, email.opened, etc.) and test them with one click.",
    tip: "Check the Logs tab to inspect full HTTP request/response JSON payloads for every API call.",
    icon: <Webhook size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "metrics",
    badge: "Step 9 of 9",
    title: "Monitor Deliverability Metrics",
    description:
      "Track send volume, deliverability rate, bounce/complaint thresholds, opens, clicks, and per-domain health over 24h, 7d, 30d, or 90d windows.",
    tip: "You can replay this Product Tour anytime from the top bar or Getting Started page.",
    icon: <BarChart3 size={17} style={{ color: "var(--accent-emerald)" }} />,
  },
];

export default function ProductTour({
  open,
  stepIndex,
  onStepChange,
  onClose,
}: {
  open: boolean;
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onClose: () => void;
}) {
  const total = PRODUCT_TOUR_STEPS.length;
  const step = PRODUCT_TOUR_STEPS[Math.min(Math.max(stepIndex, 0), total - 1)];
  const isLast = stepIndex >= total - 1;
  const pct = Math.round(((stepIndex + 1) / total) * 100);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && !isLast) onStepChange(stepIndex + 1);
      if (e.key === "ArrowLeft" && stepIndex > 0) onStepChange(stepIndex - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, stepIndex, isLast, onStepChange, onClose]);

  if (!open) return null;

  return (
    <aside className="rs-tour-dock" role="dialog" aria-label="Product tour">
      <div className="rs-progress-track" style={{ borderRadius: 0 }}>
        <div className="rs-progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div style={{ padding: "16px 18px 14px", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Compass size={15} style={{ color: "var(--text-secondary)" }} />
            <Badge tone="info">{step.badge}</Badge>
          </div>
          <Button variant="ghost" size="sm" iconOnly aria-label="Close product tour" onClick={onClose}>
            <X size={15} />
          </Button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              background: "var(--bg-hover)",
              border: "1px solid var(--border-subtle)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            {step.icon}
          </span>
          <h3 className="rs-h3" style={{ fontSize: 15.5 }}>
            {step.title}
          </h3>
        </div>

        <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.55 }}>
          {step.description}
        </p>

        <div
          style={{
            padding: "9px 11px",
            borderRadius: 8,
            background: "var(--bg-subtle)",
            border: "1px solid var(--border-subtle)",
            fontSize: 12,
            color: "var(--text-muted)",
            lineHeight: 1.45,
          }}
        >
          <strong style={{ color: "var(--text-primary)" }}>Tip:</strong> {step.tip}
        </div>
      </div>

      <div
        style={{
          padding: "11px 18px",
          borderTop: "1px solid var(--border-subtle)",
          background: "var(--bg-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Button variant="ghost" size="sm" onClick={onClose}>
          Skip tour
        </Button>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {stepIndex > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => onStepChange(stepIndex - 1)}>
              <ArrowLeft size={13} /> Back
            </Button>
          ) : null}
          {isLast ? (
            <Button variant="primary" size="sm" onClick={onClose}>
              <CheckCircle2 size={13} /> Finish tour
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={() => onStepChange(stepIndex + 1)}>
              Next <ArrowRight size={13} />
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}
