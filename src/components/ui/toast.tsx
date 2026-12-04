"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from "lucide-react";

export const APP_TOASTER_ID = "app-toaster";

type ToastIntent = "success" | "error" | "info" | "warning";

interface ToastItem {
  id: string;
  intent: ToastIntent;
  title: string;
  body?: string;
}

interface ToastContextValue {
  push: (intent: ToastIntent, title: string, body?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const ICONS: Record<ToastIntent, React.ReactNode> = {
  success: <CheckCircle2 size={16} style={{ color: "var(--accent-emerald)", flexShrink: 0, marginTop: 2 }} />,
  error: <AlertCircle size={16} style={{ color: "var(--accent-rose)", flexShrink: 0, marginTop: 2 }} />,
  warning: <TriangleAlert size={16} style={{ color: "var(--accent-amber)", flexShrink: 0, marginTop: 2 }} />,
  info: <Info size={16} style={{ color: "var(--accent-sky)", flexShrink: 0, marginTop: 2 }} />,
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (intent: ToastIntent, title: string, body?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-4), { id, intent, title, body }]);
      setTimeout(() => dismiss(id), intent === "error" ? 7000 : 4000);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="rs-toast-stack" role="region" aria-label="Notifications" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="rs-toast" role="status">
            {ICONS[t.intent]}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 500, fontSize: 13.5, color: "var(--text-primary)" }}>{t.title}</div>
              {t.body ? (
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>{t.body}</div>
              ) : null}
            </div>
            <button
              type="button"
              className="rs-btn rs-btn-ghost rs-btn-icon rs-btn-sm"
              aria-label="Dismiss notification"
              onClick={() => dismiss(t.id)}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Show a toast anywhere under ToastProvider. Gracefully no-ops if rendered outside provider. */
export function useNotify() {
  const ctx = useContext(ToastContext);
  const push = useCallback(
    (intent: ToastIntent, title: string, body?: string) => {
      ctx?.push(intent, title, body);
    },
    [ctx]
  );

  return {
    success: (title: string, body?: string) => push("success", title, body),
    error: (title: string, body?: string) => push("error", title, body),
    info: (title: string, body?: string) => push("info", title, body),
    warning: (title: string, body?: string) => push("warning", title, body),
  };
}

/** Pull a readable message out of an unknown error (fetch, axios, or Error). */
export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
  const e = error as {
    response?: { data?: { error?: string; details?: unknown; message?: string } };
    message?: string;
  };
  const data = e?.response?.data;
  if (data?.error) {
    return typeof data.details === "string" ? `${data.error}: ${data.details}` : data.error;
  }
  return data?.message || e?.message || fallback;
}
