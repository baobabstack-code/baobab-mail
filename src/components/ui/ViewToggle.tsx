"use client";

import { useCallback, useEffect, useState } from "react";
import { LayoutGrid, List } from "lucide-react";

export type ViewMode = "cards" | "table";

/**
 * Persisted Card/Table view preference hook — defaults to `"cards"` across Baobab Mail.
 */
export function useViewMode(storageKey: string, defaultMode: ViewMode = "cards"): [ViewMode, (next: ViewMode) => void] {
  const [mode, setModeState] = useState<ViewMode>(defaultMode);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(`baobab-view-${storageKey}`);
      if (saved === "cards" || saved === "table") {
        setModeState(saved);
      }
    } catch {
      // Ignore storage failures
    }
  }, [storageKey]);

  const setMode = useCallback(
    (next: ViewMode) => {
      setModeState(next);
      try {
        window.localStorage.setItem(`baobab-view-${storageKey}`, next);
      } catch {
        // Ignore storage failures
      }
    },
    [storageKey]
  );

  return [mode, setMode];
}

export default function ViewToggle({
  mode,
  onChange,
}: {
  mode: ViewMode;
  onChange: (next: ViewMode) => void;
}) {
  return (
    <div className="rs-segmented" role="group" aria-label="Layout view mode">
      <button
        type="button"
        className="rs-seg-btn"
        aria-pressed={mode === "cards"}
        onClick={() => onChange("cards")}
        title="Card view"
        style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
      >
        <LayoutGrid size={13} />
        <span>Cards</span>
      </button>
      <button
        type="button"
        className="rs-seg-btn"
        aria-pressed={mode === "table"}
        onClick={() => onChange("table")}
        title="Table view"
        style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
      >
        <List size={13} />
        <span>Table</span>
      </button>
    </div>
  );
}
