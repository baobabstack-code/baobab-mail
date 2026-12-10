import { isRouteMatching, parseRouteTarget } from "@/contexts/TourContext";
import { computePopoverPosition } from "@/components/tour/TourOverlay";
import { FEATURE_TOURS, getTourById } from "@/data/tours";
import {
  LATEST_SHIPPED_RELEASE_ID,
  RELEASES,
  SHIPPED_RELEASES,
  UPCOMING_RELEASES,
  getUnreadReleaseCount,
} from "@/data/releases";

describe("Routing-Aware Tour & What's New Release Store", () => {
  test("parseRouteTarget and isRouteMatching handle root tabs and standalone routes", () => {
    expect(parseRouteTarget("/?tab=domains")).toEqual({ pathname: "/", tab: "domains" });
    expect(parseRouteTarget("/domains-beta")).toEqual({ pathname: "/domains-beta", tab: null });

    expect(isRouteMatching("/", null, "/?tab=overview")).toBe(true);
    expect(isRouteMatching("/", "overview", "/?tab=overview")).toBe(true);
    expect(isRouteMatching("/", "domains", "/?tab=domains")).toBe(true);
    expect(isRouteMatching("/", "overview", "/?tab=domains")).toBe(false);
    expect(isRouteMatching("/domains-beta", null, "/domains-beta")).toBe(true);
    expect(isRouteMatching("/domains-beta", null, "/?tab=domains")).toBe(false);
  });

  test("computePopoverPosition prevents viewport clipping and flips placement on collision", () => {
    // Target near right edge with preferred "right" -> should flip away from right edge
    const posRightEdge = computePopoverPosition({
      spot: { top: 80, left: 1120, width: 120, height: 38 },
      vw: 1280,
      vh: 800,
      popWidth: 400,
      popHeight: 320,
      preferred: "right",
    });
    expect(posRightEdge.placement).not.toBe("right");
    expect(posRightEdge.left).toBeGreaterThanOrEqual(16);
    expect(posRightEdge.left + 400).toBeLessThanOrEqual(1280 - 16);

    // Target near bottom edge with preferred "bottom" -> should flip above or beside
    const posBottomEdge = computePopoverPosition({
      spot: { top: 720, left: 400, width: 160, height: 40 },
      vw: 1280,
      vh: 800,
      popWidth: 400,
      popHeight: 320,
      preferred: "bottom",
    });
    expect(posBottomEdge.placement).not.toBe("bottom");
    expect(posBottomEdge.top).toBeGreaterThanOrEqual(16);
    expect(posBottomEdge.top + 320).toBeLessThanOrEqual(800 - 16);

    // Auto placement chooses a valid in-viewport side
    const posAuto = computePopoverPosition({
      spot: { top: 100, left: 300, width: 180, height: 40 },
      vw: 1280,
      vh: 800,
      popWidth: 400,
      popHeight: 300,
      preferred: "auto",
    });
    expect(["bottom", "right", "left", "top"]).toContain(posAuto.placement);
    expect(posAuto.left).toBeGreaterThanOrEqual(16);
    expect(posAuto.top).toBeGreaterThanOrEqual(16);
  });

  test("release store has shipped & upcoming releases and valid tour references", () => {
    expect(SHIPPED_RELEASES.length).toBeGreaterThanOrEqual(5);
    expect(UPCOMING_RELEASES.length).toBeGreaterThanOrEqual(2);
    expect(LATEST_SHIPPED_RELEASE_ID).toBe(SHIPPED_RELEASES[0].id);

    // Every release with a tourId must resolve to an existing tour definition
    for (const rel of RELEASES) {
      if (rel.tourId) {
        const tour = getTourById(rel.tourId);
        expect(tour).toBeDefined();
        expect(tour!.steps.length).toBeGreaterThan(0);
      }
    }

    // Every tour step must have a valid id, route, selector, and sequential stepNumber
    for (const tour of Object.values(FEATURE_TOURS)) {
      tour.steps.forEach((step, idx) => {
        expect(step.id).toBeTruthy();
        expect(step.route.startsWith("/")).toBe(true);
        expect(step.selector).toBeTruthy();
        expect(step.stepNumber).toBe(idx + 1);
      });
    }
  });

  test("getUnreadReleaseCount tracks unread releases accurately", () => {
    expect(getUnreadReleaseCount(LATEST_SHIPPED_RELEASE_ID)).toBe(0);
    expect(getUnreadReleaseCount(SHIPPED_RELEASES[2].id)).toBe(2);
    expect(getUnreadReleaseCount(null)).toBeGreaterThan(0);
  });
});
