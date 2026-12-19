"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Compass,
  ExternalLink,
  Rocket,
} from "lucide-react";
import {
  RELEASES,
  SHIPPED_RELEASES,
  UPCOMING_RELEASES,
  type ReleaseCategory,
  type ReleaseEntry,
} from "@/data/releases";
import { useTour } from "@/contexts/TourContext";
import { Badge, Button, Drawer } from "@/components/ui/primitives";

type StatusFilter = "all" | "shipped" | "upcoming";

function categoryTone(category: ReleaseCategory): "success" | "info" | "warning" | "neutral" {
  switch (category) {
    case "Feature":
      return "success";
    case "Improvement":
      return "info";
    case "Fix":
      return "warning";
    case "Upcoming":
    default:
      return "neutral";
  }
}

export default function WhatsNewDrawer({
  open,
  onClose,
  unreadCountBeforeOpen,
}: {
  open: boolean;
  onClose: () => void;
  unreadCountBeforeOpen: number;
}) {
  const { startTour } = useTour();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<ReleaseCategory | "All">("All");

  const filtered = useMemo(() => {
    return RELEASES.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (categoryFilter !== "All" && r.category !== categoryFilter) return false;
      return true;
    });
  }, [statusFilter, categoryFilter]);

  const handleLaunchTour = (release: ReleaseEntry) => {
    if (!release.tourId) return;
    onClose();
    startTour(release.tourId, release.tourStepId);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="What's New in Baobab Mail"
      subtitle="Shipped updates, improvements, and what's coming next on the roadmap."
      size="md"
      footer={
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            gap: 10,
          }}
        >
          <Link
            href="/changelog"
            onClick={onClose}
            className="rs-btn rs-btn-ghost rs-btn-sm"
            style={{ textDecoration: "none" }}
          >
            Full public changelog <ExternalLink size={13} />
          </Link>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onClose();
              startTour("onboarding");
            }}
          >
            <Compass size={13} /> Take full tour
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Status segmented filter */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <div className="rs-segmented" role="group" aria-label="Filter releases by status">
            <button
              type="button"
              className="rs-seg-btn"
              aria-pressed={statusFilter === "all"}
              onClick={() => setStatusFilter("all")}
            >
              All ({RELEASES.length})
            </button>
            <button
              type="button"
              className="rs-seg-btn"
              aria-pressed={statusFilter === "shipped"}
              onClick={() => setStatusFilter("shipped")}
            >
              What&apos;s New ({SHIPPED_RELEASES.length})
            </button>
            <button
              type="button"
              className="rs-seg-btn"
              aria-pressed={statusFilter === "upcoming"}
              onClick={() => setStatusFilter("upcoming")}
            >
              What&apos;s Coming ({UPCOMING_RELEASES.length})
            </button>
          </div>
        </div>

        {/* Category pills */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {(["All", "Feature", "Improvement", "Fix", "Upcoming"] as const).map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: "pointer",
                  border: `1px solid ${active ? "var(--accent)" : "var(--border-subtle)"}`,
                  background: active ? "var(--bg-active)" : "var(--bg-subtle)",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  transition: "all 120ms ease",
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Release timeline */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {filtered.length === 0 ? (
            <div
              style={{
                padding: "28px 16px",
                textAlign: "center",
                borderRadius: 12,
                border: "1px dashed var(--border-subtle)",
                color: "var(--text-muted)",
                fontSize: 13,
              }}
            >
              No releases match the current filter.
            </div>
          ) : (
            filtered.map((release) => {
              const shippedIdx = SHIPPED_RELEASES.findIndex((r) => r.id === release.id);
              const isNew =
                release.status === "shipped" &&
                shippedIdx >= 0 &&
                shippedIdx < unreadCountBeforeOpen;

              return (
                <article
                  key={release.id}
                  style={{
                    padding: "14px 16px",
                    borderRadius: 12,
                    border: `1px solid ${
                      release.status === "upcoming"
                        ? "var(--border-subtle)"
                        : isNew
                        ? "var(--accent)"
                        : "var(--border-subtle)"
                    }`,
                    background: release.status === "upcoming" ? "var(--bg-subtle)" : "var(--bg-surface)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 9,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <Badge tone={categoryTone(release.category)}>{release.category}</Badge>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontFamily: "var(--font-mono, monospace)",
                          padding: "2px 6px",
                          borderRadius: 6,
                          background: "var(--bg-subtle)",
                          border: "1px solid var(--border-subtle)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {release.version}
                      </span>
                      {isNew ? <Badge tone="success" dot>New</Badge> : null}
                    </div>
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{release.date}</span>
                  </div>

                  <div>
                    <h4
                      style={{
                        margin: 0,
                        fontSize: 14.5,
                        fontWeight: 600,
                        color: "var(--text-primary)",
                        lineHeight: 1.35,
                      }}
                    >
                      {release.status === "upcoming" ? (
                        <Rocket
                          size={13}
                          style={{
                            display: "inline-block",
                            verticalAlign: "-2px",
                            marginRight: 6,
                            color: "var(--accent-sky)",
                          }}
                        />
                      ) : null}
                      {release.title}
                    </h4>
                    <p
                      style={{
                        margin: "5px 0 0",
                        fontSize: 13,
                        color: "var(--text-secondary)",
                        lineHeight: 1.5,
                      }}
                    >
                      {release.summary}
                    </p>
                  </div>

                  <ul
                    style={{
                      margin: 0,
                      padding: 0,
                      listStyle: "none",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    {release.highlights.map((h) => (
                      <li
                        key={h}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 6,
                          fontSize: 12.25,
                          color: "var(--text-muted)",
                          lineHeight: 1.45,
                        }}
                      >
                        <Check
                          size={12}
                          style={{
                            color:
                              release.status === "upcoming"
                                ? "var(--accent-sky)"
                                : "var(--accent-emerald)",
                            marginTop: 3,
                            flexShrink: 0,
                          }}
                        />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>

                  {release.tourId || release.ctaHref ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 2 }}>
                      {release.tourId ? (
                        <Button variant="secondary" size="sm" onClick={() => handleLaunchTour(release)}>
                          Launch Feature Tour <ArrowRight size={12} />
                        </Button>
                      ) : null}
                      {release.ctaHref ? (
                        <Link
                          href={release.ctaHref}
                          onClick={onClose}
                          className="rs-btn rs-btn-ghost rs-btn-sm"
                          style={{ textDecoration: "none" }}
                        >
                          {release.ctaLabel || "Explore"} <ExternalLink size={12} />
                        </Link>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </div>
    </Drawer>
  );
}
