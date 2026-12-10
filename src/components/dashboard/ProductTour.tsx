"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  FileCode2,
  Globe,
  Inbox,
  KeyRound,
  Mail,
  Play,
  Radio,
  Search,
  Sparkles,
  Webhook,
  X,
} from "lucide-react";
import { site } from "@/config/site";
import { Badge, Button } from "../ui/primitives";

export type TourPlacement = "right" | "bottom" | "left" | "top";

export interface TourStep {
  tab: string;
  selector: string;
  fallbackSelector: string;
  placement?: TourPlacement;
  badge: string;
  section: string;
  title: string;
  description: string;
  highlights: string[];
  tip: string;
  actionLabel?: string;
  actionFocusSelector?: string;
  copySnippet?: {
    label: string;
    code: string;
  };
  icon: React.ReactNode;
}

export const PRODUCT_TOUR_STEPS: TourStep[] = [
  {
    tab: "overview",
    selector: '[data-tour="overview-send"]',
    fallbackSelector: '[data-tour="nav-overview"]',
    placement: "bottom",
    badge: "Step 1 of 10",
    section: "Dashboard",
    title: `Welcome to ${site.name}`,
    description:
      "Your command center surfaces 30-day delivery health, unread inbox threads, verified domains, and 1-click actions right at the top.",
    highlights: [
      "Monitor 14-day send & delivery trends at a glance",
      "Jump straight into Send Email, Branded Templates, or Webmail",
    ],
    tip: "Use ← and → arrow keys to step through this tour, or Esc to exit anytime.",
    actionLabel: "Send an email now",
    icon: <Sparkles size={17} style={{ color: "var(--accent-emerald)" }} />,
  },
  {
    tab: "domains",
    selector: '[data-tour="domains-add"]',
    fallbackSelector: '[data-tour="nav-domains"]',
    placement: "bottom",
    badge: "Step 2 of 10",
    section: "Domains & DNS",
    title: "Add & Verify Your Sending Domain",
    description:
      "Type your domain here to generate SPF, DKIM, and DMARC records automatically—or connect Cloudflare, Name.com, or GoDaddy in 1 click.",
    highlights: [
      "Auto-DNS configures records without manual copy-paste",
      "Extract a Brand Kit & grab SMTP port 587 relay credentials per domain",
    ],
    tip: "Have multiple domains? Use Bulk import domains right next to Add domain.",
    actionLabel: "Type a domain now",
    actionFocusSelector: "#new-domain-input",
    icon: <Globe size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "apikeys",
    selector: '[data-tour="apikeys-create"]',
    fallbackSelector: '[data-tour="nav-apikeys"]',
    placement: "bottom",
    badge: "Step 3 of 10",
    section: "API & SDKs",
    title: "Generate Scoped API Keys",
    description:
      "Create Full Access keys for complete automation, or Sending Access keys locked strictly to a single verified domain for microservices.",
    highlights: [
      "Works with our official Node.js & Python SDKs or plain REST",
      "Revoke or rotate keys anytime with zero downtime",
    ],
    tip: "Copy the ready-to-run cURL snippet below and drop in your new bm_... key.",
    actionLabel: "Create API Key now",
    copySnippet: {
      label: "Copy cURL",
      code: `curl -X POST ${site.url}/api/emails \\\n  -H "Authorization: Bearer bm_YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"from":"hello@yourdomain.com","to":"user@example.com","subject":"Hello","html":"<p>It works!</p>"}'`,
    },
    icon: <KeyRound size={17} style={{ color: "var(--accent-amber)" }} />,
  },
  {
    tab: "emails",
    selector: '[data-tour="emails-send"]',
    fallbackSelector: '[data-tour="nav-emails"]',
    placement: "bottom",
    badge: "Step 4 of 10",
    section: "Transactional Mail",
    title: "Send, Schedule & Inspect Emails",
    description:
      "Compose live HTML or template-backed emails, schedule future deliveries, and inspect full delivery timelines, opens, and clicks.",
    highlights: [
      "Switch between Write & Live Preview before sending",
      "Click any sent email row to inspect headers, HTML, or re-send",
    ],
    tip: "Failed sends and hard bounces are automatically logged and protected via Suppressions.",
    actionLabel: "Open Email Composer",
    icon: <Mail size={17} style={{ color: "var(--accent-emerald)" }} />,
  },
  {
    tab: "inboxes",
    selector: '[data-tour="inboxes-compose"]',
    fallbackSelector: '[data-tour="nav-inboxes"]',
    placement: "right",
    badge: "Step 5 of 10",
    section: "Domain Webmail",
    title: "3-Pane Custom Domain Inboxes",
    description:
      "Receive, read, reply, and forward real emails on custom mailboxes like sales@ or support@yourdomain.com in a full-height Gmail-style workspace.",
    highlights: [
      "Reply or forward using your saved Branded Templates",
      "Switch mailboxes, star threads, archive, or bulk-manage folders",
    ],
    tip: "Power shortcuts inside Inboxes: C Compose · R Reply · E Archive · S Star · J/K Next/Prev.",
    actionLabel: "Compose a message",
    icon: <Inbox size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "templates",
    selector: '[data-tour="templates-create"]',
    fallbackSelector: '[data-tour="nav-templates"]',
    placement: "bottom",
    badge: "Step 6 of 10",
    section: "Templates",
    title: "Generate Branded Reusable Templates",
    description:
      "Auto-generate on-brand welcome, invoice, OTP, and newsletter templates from your domain's Brand Kit—with {{variable}} support and live mobile preview.",
    highlights: [
      "Variables like {{first_name}} are auto-detected as you type",
      "Trigger any template via API using its template_id",
    ],
    tip: "Click Generate by domain to create a matching template in seconds.",
    actionLabel: "Generate a template",
    icon: <FileCode2 size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "broadcasts",
    selector: '[data-tour="broadcasts-create"]',
    fallbackSelector: '[data-tour="nav-broadcasts"]',
    placement: "bottom",
    badge: "Step 7 of 10",
    section: "Campaigns & Audiences",
    title: "Launch Targeted Campaigns",
    description:
      "Import subscribers via CSV under Audiences, then send personalized product updates, announcements, or newsletters to an entire audience here.",
    highlights: [
      "Automatic unsubscribe links & suppression filtering built in",
      "Track opens, clicks, and delivery rates per campaign",
    ],
    tip: "Send yourself a test email first before launching to your full audience.",
    actionLabel: "New campaign",
    icon: <Radio size={17} style={{ color: "var(--accent-amber)" }} />,
  },
  {
    tab: "webhooks",
    selector: '[data-tour="webhooks-create"]',
    fallbackSelector: '[data-tour="nav-webhooks"]',
    placement: "bottom",
    badge: "Step 8 of 10",
    section: "Webhooks & Logs",
    title: "Real-Time Signed Webhooks",
    description:
      "Stream HMAC-SHA256 signed events (delivered, bounced, opened, clicked, complained) straight to your backend and verify with 1-click test deliveries.",
    highlights: [
      "Every payload is cryptographically signed for verification",
      "Inspect full HTTP request/response JSON in the Logs tab",
    ],
    tip: "Start by adding your staging endpoint and firing a test event.",
    actionLabel: "Add a webhook",
    icon: <Webhook size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "metrics",
    selector: '[data-tour="metrics-range"]',
    fallbackSelector: '[data-tour="nav-metrics"]',
    placement: "bottom",
    badge: "Step 9 of 10",
    section: "Deliverability",
    title: "Track Deliverability & Reputation",
    description:
      "Filter by domain and time window (24h, 7d, 30d, 90d) to keep bounce and complaint rates safely inside healthy inbox thresholds.",
    highlights: [
      "Per-domain delivery, open, click, and bounce breakdowns",
      "Hard bounces & complaints are auto-blocked in Suppressions",
    ],
    tip: "Keep bounce rates under 5% and complaints under 0.1% for top inbox placement.",
    icon: <BarChart3 size={17} style={{ color: "var(--accent-emerald)" }} />,
  },
  {
    tab: "overview",
    selector: '[data-tour="topbar-cmd"]',
    fallbackSelector: '[data-tour="nav-overview"]',
    placement: "bottom",
    badge: "Step 10 of 10",
    section: "Power Shortcut",
    title: "Jump Anywhere with Quick Jump (⌘K)",
    description:
      "Press Ctrl+K (or ⌘K on Mac) from any screen to jump to any tab, open API Docs, or toggle Light / Dark theme without touching your mouse.",
    highlights: [
      "Search any dashboard section in milliseconds",
      "Replay this walkthrough anytime from the Tour button next to ⌘K",
    ],
    tip: "Try clicking the button below to test the Command Palette right now.",
    actionLabel: "Try ⌘K now",
    icon: <Search size={17} style={{ color: "var(--accent-sky)" }} />,
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface PopoverPosition {
  top: number;
  left: number;
  placement: TourPlacement | "center";
  arrowOffset: number;
}

function findVisibleTarget(selector: string): HTMLElement | null {
  if (typeof document === "undefined" || !selector) return null;
  const nodes = document.querySelectorAll<HTMLElement>(selector);
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return el;
    }
  }
  return null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), Math.max(min, max));
}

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
  const safeIndex = Math.min(Math.max(stepIndex, 0), total - 1);
  const step = PRODUCT_TOUR_STEPS[safeIndex];
  const isLast = safeIndex >= total - 1;
  const pct = Math.round(((safeIndex + 1) / total) * 100);

  const popoverRef = useRef<HTMLElement | null>(null);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [popoverPos, setPopoverPos] = useState<PopoverPosition | null>(null);
  const [usingPrimaryTarget, setUsingPrimaryTarget] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [safeIndex, open]);

  const updatePosition = useCallback(
    (shouldScroll = false) => {
      if (!open) return;
      const primaryEl = findVisibleTarget(step.selector);
      const el = primaryEl || findVisibleTarget(step.fallbackSelector);
      setUsingPrimaryTarget(Boolean(primaryEl));

      if (!el) {
        setTargetRect(null);
        setPopoverPos(null);
        return;
      }

      if (shouldScroll) {
        const raw = el.getBoundingClientRect();
        const inView = raw.top >= 16 && raw.bottom <= window.innerHeight - 16;
        if (!inView) {
          el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
        }
      }

      const rect = el.getBoundingClientRect();
      const pad = 6;
      const spot: SpotlightRect = {
        top: Math.max(4, rect.top - pad),
        left: Math.max(4, rect.left - pad),
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      };
      setTargetRect(spot);

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 16;
      const gap = 16;
      const popWidth = Math.min(404, vw - margin * 2);
      const popHeight = popoverRef.current?.offsetHeight || 340;

      const preferred: TourPlacement = primaryEl ? step.placement || "bottom" : "right";
      const targetCenterX = spot.left + spot.width / 2;
      const targetCenterY = spot.top + spot.height / 2;

      const fitsRight = spot.left + spot.width + gap + popWidth + margin <= vw;
      const fitsLeft = spot.left - gap - popWidth >= margin;
      const fitsBottom = spot.top + spot.height + gap + popHeight + margin <= vh;
      const fitsTop = spot.top - gap - popHeight >= margin;

      let chosen: TourPlacement | "center" = preferred;
      if (preferred === "right" && !fitsRight) {
        chosen = fitsBottom ? "bottom" : fitsLeft ? "left" : fitsTop ? "top" : "center";
      } else if (preferred === "left" && !fitsLeft) {
        chosen = fitsRight ? "right" : fitsBottom ? "bottom" : fitsTop ? "top" : "center";
      } else if (preferred === "bottom" && !fitsBottom) {
        chosen = fitsTop ? "top" : fitsLeft ? "left" : fitsRight ? "right" : "center";
      } else if (preferred === "top" && !fitsTop) {
        chosen = fitsBottom ? "bottom" : fitsLeft ? "left" : fitsRight ? "right" : "center";
      }

      let top = margin;
      let left = margin;
      let arrowOffset = 28;

      if (chosen === "right") {
        left = spot.left + spot.width + gap;
        top = clamp(targetCenterY - Math.min(92, popHeight * 0.3), margin, vh - popHeight - margin);
        arrowOffset = clamp(targetCenterY - top, 24, popHeight - 24);
      } else if (chosen === "left") {
        left = spot.left - gap - popWidth;
        top = clamp(targetCenterY - Math.min(92, popHeight * 0.3), margin, vh - popHeight - margin);
        arrowOffset = clamp(targetCenterY - top, 24, popHeight - 24);
      } else if (chosen === "bottom") {
        top = spot.top + spot.height + gap;
        left = clamp(targetCenterX - popWidth / 2, margin, vw - popWidth - margin);
        arrowOffset = clamp(targetCenterX - left, 24, popWidth - 24);
      } else if (chosen === "top") {
        top = spot.top - gap - popHeight;
        left = clamp(targetCenterX - popWidth / 2, margin, vw - popWidth - margin);
        arrowOffset = clamp(targetCenterX - left, 24, popWidth - 24);
      } else {
        left = clamp((vw - popWidth) / 2, margin, vw - popWidth - margin);
        top = clamp(vh - popHeight - margin, margin, vh - popHeight - margin);
      }

      setPopoverPos({ top, left, placement: chosen, arrowOffset });
    },
    [open, step.fallbackSelector, step.placement, step.selector]
  );

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition(true);
    const raf = window.requestAnimationFrame(() => updatePosition(false));
    const t1 = window.setTimeout(() => updatePosition(false), 120);
    const t2 = window.setTimeout(() => updatePosition(false), 380);
    const t3 = window.setTimeout(() => updatePosition(false), 800);

    // Watch DOM mutations so as soon as a newly-mounted tab renders its real button,
    // the spotlight locks right onto it.
    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined") {
      observer = new MutationObserver(() => updatePosition(false));
      observer.observe(document.body, { childList: true, subtree: true });
    }

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      observer?.disconnect();
    };
  }, [open, safeIndex, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onReflow = () => updatePosition(false);
    window.addEventListener("resize", onReflow);
    window.addEventListener("scroll", onReflow, true);
    return () => {
      window.removeEventListener("resize", onReflow);
      window.removeEventListener("scroll", onReflow, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && !isLast) onStepChange(safeIndex + 1);
      if (e.key === "ArrowLeft" && safeIndex > 0) onStepChange(safeIndex - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, safeIndex, isLast, onStepChange, onClose]);

  const handleTryAction = () => {
    onClose();
    window.setTimeout(() => {
      if (step.actionFocusSelector) {
        const focusEl = findVisibleTarget(step.actionFocusSelector);
        if (focusEl) {
          focusEl.scrollIntoView({ behavior: "smooth", block: "center" });
          focusEl.focus();
          return;
        }
      }
      const el = findVisibleTarget(step.selector);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.click();
      }
    }, 60);
  };

  const handleCopySnippet = async () => {
    if (!step.copySnippet) return;
    try {
      await navigator.clipboard.writeText(step.copySnippet.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard unavailable
    }
  };

  if (!open) return null;

  const isAnchored = Boolean(targetRect && popoverPos && popoverPos.placement !== "center");

  return (
    <>
      {targetRect ? (
        <div
          className="rs-tour-spotlight"
          aria-hidden="true"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
          }}
        />
      ) : (
        <div className="rs-tour-backdrop-fallback" aria-hidden="true" />
      )}

      <aside
        ref={popoverRef}
        className={isAnchored ? "rs-tour-popover" : "rs-tour-dock"}
        role="dialog"
        aria-label="Product tour"
        data-placement={popoverPos?.placement || "center"}
        style={
          popoverPos
            ? {
                top: popoverPos.top,
                left: popoverPos.left,
              }
            : undefined
        }
      >
        {isAnchored && popoverPos ? (
          <span
            className="rs-tour-arrow"
            data-placement={popoverPos.placement}
            aria-hidden="true"
            style={
              popoverPos.placement === "right" || popoverPos.placement === "left"
                ? { top: popoverPos.arrowOffset }
                : { left: popoverPos.arrowOffset }
            }
          />
        ) : null}

        <div className="rs-tour-card-inner">
          <div className="rs-progress-track" style={{ borderRadius: 0 }}>
            <div className="rs-progress-fill" style={{ width: `${pct}%` }} />
          </div>

          <div style={{ padding: "15px 18px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                <Compass size={15} style={{ color: "var(--accent)" }} />
                <Badge tone="info">{step.badge}</Badge>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-muted)" }}>
                  · {step.section}
                </span>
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

            <p style={{ margin: 0, fontSize: 13.25, color: "var(--text-secondary)", lineHeight: 1.55 }}>
              {step.description}
            </p>

            {step.highlights.length > 0 ? (
              <ul
                style={{
                  margin: 0,
                  padding: 0,
                  listStyle: "none",
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                }}
              >
                {step.highlights.map((item) => (
                  <li
                    key={item}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 7,
                      fontSize: 12.5,
                      color: "var(--text-primary)",
                      lineHeight: 1.4,
                    }}
                  >
                    <Check
                      size={13}
                      style={{ color: "var(--accent-emerald)", marginTop: 2.5, flexShrink: 0 }}
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {(step.actionLabel && usingPrimaryTarget) || step.copySnippet ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 2 }}>
                {step.actionLabel && usingPrimaryTarget ? (
                  <Button variant="secondary" size="sm" onClick={handleTryAction}>
                    <Play size={12} /> {step.actionLabel}
                  </Button>
                ) : null}
                {step.copySnippet ? (
                  <Button variant="secondary" size="sm" onClick={handleCopySnippet}>
                    {copied ? <Check size={12} style={{ color: "var(--accent-emerald)" }} /> : <Copy size={12} />}
                    {copied ? "Copied!" : step.copySnippet.label}
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div
              style={{
                padding: "8px 10px",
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

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                paddingTop: 2,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 5 }} aria-label="Tour steps">
                {PRODUCT_TOUR_STEPS.map((s, idx) => (
                  <button
                    key={`${s.tab}-${idx}`}
                    type="button"
                    onClick={() => onStepChange(idx)}
                    aria-label={`Go to ${s.badge}: ${s.title}`}
                    title={`${s.section}: ${s.title}`}
                    style={{
                      height: 6,
                      width: idx === safeIndex ? 20 : 6,
                      borderRadius: 999,
                      border: "none",
                      padding: 0,
                      cursor: "pointer",
                      background: idx === safeIndex ? "var(--accent)" : "var(--border-strong)",
                      transition: "width 180ms ease, background-color 180ms ease",
                    }}
                  />
                ))}
              </div>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>← → · Esc</span>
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
              {safeIndex > 0 ? (
                <Button variant="secondary" size="sm" onClick={() => onStepChange(safeIndex - 1)}>
                  <ArrowLeft size={13} /> Back
                </Button>
              ) : null}
              {isLast ? (
                <Button variant="primary" size="sm" onClick={onClose}>
                  <CheckCircle2 size={13} /> Finish tour
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={() => onStepChange(safeIndex + 1)}>
                  Next <ArrowRight size={13} />
                </Button>
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
