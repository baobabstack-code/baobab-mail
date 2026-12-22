"use client";

import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import LoginForm from "@/components/LoginForm";
import FullPageSpinner from "@/components/ui/FullPageSpinner";
import { readDomainCart } from "@/lib/domain-cart";

export const PENDING_UPGRADE_PLAN_KEY = "baobab_pending_upgrade_plan";
export const PENDING_NEXT_PATH_KEY = "baobab_pending_next_path";

function isSafeInternalPath(path: string | null): path is string {
  return Boolean(path && path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/login"));
}

function resolveSafeNextPath(): string | null {
  if (typeof window === "undefined") return null;
  const sp = new URLSearchParams(window.location.search);
  const next = sp.get("next");
  if (isSafeInternalPath(next)) {
    return next;
  }
  try {
    const stored = window.sessionStorage.getItem(PENDING_NEXT_PATH_KEY);
    if (isSafeInternalPath(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function resolveRequestedPlan(): "pro" | "scale" | null {
  if (typeof window === "undefined") return null;
  const sp = new URLSearchParams(window.location.search);
  const plan = (sp.get("plan") || "").toLowerCase();
  if (plan === "pro" || plan === "scale") return plan;
  try {
    const stored = (window.sessionStorage.getItem(PENDING_UPGRADE_PLAN_KEY) || "").toLowerCase();
    if (stored === "pro" || stored === "scale") return stored;
  } catch {
    // Ignore storage errors
  }
  return null;
}

export default function LoginPageClient() {
  const { user, loading } = useAuth();
  const router = useRouter();

  // Persist ?plan=pro|scale and ?next=... across password signup & GitHub/Google OAuth redirects
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const plan = (sp.get("plan") || "").toLowerCase();
    if (plan === "pro" || plan === "scale") {
      try {
        window.sessionStorage.setItem(PENDING_UPGRADE_PLAN_KEY, plan);
      } catch {
        // Ignore storage errors
      }
    }
    const next = sp.get("next");
    if (isSafeInternalPath(next)) {
      try {
        window.sessionStorage.setItem(PENDING_NEXT_PATH_KEY, next);
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    const requestedPlan = resolveRequestedPlan();
    if (requestedPlan) {
      router.replace(`/?upgrade=${requestedPlan}`);
      return;
    }
    const nextPath = resolveSafeNextPath();
    if (nextPath) {
      try {
        window.sessionStorage.removeItem(PENDING_NEXT_PATH_KEY);
      } catch {
        // Ignore storage errors
      }
      router.replace(nextPath);
      return;
    }
    if (user.is_super_admin || user.is_admin) {
      router.replace("/admin");
      return;
    }
    if (readDomainCart().length > 0) {
      router.replace("/domains?checkout=1");
      return;
    }
    router.replace("/");
  }, [user, router]);

  if (loading) {
    return <FullPageSpinner />;
  }

  // Don't show login form if user is authenticated (they'll be redirected)
  if (user) {
    return null;
  }

  return <LoginForm />;
}