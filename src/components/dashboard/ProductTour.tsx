"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Compass,
  FileCode2,
  Globe,
  Inbox,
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

export type TourPlacement = "right" | "bottom" | "left" | "top";

export interface TourStep {
  tab: string;
  selector: string;
  placement?: TourPlacement;
  badge: string;
  title: string;
  description: string;
  tip: string;
  icon: React.ReactNode;
}

export const PRODUCT_TOUR_STEPS: TourStep[] = [
  {
    tab: "overview",
    selector: '[data-tour="nav-overview"]',
    placement: "right",
    badge: "Step 1 of 10",
    title: `Welcome to ${site.name}`,
    description:
      "Your live workspace command center—track 14-day delivery trends, unread inbox mail, domain verification status, and jump straight into sending or brand templates.",
    tip: "Press Ctrl+K (or ⌘K on Mac) anytime to jump anywhere in the dashboard or switch Light / Dark mode.",
    icon: <Sparkles size={17} style={{ color: "var(--accent-emerald)" }} />,
  },
  {
    tab: "domains",
    selector: '[data-tour="nav-domains"]',
    placement: "right",
    badge: "Step 2 of 10",
    title: "Verify Your Sending Domain & SMTP",
    description:
      "Add your domain to generate SPF, DKIM, and DMARC records (or auto-configure DNS in 1 click). Once verified, set up Brand Kits, click/open tracking, TLS, or SMTP port 587 relay credentials.",
    tip: "Hover over any row icon (DNS, Brand Kit, Settings, SMTP) for quick tooltips.",
    icon: <Globe size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "apikeys",
    selector: '[data-tour="nav-apikeys"]',
    placement: "right",
    badge: "Step 3 of 10",
    title: "Create Scoped API Keys",
    description:
      "Generate Full Access keys for complete automation, or Sending Access keys locked strictly to a single verified domain for your microservices.",
    tip: "Use our official Node.js or Python SDKs with Authorization: Bearer bm_... from any backend.",
    icon: <KeyRound size={17} style={{ color: "var(--accent-amber)" }} />,
  },
  {
    tab: "emails",
    selector: '[data-tour="nav-emails"]',
    placement: "right",
    badge: "Step 4 of 10",
    title: "Send, Schedule & Inspect Emails",
    description:
      "Send immediate or scheduled emails directly from the composer (with Live HTML Preview), inspect desktop/mobile renders, view timelines, or re-send any past email.",
    tip: "Click any row in the Emails table to inspect full headers, HTML preview, and delivery events.",
    icon: <Mail size={17} style={{ color: "var(--accent-emerald)" }} />,
  },
  {
    tab: "inboxes",
    selector: '[data-tour="nav-inboxes"]',
    placement: "right",
    badge: "Step 5 of 10",
    title: "Custom Domain Webmail & Inboxes",
    description:
      "Create real custom-domain mailboxes (like support@yourdomain.com), read threads in a 3-pane Gmail-style client, reply or forward with branded templates, and manage folders.",
    tip: "Use keyboard shortcuts inside Inboxes: C to compose, R to reply, E to archive, S to star, and J/K to navigate.",
    icon: <Inbox size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "templates",
    selector: '[data-tour="nav-templates"]',
    placement: "right",
    badge: "Step 6 of 10",
    title: "Build Reusable Branded Templates",
    description:
      "Write HTML templates once with {{variable}} placeholders and fallback defaults—or generate on-brand templates automatically from your domain's Brand Kit.",
    tip: "Variables like {{first_name}} are detected automatically as you type.",
    icon: <FileCode2 size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "broadcasts",
    selector: '[data-tour="nav-broadcasts"]',
    placement: "right",
    badge: "Step 7 of 10",
    title: "Audiences & Broadcast Campaigns",
    description:
      "Import contacts via CSV under Audiences, manage unsubscribes automatically, and send personalized newsletters or product updates to an entire Audience from Campaigns.",
    tip: "Unsubscribed and suppressed contacts are skipped automatically when sending campaigns.",
    icon: <Radio size={17} style={{ color: "var(--accent-amber)" }} />,
  },
  {
    tab: "suppressions",
    selector: '[data-tour="nav-suppressions"]',
    placement: "right",
    badge: "Step 8 of 10",
    title: "Automatic Bounce & Complaint Protection",
    description:
      "Hard bounces and spam complaints are automatically recorded here and blocked from future sends to keep your sender reputation healthy.",
    tip: "You can also manually suppress any address or remove entries once resolved.",
    icon: <ShieldBan size={17} style={{ color: "var(--accent-rose)" }} />,
  },
  {
    tab: "webhooks",
    selector: '[data-tour="nav-webhooks"]',
    placement: "right",
    badge: "Step 9 of 10",
    title: "Real-Time Signed Webhooks",
    description:
      "Register your backend endpoint to receive HMAC-SHA256 signed events (email.delivered, email.bounced, email.opened, etc.) and test them with one click.",
    tip: "Check the Logs tab to inspect full HTTP request/response JSON payloads for every API call.",
    icon: <Webhook size={17} style={{ color: "var(--accent-sky)" }} />,
  },
  {
    tab: "metrics",
    selector: '[data-tour="nav-metrics"]',
    placement: "right",
    badge: "Step 10 of 10",
    title: "Monitor Deliverability Metrics",
    description:
      "Track send volume, deliverability rate, bounce/complaint thresholds, opens, clicks, and per-domain health over 24h, 7d, 30d, or 90d windows.",
    tip: "Replay this interactive Product Tour anytime from the Tour button in the top bar.",
    icon: <BarChart3 size={17} style={{ color: "var(--accent-emerald)" }} />,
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
  if (typeof document === "undefined") return null;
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

  const updatePosition = useCallback(
    (shouldScroll = false) => {
      if (!open) return;
      const el = findVisibleTarget(step.selector);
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
      const popWidth = Math.min(392, vw - margin * 2);
      const popHeight = popoverRef.current?.offsetHeight || 295;

      const preferred = step.placement || "right";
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
        chosen = fitsTop ? "top" : fitsRight ? "right" : fitsLeft ? "left" : "center";
      } else if (preferred === "top" && !fitsTop) {
        chosen = fitsBottom ? "bottom" : fitsRight ? "right" : fitsLeft ? "left" : "center";
      }

      let top = margin;
      let left = margin;
      let arrowOffset = 28;

      if (chosen === "right") {
        left = spot.left + spot.width + gap;
        top = clamp(targetCenterY - Math.min(92, popHeight * 0.32), margin, vh - popHeight - margin);
        arrowOffset = clamp(targetCenterY - top, 24, popHeight - 24);
      } else if (chosen === "left") {
        left = spot.left - gap - popWidth;
        top = clamp(targetCenterY - Math.min(92, popHeight * 0.32), margin, vh - popHeight - margin);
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
    [open, step.placement, step.selector]
  );

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition(true);
    const raf = window.requestAnimationFrame(() => updatePosition(false));
    const t = window.setTimeout(() => updatePosition(false), 180);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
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

          <div style={{ padding: "15px 18px 14px", display: "flex", flexDirection: "column", gap: 11 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Compass size={15} style={{ color: "var(--accent)" }} />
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

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                paddingTop: 2,
              }}
              aria-label="Tour steps"
            >
              {PRODUCT_TOUR_STEPS.map((s, idx) => (
                <button
                  key={s.tab}
                  type="button"
                  onClick={() => onStepChange(idx)}
                  aria-label={`Go to ${s.badge}: ${s.title}`}
                  title={s.title}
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
