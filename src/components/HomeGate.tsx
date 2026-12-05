"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import Dashboard from "@/components/Dashboard";
import FullPageSpinner from "@/components/ui/FullPageSpinner";

/**
 * Renders server-rendered public LandingPage children immediately for crawlers and
 * anonymous visitors (full SSR HTML & fast LCP), while switching seamlessly to the
 * authenticated Dashboard when a signed-in session is present.
 */
export default function HomeGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const [hasStoredToken, setHasStoredToken] = useState(false);

  useEffect(() => {
    try {
      setHasStoredToken(Boolean(window.localStorage.getItem("auth_token")));
    } catch {
      setHasStoredToken(false);
    }
  }, []);

  if (user) {
    return <Dashboard />;
  }

  if (loading && hasStoredToken) {
    return <FullPageSpinner />;
  }

  return <>{children}</>;
}
