"use client";

import React, { useEffect, useId } from "react";
import { AlertCircle, CheckCircle2, HelpCircle, Info, Loader2, TriangleAlert, X } from "lucide-react";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "danger-solid";
  size?: "sm" | "md" | "lg";
  iconOnly?: boolean;
  loading?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  iconOnly = false,
  loading = false,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "rs-btn",
        `rs-btn-${variant}`,
        size !== "md" && `rs-btn-${size}`,
        iconOnly && "rs-btn-icon",
        className
      )}
      {...rest}
    >
      {loading ? <Loader2 size={14} className="rs-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function Badge({
  tone = "neutral",
  dot = false,
  className,
  children,
}: {
  tone?: "success" | "info" | "warning" | "danger" | "neutral";
  dot?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn("rs-badge", `rs-badge-${tone}`, className)}>
      {dot ? <span className="rs-badge-dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export function Field({
  label,
  required,
  hint,
  error,
  htmlFor,
  className,
  children,
}: {
  label?: React.ReactNode;
  required?: boolean;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const autoId = useId();
  const id = htmlFor || autoId;

  const enhanced =
    React.isValidElement(children) &&
    typeof children.type === "string" &&
    ["input", "select", "textarea"].includes(children.type) &&
    !(children.props as { id?: string }).id
      ? React.cloneElement(children as React.ReactElement<{ id?: string }>, { id })
      : children;

  return (
    <div className={cn("rs-field", className)}>
      {label ? (
        <label htmlFor={id} className="rs-label">
          {label}
          {required ? <span className="rs-label-req">*</span> : null}
        </label>
      ) : null}
      {enhanced}
      {error ? (
        <span className="rs-error-text" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="rs-hint">{hint}</span>
      ) : null}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className="rs-switch"
      onClick={() => onChange(!checked)}
    >
      <span className="rs-switch-thumb" />
    </button>
  );
}

export function Alert({
  intent = "info",
  title,
  action,
  className,
  children,
}: {
  intent?: "info" | "success" | "warning" | "error";
  title?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  const icon =
    intent === "success" ? (
      <CheckCircle2 size={16} style={{ color: "var(--accent-emerald)", flexShrink: 0, marginTop: 2 }} />
    ) : intent === "warning" ? (
      <TriangleAlert size={16} style={{ color: "var(--accent-amber)", flexShrink: 0, marginTop: 2 }} />
    ) : intent === "error" ? (
      <AlertCircle size={16} style={{ color: "var(--accent-rose)", flexShrink: 0, marginTop: 2 }} />
    ) : (
      <Info size={16} style={{ color: "var(--accent-sky)", flexShrink: 0, marginTop: 2 }} />
    );

  return (
    <div className={cn("rs-alert", `rs-alert-${intent}`, className)} role={intent === "error" ? "alert" : "status"}>
      {icon}
      <div style={{ flex: 1, minWidth: 0 }}>
        {title ? <div className="rs-alert-title">{title}</div> : null}
        <div style={{ color: "var(--text-secondary)" }}>{children}</div>
      </div>
      {action ? <div style={{ flexShrink: 0 }}>{action}</div> : null}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: "48px 16px",
        color: "var(--text-secondary)",
      }}
      role="status"
    >
      <Loader2 size={18} className="rs-spin" aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="rs-empty">
      <div className="rs-empty-icon" aria-hidden="true">
        {icon}
      </div>
      <div style={{ fontWeight: 600, fontSize: 15, color: "var(--text-primary)" }}>{title}</div>
      {description ? (
        <div style={{ maxWidth: 420, fontSize: 13.5, color: "var(--text-secondary)" }}>{description}</div>
      ) : null}
      {action ? <div style={{ marginTop: 8 }}>{action}</div> : null}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  size?: "md" | "lg" | "xl";
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="rs-backdrop"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={cn("rs-modal", size === "lg" && "rs-modal-lg", size === "xl" && "rs-modal-xl")}>
        <div className="rs-modal-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 16, color: "var(--text-primary)" }}>{title}</div>
            {subtitle ? <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>{subtitle}</div> : null}
          </div>
          <Button variant="ghost" size="sm" iconOnly aria-label="Close modal" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>
        <div className="rs-modal-body">{children}</div>
        {footer ? <div className="rs-modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  size?: "sm" | "md";
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="rs-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={cn("rs-drawer", size === "sm" && "rs-drawer-sm")}>
        <div className="rs-modal-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 16, color: "var(--text-primary)" }}>{title}</div>
            {subtitle ? <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 2 }}>{subtitle}</div> : null}
          </div>
          <Button variant="ghost" size="sm" iconOnly aria-label="Close drawer" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>
        <div className="rs-modal-body">{children}</div>
        {footer ? <div className="rs-modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Tooltip({
  content,
  position = "top",
  children,
  className,
}: {
  content: React.ReactNode;
  position?: "top" | "bottom" | "left" | "right";
  children: React.ReactNode;
  className?: string;
}) {
  if (!content) return <>{children}</>;
  return (
    <span className={cn("rs-tooltip-wrap", `rs-tooltip-${position}`, className)}>
      {children}
      <span className="rs-tooltip-bubble" role="tooltip">
        {content}
      </span>
    </span>
  );
}

export function InfoTip({
  content,
  position = "top",
  label = "More information",
}: {
  content: React.ReactNode;
  position?: "top" | "bottom" | "left" | "right";
  label?: string;
}) {
  return (
    <Tooltip content={content} position={position}>
      <span
        role="button"
        tabIndex={0}
        aria-label={label}
        className="rs-info-tip"
        onClick={(e) => e.stopPropagation()}
      >
        <HelpCircle size={13} />
      </span>
    </Tooltip>
  );
}
