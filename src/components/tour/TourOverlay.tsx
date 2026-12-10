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
  Shield,
  Sparkles,
  Store,
  Webhook,
  X,
} from "lucide-react";
import { useTour } from "@/contexts/TourContext";
import type { TourIconKey, TourPlacement } from "@/data/tours";
import { Badge, Button } from "@/components/ui/primitives";

type ResolvedPlacement = "top" | "bottom" | "left" | "right" | "center";

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface PopoverPosition {
  top: number;
  left: number;
  placement: ResolvedPlacement;
  arrowOffset: number;
}

function renderTourIcon(icon: TourIconKey) {
  switch (icon) {
    case "globe":
      return <Globe size={17} style={{ color: "var(--accent-sky)" }} />;
    case "key":
      return <KeyRound size={17} style={{ color: "var(--accent-amber)" }} />;
    case "mail":
      return <Mail size={17} style={{ color: "var(--accent-emerald)" }} />;
    case "inbox":
      return <Inbox size={17} style={{ color: "var(--accent-sky)" }} />;
    case "template":
      return <FileCode2 size={17} style={{ color: "var(--accent-sky)" }} />;
    case "campaign":
      return <Radio size={17} style={{ color: "var(--accent-amber)" }} />;
    case "webhook":
      return <Webhook size={17} style={{ color: "var(--accent-sky)" }} />;
    case "metrics":
      return <BarChart3 size={17} style={{ color: "var(--accent-emerald)" }} />;
    case "search":
      return <Search size={17} style={{ color: "var(--accent-sky)" }} />;
    case "shield":
      return <Shield size={17} style={{ color: "var(--accent-emerald)" }} />;
    case "store":
      return <Store size={17} style={{ color: "var(--accent-amber)" }} />;
    case "sparkles":
    default:
      return <Sparkles size={17} style={{ color: "var(--accent-emerald)" }} />;
  }
}

function findVisibleTarget(selector?: string): HTMLElement | null {
  if (typeof document === "undefined" || !selector) return null;
  try {
    const nodes = document.querySelectorAll<HTMLElement>(selector);
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return el;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), Math.max(min, max));
}

export function computePopoverPosition(params: {
  spot: SpotlightRect;
  vw: number;
  vh: number;
  popWidth: number;
  popHeight: number;
  preferred: TourPlacement;
}): PopoverPosition {
  const { spot, vw, vh, popWidth, popHeight, preferred } = params;
  const margin = 16;
  const gap = 16;

  const spaceRight = vw - (spot.left + spot.width + gap + margin);
  const spaceLeft = spot.left - gap - margin;
  const spaceBottom = vh - (spot.top + spot.height + gap + margin);
  const spaceTop = spot.top - gap - margin;

  const fits: Record<"right" | "left" | "bottom" | "top", boolean> = {
    right: spaceRight >= popWidth,
    left: spaceLeft >= popWidth,
    bottom: spaceBottom >= popHeight,
    top: spaceTop >= popHeight,
  };

  let chosen: ResolvedPlacement = "center";

  if (preferred === "auto") {
    const candidates: Array<{ dir: "right" | "bottom" | "left" | "top"; score: number }> = [
      { dir: "bottom", score: fits.bottom ? spaceBottom + 40 : -1 },
      { dir: "right", score: fits.right ? spaceRight + 20 : -1 },
      { dir: "left", score: fits.left ? spaceLeft : -1 },
      { dir: "top", score: fits.top ? spaceTop : -1 },
    ];
    candidates.sort((a, b) => b.score - a.score);
    chosen = candidates[0].score >= 0 ? candidates[0].dir : "center";
  } else if (fits[preferred]) {
    chosen = preferred;
  } else {
    const fallbacks: Record<"right" | "left" | "bottom" | "top", Array<"right" | "left" | "bottom" | "top">> = {
      right: ["bottom", "left", "top"],
      left: ["right", "bottom", "top"],
      bottom: ["top", "left", "right"],
      top: ["bottom", "left", "right"],
    };
    const match = fallbacks[preferred].find((dir) => fits[dir]);
    chosen = match || "center";
  }

  const targetCenterX = spot.left + spot.width / 2;
  const targetCenterY = spot.top + spot.height / 2;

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

  return { top, left, placement: chosen, arrowOffset };
}

export default function TourOverlay() {
  const { isOpen, activeTour, activeStep, stepIndex, goToStep, nextStep, prevStep, closeTour } = useTour();

  const popoverRef = useRef<HTMLElement | null>(null);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [popoverPos, setPopoverPos] = useState<PopoverPosition | null>(null);
  const [usingPrimaryTarget, setUsingPrimaryTarget] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [stepIndex, isOpen, activeTour?.id]);

  const measureAndAnchor = useCallback(
    (shouldScroll = false, allowFallback = true) => {
      if (!isOpen || !activeStep) return;

      const primaryEl = findVisibleTarget(activeStep.selector);
      const el = primaryEl || (allowFallback ? findVisibleTarget(activeStep.fallbackSelector) : null);
      setUsingPrimaryTarget(Boolean(primaryEl));

      if (!el) {
        setTargetRect(null);
        setPopoverPos(null);
        return;
      }

      if (shouldScroll) {
        const raw = el.getBoundingClientRect();
        const inView = raw.top >= 20 && raw.bottom <= window.innerHeight - 20;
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
      const popWidth = Math.min(404, vw - 32);
      const popHeight = popoverRef.current?.offsetHeight || 340;
      const preferred: TourPlacement = primaryEl ? activeStep.placement || "auto" : "right";

      setPopoverPos(
        computePopoverPosition({
          spot,
          vw,
          vh,
          popWidth,
          popHeight,
          preferred,
        })
      );
    },
    [isOpen, activeStep]
  );

  // Wait for target element across route transitions via MutationObserver + safe timeout fallback
  useLayoutEffect(() => {
    if (!isOpen || !activeStep) return;

    measureAndAnchor(true, true);
    const raf = window.requestAnimationFrame(() => measureAndAnchor(false, true));
    const timers = [
      window.setTimeout(() => measureAndAnchor(true, true), 120),
      window.setTimeout(() => measureAndAnchor(false, true), 380),
      window.setTimeout(() => measureAndAnchor(false, true), 900),
      window.setTimeout(() => measureAndAnchor(false, true), 1500),
    ];

    let mutationObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined") {
      mutationObserver = new MutationObserver(() => measureAndAnchor(false, true));
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && popoverRef.current) {
      resizeObserver = new ResizeObserver(() => measureAndAnchor(false, true));
      resizeObserver.observe(popoverRef.current);
    }

    return () => {
      window.cancelAnimationFrame(raf);
      timers.forEach((t) => window.clearTimeout(t));
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
    };
  }, [isOpen, activeStep, stepIndex, measureAndAnchor]);

  useEffect(() => {
    if (!isOpen) return;
    const onReflow = () => measureAndAnchor(false, true);
    window.addEventListener("resize", onReflow);
    window.addEventListener("scroll", onReflow, true);
    return () => {
      window.removeEventListener("resize", onReflow);
      window.removeEventListener("scroll", onReflow, true);
    };
  }, [isOpen, measureAndAnchor]);

  useEffect(() => {
    if (!isOpen || !activeTour) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTour();
      if (e.key === "ArrowRight" && stepIndex < activeTour.steps.length - 1) nextStep();
      if (e.key === "ArrowLeft" && stepIndex > 0) prevStep();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, activeTour, stepIndex, nextStep, prevStep, closeTour]);

  if (!isOpen || !activeTour || !activeStep) return null;

  const total = activeTour.steps.length;
  const isLast = stepIndex >= total - 1;
  const pct = Math.round(((stepIndex + 1) / total) * 100);
  const isAnchored = Boolean(targetRect && popoverPos && popoverPos.placement !== "center");

  const handleTryAction = () => {
    const focusSel = activeStep.actionFocusSelector;
    const clickSel = activeStep.selector;
    closeTour();
    window.setTimeout(() => {
      if (focusSel) {
        const focusEl = findVisibleTarget(focusSel);
        if (focusEl) {
          focusEl.scrollIntoView({ behavior: "smooth", block: "center" });
          focusEl.focus();
          return;
        }
      }
      const el = findVisibleTarget(clickSel);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.click();
      }
    }, 60);
  };

  const handleCopySnippet = async () => {
    if (!activeStep.copySnippet) return;
    try {
      await navigator.clipboard.writeText(activeStep.copySnippet.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard unavailable
    }
  };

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
                <Badge tone="info">{`Step ${stepIndex + 1} of ${total}`}</Badge>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-muted)" }}>
                  · {activeStep.section}
                </span>
              </div>
              <Button variant="ghost" size="sm" iconOnly aria-label="Close product tour" onClick={closeTour}>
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
                {renderTourIcon(activeStep.icon)}
              </span>
              <h3 className="rs-h3" style={{ fontSize: 15.5 }}>
                {activeStep.title}
              </h3>
            </div>

            <p style={{ margin: 0, fontSize: 13.25, color: "var(--text-secondary)", lineHeight: 1.55 }}>
              {activeStep.body}
            </p>

            {activeStep.highlights && activeStep.highlights.length > 0 ? (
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
                {activeStep.highlights.map((item) => (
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

            {(activeStep.actionLabel && usingPrimaryTarget) || activeStep.copySnippet ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 2 }}>
                {activeStep.actionLabel && usingPrimaryTarget ? (
                  <Button variant="secondary" size="sm" onClick={handleTryAction}>
                    <Play size={12} /> {activeStep.actionLabel}
                  </Button>
                ) : null}
                {activeStep.copySnippet ? (
                  <Button variant="secondary" size="sm" onClick={handleCopySnippet}>
                    {copied ? <Check size={12} style={{ color: "var(--accent-emerald)" }} /> : <Copy size={12} />}
                    {copied ? "Copied!" : activeStep.copySnippet.label}
                  </Button>
                ) : null}
              </div>
            ) : null}

            {activeStep.tip ? (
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
                <strong style={{ color: "var(--text-primary)" }}>Tip:</strong> {activeStep.tip}
              </div>
            ) : null}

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
                {activeTour.steps.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => goToStep(idx)}
                    aria-label={`Go to Step ${idx + 1}: ${s.title}`}
                    title={`${s.section}: ${s.title}`}
                    style={{
                      height: 6,
                      width: idx === stepIndex ? 20 : 6,
                      borderRadius: 999,
                      border: "none",
                      padding: 0,
                      cursor: "pointer",
                      background: idx === stepIndex ? "var(--accent)" : "var(--border-strong)",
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
            <Button variant="ghost" size="sm" onClick={closeTour}>
              Skip tour
            </Button>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {stepIndex > 0 ? (
                <Button variant="secondary" size="sm" onClick={prevStep}>
                  <ArrowLeft size={13} /> Back
                </Button>
              ) : null}
              {isLast ? (
                <Button variant="primary" size="sm" onClick={closeTour}>
                  <CheckCircle2 size={13} /> Finish tour
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={nextStep}>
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
