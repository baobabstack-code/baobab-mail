"use client";

import React, {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { getTourById, ONBOARDING_TOUR, type TourDefinition, type TourStep } from "@/data/tours";
import TourOverlay from "@/components/tour/TourOverlay";

const ACTIVE_TOUR_STORAGE_KEY = "baobab-active-tour-v1";
export const TOUR_SEEN_STORAGE_KEY = "baobab-product-tour-seen";

interface PersistedTourState {
  tourId: string;
  stepIndex: number;
}

export interface TourContextValue {
  hasProvider: boolean;
  isOpen: boolean;
  activeTour: TourDefinition | null;
  activeStep: TourStep | null;
  stepIndex: number;
  isNavigating: boolean;
  startTour: (tourId?: string, stepIdOrIndex?: string | number) => void;
  goToStep: (index: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  closeTour: () => void;
  /** Optional hook so Dashboard can sync in-page tabs instantaneously alongside URL updates */
  registerTabNavigator: (fn: ((tab: string) => void) | null) => void;
}

const noopContext: TourContextValue = {
  hasProvider: false,
  isOpen: false,
  activeTour: null,
  activeStep: null,
  stepIndex: 0,
  isNavigating: false,
  startTour: () => {},
  goToStep: () => {},
  nextStep: () => {},
  prevStep: () => {},
  closeTour: () => {},
  registerTabNavigator: () => {},
};

const TourContext = createContext<TourContextValue>(noopContext);

export function parseRouteTarget(route: string): { pathname: string; tab: string | null } {
  try {
    const parsed = new URL(route, "http://localhost");
    return {
      pathname: parsed.pathname.replace(/\/+$/, "") || "/",
      tab: parsed.searchParams.get("tab"),
    };
  } catch {
    return { pathname: "/", tab: null };
  }
}

export function isRouteMatching(
  currentPathname: string,
  currentTab: string | null,
  targetRoute: string
): boolean {
  const normCurrent = (currentPathname || "/").replace(/\/+$/, "") || "/";
  const target = parseRouteTarget(targetRoute);
  if (normCurrent !== target.pathname) return false;
  if (target.tab) {
    const effectiveCurrentTab = currentTab || (normCurrent === "/" ? "overview" : null);
    return effectiveCurrentTab === target.tab;
  }
  return true;
}

function readPersistedTour(): PersistedTourState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_TOUR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedTourState>;
    if (typeof parsed.tourId === "string" && typeof parsed.stepIndex === "number") {
      if (getTourById(parsed.tourId)) {
        return { tourId: parsed.tourId, stepIndex: parsed.stepIndex };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writePersistedTour(state: PersistedTourState | null) {
  if (typeof window === "undefined") return;
  try {
    if (!state) {
      window.sessionStorage.removeItem(ACTIVE_TOUR_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(ACTIVE_TOUR_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage errors
  }
}

function TourControllerInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const currentTab = searchParams?.get("tab") ?? null;

  const [isOpen, setIsOpen] = useState(false);
  const [activeTourId, setActiveTourId] = useState<string>("onboarding");
  const [stepIndex, setStepIndex] = useState(0);
  const [isNavigating, setIsNavigating] = useState(false);

  const tabNavigatorRef = useRef<((tab: string) => void) | null>(null);
  const hydratedRef = useRef(false);

  const registerTabNavigator = useCallback((fn: ((tab: string) => void) | null) => {
    tabNavigatorRef.current = fn;
  }, []);

  const activeTour = useMemo(
    () => (isOpen ? getTourById(activeTourId) || ONBOARDING_TOUR : null),
    [isOpen, activeTourId]
  );

  const safeIndex = activeTour
    ? Math.min(Math.max(stepIndex, 0), Math.max(0, activeTour.steps.length - 1))
    : 0;
  const activeStep = activeTour ? activeTour.steps[safeIndex] || null : null;

  // Hydrate persisted tour state across page reloads or ?tour=...&step=... deep links
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    const queryTourId = searchParams?.get("tour");
    const queryStep = searchParams?.get("step");
    if (queryTourId) {
      const def = getTourById(queryTourId);
      if (def) {
        let idx = 0;
        if (queryStep) {
          const byId = def.steps.findIndex((s) => s.id === queryStep);
          if (byId >= 0) idx = byId;
          else if (/^\d+$/.test(queryStep)) {
            idx = Math.min(Math.max(parseInt(queryStep, 10), 0), def.steps.length - 1);
          }
        }
        setActiveTourId(def.id);
        setStepIndex(idx);
        setIsOpen(true);
        writePersistedTour({ tourId: def.id, stepIndex: idx });
        return;
      }
    }

    const persisted = readPersistedTour();
    if (persisted) {
      setActiveTourId(persisted.tourId);
      setStepIndex(persisted.stepIndex);
      setIsOpen(true);
    }
  }, [searchParams]);

  // Keep sessionStorage synced with active tour state
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (isOpen) {
      writePersistedTour({ tourId: activeTourId, stepIndex: safeIndex });
    } else {
      writePersistedTour(null);
    }
  }, [isOpen, activeTourId, safeIndex]);

  // Route-sync: navigate whenever the active step's route doesn't match the current location
  useEffect(() => {
    if (!isOpen || !activeStep) {
      setIsNavigating(false);
      return;
    }

    if (isRouteMatching(pathname, currentTab, activeStep.route)) {
      setIsNavigating(false);
      return;
    }

    setIsNavigating(true);
    const target = parseRouteTarget(activeStep.route);

    // If staying on "/" and changing tabs, update Dashboard state immediately + sync URL
    if (pathname === "/" && target.pathname === "/" && target.tab && tabNavigatorRef.current) {
      tabNavigatorRef.current(target.tab);
      router.replace(activeStep.route, { scroll: false });
      return;
    }

    router.push(activeStep.route);
  }, [isOpen, activeStep, pathname, currentTab, router]);

  const startTour = useCallback(
    (tourId = "onboarding", stepIdOrIndex?: string | number) => {
      const def = getTourById(tourId) || ONBOARDING_TOUR;
      let idx = 0;
      if (typeof stepIdOrIndex === "number") {
        idx = Math.min(Math.max(stepIdOrIndex, 0), def.steps.length - 1);
      } else if (typeof stepIdOrIndex === "string") {
        const found = def.steps.findIndex((s) => s.id === stepIdOrIndex);
        if (found >= 0) idx = found;
      }
      setActiveTourId(def.id);
      setStepIndex(idx);
      setIsOpen(true);
      writePersistedTour({ tourId: def.id, stepIndex: idx });
    },
    []
  );

  const goToStep = useCallback(
    (index: number) => {
      const def = getTourById(activeTourId) || ONBOARDING_TOUR;
      const clamped = Math.min(Math.max(index, 0), def.steps.length - 1);
      setStepIndex(clamped);
    },
    [activeTourId]
  );

  const nextStep = useCallback(() => {
    const def = getTourById(activeTourId) || ONBOARDING_TOUR;
    if (safeIndex + 1 < def.steps.length) {
      setStepIndex(safeIndex + 1);
    } else {
      setIsOpen(false);
      writePersistedTour(null);
      try {
        window.localStorage.setItem(TOUR_SEEN_STORAGE_KEY, "1");
      } catch {
        // Ignore storage errors
      }
    }
  }, [activeTourId, safeIndex]);

  const prevStep = useCallback(() => {
    if (safeIndex > 0) {
      setStepIndex(safeIndex - 1);
    }
  }, [safeIndex]);

  const closeTour = useCallback(() => {
    setIsOpen(false);
    writePersistedTour(null);
    try {
      window.localStorage.setItem(TOUR_SEEN_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const value = useMemo<TourContextValue>(
    () => ({
      hasProvider: true,
      isOpen,
      activeTour,
      activeStep,
      stepIndex: safeIndex,
      isNavigating,
      startTour,
      goToStep,
      nextStep,
      prevStep,
      closeTour,
      registerTabNavigator,
    }),
    [
      isOpen,
      activeTour,
      activeStep,
      safeIndex,
      isNavigating,
      startTour,
      goToStep,
      nextStep,
      prevStep,
      closeTour,
      registerTabNavigator,
    ]
  );

  return (
    <TourContext.Provider value={value}>
      {children}
      <TourOverlay />
    </TourContext.Provider>
  );
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={children}>
      <TourControllerInner>{children}</TourControllerInner>
    </Suspense>
  );
}

export function useTour(): TourContextValue {
  return useContext(TourContext);
}
