"use client";

import { useState } from "react";
import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { Button, Tooltip, cn } from "./primitives";

export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export default function CopyField({
  label,
  value,
  mask = false,
  className,
}: {
  label?: string;
  value: string;
  mask?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const onCopy = async () => {
    if (await copyText(value)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const isMasked = mask && !revealed;

  return (
    <div className={cn("rs-field", className)}>
      {label ? <span className="rs-label">{label}</span> : null}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          background: "var(--bg-input)",
          border: "1px solid var(--border-default)",
          borderRadius: "var(--radius-md)",
          padding: "6px 6px 6px 12px",
          minWidth: 0,
        }}
      >
        <code
          className="rs-mono"
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 12.5,
            color: "var(--text-primary)",
            overflowWrap: "anywhere",
            wordBreak: "break-all",
            letterSpacing: isMasked ? "0.1em" : undefined,
          }}
        >
          {isMasked ? "•".repeat(Math.min(value.length, 28)) : value}
        </code>
        {mask ? (
          <Tooltip content={revealed ? "Hide value" : "Reveal value"}>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              aria-label={revealed ? "Hide value" : "Reveal value"}
              onClick={() => setRevealed((r) => !r)}
            >
              {revealed ? <EyeOff size={14} /> : <Eye size={14} />}
            </Button>
          </Tooltip>
        ) : null}
        <Tooltip content={copied ? "Copied!" : "Copy to clipboard"}>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            aria-label={copied ? "Copied" : `Copy${label ? ` ${label.toLowerCase()}` : ""}`}
            onClick={onCopy}
          >
            {copied ? <Check size={14} style={{ color: "var(--accent-emerald)" }} /> : <Copy size={14} />}
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}
