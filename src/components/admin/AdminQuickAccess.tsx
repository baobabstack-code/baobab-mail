"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Hidden global shortcut for the platform owner to jump straight to the
 * Super Admin portal (or Super Admin login) from any page without exposing
 * any visible UI link to regular visitors.
 *
 * Trigger: Ctrl+Shift+A (Windows/Linux), Cmd+Shift+A (macOS), or Alt+Shift+A.
 */
export default function AdminQuickAccess() {
  const router = useRouter();
  const { user } = useAuth();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      const isTrigger =
        key === "a" &&
        e.shiftKey &&
        ((e.ctrlKey && !e.metaKey) || (e.metaKey && !e.ctrlKey) || e.altKey);

      if (!isTrigger) return;
      e.preventDefault();

      if (user?.is_super_admin || user?.is_admin) {
        router.push("/admin");
      } else {
        router.push("/login?next=/admin");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router, user]);

  return null;
}
