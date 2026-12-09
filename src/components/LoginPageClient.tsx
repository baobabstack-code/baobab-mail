"use client";

import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import LoginForm from "@/components/LoginForm";
import FullPageSpinner from "@/components/ui/FullPageSpinner";

function resolveSafeNextPath(): string | null {
  if (typeof window === "undefined") return null;
  const sp = new URLSearchParams(window.location.search);
  const next = sp.get("next");
  if (next && next.startsWith("/") && !next.startsWith("//")) {
    return next;
  }
  return null;
}

export default function LoginPageClient() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!user) return;
    const nextPath = resolveSafeNextPath();
    if (nextPath) {
      router.replace(nextPath);
      return;
    }
    if (user.is_super_admin || user.is_admin) {
      router.replace("/admin");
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