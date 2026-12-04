"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { Button, Tooltip } from "./primitives";

export default function ThemeToggle({ showLabel = false }: { showLabel?: boolean }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const label = isDark ? "Switch to light theme" : "Switch to dark theme";

  return (
    <Tooltip content={label} position="bottom">
      <Button
        variant="ghost"
        size="sm"
        iconOnly={!showLabel}
        aria-label={label}
        onClick={toggleTheme}
      >
        {isDark ? <Sun size={15} /> : <Moon size={15} />}
        {showLabel ? <span>{isDark ? "Light mode" : "Dark mode"}</span> : null}
      </Button>
    </Tooltip>
  );
}
